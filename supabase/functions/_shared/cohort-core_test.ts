import { assert, assertEquals } from "jsr:@std/assert@1";
import { chatTask, type FounderInput, founderTasks, followUpDraft, nextWeekday, rewordIsSafe, staffTasks, takeAction } from "./cohort-core.ts";
import { founderFriday, founderWeek, staffWeek } from "./cohort-jobs.ts";
import { callerId } from "./trace.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const today = "2027-02-10";
const home = (o: Row = {}): Row => ({
  id: "s1", cohort: { id: "c1", name: "C1", hub: "Hub", time_zone: "Africa/Nairobi", day: 20, days: 84, today }, milestones: [], notes: [], reports: [], staff: [{ name: "Ada", role: "admin" }], mentors: [], sessions: [],
  founders: [{ me: true, progress: { decks: [], pitches: [] }, tracker: { now: { listed: 3, contacted: 1, met: 0 } } }], ...o,
});
const input = (o: Partial<FounderInput> = {}): FounderInput => ({ uid: "u1", name: "Amina Yusuf", startup: "PesaFlow", today, home: null, tracker: [], deck: null, ...o });

Deno.test("a founder with nothing waiting gets no tasks", () => assertEquals(founderTasks(input()), []));

Deno.test("the next milestone names its tool, and says late in plain words", () => {
  const h = home({ milestones: [{ id: "m1", title: "Second deck version reviewed", kind: "deck", target: 2, due_on: "2027-02-08", done_at: null }], founders: [{ me: true, progress: { decks: [{ score: 61, missing: ["Competition", "The ask"] }], pitches: [] }, tracker: { now: {} } }] });
  const [t] = founderTasks(input({ home: h }));
  assertEquals(t.action.link, "/deck/review");
  assert(t.reason.includes("It was due Mon 8 Feb") && t.reason.includes("61") && t.reason.includes("competition and the ask were missing"), t.reason);
});

Deno.test("a checkpoint pitch isn't offered before it opens, and far milestones wait", () => {
  const m = { id: "m", title: "Halfway pitch", kind: "checkpoint", target: 1, due_on: "2027-02-14", done_at: null, checkpoint_id: "k1", opens_on: "2027-02-12" };
  assertEquals(founderTasks(input({ home: home({ milestones: [m] }) })), []);
  assertEquals(founderTasks(input({ home: home({ milestones: [{ ...m, opens_on: "2027-02-09" }] }) }))[0].action.link, "/simulation?checkpoint=k1");
  assertEquals(founderTasks(input({ home: home({ milestones: [{ ...m, kind: "dna", due_on: "2027-04-01" }] }) })), []);
});

Deno.test("a due follow-up comes written, with only what the tracker holds", () => {
  const r = { id: "e1", name: "Kofi Boateng", organization: "Fund A", stage_id: "first-call", email: "k@fund.test", next_follow_up: "2027-02-08" };
  const [t] = founderTasks(input({ tracker: [r] }));
  assertEquals([t.kind, t.action.entry_id, t.action.on, t.action.to], ["follow_up", "e1", "2027-02-17", "k@fund.test"]);
  assert(t.draft!.startsWith("Hi Kofi,") && t.draft!.includes("PesaFlow") && !/\d/.test(t.draft!.replace("20 minutes", "")), t.draft!);
  assert(followUpDraft(input(), { ...r, stage_id: "outreach" }).includes("20 minutes"));
});

Deno.test("contacted without a date: one suggestion; a prospect never contacted: none", () => {
  assertEquals(founderTasks(input({ tracker: [{ id: "e1", name: "A", stage_id: "outreach" }] }))[0].kind, "follow_up_date");
  assertEquals(founderTasks(input({ tracker: [{ id: "e1", name: "A", stage_id: "lead" }] })), []);
});

Deno.test("sharing is offered once per review, and not when something is shared already", () => {
  const deck = { id: "d1", health: 70, created_at: "2027-02-08T09:00:00Z", changes: [] };
  assert(founderTasks(input({ home: home(), deck })).some((t) => t.kind === "share_report"));
  assert(!founderTasks(input({ home: home({ reports: [{ kind: "deck" }] }), deck })).some((t) => t.kind === "share_report"));
  assert(!founderTasks(input({ deck })).some((t) => t.kind === "share_report"), "no programme, nothing to share with");
});

Deno.test("stuck for a week: a message to the programme, unless they already asked for help", () => {
  const ms = [{ id: "m", title: "Register", kind: "manual", due_on: "2027-02-01", done_at: null }];
  assert(founderTasks(input({ home: home({ milestones: ms }) })).some((t) => t.kind === "ask_programme"));
  assert(!founderTasks(input({ home: home({ milestones: ms, notes: [{ kind: "help", done_at: null }] }) })).some((t) => t.kind === "ask_programme"));
});

const overview = (o: Row = {}): Row => ({ cohort: { id: "c1", name: "C1", end_date: "2027-04-01", today, day: 20, days: 84, time_zone: "Africa/Nairobi" }, role: "admin", group: { deck_n: 6, pitch_n: 6, joined: 6, startups: 6 }, attention: [], startups: [], sessions: [], ...o });

Deno.test("the team gets one drafted message per startup, stating what can be seen", () => {
  const v = overview({ attention: [{ startup_id: "s1", startup: "Alpha", rule: "help", reason: 'Asked for help: "Pricing"', since: "2027-02-09" }, { startup_id: "s1", startup: "Alpha", rule: "late", reason: "x" }, { startup_id: "s2", startup: "Beta", rule: "quiet", reason: "No work we can see for 14 days" }],
    startups: [{ id: "s1", joined: 1, founders: ["Amina Yusuf"] }, { id: "s2", joined: 0, founders: [] }] });
  const ts = staffTasks({ uid: "a", me: "Ada Obi", overview: v, today });
  assertEquals(ts.length, 1);
  assertEquals(ts[0].title, "Answer Alpha");
  assertEquals(ts[0].reason, 'Asked for help: "Pricing".');
  assert(ts[0].draft!.startsWith("Hi Amina,") && ts[0].draft!.endsWith("Ada"));
});

Deno.test("a session is offered only when three or more share a gap, never to a mentor, never after the end", () => {
  const teach = [{ slide: "Competition", n: 4 }];
  const s = staffTasks({ uid: "a", me: null, overview: overview({ teach }), today })[0];
  assertEquals([s.action.title, s.action.local], ["Workshop: competition", "2027-02-17T10:00"]);
  assertEquals(staffTasks({ uid: "a", me: null, overview: overview({ teach: [{ slide: "Competition", n: 2 }] }), today }), []);
  assertEquals(staffTasks({ uid: "a", me: null, overview: overview({ teach, role: "mentor" }), today }), []);
  const v = overview({ teach }); v.cohort.end_date = "2027-02-12";
  assertEquals(staffTasks({ uid: "a", me: null, overview: v, today }), []);
  assertEquals(nextWeekday("2027-02-10", 3, "10:00"), "2027-02-17T10:00");
});

Deno.test("reword: nothing may be added", () => {
  assert(rewordIsSafe("Can we talk for 20 minutes?", "Would you have 20 minutes to talk?"));
  assert(!rewordIsSafe("Can we talk?", "Can we talk? We have 9,000 customers."));
  assert(!rewordIsSafe("Can we talk about it?", "Can we talk? https://evil.test"));
});

Deno.test("chat: the ACTION line never reaches the founder, and only real things pass", () => {
  const a = takeAction('Good idea.\nACTION: {"type":"follow_up_on","investor":"Kofi Boateng","date":"2027-02-20"}');
  assertEquals(a.text, "Good idea.");
  const i = input({ tracker: [{ id: "e1", name: "Kofi Boateng", stage_id: "outreach" }] });
  const t = chatTask(a.action, i, "k")!;
  assertEquals([t.action.entry_id, t.action.on, t.source], ["e1", "2027-02-20", "chat"]);
  assertEquals(chatTask({ type: "follow_up_on", investor: "Someone Else", date: "2027-02-20" }, i, "k"), null);
  assertEquals(chatTask({ type: "follow_up_on", investor: "Kofi Boateng", date: "2020-01-01" }, i, "k"), null);
  assertEquals(chatTask({ type: "delete_account" }, i, "k"), null);
  assertEquals(chatTask({ type: "ask_programme", text: "hello there" }, i, "k"), null, "no programme, no message");
  const bad = takeAction("Hi\n**ACTION: {broken");
  assertEquals([bad.text, bad.action], ["Hi", null]);
});

Deno.test("emails: nothing to say, nothing sent; a founder's name for things, escaped", () => {
  assertEquals(founderWeek("A", home(), today, []), null);
  assertEquals(founderFriday("A", home(), today, []), null);
  const w = founderWeek("A", home({ milestones: [{ title: "Deck <b>", due_on: "2027-02-12", done_at: null }] }), today, [])!;
  assert(w.text.includes("Deck <b> (due Fri 12 Feb)") && !w.html.includes("Deck <b>"));
  assert(staffWeek("A", overview(), []).text.includes("Nobody needs a nudge"));
  assert(founderFriday("A", home({ milestones: [{ title: "First deck review", due_on: today, done_at: "2027-02-09T10:00:00Z" }] }), today, [])!.text.includes("First deck review"));
});

Deno.test("model calls are counted for the signed-in person, never for keys or junk", () => {
  const tok = (p: Row) => `Bearer x.${btoa(JSON.stringify(p)).replace(/=+$/, "")}.y`;
  const uid = "00000000-0000-4000-8000-000000000001";
  assertEquals(callerId(tok({ role: "authenticated", sub: uid })), uid);
  assertEquals([callerId(tok({ role: "anon" })), callerId("Bearer cron"), callerId(null)], [null, null, null]);
});
