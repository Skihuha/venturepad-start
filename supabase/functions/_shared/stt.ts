// ── Speech to text (Groq Whisper) ─────────────────────────────────────────────
// Used by the Pitch Simulator's talk mode (sim-room) and spoken onboarding
// answers on phones (gee-onboard). The audio goes to Groq and is not stored.
// Returns the text, or an error with the status and words to show the founder.

export type SttResult = { ok: true; text: string } | { ok: false; status: number; error: string };

export async function speechToText(file: File, opts: { maxBytes: number; tooLong: string; language?: string }): Promise<SttResult> {
  const key = Deno.env.get("GROQ_API_KEY");
  if (!key) return { ok: false, status: 503, error: "Voice input isn't configured" };
  if (file.size === 0) return { ok: false, status: 400, error: "No audio received" };
  if (file.size > opts.maxBytes) return { ok: false, status: 413, error: opts.tooLong };
  const out = new FormData();
  out.append("file", file, file.name || "answer.webm");
  out.append("model", Deno.env.get("SIM_STT_MODEL") || "whisper-large-v3-turbo");
  out.append("response_format", "json");
  if (opts.language) out.append("language", opts.language);
  const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: out, signal: AbortSignal.timeout(45_000) })
    .catch((e) => { console.error("[stt]", (e as Error).message); return null; });
  if (!res) return { ok: false, status: 504, error: "Couldn't transcribe that — try again or type your answer" };
  if (!res.ok) {
    console.error("[stt]", res.status, (await res.text()).slice(0, 200));
    return { ok: false, status: res.status === 429 ? 429 : 502, error: "Couldn't transcribe that — try again or type your answer" };
  }
  const data = await res.json();
  return { ok: true, text: String(data.text ?? "").trim() };
}
