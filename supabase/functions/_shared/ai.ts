// ── Shared AI client for Edge Functions ─────────────────────────────────────
// Works on both backends:
//   • own Supabase project  → Groq (GROQ_API_KEY), the fast provider the Render
//                              simulation already uses
//   • Lovable Cloud          → Lovable AI gateway (LOVABLE_API_KEY)
// Choose explicitly with AI_PROVIDER=groq|lovable; otherwise the first key found wins.
// Both speak the OpenAI chat-completions format.

import { aiBudgetOk } from "./rate-limit.ts";
import { logError } from "./error-log.ts";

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
  opts: { stream?: boolean; model?: string; maxTokens?: number; temperature?: number; provider?: string | null; timeoutMs?: number } = {},
): Promise<{ text?: string; response?: Response; provider: AiProvider; model: string }> {
  const picked = pickProvider(opts.provider);
  if (!picked) throw new AiError("No AI key configured (set GROQ_API_KEY)", 503);
  if (!(await aiBudgetOk())) throw new AiError("The app's AI allowance for today is used up", 429);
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
    throw new AiError("The AI provider took too long to answer", 504);
  }
  if (!res.ok) {
    clearTimeout(timer);
    const detail = (await res.text()).slice(0, 300);
    console.error(`[ai] ${provider} ${res.status}: ${detail}`);
    if (res.status === 429) throw new AiError("The AI is busy right now — try again in a minute", 429);
    if (res.status === 402) throw new AiError("AI credits are used up", 503);
    throw new AiError(`AI provider error (${res.status})`, 502);
  }
  if (opts.stream) {
    // Caller consumes the stream; the timer only guarded the connection.
    clearTimeout(timer);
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

async function callOpenAiCompatible(endpoint: string, key: string, model: string, messages: Array<{ role: string; content: unknown }>,
  o: { maxTokens: number; temperature: number; json: boolean; timeoutMs: number; groq: boolean }): Promise<string> {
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
    return String(data?.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw new AiError(`${model} timed out`, 504);
  } finally { clearTimeout(timer); }
}

async function callAnthropic(key: string, model: string, messages: ChatMessage[],
  o: { maxTokens: number; temperature: number; json: boolean; timeoutMs: number }): Promise<string> {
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
    return (data?.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("").trim();
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw new AiError(`${model} timed out`, 504);
  } finally { clearTimeout(timer); }
}

/**
 * Reads the text in one image (a scanned page) with a vision model. Same chain rules
 * and daily AI allowance as aiChain; providers without image input are skipped.
 */
export async function aiVisionText(chain: string[], prompt: string, imageDataUrl: string,
  opts: { maxTokens?: number; timeoutMs?: number } = {}): Promise<{ text: string; model: string }> {
  if (!(await aiBudgetOk())) throw new AiError("The app's AI allowance for today is used up", 429);
  let last: AiError | null = null;
  for (const entry of chain) {
    const [provider, ...rest] = entry.split(":");
    const model = rest.join(":");
    if (provider !== "groq" && provider !== "lovable") continue;
    const key = Deno.env.get(KEY_VAR[provider as AiProvider]);
    if (!key || !model) continue;
    try {
      const text = await callOpenAiCompatible(ENDPOINT[provider as AiProvider], key, model,
        [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: imageDataUrl } }] }],
        { maxTokens: opts.maxTokens ?? 2000, temperature: 0, json: false, timeoutMs: opts.timeoutMs ?? 60_000, groq: provider === "groq" });
      return { text, model: entry };
    } catch (e) {
      last = e instanceof AiError ? e : new AiError(String(e), 502);
      console.warn(`[ai] vision ${entry}: ${last.message.slice(0, 200)}`);
    }
  }
  throw last ?? new AiError("No vision model configured", 503);
}

export async function aiChain(chain: string[], messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number; json?: boolean; timeoutMs?: number; maxWaitS?: number } = {}): Promise<ChainResult> {
  if (!(await aiBudgetOk())) throw new AiError("The app's AI allowance for today is used up", 429);
  return runChain(chain, messages, opts);
}

async function runChain(chain: string[], messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number; json?: boolean; timeoutMs?: number; maxWaitS?: number }): Promise<ChainResult> {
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
    tried.push(entry);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = provider === "anthropic"
          ? await callAnthropic(key, model, messages, o)
          : await callOpenAiCompatible(ENDPOINT[provider as AiProvider], key, model, messages, { ...o, groq: provider === "groq" });
        if (text) return { text, model: entry, tried };
        last = new AiError(`${entry} returned nothing`, 502);
        break;
      } catch (e) {
        last = e instanceof AiError ? e : new AiError(String(e), 502);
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
  return list.length ? list : fallback;
}
