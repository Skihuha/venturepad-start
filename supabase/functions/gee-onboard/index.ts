// ── gee-onboard: Gee plays back a typed or spoken onboarding answer ───────────
// Signed-in users (verify_jwt = false; the user is checked here).
//   JSON {step: "goal"|"win", text, goal_label?} → {line, goal}
//     line: one plain sentence playing the answer back, checked by
//     _shared/onboard-core.ts (no invented numbers, links or promises); goal: the
//     closest goal key for a typed goal. Both null when the model is unavailable,
//     busy or its reply fails the checks: the web app then uses its template line.
//   JSON {step: "thesis", text, kind?} → {draft}: an investor's own description of
//     what they back, mapped onto the thesis form's options and checked by
//     _shared/thesis-draft.ts (known options only; keywords and cheque sizes only
//     when their words contain them). Null when unavailable. Nothing is saved here.
//   multipart {file} → {text}: a spoken answer on a phone, as text (not stored).
// Limits: 6 thesis drafts an hour, 15 a day; 12 play-backs and 10 recordings an hour, 30 of each a day, per founder.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { aiChain, chainFromEnv } from "../_shared/ai.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { logError } from "../_shared/error-log.ts";
import { MAX_INPUT, onboardMessages, parsePlayback, skipModel, type OnboardStep } from "../_shared/onboard-core.ts";
import { MAX_THESIS_INPUT, parseThesisDraft, thesisMessages } from "../_shared/thesis-draft.ts";
import { injectionSignals } from "../_shared/untrusted.ts";
import { speechToText } from "../_shared/stt.ts";
import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("gee-onboard");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const CHAIN = () => chainFromEnv("GEE_ONBOARD_CHAIN", ["groq:openai/gpt-oss-20b", "groq:qwen/qwen3.8-27b"]);
const NONE = { line: null, goal: null };

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in first", code: "auth_required" }, 401);
  const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });

  // ── Spoken answer → text
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    // "chat": hold to talk in Ask Gee and Gee chat on phones; its own, larger allowance
    const chat = form?.get("purpose") === "chat";
    const lim = chat ? { key: `gee-chat-voice:${user.id}`, hour: 20, day: 60, name: "gee-chat-voice" } : { key: `gee-onboard-voice:${user.id}`, hour: 10, day: 30, name: "gee-onboard-voice" };
    if (!(await allow(admin, { key: lim.key, limit: lim.hour, windowS: 3600 }, daily(lim.name, user.id, lim.day)))) {
      return json({ error: chat ? "That's a lot of talking for now. Type instead, or try again later." : "That's a lot of recordings for now. Type your answer instead." }, 429);
    }
    const file = form?.get("file");
    if (!(file instanceof File)) return json({ error: "No audio received" }, 400);
    const r = await speechToText(file, { maxBytes: 2 * 1024 * 1024, tooLong: "That recording is too long. Keep it under a minute." });
    if (!r.ok) return json({ error: r.error }, r.status);
    return json({ text: r.text.slice(0, MAX_INPUT) });
  }

  // ── Typed answer → play-back line
  const body = await req.json().catch(() => ({}));

  // ── Investor's own words → thesis draft
  if (body.step === "thesis") {
    const said = typeof body.text === "string" ? body.text.trim() : "";
    const kind = typeof body.kind === "string" ? body.kind.slice(0, 40) : null;
    if (said.length < 10 || said.length > MAX_THESIS_INPUT) return json({ error: "Tell Gee in a sentence or two (up to 600 characters)." }, 400);
    if (injectionSignals(said).length) return json({ draft: null });
    if (!(await allow(admin, { key: `gee-thesis:${user.id}`, limit: 6, windowS: 3600 }, daily("gee-thesis", user.id, 15)))) {
      return json({ error: "That's a lot of drafts for now. Fill in the thesis yourself, or try again in an hour." }, 429);
    }
    try {
      const r = await aiChain(CHAIN(), thesisMessages(said, kind),
        { maxTokens: 500, temperature: 0.1, json: true, timeoutMs: 12000, maxWaitS: 2, user: user.id });
      return json({ draft: parseThesisDraft(r.text, said) });
    } catch (e) {
      await logError("gee-onboard", `Thesis draft failed: ${(e as Error).message}`, {}, user.id);
      return json({ draft: null });
    }
  }
  const step: OnboardStep | null = body.step === "goal" || body.step === "win" ? body.step : null;
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const goalLabel = typeof body.goal_label === "string" ? body.goal_label.slice(0, 80) : null;
  if (!step || !text) return json({ error: "Send step and text" }, 400);
  if (skipModel(text)) return json(NONE);
  if (!(await allow(admin, { key: `gee-onboard:${user.id}`, limit: 12, windowS: 3600 }, daily("gee-onboard", user.id, 30)))) return json(NONE);

  try {
    const r = await aiChain(CHAIN(), onboardMessages(step, text, goalLabel),
      { maxTokens: 160, temperature: 0.4, json: true, timeoutMs: 6000, maxWaitS: 1, user: user.id });
    return json(parsePlayback(r.text, text, step) ?? NONE);
  } catch (e) {
    await logError("gee-onboard", `Play-back failed: ${(e as Error).message}`, { step }, user.id);
    return json(NONE);
  }
});
