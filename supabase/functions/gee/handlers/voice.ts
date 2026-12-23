// ── gee handlers: voice ("Say it" in an answer box) ─────────────────────────
// The founder says their answer in their own words; the extension records it
// (offscreen page, Chrome asks for the microphone once for MyGee, not per site)
// and sends the audio here. We return the words. The audio goes to the speech
// model (_shared/stt.ts) and is not stored. No MyGee use; 60 a day. Turning the
// words into a form answer is generate-answer with `spoken` (1 use).
import { ApiError, type Ctx } from "../http.ts";
import { speechToText } from "../../_shared/stt.ts";
import { allow, daily } from "../../_shared/rate-limit.ts";

const MAX_BYTES = 3 * 1024 * 1024; // about three minutes of speech
const LANGS = new Set(["en", "fr", "pt", "sw", "ar"]);

export async function transcribe(ctx: Ctx) {
  const form = ctx.body as FormData;
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "invalid_upload", "No recording arrived. Try again.");
  if (!/^audio\//.test(file.type || "audio/webm")) throw new ApiError(415, "unsupported_type", "That isn't a recording.");
  if (!(await allow(ctx.admin, daily("gee_voice", ctx.uid, 60)))) throw new ApiError(429, "rate_limited", "That's a lot of speaking for one day. Type your answer, or try again tomorrow.");
  const lang = String(form.get("language") ?? "");
  const r = await speechToText(file, { maxBytes: MAX_BYTES, tooLong: "That recording is too long. Keep it under three minutes.", language: LANGS.has(lang) ? lang : undefined });
  if (!r.ok) throw new ApiError(r.status, r.status === 413 ? "too_large" : r.status === 429 ? "rate_limited" : "transcribe_failed", r.error);
  if (!r.text) throw new ApiError(422, "no_speech", "MyGee didn't hear any words. Check your microphone and try again.");
  return { text: r.text.slice(0, 3000) };
}
