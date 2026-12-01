// ── latency-ping ────────────────────────────────────────────────────────────
// Used by the admin Speed Test page (/admin/latency).
//   GET  /latency-ping            → { region, db_ms }  (public, no data returned)
//   GET  /latency-ping?ai=lovable → streams a ~20-word AI reply via the Lovable AI gateway
//   GET  /latency-ping?ai=groq    → same via Groq (the fast model the Render simulation uses)
// AI tests need a signed-in ADMIN, so nobody else can spend AI credits through it.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Expose-Headers": "X-Model",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const PROMPT = [
  { role: "system", content: "You are a VC in a pitch meeting. Be brief." },
  { role: "user", content: "In one sentence, what is the first thing you want to know about my startup?" },
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const supaUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supaUrl, serviceKey, { auth: { persistSession: false } });
  const ai = url.searchParams.get("ai");

  if (!ai) {
    // Function ↔ database round trip (tells us how far the function runs from the DB).
    const t0 = performance.now();
    await admin.from("profiles").select("id", { head: true, count: "exact" }).limit(1);
    const dbMs = Math.round(performance.now() - t0);
    return json({ ok: true, region: Deno.env.get("SB_REGION") ?? null, db_ms: dbMs, at: new Date().toISOString() });
  }

  // ── AI first-token test: admins only ──────────────────────────────────────
  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(supaUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Sign in as an admin" }, 401);
  const { data: adminRow } = await admin.from("user_roles").select("role")
    .eq("user_id", user.id).eq("role", "admin").maybeSingle();
  if (!adminRow) return json({ error: "Admins only" }, 403);

  let endpoint: string, key: string | undefined, model: string;
  if (ai === "groq") {
    endpoint = "https://api.groq.com/openai/v1/chat/completions";
    key = Deno.env.get("GROQ_API_KEY");
    model = url.searchParams.get("model") || "openai/gpt-oss-20b";
  } else {
    endpoint = "https://ai.gateway.lovable.dev/v1/chat/completions";
    key = Deno.env.get("LOVABLE_API_KEY");
    model = url.searchParams.get("model") || "google/gemini-2.5-flash";
  }
  if (!key) return json({ error: `${ai === "groq" ? "GROQ_API_KEY" : "LOVABLE_API_KEY"} is not set on this project` }, 503);

  const upstream = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages: PROMPT, stream: true, max_tokens: 60, temperature: 0.3 }),
  });
  if (!upstream.ok || !upstream.body) {
    return json({ error: `AI provider returned ${upstream.status}`, detail: (await upstream.text()).slice(0, 300) }, 502);
  }
  // Pass the SSE stream straight through; the page times the first content chunk.
  return new Response(upstream.body, {
    headers: { ...CORS, "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Model": model },
  });
});
