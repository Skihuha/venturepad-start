// ── latency-ping ────────────────────────────────────────────────────────────
// Used by the admin Speed Test page (/admin/latency).
//   GET  /latency-ping            → { region, db_ms }  (public, no data returned)
//   GET  /latency-ping?ai=lovable → streams a ~20-word AI reply via the Lovable AI gateway
//   GET  /latency-ping?ai=groq    → same via Groq (the fast model the Render simulation uses)
// AI tests need a signed-in ADMIN, so nobody else can spend AI credits through it.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { aiChat, AiError } from "../_shared/ai.ts";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { isAdminSession } from "../_shared/admin-check.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("latency-ping");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Expose-Headers": "X-Model",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const PROMPT = [
  { role: "system", content: "You are a VC in a pitch meeting. Be brief." },
  { role: "user", content: "In one sentence, what is the first thing you want to know about my startup?" },
];

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const supaUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = getServiceKey();
  const admin = createClient(supaUrl, serviceKey, { auth: { persistSession: false } });
  const ai = url.searchParams.get("ai");

  if (!ai) {
    // Function ↔ database round trip (tells us how far the function runs from the DB).
    const t0 = performance.now();
    await admin.from("profiles").select("id", { head: true, count: "exact" }).limit(1);
    const dbMs = Math.round(performance.now() - t0);
    return json({ ok: true, region: Deno.env.get("SB_REGION") ?? null, db_ms: dbMs, at: new Date().toISOString() });
  }

  // ── AI first-token test: admins, or internal ops with the cron secret ─────
  if (authenticateScheduledRequest(req) !== null) {
    const auth = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supaUrl, getAnonKey(), { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Sign in as an admin" }, 401);
    if (!(await isAdminSession(admin, user.id, auth))) return json({ error: "Admins only" }, 403);
  }

  try {
    const r = await aiChat(PROMPT as never, {
      stream: true, provider: ai, maxTokens: 60, temperature: 0.3,
      model: url.searchParams.get("model") || (ai === "groq" ? "openai/gpt-oss-20b" : undefined),
    });
    // Pass the SSE stream straight through; the page times the first content chunk.
    return new Response(r.response!.body, {
      headers: { ...CORS, "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Model": r.model },
    });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof AiError ? e.status : 502);
  }
});
