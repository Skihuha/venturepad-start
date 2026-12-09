// ── Live check of every Groq model the agents use ────────────────────────────
// One tiny request per model with the real key. Reports whether it answers and
// what Groq says is left (its x-ratelimit-* headers), so "are the agents OK under
// Groq's limits?" has a real answer instead of a guess. Used by health?models=1.

/** Every agent's chain: the defaults in code, plus any override set as a secret. */
export const AGENT_CHAINS: Record<string, string[]> = {
  "Simulator: investor": ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-20b"],
  "Simulator: analyst": ["groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b"],
  "Simulator: debrief": ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-20b"],
  "Deck Doctor": ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-20b", "anthropic:claude-haiku-5-5"],
  "Investor Agent": ["groq:openai/gpt-oss-20b", "groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b"],
  "CRM writing help": ["groq:openai/gpt-oss-20b", "groq:openai/gpt-oss-120b", "groq:llama-3.3-70b-versatile"],
  "Vee": ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-20b", "groq:llama-3.3-70b-versatile"],
  "Data room Q&A": ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b"],
  "Data room checks": ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "anthropic:claude-haiku-5-5", "groq:openai/gpt-oss-20b"],
  "Founder DNA, Deal Room, feeds (aiChat)": ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b", "groq:llama-3.3-70b-versatile"],
};
const ENV_NAME: Record<string, string> = {
  "Simulator: investor": "SIM_INVESTOR_CHAIN", "Simulator: analyst": "SIM_ANALYST_CHAIN", "Simulator: debrief": "SIM_DEBRIEF_CHAIN",
  "Deck Doctor": "DECK_DOCTOR_CHAIN", "Investor Agent": "INVESTOR_AGENT_CHAIN", "CRM writing help": "CRM_AI_CHAIN",
  "Vee": "VEE_CHAIN", "Data room Q&A": "DATAROOM_QA_CHAIN", "Data room checks": "DATAROOM_INTEL_CHAIN",
};

export function effectiveChains(env: (k: string) => string | undefined): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [agent, chain] of Object.entries(AGENT_CHAINS)) {
    const name = ENV_NAME[agent]; // Deno.env.get("") throws, so only look up real names
    const override = ((name ? env(name) : undefined) ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    out[agent] = override.length ? override : chain;
  }
  return out;
}

export interface ModelStatus {
  model: string; ok: boolean; status: number; ms: number; note?: string;
  requests_left_today?: number | null; requests_per_day?: number | null;
  tokens_left_minute?: number | null; tokens_per_minute?: number | null;
}

const num = (h: Headers, k: string) => { const v = h.get(k); return v === null ? null : Number(v); };

export async function probeGroqModel(key: string, model: string): Promise<ModelStatus> {
  const t0 = Date.now();
  const body: Record<string, unknown> = { model, messages: [{ role: "user", content: "Reply with: ok" }], max_tokens: 40, temperature: 0 };
  if (model.startsWith("openai/gpt-oss")) body.reasoning_effort = "low";
  if (model.startsWith("qwen/")) body.reasoning_format = "hidden";
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST", signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const h = res.headers;
    const note = res.ok ? undefined : (await res.text()).slice(0, 160);
    return {
      model, ok: res.ok, status: res.status, ms: Date.now() - t0, note,
      requests_left_today: num(h, "x-ratelimit-remaining-requests"), requests_per_day: num(h, "x-ratelimit-limit-requests"),
      tokens_left_minute: num(h, "x-ratelimit-remaining-tokens"), tokens_per_minute: num(h, "x-ratelimit-limit-tokens"),
    };
  } catch (e) {
    return { model, ok: false, status: 0, ms: Date.now() - t0, note: String((e as Error)?.message ?? e).slice(0, 160) };
  }
}

/** Per agent: does at least one Groq model in its chain answer right now? */
export function agentVerdicts(chains: Record<string, string[]>, models: ModelStatus[]) {
  const byModel = new Map(models.map((m) => [m.model, m]));
  return Object.fromEntries(Object.entries(chains).map(([agent, chain]) => {
    const groq = chain.filter((e) => e.startsWith("groq:")).map((e) => e.slice(5));
    const working = groq.filter((m) => byModel.get(m)?.ok);
    const broken = groq.filter((m) => byModel.get(m) && !byModel.get(m)!.ok);
    return [agent, { ok: working.length > 0, first_working: working[0] ?? null, failing: broken }];
  }));
}
