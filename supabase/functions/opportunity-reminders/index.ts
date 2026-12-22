// ── opportunity-reminders: daily deadline emails for saved funding calls ───
// Also covers applications the founder tracks in Gee (gee_applications), so there
// is one list of deadlines; a call both saved and tracked is reminded once.
// Run by pg_cron (CRON_SECRET). For every saved call that closes within 7
// days (or tomorrow), one email per founder lists the calls due, then the
// save is marked so each reminder goes once. Sends go through sendLogged
// (email_log, the Reminders switch); a failed send isn't marked, so it retries.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { type CallInfo, dueReminder, type Kind, reminderEmail } from "../_shared/reminder-core.ts";
import { nairobiDay } from "../_shared/tz.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("opportunity-reminders");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { "Content-Type": "application/json" } });

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  const today = nairobiDay();
  const horizon = nairobiDay(8);

  const { data: rows, error } = await admin.from("saved_opportunities")
    .select("id, user_id, reminded_7d_at, reminded_1d_at, opportunity:opportunities!inner(title, organization, deadline, status, application_url, apply_email, source_url)")
    .gte("opportunity.deadline", today).lte("opportunity.deadline", horizon)
    .in("opportunity.status", ["open", "upcoming"]).limit(5000);
  if (error) {
    console.error("opportunity-reminders", error.message);
    return json({ error: error.message }, 500);
  }

  // user → kind → saves (table says where to mark it sent)
  type Item = { id: string; call: CallInfo; table: "saved_opportunities" | "gee_applications" };
  const due = new Map<string, Map<Kind, Item[]>>();
  const seen = new Set<string>();
  const linkKey = (user: string, link: string | null, title: string) => `${user}|${(link ?? "").replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase() || title.toLowerCase()}`;
  for (const r of rows ?? []) {
    const o: any = Array.isArray((r as any).opportunity) ? (r as any).opportunity[0] : (r as any).opportunity;
    const kind = dueReminder({ save_id: r.id, deadline: o.deadline, status: o.status, reminded_7d_at: r.reminded_7d_at, reminded_1d_at: r.reminded_1d_at }, today);
    if (!kind) continue;
    const link = o.application_url || (o.apply_email ? `mailto:${o.apply_email}` : null) || (o.source_url && !/sme-supportcentre\.com/.test(o.source_url) ? o.source_url : null);
    seen.add(linkKey(r.user_id, link, o.title));
    const byKind = due.get(r.user_id) ?? new Map();
    byKind.set(kind, [...(byKind.get(kind) ?? []), { id: r.id, table: "saved_opportunities", call: { title: o.title, organization: o.organization, deadline: o.deadline, link } }]);
    due.set(r.user_id, byKind);
  }

  // applications tracked in Gee that are still open
  const { data: apps, error: appErr } = await admin.from("gee_applications")
    .select("id, user_id, name, organisation, url, deadline, reminded_7d_at, reminded_1d_at")
    .is("deleted_at", null).gte("deadline", today).lte("deadline", horizon)
    .not("status", "in", "(submitted,successful,unsuccessful,withdrawn,not_eligible)").limit(5000);
  if (appErr) console.error("opportunity-reminders gee", appErr.message);
  for (const a of apps ?? []) {
    const key = linkKey(a.user_id, a.url, a.name);
    if (seen.has(key)) continue;
    const kind = dueReminder({ save_id: a.id, deadline: a.deadline, status: "open", reminded_7d_at: a.reminded_7d_at, reminded_1d_at: a.reminded_1d_at }, today);
    if (!kind) continue;
    seen.add(key);
    const byKind = due.get(a.user_id) ?? new Map();
    byKind.set(kind, [...(byKind.get(kind) ?? []), { id: a.id, table: "gee_applications", call: { title: a.name, organization: a.organisation, deadline: a.deadline, link: a.url } }]);
    due.set(a.user_id, byKind);
  }

  let sent = 0, failed = 0;
  for (const [userId, byKind] of due) {
    const { data: u } = await admin.auth.admin.getUserById(userId);
    const email = u?.user?.email;
    if (!email) continue;
    const { data: prof } = await admin.from("founder_profiles").select("full_name").eq("user_id", userId).maybeSingle();
    const first = String(prof?.full_name || u.user?.user_metadata?.full_name || "").split(" ")[0];
    for (const [kind, items] of byKind) {
      try {
        const r = await sendLogged(admin, {
          to: email, userId, template: `deadline_${kind}`, category: "reminders", dedupeKey: `deadline_${kind}:${userId}:${today}`,
          email: reminderEmail(first, kind, items.map((i) => i.call)),
        });
        if (r.status === "failed") { failed++; continue; }
        if (r.status === "skipped" && r.reason !== "already sent") continue;
        const col = kind === "1d" ? "reminded_1d_at" : "reminded_7d_at";
        // The 1-day reminder also covers the 7-day one if that never went out.
        const patch = kind === "1d" ? { reminded_1d_at: new Date().toISOString(), reminded_7d_at: new Date().toISOString() } : { [col]: new Date().toISOString() };
        for (const table of ["saved_opportunities", "gee_applications"] as const) {
          const ids = items.filter((i) => i.table === table).map((i) => i.id);
          if (ids.length) await admin.from(table).update(patch).in("id", ids);
        }
        sent++;
      } catch (e) {
        failed++;
        console.error("opportunity-reminders send", (e as Error).message);
      }
    }
  }
  console.log("opportunity-reminders", JSON.stringify({ candidates: (rows?.length ?? 0) + (apps?.length ?? 0), sent, failed }));
  return json({ sent, failed });
});
