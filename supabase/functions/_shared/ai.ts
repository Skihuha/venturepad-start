// ── Shared AI client for Edge Functions ─────────────────────────────────────
// Works on both backends:
//   • own Supabase project  → Groq (GROQ_API_KEY), the fast provider the Render
//                              simulation already uses
//   • Lovable Cloud          → Lovable AI gateway (LOVABLE_API_KEY)
// Choose explicitly with AI_PROVIDER=groq|lovable; otherwise the first key found wins.
// Both speak the OpenAI chat-completions format.

import { aiBudgetOk } from "./rate-limit.ts";
import { logError } from "./error-log.ts";
import { currentAgent, recordCall, usageFrom, type CallUsage } from "./ai-usage.ts";
import { breakerOpen, breakerReset, breakerTrip } from "./ai-breaker.ts";

export type AiProvider = "groq" | "lovable";
export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }

// GROQ_API_BASE: optional, for an OpenAI-compatible proxy or the local end-to-end tests
// (supabase/tests/gee-stack). Unset in production.
const ENDPOINT: Record<AiProvider, string> = {
  groq: `${(Deno.env.get("GROQ_API_BASE") ?? "https://api.groq.com/openai/v1").replace(/\/+$/, "")}/chat/completions`,
  lovable: "https://ai.gateway.lovable.dev/v1/chat/completions",
};
const KEY_VAR: Record<AiProvider, string> = { groq: "GROQ_API_KEY", lovable: "LOVABLE_API_KEY" };
/** Tried after the requested Groq model when it is busy or failing (env GROQ_FALLBACK_MODELS). */
const GROQ_FALLBACKS = (Deno.env.get("GROQ_FALLBACK_MODELS") ?? "openai/gpt-oss-20b,qwen/qwen3.8-27b")
  .split(",").map((m) => m.trim()).filter(Boolean);

const DEFAULT_MODEL: Record<AiProvider, string> = {
  groq: "openai/gpt-oss-120b",
  lovable: "google/gemini-2.5-flash",
};

export function pickProvider(requested?: string | null): { provider: AiProvider; key: string } | null {
  const order: AiProvider[] = requested === "groq" || requested === "lovable"
    ? [requested]
    : (Deno.env.get("AI_PROVIDER") === "lovable" ? ["lovable", "groq"] : ["groq", "lovable"]);
  for (const p of order) {
    const key = Deno.env.get(KEY_VAR[p]);
    if (key) return { provider: p, key };
  }
  return null;
}

export class AiError extends Error {
  constructor(message: string, public status: number, public retryAfter = 0) {
    super(message);
  }
}

/**
 * Calls the provider. With `stream: true` returns the raw SSE Response; otherwise
 * returns the reply text. Throws AiError(status) on provider errors/timeouts.
 */
export async function aiChat(
  messages: ChatMessage[],
  opts: { stream?: boolean; model?: string; maxTokens?: number; temperature?: number; provider?: string | null; timeoutMs?: number; agent?: string; user?: string | null } = {},
): Promise<{ text?: string; response?: Response; provider: AiProvider; model: string }> {
  const picked = pickProvider(opts.provider);
  if (!picked) throw new AiError("No AI key configured (set GROQ_API_KEY)", 503);
  if (!(await aiBudgetOk(opts.agent ?? currentAgent()))) throw new AiError("MyGee has reached today's limit. Try again tomorrow", 429);
  const { provider, key } = picked;
  const model = opts.model || Deno.env.get("AI_MODEL") || DEFAULT_MODEL[provider];

  // Plain replies go through the same chain logic as the simulator: a Groq limit
  // (429), a failing or retired model, or a timeout waits briefly once, then moves
  // to the next model instead of failing the person's request.
  if (!opts.stream) {
    const chain = [`${provider}:${model}`, ...(provider === "groq" ? GROQ_FALLBACKS : []).map((m) => `groq:${m}`)]
      .filter((e, i, a) => a.indexOf(e) === i);
    const r = await runChain(chain, messages, {
      maxTokens: opts.maxTokens ?? 700, temperature: opts.temperature ?? 0.4, json: false, timeoutMs: opts.timeoutMs ?? 30_000,
      agent: opts.agent, user: opts.user,
    });
    const [p, ...rest] = r.model.split(":");
    return { text: r.text, provider: p as AiProvider, model: rest.join(":") };
  }

  const body: Record<string, unknown> = {
    model,
    messages,
    stream: !!opts.stream,
    max_tokens: opts.maxTokens ?? 700,
    temperature: opts.temperature ?? 0.4,
  };
  // gpt-oss models reason before answering; keep that short for chat latency.
  if (provider === "groq" && model.startsWith("openai/gpt-oss")) body.reasoning_effort = "low";

  const entry = `${provider}:${model}`;
  if (breakerOpen(entry)) throw new AiError("MyGee is unavailable right now — try again shortly", 503);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 30_000);
  let res: Response;
  try {
    res = await fetch(ENDPOINT[provider], {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch {
    clearTimeout(timer);
    breakerTrip(entry, 504);
    throw new AiError("That took too long. Try again", 504);
  }
  if (!res.ok) {
    clearTimeout(timer);
    const detail = (await res.text()).slice(0, 300);
    console.error(`[ai] ${provider} ${res.status}: ${detail}`);
    breakerTrip(entry, res.status);
    if (res.status === 429) throw new AiError("MyGee is busy right now — try again in a minute", 429);
    if (res.status === 402) throw new AiError("AI credits are used up", 503);
    throw new AiError(`AI provider error (${res.status})`, 502);
  }
  breakerReset(entry);
  if (opts.stream) {
    // Caller consumes the stream; the timer only guarded the connection. Streamed
    // replies report no token counts here, so only the call and its start time are logged.
    clearTimeout(timer);
    recordCall({ agent: opts.agent, user: opts.user, model: `${provider}:${model}`, ok: true, ms: 0, tokensIn: null, tokensOut: null });
    return { response: res, provider, model };
  }
  const data = await res.json();
  clearTimeout(timer);
  const text = String(data?.choices?.[0]?.message?.content ?? "").trim();
  return { text, provider, model };
}

// ── Model chains (used by the investor simulator) ───────────────────────────
// A chain is a list like ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b",
// "anthropic:claude-haiku-5-5"]. Each entry is tried in order; a busy (429),
// too-large (413), failing (5xx) or slow model moves on to the next one. Entries
// whose provider has no key configured are skipped. Never returns made-up text:
// if every model fails it throws AiError, and the caller shows a real error.
export interface ChainResult { text: string; model: string; tried: string[] }

async function callOpenAiCompatible(endpoint: string, key: string, model: string, messages: ChatMessage[],
  o: { maxTokens: number; temperature: number; json: boolean; timeoutMs: number; groq: boolean }): Promise<{ text: string } & CallUsage> {
  const body: Record<string, unknown> = { model, messages, max_tokens: o.maxTokens, temperature: o.temperature };
  if (o.json) body.response_format = { type: "json_object" };
  if (o.groq && model.startsWith("openai/gpt-oss")) body.reasoning_effort = "low";
  if (o.groq && model.startsWith("qwen/")) body.reasoning_format = "hidden"; // never leak its thinking into replies
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: "POST", signal: ctrl.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const retry = Number(res.headers.get("retry-after") ?? 0) || 0;
      throw new AiError(`${model} ${res.status}: ${(await res.text()).slice(0, 200)}`, res.status, retry);
    }
    const data = await res.json();
    return { text: String(data?.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim(), ...usageFrom(data) };
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw new AiError(`${model} timed out`, 504);
  } finally { clearTimeout(timer); }
}

async function callAnthropic(key: string, model: string, messages: ChatMessage[],
  o: { maxTokens: number; temperature: number; json: boolean; timeoutMs: number }): Promise<{ text: string } & CallUsage> {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const turns = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
  if (!turns.length || turns[0].role !== "user") turns.unshift({ role: "user", content: "(meeting starts)" });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: ctrl.signal,
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, system: o.json ? `${system}\n\nRespond with a single JSON object only.` : system,
        messages: turns, max_tokens: o.maxTokens, temperature: o.temperature }),
    });
    if (!res.ok) throw new AiError(`${model} ${res.status}: ${(await res.text()).slice(0, 200)}`, res.status);
    const data = await res.json();
    return { text: (data?.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("").trim(), ...usageFrom(data) };
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw new AiError(`${model} timed out`, 504);
  } finally { clearTimeout(timer); }
}

/** agent: defaults to the Edge Function's name; user: the person the call is for (usage log). */
export interface ChainOpts { maxTokens?: number; temperature?: number; json?: boolean; timeoutMs?: number; maxWaitS?: number; agent?: string; user?: string | null }

export async function aiChain(chain: string[], messages: ChatMessage[],
  opts: ChainOpts = {}): Promise<ChainResult> {
  if (!(await aiBudgetOk(opts.agent ?? currentAgent()))) throw new AiError("MyGee has reached today's limit. Try again tomorrow", 429);
  return runChain(chain, messages, opts);
}

async function runChain(chain: string[], messages: ChatMessage[],
  opts: ChainOpts): Promise<ChainResult> {
  const o = { maxTokens: opts.maxTokens ?? 400, temperature: opts.temperature ?? 0.6, json: !!opts.json, timeoutMs: opts.timeoutMs ?? 20_000 };
  const tried: string[] = [];
  let last: AiError | null = null;
  for (const entry of chain) {
    const [provider, ...rest] = entry.split(":");
    const model = rest.join(":");
    const key = provider === "anthropic" ? Deno.env.get("ANTHROPIC_API_KEY")
      : provider === "groq" ? Deno.env.get("GROQ_API_KEY")
      : provider === "lovable" ? Deno.env.get("LOVABLE_API_KEY") : undefined;
    if (!key || !model) continue;
    // A recently-dead entry (billing out, retired model, repeated timeouts) is skipped
    // for its cooldown so we don't pay a full timeout before falling through to backup.
    if (breakerOpen(entry)) { last = new AiError(`${entry} skipped (circuit open)`, 503); continue; }
    tried.push(entry);
    for (let attempt = 0; attempt < 2; attempt++) {
      const t0 = Date.now();
      try {
        const r = provider === "anthropic"
          ? await callAnthropic(key, model, messages, o)
          : await callOpenAiCompatible(ENDPOINT[provider as AiProvider], key, model, messages, { ...o, groq: provider === "groq" });
        recordCall({ agent: opts.agent, user: opts.user, model: entry, ok: !!r.text, ms: Date.now() - t0, tokensIn: r.tokensIn, tokensOut: r.tokensOut });
        const text = r.text;
        if (text) { breakerReset(entry); return { text, model: entry, tried }; }
        last = new AiError(`${entry} returned nothing`, 502);
        break;
      } catch (e) {
        last = e instanceof AiError ? e : new AiError(String(e), 502);
        breakerTrip(entry, last.status);
        recordCall({ agent: opts.agent, user: opts.user, model: entry, ok: false, ms: Date.now() - t0, status: last.status, tokensIn: null, tokensOut: null });
        console.warn(`[aiChain] ${entry} failed: ${last.message}`);
        // A short rate-limit pause is worth waiting out once; anything else moves to the next model.
        const wait = last.status === 429 ? Math.min(last.retryAfter || 0, opts.maxWaitS ?? 6) : 0;
        if (attempt === 0 && last.status === 429 && wait > 0) { await new Promise((r) => setTimeout(r, wait * 1000)); continue; }
        break;
      }
    }
  }
  if (last) await logError("ai", `All AI models failed: ${last.message}`, { tried });
  throw new AiError(last ? `All AI models failed (last: ${last.message})` : "No AI key configured", last?.status === 429 ? 429 : 503);
}

// Read a chain from an env var ("a,b,c"), falling back to the given default.
export function chainFromEnv(name: string, fallback: string[]): string[] {
  const list = (Deno.env.get(name) ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return withBackup(list.length ? list : fallback);
}

/**
 * A second provider behind every chain, so a Groq outage or policy change doesn't stop
 * every agent and MyGee. AI_BACKUP_CHAIN (e.g. "anthropic:claude-haiku-5-5") is appended to
 * every chain; with ANTHROPIC_API_KEY set and no AI_BACKUP_CHAIN, Claude Haiku is the backup.
 * Entries whose provider has no key are skipped by runChain, so this costs nothing unset.
 */
export const DEFAULT_BACKUP = "anthropic:claude-haiku-5-5";
/** On Groq each model has its own limits, so a smaller model behind every chain keeps agents
 *  answering when the main one is busy or withdrawn (review 2026-12, B4). AI_SAME_PROVIDER_BACKUP
 *  changes it; "none" turns it off. */
export const DEFAULT_GROQ_BACKUP = "groq:openai/gpt-oss-20b";
export function withBackup(chain: string[], env: { backup?: string | null; anthropicKey?: string | null; groqKey?: string | null; sameProvider?: string | null } = {
  backup: Deno.env.get("AI_BACKUP_CHAIN"), anthropicKey: Deno.env.get("ANTHROPIC_API_KEY"),
  groqKey: Deno.env.get("GROQ_API_KEY"), sameProvider: Deno.env.get("AI_SAME_PROVIDER_BACKUP"),
}): string[] {
  const backup = (env.backup ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const extra = backup.length ? backup : env.anthropicKey ? [DEFAULT_BACKUP] : [];
  const same = env.sameProvider === "none" ? null : (env.sameProvider || (env.groqKey ? DEFAULT_GROQ_BACKUP : null));
  if (same && chain.some((c) => c.startsWith("groq:"))) extra.unshift(same);
  const out = [...chain];
  for (const e of extra) if (!out.includes(e)) out.push(e);
  return out;
}
