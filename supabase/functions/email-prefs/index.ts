// ── email-prefs: unsubscribe without signing in ─────────────────────────────
// The token in each email (email_prefs.unsub_token) identifies the person.
//   POST ?t=<token>&c=<kind>      one-click unsubscribe (Gmail/Yahoo "Unsubscribe" button,
//                                  body "List-Unsubscribe=One-Click") or the app's /unsubscribe page
//   POST {t, c, on: true}          turn that kind back on (the page's "Undo")
//   POST {t, action: "get"}        current switches, for the /unsubscribe page
// c = reports | reminders | advisor | score | account | weekly | all
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { PREF_COLUMN } from "../_shared/mailer.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("email-prefs");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLS = Object.values(PREF_COLUMN);

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = new URL(req.url);
  let body: Record<string, unknown> = {};
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const declared = Number(req.headers.get("content-length") ?? NaN);
    if (Number.isFinite(declared) && declared > 16_384) return json({ error: "Request too large" }, 413);
    try { body = await req.json(); } catch { /* empty */ }
  }
  const t = String(body.t ?? url.searchParams.get("t") ?? "");
  const c = String(body.c ?? url.searchParams.get("c") ?? "");
  if (!UUID.test(t)) return json({ error: "This link isn't valid." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  const { data: row } = await admin.from("email_prefs").select("user_id").eq("unsub_token", t).maybeSingle();
  if (!row) return json({ error: "This link isn't valid any more." }, 404);

  if (body.action === "get") {
    const { data } = await admin.from("email_prefs").select(COLS.join(",")).eq("unsub_token", t).single();
    return json({ prefs: data });
  }
  const on = body.on === true;
  let patch: Record<string, unknown>;
  if (c === "all") patch = Object.fromEntries(COLS.map((k) => [k, false]));
  else if (c in PREF_COLUMN) patch = { [PREF_COLUMN[c as keyof typeof PREF_COLUMN]]: on };
  else return json({ error: "Unknown kind of email." }, 400);
  if (patch.weekly_market === true) patch.weekly_market_at = new Date().toISOString();
  patch.updated_at = new Date().toISOString();
  const { error } = await admin.from("email_prefs").update(patch).eq("unsub_token", t);
  if (error) return json({ error: "Couldn't save that. Please try again." }, 500);
  return json({ ok: true, kind: c, on });
});
