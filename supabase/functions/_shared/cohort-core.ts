// ── Programmes: the plain rules behind MyGee's work in a cohort ──────────────
// Which tasks MyGee offers a founder or a programme's team, in which order, with
// which words. Pure functions over rows already loaded, so every rule is tested
// (cohort-core_test.ts). No model decides anything here: rules pick, people say yes,
// the server does it (gee_task_decide in 20261231620000_gee_tasks.sql). A model is
// only used when someone presses "Reword" (rewordMessages / rewordIsSafe).
import type { ChatMessage } from "./ai.ts";
import { fence, UNTRUSTED_GUARD } from "./untrusted.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export interface TaskDraft {
  kind: string; title: string; reason: string; draft?: string | null; action: Row; yes_label: string; due_on?: string | null;
  dedupe_key: string; cohort_id?: string | null; startup_id?: string | null; audience: "founder" | "staff"; source?: "rule" | "chat";
}

const DAY = 86_400_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / DAY);
export const niceDay = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
/** "a, b and c" */
export const listOf = (xs: string[]) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const first = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] || "";

/** "2027-01-20T10:00" as local time in a zone, for a session date. */
export function nextWeekday(today: string, weekday: number, time: string): string {
  let d = addDays(today, 5);
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== weekday) d = addDays(d, 1);
  return `${d}T${time}`;
}

// ── A founder's tasks ────────────────────────────────────────────────────────
export interface TrackerRow { id: string; name: string; organization?: string | null; stage_id?: string | null; email?: string | null; last_contact?: string | null; next_follow_up?: string | null; updated_at?: string | null }
export interface FounderInput {
  uid: string; name: string | null; startup: string | null; today: string;
  /** cohort_home() for a live cohort, or null. */
  home: Row | null;
  /** Tracker rows still in play. */
  tracker: TrackerRow[];
  /** The newest finished deck review. */
  deck: { id: string; health: number | null; created_at: string; changes: string[] } | null;
}

const MILESTONE: Record<string, { yes: string; link: (m: Row) => string }> = {
  dna: { yes: "Start Founder DNA", link: () => "/agent0" },
  deck: { yes: "Open Deck Doctor", link: () => "/deck/review" },
  checkpoint: { yes: "Start the pitch", link: (m) => `/simulation?checkpoint=${m.checkpoint_id}` },
  tracker_listed: { yes: "Find investors", link: () => "/investor-agent" },
  tracker_contacted: { yes: "Open my tracker", link: () => "/crm" },
  tracker_met: { yes: "Open my tracker", link: () => "/crm" },
  numbers: { yes: "Add the numbers", link: () => "/programme#numbers" },
};

/** A short follow-up a founder can send as it is. Uses only what the tracker holds. */
export function followUpDraft(i: FounderInput, r: TrackerRow): string {
  const who = first(r.name) || "there";
  const met = ["first-call", "due-diligence", "term-sheet"].includes(r.stage_id ?? "");
  return [
    `Hi ${who},`, "",
    met ? `Thank you again for your time. I wanted to follow up on our conversation about ${i.startup || "our company"}.`
        : `I'm following up on my note about ${i.startup || "our company"}.`,
    met ? "Is there anything you'd like to see from us before the next step?" : "Would you have 20 minutes in the next two weeks for a short call?", "",
    "Best,", first(i.name) || i.name || "",
  ].join("\n").trim();
}

export function founderTasks(i: FounderInput): TaskDraft[] {
  const out: TaskDraft[] = [];
  const h = i.home;
  const base = { audience: "founder" as const, cohort_id: h?.cohort?.id ?? null, startup_id: h?.id ?? null };
  const me = (h?.founders ?? []).find((f: Row) => f.me);
  const decks: Row[] = me?.progress?.decks ?? [];

  // 1. An action someone in the programme is waiting for.
  for (const n of (h?.notes ?? []).filter((n: Row) => n.kind === "action" && !n.done_at && n.due_on && n.due_on <= addDays(i.today, 1)).slice(0, 1)) {
    const late = daysBetween(n.due_on, i.today);
    out.push({ ...base, kind: "action", title: cut(n.body, 120), reason: `${n.author} asked for this${late > 0 ? `, and it was due ${niceDay(n.due_on)}` : late === 0 ? ", due today" : ", due tomorrow"}. Tick it when it's done so they know.`,
      yes_label: "Open it", action: { type: "open", link: "/programme#notes", watch: { what: "note", id: n.id } }, due_on: n.due_on, dedupe_key: `action:${n.id}:${i.uid}` });
  }

  // 2. The next milestone that has a tool behind it: late, or due within a week.
  const next = (h?.milestones ?? []).filter((m: Row) => !m.done_at && MILESTONE[m.kind] && m.due_on <= addDays(i.today, 7) && (m.kind !== "checkpoint" || (m.opens_on && m.opens_on <= i.today)))[0];
  if (next) {
    const late = daysBetween(next.due_on, i.today);
    const when = late > 0 ? `It was due ${niceDay(next.due_on)}.` : late === 0 ? "It's due today." : `It's due ${niceDay(next.due_on)}.`;
    const last = decks[decks.length - 1];
    const now = me?.tracker?.now ?? {};
    const have: Record<string, number> = { tracker_listed: now.listed, tracker_contacted: now.contacted, tracker_met: now.met };
    const why = next.kind === "deck" && last
      ? `Your last review was ${last.score}${last.missing?.length ? `, and ${listOf(last.missing.slice(0, 3).map((x: string) => x.toLowerCase()))} ${last.missing.length > 1 ? "were" : "was"} missing` : ""}. Fix that first, then upload the new version and I'll compare the two.`
      : next.kind in have ? `You have ${have[next.kind] ?? 0} of ${next.target}.` : next.detail ?? "";
    out.push({ ...base, kind: "milestone", title: next.title, reason: `${when} ${why}`.trim(), yes_label: MILESTONE[next.kind].yes,
      action: { type: "open", link: MILESTONE[next.kind].link(next), watch: { what: "milestone", id: next.id } }, due_on: next.due_on, dedupe_key: `milestone:${next.id}:${i.uid}` });
  }

  // 3. A follow-up that is due: written, ready to send, logged on a yes.
  const due = i.tracker.filter((r) => r.next_follow_up && r.next_follow_up <= i.today && !["lead", "closed"].includes(r.stage_id ?? "lead")).sort((a, b) => a.next_follow_up!.localeCompare(b.next_follow_up!))[0];
  if (due) {
    const late = daysBetween(due.next_follow_up!, i.today);
    out.push({ ...base, kind: "follow_up", title: `Follow up with ${due.name}${due.organization ? ` (${due.organization})` : ""}`, reason: `Your tracker says ${late > 0 ? `${niceDay(due.next_follow_up!)}, ${late} day${late === 1 ? "" : "s"} ago` : "today"}. I wrote a short one: change what you like, send it from your own email, then tell me and I'll log it.`,
      draft: followUpDraft(i, due), yes_label: "I sent it, log it", action: { type: "follow_up_sent", entry_id: due.id, on: addDays(i.today, 7), ...(due.email ? { to: due.email } : {}), subject: `Following up: ${i.startup || "our conversation"}` },
      dedupe_key: `follow_up:${due.id}:${due.next_follow_up}` });
  } else {
    // 4. Contacted, and no date to come back to it.
    const loose = i.tracker.find((r) => !r.next_follow_up && ["outreach", "first-call", "due-diligence"].includes(r.stage_id ?? ""));
    if (loose) {
      const on = addDays(i.today, 4);
      out.push({ ...base, kind: "follow_up_date", title: `Set a follow-up date for ${loose.name}`, reason: `You've contacted ${loose.organization || loose.name} and there's no date to come back to it. That's how investors slip away.`,
        yes_label: `Set it for ${niceDay(on)}`, action: { type: "follow_up_on", entry_id: loose.id, on }, dedupe_key: `follow_date:${loose.id}:${loose.stage_id}` });
    }
  }

  // 5. A fresh review the programme's people could help with.
  if (h && i.deck && daysBetween(i.deck.created_at, i.today) <= 10 && !(h.reports ?? []).some((r: Row) => r.kind === "deck") && (h.staff ?? []).length) {
    const helper = h.mentors?.[0]?.name || h.cohort?.hub || "your programme";
    out.push({ ...base, kind: "share_report", title: `Ask ${helper} to look at your deck review`, reason: "They can't open it unless you share it. Sharing shows the review's score, missing slides and top changes, and you can take it back any time.",
      draft: "What would you change first?", yes_label: "Share this review", action: { type: "share_report", kind: "deck", report_id: i.deck.id }, dedupe_key: `share:deck:${i.deck.id}` });
  }

  // 6. Stuck for over a week: say so to the programme, in the founder's words.
  const stuck = (h?.milestones ?? []).filter((m: Row) => !m.done_at && daysBetween(m.due_on, i.today) > 7)[0];
  if (h && stuck && !(h.notes ?? []).some((n: Row) => n.kind === "help" && !n.done_at)) {
    out.push({ ...base, kind: "ask_programme", title: `Tell ${h.cohort?.hub || "your programme"} what's in the way`, reason: `"${stuck.title}" is ${daysBetween(stuck.due_on, i.today)} days late. A two-line message now is better than going quiet.`,
      draft: `I'm behind on "${stuck.title}". What's in the way: `, yes_label: "Send it", action: { type: "ask_programme", startup_id: h.id }, dedupe_key: `ask:${stuck.id}:${i.uid}` });
  }

  // 7. The weakest subject of the last checkpoint pitch, if there was no practice since.
  const pitch = me?.progress?.pitches?.slice(-1)[0];
  if (pitch?.weak?.length && daysBetween(pitch.at, i.today) >= 5) {
    out.push({ ...base, kind: "practise", title: `Practise ${String(pitch.weak[0]).toLowerCase()}`, reason: `It was your lowest subject in the last programme pitch (${pitch.score} out of 100). One practice before the next one.`,
      yes_label: "Start a practice", action: { type: "open", link: "/simulation", watch: { what: "pitch" } }, dedupe_key: `practise:${pitch.id}` });
  }

  // 8. Outside a programme too: a review two weeks old with no new version.
  if (!next && i.deck && daysBetween(i.deck.created_at, i.today) >= 14 && (i.deck.health ?? 100) < 75 && i.deck.changes.length) {
    out.push({ ...base, kind: "deck_again", title: "Upload the next version of your deck", reason: `The last review was ${niceDay(i.deck.created_at.slice(0, 10))} (${i.deck.health}). First on the list: ${cut(i.deck.changes[0], 200)}`,
      yes_label: "Open Deck Doctor", action: { type: "open", link: "/deck/review", watch: { what: "deck", score: i.deck.health } }, dedupe_key: `deck_again:${i.deck.id}` });
  }
  return out;
}

// ── The programme team's tasks ───────────────────────────────────────────────
/** What to write to a startup on the attention list. States the visible fact, asks one question. */
export function staffMessage(rule: string, a: { startup: string; founder: string; reason: string; me: string }): string {
  const hi = `Hi ${first(a.founder) || "there"},`;
  const body: Record<string, string> = {
    help: "Thank you for telling me. I'd like to help with this. When could you talk for 20 minutes this week?",
    baseline: "Your starting line isn't finished yet. It takes under an hour and everything later is measured against it. Is something in the way?",
    late: "I noticed the plan has slipped a little. Which step is the hardest right now, and what would help?",
    quiet: "I haven't seen anything new from you for a while. How are things going, and is there something I can help with?",
    stuck: `Your last deck versions miss the same slide. Would it help to work on it together for 20 minutes?`,
  };
  return `${hi}\n\n${body[rule] ?? body.late}\n\n${first(a.me)}`.trim();
}

export function staffTasks(o: { uid: string; me: string | null; overview: Row; today: string }): TaskDraft[] {
  const { overview: v } = o;
  const c = v.cohort;
  const base = { audience: "staff" as const, cohort_id: c.id };
  const out: TaskDraft[] = [];
  const seen = new Set<string>();
  for (const a of v.attention ?? []) {
    if (seen.has(a.startup_id)) continue; // one message per startup, for its first reason
    seen.add(a.startup_id);
    const s = (v.startups ?? []).find((x: Row) => x.id === a.startup_id);
    if (!s?.joined) continue;
    out.push({ ...base, startup_id: a.startup_id, kind: `message_${a.rule}`, title: a.rule === "help" ? `Answer ${a.startup}` : `Check in with ${a.startup}`, reason: `${a.reason}.`.replace(/([.?!]"?)\.$/, "$1"),
      draft: staffMessage(a.rule, { startup: a.startup, founder: s.founders?.[0] ?? "", reason: a.reason, me: o.me ?? "" }), yes_label: "Send it", action: { type: "message" }, dedupe_key: `msg:${o.uid}:${a.startup_id}:${a.rule}:${a.since ?? ""}` });
  }
  if (v.role === "admin") {
    const slide = v.teach?.[0], subject = v.teach_pitch?.[0];
    const best = slide && (!subject || slide.n >= subject.n) ? { what: String(slide.slide), n: slide.n, of: v.group.deck_n, line: "miss it in their latest deck" }
      : subject ? { what: String(subject.subject), n: subject.n, of: v.group.pitch_n, line: "scored low on it in the programme pitch" } : null;
    if (best && best.n >= 3) {
      const local = nextWeekday(o.today, 3, "10:00");
      if (local.slice(0, 10) <= c.end_date) out.push({ ...base, kind: "session", title: `Run a session on ${best.what.toLowerCase()}`, reason: `${best.n === best.of ? `All ${best.of}` : `${best.n} of the ${best.of}`} startups that share their progress ${best.line}.`,
        draft: `We'll work on ${best.what.toLowerCase()} together. Bring your current version and one question.`, yes_label: "Add this session", action: { type: "session", title: `Workshop: ${best.what.toLowerCase()}`, local }, dedupe_key: `session:${c.id}:${best.what.toLowerCase()}` });
    }
  }
  return out;
}

// ── Reword ───────────────────────────────────────────────────────────────────
export function rewordMessages(text: string, wish: string, to: string): ChatMessage[] {
  return [
    { role: "system", content: ["You are MyGee, a co-founder helping someone write a short message on VenturePrep, for founders in Africa.",
      `Rewrite the message below. It goes to: ${to}. Keep its meaning and its one question. Plain, warm, direct words. Under 120 words.`,
      "Never add a number, date, name, link, result or promise that isn't in the message. No subject line, no notes, no quotation marks. Reply with the message only.", UNTRUSTED_GUARD].join("\n") },
    { role: "user", content: `${fence("message", text.slice(0, 3000))}${wish ? `\nWhat they want changed: ${fence("wish", wish.slice(0, 200))}` : ""}` },
  ];
}
const nums = (s: string) => new Set((s.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[.,]+$/, "")));
/** Kept only when it adds no figure and no link, and is still a message. */
export function rewordIsSafe(before: string, after: string, wish = ""): boolean {
  const t = after.trim();
  if (t.length < 15 || t.length > 1500) return false;
  if (/https?:\/\/|www\./i.test(t) && !/https?:\/\/|www\./i.test(before)) return false;
  const known = nums(`${before} ${wish}`);
  return [...nums(t)].every((n) => known.has(n));
}

// ── What MyGee may offer from the chat ───────────────────────────────────────
export const CHAT_ACTIONS = `When the founder wants something done that is on this list, or clearly agrees to it, end your reply with ONE line that starts with ACTION: and holds JSON.
They will see a card with your proposal and must press yes before anything happens, so write "I've prepared it below, say yes and I'll do it", never that it is done. Allowed:
ACTION: {"type":"follow_up_on","investor":"<name exactly as in TRACKER>","date":"YYYY-MM-DD"}  (set a follow-up date in their tracker)
ACTION: {"type":"follow_up_draft","investor":"<name exactly as in TRACKER>"}  (write a follow-up for them to send)
ACTION: {"type":"ask_programme","text":"<their message, in their words>"}  (send a message to their programme; only when PROGRAMME is given)
ACTION: {"type":"practise"}  (start a pitch practice)
ACTION: {"type":"review_deck"}  (upload a new deck version)
No ACTION line for anything else, for questions, or when you're unsure. Never more than one.`;

/** Splits the ACTION line from a reply. Anything malformed is dropped, never shown. */
export function takeAction(reply: string): { text: string; action: Row | null } {
  const lines = reply.split("\n");
  let action: Row | null = null;
  const kept = lines.filter((l) => {
    const m = l.match(/^\W*ACTION:\s*(.*)$/i);
    if (!m) return true;
    if (!action) try { const j = JSON.parse(m[1].replace(/^`+|`+$/g, "").trim()); if (j && typeof j === "object" && !Array.isArray(j)) action = j; } catch { /* dropped */ }
    return false;
  });
  return { text: kept.join("\n").trim(), action };
}

/** Turns the model's proposal into a task, or null: the investor must be in their tracker, the
 *  date in the next year, the programme theirs. Ids never come from the model. */
export function chatTask(a: Row | null, i: FounderInput, key: string): TaskDraft | null {
  if (!a) return null;
  const base = { audience: "founder" as const, source: "chat" as const, cohort_id: null, startup_id: null, dedupe_key: `chat:${key}` };
  const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();
  const find = () => { const n = norm(a.investor); return n.length < 2 ? null : i.tracker.find((r) => norm(r.name) === n || norm(r.organization) === n) ?? null; };
  const asked = "You asked for this in our chat.";
  if (a.type === "follow_up_on") {
    const r = find(); const d = String(a.date ?? "");
    if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || d < i.today || d > addDays(i.today, 365)) return null;
    return { ...base, kind: "follow_up_date", title: `Follow up with ${r.name} on ${niceDay(d)}`, reason: asked, yes_label: "Set the date", action: { type: "follow_up_on", entry_id: r.id, on: d } };
  }
  if (a.type === "follow_up_draft") {
    const r = find(); if (!r) return null;
    return { ...base, kind: "follow_up", title: `Follow up with ${r.name}`, reason: `${asked} Send it from your own email, then tell me and I'll log it.`, draft: followUpDraft(i, r), yes_label: "I sent it, log it",
      action: { type: "follow_up_sent", entry_id: r.id, on: addDays(i.today, 7), ...(r.email ? { to: r.email } : {}), subject: `Following up: ${i.startup || "our conversation"}` } };
  }
  if (a.type === "ask_programme" && i.home?.id && norm(a.text).length > 3) {
    return { ...base, cohort_id: i.home.cohort.id, startup_id: i.home.id, kind: "ask_programme", title: `Message ${i.home.cohort.hub}`, reason: `${asked} Your programme's team will get it.`, draft: String(a.text).trim().slice(0, 1500), yes_label: "Send it", action: { type: "ask_programme", startup_id: i.home.id } };
  }
  if (a.type === "practise") return { ...base, kind: "practise", title: "Start a pitch practice", reason: asked, yes_label: "Start a practice", action: { type: "open", link: "/simulation", watch: { what: "pitch" } } };
  if (a.type === "review_deck") return { ...base, kind: "deck_again", title: "Review the new version of your deck", reason: asked, yes_label: "Open Deck Doctor", action: { type: "open", link: "/deck/review", watch: { what: "deck", score: i.deck?.health ?? null } } };
  return null;
}
