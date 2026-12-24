// ── A programme's week, by email ─────────────────────────────────────────────
//   weekly (Monday)  founders: this week's steps, sessions, actions; the team: who needs a hand
//   daily            the day before a session: the link and one thing to bring; one reminder about
//                    a task MyGee prepared that has waited two days
//   friday           founders: what moved this week (only when something did)
// Every email goes through sendLogged (switches, one-click unsubscribe, never twice).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { addDays, daysBetween, niceDay } from "./cohort-core.ts";
import { programmeEmail, type Section } from "./digest-core.ts";
import { appLink } from "./email.ts";
import { founderInput, refreshFounder, refreshStaff } from "./gee-tasks.ts";
import { emailsOf, sendLogged } from "./mailer.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
export type Job = "daily" | "weekly" | "friday";
export const JOBS: Job[] = ["daily", "weekly", "friday"];
type Tally = Record<string, number>;
const bump = (t: Tally, k: string, n = 1) => { t[k] = (t[k] ?? 0) + n; };
const firstOf = (s: string | null | undefined) => (s ?? "").trim().split(/\s+/)[0] || "there";
const when = (iso: string, tz: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz });

export interface RunOpts { job: Job; cohortIds: string[]; maxEmails: number; deadline: number; /** Added to dedupe keys when a tester runs a job again. */ again?: string }

export async function runCohortJob(admin: SupabaseClient, o: RunOpts): Promise<Tally> {
  const t: Tally = {};
  for (const cid of o.cohortIds) {
    if (Date.now() > o.deadline) { bump(t, "cohorts_deferred"); continue; }
    try { await one(admin, cid, o, t); bump(t, "cohorts"); }
    catch (e) { bump(t, "cohorts_failed"); console.error("[cohort-jobs]", cid, (e as Error).message); }
  }
  return t;
}

async function one(admin: SupabaseClient, cid: string, o: RunOpts, t: Tally) {
  const { data: c, error } = await admin.from("cohorts").select("id, name, status, start_date, end_date, time_zone").eq("id", cid).single();
  if (error || !c) throw new Error(error?.message ?? "no cohort");
  if (c.status !== "live") return;
  const { data: members } = await admin.from("cohort_members").select("user_id, role, startup_id").eq("cohort_id", cid).is("left_at", null);
  const ids = (members ?? []).map((m) => m.user_id);
  if (!ids.length) return;
  const [mail, { data: people }] = await Promise.all([emailsOf(admin, ids), admin.from("profiles").select("id, full_name").in("id", ids)]);
  const name = new Map((people ?? []).map((p) => [p.id, p.full_name as string | null]));
  const send = async (uid: string, template: string, key: string, email: ReturnType<typeof programmeEmail>): Promise<boolean> => {
    const to = mail.get(uid);
    if (!to) return false;
    if ((t.emails_sent ?? 0) >= o.maxEmails || Date.now() > o.deadline) { bump(t, "emails_deferred"); return false; }
    const r = await sendLogged(admin, { to, userId: uid, template, category: "reminders", dedupeKey: `${key}${o.again ? `:${o.again}` : ""}`, email });
    bump(t, `emails_${r.status}`);
    return r.status === "sent";
  };
  const founders = (members ?? []).filter((m) => m.role === "founder"), staff = (members ?? []).filter((m) => m.role !== "founder");

  if (o.job === "daily") {
    const { data: sessions } = await admin.from("group_sessions").select("id, title, description, scheduled_at, meeting_link").eq("cohort_id", cid).eq("status", "scheduled")
      .gt("scheduled_at", new Date().toISOString()).lt("scheduled_at", new Date(Date.now() + 36 * 3600_000).toISOString());
    for (const s of sessions ?? []) {
      const { data: no } = await admin.from("group_session_attendees").select("user_id").eq("session_id", s.id).eq("reply", "not_going");
      const away = new Set((no ?? []).map((x) => x.user_id));
      for (const m of members ?? []) if (!away.has(m.user_id)) {
        await send(m.user_id, "cohort_session", `cohort-session:${s.id}:${s.scheduled_at}:${m.user_id}`, programmeEmail(firstOf(name.get(m.user_id)), {
          subject: `Coming up: ${s.title}`, intro: `${when(s.scheduled_at, c.time_zone)} (${c.time_zone.replace("_", " ")}), with ${c.name}.${s.description ? ` ${s.description}` : ""}`,
          sections: s.meeting_link ? [{ title: "Join", items: [{ text: s.meeting_link, href: s.meeting_link }] }] : [], link: m.role === "founder" ? "/programme#sessions" : `/portal/${cid}/sessions`, cta: "See the session",
        }));
      }
    }
    for (const f of founders) {
      if (Date.now() > o.deadline) break;
      await refreshFounder(admin, f.user_id).catch((e) => console.warn("[cohort-jobs] tasks", e.message));
      // one reminder ever per task, at most one email a day
      const { data: waiting } = await admin.from("gee_tasks").select("id, title, reason").eq("user_id", f.user_id).eq("audience", "founder").eq("status", "open").is("reminded_at", null)
        .lt("created_at", new Date(Date.now() - (o.again ? 0 : 2 * 86_400_000)).toISOString()).order("created_at").limit(1);
      const w = waiting?.[0];
      if (w && await send(f.user_id, "gee_task_waiting", `gee-task:${w.id}`, programmeEmail(firstOf(name.get(f.user_id)), { subject: `Waiting for your yes: ${w.title}`, intro: `${w.reason} Say yes or not now, and I won't remind you about this one again.`, sections: [], link: "/dashboard#mygee", cta: "Open it" }))) {
        await admin.from("gee_tasks").update({ reminded_at: new Date().toISOString() }).eq("id", w.id);
      }
    }
    return;
  }

  if (o.job === "weekly") {
    for (const f of founders) {
      if (Date.now() > o.deadline) { bump(t, "emails_deferred"); continue; }
      const i = await founderInput(admin, f.user_id, cid);
      const h = i.home; if (!h) continue;
      const tasks = (await refreshFounder(admin, f.user_id, i)).filter((x) => x.status === "open");
      const email = founderWeek(firstOf(name.get(f.user_id)), h, i.today, tasks);
      if (email) await send(f.user_id, "cohort_week", `cohort-week:${cid}:${i.today}:${f.user_id}`, email);
    }
    for (const s of staff) {
      if (Date.now() > o.deadline) { bump(t, "emails_deferred"); continue; }
      const { overview, tasks } = await refreshStaff(admin, s.user_id, cid);
      await send(s.user_id, "cohort_brief", `cohort-brief:${cid}:${overview.cohort.today}:${s.user_id}`, staffWeek(firstOf(name.get(s.user_id)), overview, tasks.filter((x) => x.status === "open")));
    }
    return;
  }

  for (const f of founders) { // friday
    if (Date.now() > o.deadline) { bump(t, "emails_deferred"); continue; }
    const i = await founderInput(admin, f.user_id, cid);
    if (!i.home) continue;
    const tasks = await refreshFounder(admin, f.user_id, i);
    const email = founderFriday(firstOf(name.get(f.user_id)), i.home, i.today, tasks);
    if (email) await send(f.user_id, "cohort_friday", `cohort-friday:${cid}:${i.today}:${f.user_id}`, email);
  }
}

// ── The words (pure, tested) ─────────────────────────────────────────────────
const sessionItems = (sessions: Row[], today: string, tz: string, base: string) => sessions
  .filter((s) => { const d = daysBetween(today, s.at); return d >= 0 && d <= 7 && Date.parse(s.at) > 0; }).slice(0, 5).map((s) => ({ text: `${s.title}: ${when(s.at, tz)}`, href: appLink(base) }));

export function founderWeek(first: string, h: Row, today: string, tasks: Row[]) {
  const c = h.cohort;
  const steps = h.milestones.filter((m: Row) => !m.done_at && m.due_on <= addDays(today, 7)).slice(0, 5).map((m: Row) => ({ text: `${m.title} (${m.due_on < today ? "was due" : "due"} ${niceDay(m.due_on)})` }));
  const actions = h.notes.filter((n: Row) => n.kind === "action" && !n.done_at).slice(0, 5).map((n: Row) => ({ text: `${n.body.slice(0, 160)}${n.due_on ? ` (by ${niceDay(n.due_on)})` : ""}` }));
  const sessions = sessionItems(h.sessions ?? [], today, c.time_zone, "/programme#sessions");
  if (!steps.length && !actions.length && !sessions.length && !tasks.length) return null;
  const sections: Section[] = [{ title: "This week's steps", items: steps }, { title: "Asked by your programme", items: actions }, { title: "Sessions", items: sessions },
    { title: "Ready for your yes", items: tasks.slice(0, 3).map((x) => ({ text: x.title, href: appLink("/dashboard#mygee") })) }];
  return programmeEmail(first, { subject: `Your week in ${c.name}`, intro: `Day ${Math.min(c.day, c.days)} of ${c.days}. Here is what I'd do this week.`, sections, link: "/programme", cta: "Open my programme" });
}

export function staffWeek(first: string, v: Row, tasks: Row[]) {
  const c = v.cohort, base = `/portal/${c.id}`;
  const seen = new Set<string>();
  const hand = v.attention.filter((a: Row) => !seen.has(a.startup_id) && seen.add(a.startup_id)).slice(0, 5).map((a: Row) => ({ text: `${a.startup}: ${a.reason}`, href: appLink(`${base}/startups/${a.startup_id}`) }));
  const g = v.group;
  return programmeEmail(first, { subject: `${c.name}: your Monday brief`, intro: `Day ${Math.min(c.day, c.days)} of ${c.days}. ${g.joined} of ${g.startups} startups have joined. ${hand.length ? `${hand.length === 5 ? "Start with these" : "Start here"}.` : "Nobody needs a nudge this week."}`,
    sections: [{ title: "May need a hand", items: hand }, { title: "Drafted for you", items: tasks.slice(0, 5).map((x) => ({ text: x.title, href: appLink(`${base}/today`) })) },
      { title: "Sessions", items: sessionItems(v.sessions, c.today, c.time_zone, `${base}/sessions`) }], link: `${base}/today`, cta: "Open Today" });
}

export function founderFriday(first: string, h: Row, today: string, tasks: Row[]) {
  const since = addDays(today, -7);
  const done = [...h.milestones.filter((m: Row) => m.done_at && m.done_at.slice(0, 10) > since).map((m: Row) => ({ text: m.title })),
    ...h.notes.filter((n: Row) => n.kind === "action" && n.done_at && n.done_at.slice(0, 10) > since).map((n: Row) => ({ text: n.body.slice(0, 160) })),
    ...tasks.filter((x) => x.status === "done" && x.result && x.done_at?.slice(0, 10) > since).map((x) => ({ text: x.result }))].slice(0, 8);
  if (!done.length) return null;
  const next = h.milestones.filter((m: Row) => !m.done_at).slice(0, 1).map((m: Row) => ({ text: `${m.title} (due ${niceDay(m.due_on)})` }));
  return programmeEmail(first, { subject: "What moved this week", intro: `${done.length === 1 ? "One thing" : `${done.length} things`} done this week. Here they are.`, sections: [{ title: "Done", items: done }, { title: "Next", items: next }], link: "/programme", cta: "Open my programme" });
}
