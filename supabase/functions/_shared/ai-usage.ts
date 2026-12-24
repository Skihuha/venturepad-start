// ── Usage and cost per agent ────────────────────────────────────────────────
// Every model call made through _shared/ai.ts is written to ai_calls: which agent
// (Edge Function) made it, the model, tokens the provider reported, time taken,
// whether it worked, and an estimated cost. Admin › Funnel reads it through the
// admin_agent_usage RPC, next to the charged uses (gee_usage, ai_usage,
// ai_free_usage), so pricing rests on real cost per report.
//
// Prices are not guessed: AI_PRICES is a JSON map of "provider:model" →
// [USD per million input tokens, USD per million output tokens], set by the owner
// from the provider's price page. Models without a price get cost null.

export interface CallUsage { tokensIn: number | null; tokensOut: number | null }

/** The Edge Function this code runs in, from its entry module path. */
export function agentFromModule(main: string | undefined): string {
  const m = (main ?? "").match(/functions\/([a-z0-9_-]+)\/index\.ts/i);
  return m ? m[1] : "unknown";
}

export function parsePrices(raw: string | undefined | null): Record<string, [number, number]> {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    const out: Record<string, [number, number]> = {};
    for (const [k, v] of Object.entries(obj ?? {})) {
      if (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && n >= 0 && n < 1000)) out[k] = [v[0], v[1]];
    }
    return out;
  } catch { return {}; }
}

/** Estimated cost in USD, or null when the model has no price or no token counts. */
export function costUsd(model: string, u: CallUsage, prices: Record<string, [number, number]>): number | null {
  const p = prices[model];
  if (!p || u.tokensIn === null || u.tokensOut === null) return null;
  return Math.round(((u.tokensIn * p[0] + u.tokensOut * p[1]) / 1_000_000) * 1e6) / 1e6;
}

/** Token counts from an OpenAI-compatible or Anthropic reply body. */
export function usageFrom(data: unknown): CallUsage {
  const u = (data as { usage?: Record<string, unknown> } | null)?.usage ?? {};
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
  return { tokensIn: n(u.prompt_tokens ?? u.input_tokens), tokensOut: n(u.completion_tokens ?? u.output_tokens) };
}

let userSource: () => string | null = () => null;
/** trace.ts says whose request is being handled, so a call that names no user is still counted for them. */
export function setUserSource(f: () => string | null): void { userSource = f; }

let namedAgent: string | null = null;
/** Each Edge Function names itself once at load (its folder name), for the usage log. */
export function setAiAgent(name: string): void { namedAgent = name.slice(0, 60); }
/** The agent named by setAiAgent (or from the module path). */
export function currentAgent(): string { return namedAgent || agentFromModule(mainModule()); }

function mainModule(): string | undefined {
  try { return Deno.mainModule; } catch { return undefined; }
}

/** Fire-and-forget write; never slows or breaks the request it measures. */
export function recordCall(row: { agent?: string; user?: string | null; model: string; ok: boolean; ms: number; status?: number } & CallUsage): void {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return;
  const user = row.user ?? userSource();
  const body = {
    agent: (row.agent || namedAgent || agentFromModule(mainModule())).slice(0, 60),
    user_id: user && /^[0-9a-f-]{36}$/i.test(user) ? user : null,
    model: row.model.slice(0, 120),
    ok: row.ok,
    http_status: row.status ?? null,
    tokens_in: row.tokensIn,
    tokens_out: row.tokensOut,
    ms: Math.max(0, Math.round(row.ms)),
    cost_usd: costUsd(row.model, row, parsePrices(Deno.env.get("AI_PRICES"))),
  };
  fetch(`${url}/rest/v1/ai_calls`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(body),
  }).then((r) => r.body?.cancel()).catch((e) => console.warn("[ai-usage]", String(e)));
}
