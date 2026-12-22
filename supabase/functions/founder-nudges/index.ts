// ── founder-nudges: daily follow-up reminders and lifecycle nudges ──────────
// Run by pg_cron (CRON_SECRET). Three emails, each at most once (nudge-core.ts):
//   followup  investors in the tracker whose follow-up date has come
//   day2      new founders who haven't finished Founder DNA yet
//   dormant   founders quiet for 14–60 days, with their next step
//   reply     "did they reply?" a week after marking investors as contacted (Investor Match)
// People who turned reminders off (email_prefs.nudges = false) get none. Every send
// goes through sendLogged (email_log); a failed send is not marked, so it retries.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { dueNudge, followUpDue, followUpEmail, nudgeEmail, replyCheckEmail } from "../_shared/nudge-core.ts";
import { nairobiDayOf } from "../_shared/tz.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("founder-nudges");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { "Content-Type": "application/json" } });

// Same order as the Home path checklist (frontend lib/founder-path.ts).
const PATH: { key: string; label: string; href: string }[] = [
  { key: "dna_done", label: "Know where you stand (Founder DNA)", href: "/agent0" },
  { key: "deck_done", label: "Fix your deck (Deck Doctor)", href: "/deck/review" },
  { key: "sim_done", label: "Practise the hard questions (Pitch Simulator)", href: "/simulation" },
  { key: "investors_done", label: "Find investors who fit (Investor Match)", href: "/investor-agent" },
  { key: "dataroom_done", label: "Share a data room (Founder Vault)", href: "/project" },
  { key: "outreach_done", label: "Track your outreach (investor tracker)", href: "/crm" },
];

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  const now = new Date();
  const today = nairobiDayOf(now);
  const off = new Set<string>(((await admin.from("email_prefs").select("user_id").eq("nudges", false)).data ?? []).map((r: any) => r.user_id));
  const emailOf = async (userId: string) => (await admin.auth.admin.getUserById(userId)).data?.user?.email ?? null;
  const first = (s: unknown) => String(s || "").split(" ")[0];
  let sent = 0, failed = 0;

  // ── Follow-ups ──
  const { data: fu, error: fuErr } = await admin.from("crm_investor_entries")
    .select("id, name, organization, next_follow_up, follow_up_reminded_on, founder:founder_profiles!inner(user_id, full_name)")
    .not("next_follow_up", "is", null).lte("next_follow_up", today).limit(5000);
  if (fuErr) console.error("founder-nudges followups", fuErr.message);
  const byUser = new Map<string, { name: string; rows: any[] }>();
  for (const r of (fu ?? []) as any[]) {
    const f = Array.isArray(r.founder) ? r.founder[0] : r.founder;
    if (!f?.user_id || off.has(f.user_id) || !followUpDue(r.next_follow_up, r.follow_up_reminded_on, today)) continue;
    const e = byUser.get(f.user_id) ?? { name: f.full_name, rows: [] as any[] };
    e.rows.push(r);
    byUser.set(f.user_id, e);
  }
  for (const [userId, { name, rows }] of byUser) {
    const email = await emailOf(userId);
    if (!email) continue;
    try {
      const r = await sendLogged(admin, {
        to: email, userId, template: "nudge_followup", category: "reminders", dedupeKey: `followup:${userId}:${today}`,
        email: followUpEmail(first(name), rows.slice(0, 10).map((r) => ({ name: r.name, organization: r.organization, due: r.next_follow_up }))),
      });
      if (r.status !== "sent") { if (r.status === "failed") failed++; continue; }
      await admin.from("crm_investor_entries").update({ follow_up_reminded_on: today }).in("id", rows.map((r) => r.id));
      await admin.from("nudge_log").insert({ user_id: userId, kind: "followup" });
      sent++;
    } catch (e) { failed++; console.error("founder-nudges followup", userId, (e as Error).message); }
  }

  // ── Did they reply? (Investor Match outcomes, a week after "contacted") ──
  const { data: rc, error: rcErr } = await admin.rpc("reply_check_candidates");
  if (rcErr) console.error("founder-nudges reply check", rcErr.message);
  const waiting = new Map<string, { name: string; rows: any[] }>();
  for (const r of (rc ?? []) as any[]) {
    if (off.has(r.user_id)) continue;
    const e = waiting.get(r.user_id) ?? { name: r.full_name, rows: [] as any[] };
    e.rows.push(r);
    waiting.set(r.user_id, e);
  }
  for (const [userId, { name, rows }] of waiting) {
    const email = await emailOf(userId);
    if (!email) continue;
    try {
      const r = await sendLogged(admin, {
        to: email, userId, template: "nudge_reply_check", category: "reminders", dedupeKey: `reply:${userId}:${today}`,
        email: replyCheckEmail(first(name), rows.slice(0, 10).map((x) => ({ name: x.investor_name, run_id: x.run_id }))),
      });
      if (r.status !== "sent") { if (r.status === "failed") failed++; continue; }
      await admin.from("investor_agent_notes").update({ reply_asked_on: today }).in("id", rows.map((x) => x.note_id));
      await admin.from("nudge_log").insert({ user_id: userId, kind: "reply" });
      sent++;
    } catch (e) { failed++; console.error("founder-nudges reply", userId, (e as Error).message); }
  }

  // ── Lifecycle (day 2, quiet for a while) ──
  const { data: cands, error } = await admin.rpc("nudge_candidates");
  if (error) {
    console.error("founder-nudges candidates", error.message);
    return json({ sent, failed, error: error.message }, 500);
  }
  for (const c of (cands ?? []) as any[]) {
    const kind = dueNudge({
      created_at: c.created_at, last_seen: c.last_seen, dna_done: c.dna_done,
      last_nudges: { day2: c.last_day2 ?? undefined, dormant: c.last_dormant ?? undefined },
    }, now);
    if (!kind) continue;
    const next = PATH.find((p) => !c[p.key]);
    if (!next && kind === "dormant") continue; // every step done: nothing to nudge about
    const email = await emailOf(c.user_id);
    if (!email) continue;
    try {
      const r = await sendLogged(admin, { to: email, userId: c.user_id, template: `nudge_${kind}`, category: "reminders", dedupeKey: `nudge:${kind}:${c.user_id}:${today}`, email: nudgeEmail(first(c.full_name), kind, next ?? PATH[0]) });
      if (r.status !== "sent") { if (r.status === "failed") failed++; continue; }
      await admin.from("nudge_log").insert({ user_id: c.user_id, kind });
      sent++;
    } catch (e) { failed++; console.error("founder-nudges", kind, c.user_id, (e as Error).message); }
  }
  return json({ sent, failed });
});
