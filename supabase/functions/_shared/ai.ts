// ── Shared AI client for Edge Functions ─────────────────────────────────────
// Works on both backends:
//   • own Supabase project  → Groq (GROQ_API_KEY), the fast provider the Render
//                              simulation already uses
//   • Lovable Cloud          → Lovable AI gateway (LOVABLE_API_KEY)
// Choose explicitly with AI_PROVIDER=groq|lovable; otherwise the first key found wins.
// Both speak the OpenAI chat-completions format.

export type AiProvider = "groq" | "lovable";
export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }

const ENDPOINT: Record<AiProvider, string> = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  lovable: "https://ai.gateway.lovable.dev/v1/chat/completions",
};
const KEY_VAR: Record<AiProvider, string> = { groq: "GROQ_API_KEY", lovable: "LOVABLE_API_KEY" };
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
  constructor(message: string, public status: number) {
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
  const { provider, key } = picked;
  const model = opts.model || Deno.env.get("AI_MODEL") || DEFAULT_MODEL[provider];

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
