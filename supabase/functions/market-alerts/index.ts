// ── market-alerts: once a day, one email per person listing new rounds that match ──
// Run by pg_cron (CRON_SECRET). data_alerts_due() returns each person's matching rounds
// published since their alerts last ran (at most 3 days back) and marks the alerts run.
// Sends go through sendLogged (email_log, the "Market alerts" switch), one per person per
// Nairobi day.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { alertsEmail, answerEmail, type AlertItem, type AnswerItem } from "../_shared/alerts-core.ts";
import { nairobiDay } from "../_shared/tz.ts";
import { logError } from "../_shared/error-log.ts";
import { allow } from "../_shared/rate-limit.ts";
import { withErrorCode } from "../_shared/respond.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { "Content-Type": "application/json" } });

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  if (!(await allow(admin, { key: "market-alerts:run", limit: 4, windowS: 3600 }))) return json({ error: "Too many runs this hour" }, 429);
  // {"only":"answers"} (hourly cron): send answered questions without running the alerts.
  const body = await req.json().catch(() => ({})) as { only?: string };
  const { data, error } = body.only === "answers" ? { data: [], error: null } : await admin.rpc("data_alerts_due");
  if (error) {
    await logError("market-alerts", error.message);
    return json({ error: error.message }, 500);
  }
  const today = nairobiDay();
  let sent = 0, skipped = 0, failed = 0;
  for (const row of (data ?? []) as { user_id: string; items: AlertItem[] }[]) {
    if (!row.items?.length) continue;
    try {
      const { data: u } = await admin.auth.admin.getUserById(row.user_id);
      const email = u?.user?.email;
      if (!email) { skipped++; continue; }
      const first = String(u.user?.user_metadata?.full_name || "").split(" ")[0];
      const r = await sendLogged(admin, {
        to: email, userId: row.user_id, template: "market_alerts", category: "alerts",
        dedupeKey: `market_alerts:${row.user_id}:${today}`, email: alertsEmail(first, row.items),
      });
      if (r.status === "sent") sent++; else if (r.status === "failed") failed++; else skipped++;
    } catch (e) {
      failed++;
      await logError("market-alerts", (e as Error).message);
    }
  }
  // Answers to questions people asked us (admins write them by hand).
  let answers = 0;
  const { data: due, error: e2 } = await admin.rpc("market_answers_due");
  if (e2) await logError("market-alerts", `answers: ${e2.message}`);
  for (const q of (due ?? []) as (AnswerItem & { user_id: string })[]) {
    try {
      const { data: u } = await admin.auth.admin.getUserById(q.user_id);
      const email = u?.user?.email;
      if (!email) continue;
      const first = String(u.user?.user_metadata?.full_name || "").split(" ")[0];
      const r = await sendLogged(admin, {
        to: email, userId: q.user_id, template: "market_answer", category: "essential",
        dedupeKey: `market_answer:${q.id}`, email: answerEmail(first, q),
      });
      if (r.status === "sent") answers++;
    } catch (e) {
      await logError("market-alerts", (e as Error).message);
    }
  }
  console.log("market-alerts", JSON.stringify({ people: (data ?? []).length, sent, skipped, failed, answers }));
  return json({ sent, skipped, failed, answers });
});
