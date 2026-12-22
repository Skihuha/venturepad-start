// ── investor-agent: a founder's best-fit investors, deep, not generic ────────
// Signed-in founders:
//   preview {criteria}            → counts (strong / good / worth a try), well-known names left
//                                   out, and warnings about the raise (free; no names).
//   find {criteria}               → the best strong/good fits we haven't given this founder before.
//                                   Each uses one "investor" allowance; "worth a
//                                   try" ones come free on top. Profiles stay unlocked for good.
//   Every list also carries: whether a plain AI chatbot would have named each investor
//   (chatbot check, cached 7 days), the fund's deal team and who to email first
//   (investor_team, filled by deal-radar and site reads), new funds (fund_news), and
//   pooled founder outcomes once 5+ founders contacted an investor.
//   enrich {run_id, investor_id}  → reads the investor's own site once: team, quotes on what they
//                                   invest in, public emails, apply page, cheque; and founders of
//                                   their portfolio companies. Only what is really on the page is
//                                   kept; cached 30 days and saved into the run (so emails have it).
//   draft {run_id, investor_id}   → first email, warm-intro ask to a founder they backed, LinkedIn note.
//   prep {run_id, investor_id}    → what this investor will ask you, your gaps, the angle to lead with.
//   practise {investor_id}        → the next Simulator meeting uses this investor's prep.
//   outcome {investor_id, status} → contacted / replied / meeting / passed / wrong data (moves the tracker).
//   notes {run_id}                → drafts, prep and outcomes for a list.
//   list / get {id}               → past lists.
// Scheduled (CRON_SECRET) or admin:
//   data_drive {limit}            → fills missing cheque, stages, apply page and public emails for
//                                   equity investors with an African record, from their own sites.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { logError } from "../_shared/error-log.ts";
import { isAdminSession } from "../_shared/admin-check.ts";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { withErrorCode } from "../_shared/respond.ts";
import { HttpError } from "../_shared/investor-search.ts";
import { find, preview } from "./search.ts";
import { enrich } from "./deep-dive.ts";
import { draft, notes, outcome, practise, prep } from "./outreach.ts";
import { getRun, list } from "./runs.ts";
import { dataDrive } from "./data-drive.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("investor-agent");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  const authHeader = req.headers.get("Authorization") ?? "";

  // The nightly data drive: the scheduler's secret, or an admin.
  if (body.action === "data_drive") {
    if (authenticateScheduledRequest(req) !== null) {
      const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
      const { data: { user } } = await userClient.auth.getUser();
      if (!user || !(await isAdminSession(admin, user.id, authHeader))) return json({ error: "Not allowed" }, 403);
    }
    try { return json(await dataDrive(admin, Number(body.limit) || 25)); }
    catch (e) { await logError("investor-agent", "data drive failed", String(e)); return json({ error: "Data drive failed" }, 500); }
  }

  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to find investors", code: "auth_required" }, 401);
  const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  try {
    switch (body.action) {
      case "preview": return json(await preview(admin, user.id, body));
      case "find": return json(await find(admin, user.id, body));
      case "enrich": return json(await enrich(admin, user.id, body));
      case "draft": return json(await draft(admin, user.id, body));
      case "prep": return json(await prep(admin, user.id, body));
      case "practise": return json(await practise(admin, user.id, body));
      case "outcome": return json(await outcome(admin, user.id, body));
      case "notes": return json(await notes(admin, user.id, String(body.run_id ?? "")));
      case "list": return json(await list(admin, user.id));
      case "get": return json(await getRun(admin, user.id, String(body.id ?? "")));
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.error("investor-agent", e);
    await logError("investor-agent", String((e as Error)?.message ?? e), { action: body.action }, user.id);
    return json({ error: "Something went wrong finding investors. You have not been charged." }, 500);
  }
});
