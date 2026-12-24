// End-to-end tests for programmes against the local stack: real sign-ins, the real accelerator,
// gee-tasks, vee-chat, sim-room, admin-users and cohort-jobs functions, every migration.
//   GEE_STACK_FUNCTIONS=gee,accelerator,gee-tasks,cohort-jobs,vee-chat,admin-users,sim-room supabase/tests/gee-stack/up.sh
//   deno test --allow-all --no-check --node-modules-dir=none supabase/tests/gee-stack/cohort_e2e_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import postgres from "npm:postgres@3.4.5";

const STACK = Deno.env.get("GEE_STACK_DIR") ?? "/tmp/gee-stack";
const ENV = Object.fromEntries((await Deno.readTextFile(`${STACK}/env`)).trim().split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const sql = postgres(ENV.DATABASE_URL, { max: 2, onnotice: () => {} });
const admin = createClient(ENV.SUPABASE_URL, ENV.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const run = crypto.randomUUID().slice(0, 6);
const T = { sanitizeOps: false, sanitizeResources: false };
const PW = "correct-horse-9";

interface P { id: string; email: string; token: string }
async function signIn(email: string): Promise<P> {
  const c = createClient(ENV.SUPABASE_URL, ENV.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password: PW });
  if (error) throw new Error(`${email}: ${error.message}`);
  return { id: data.user!.id, email, token: data.session!.access_token };
}
async function person(tag: string): Promise<P> {
  const email = `${tag}-${run}@test.local`;
  const { error } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  if (error) throw error;
  return signIn(email);
}
// deno-lint-ignore no-explicit-any
async function fn(name: string, who: P | null, body: unknown, token?: string): Promise<{ status: number; body: any }> {
  const r = await fetch(`${ENV.SUPABASE_URL}/functions/v1/${name}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token ?? who?.token ?? ENV.SUPABASE_ANON_KEY}` }, body: JSON.stringify(body) });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { j = { raw: text }; }
  return { status: r.status, body: j };
}
const acc = (who: P | null, action: string, body: Record<string, unknown> = {}) => fn("accelerator", who, { action, ...body });
const emails = async (): Promise<Array<{ to: string; subject: string; text: string }>> => (await fetch("http://127.0.0.1:54333/__emails")).json();
const tokenFrom = (text: string) => /#([0-9a-f]{64})/.exec(text)![1];
const day = (n: number) => new Date(Date.now() + 3 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);

const boss = await person("boss"), hub = await person("hub"), ada = await person("ada"), ben = await person("ben"), out = await person("outsider");
await sql`insert into public.user_roles (user_id, role) values (${boss.id}, 'admin') on conflict do nothing`;
let cid = "", startup = "", mailed: Record<string, string> = {};

Deno.test({ name: "setting up: only a VenturePrep admin, and the hub is invited by email", ...T, fn: async () => {
  const cohort = { hub: `Hub ${run}`, name: `Cohort ${run}`, start_date: day(-1), end_date: day(83), require_two_step: false };
  assertEquals((await acc(out, "create", { cohort })).status, 403);
  assertEquals((await acc(null, "create", { cohort })).status, 401);
  const c = await acc(boss, "create", { cohort });
  assertEquals(c.status, 200, JSON.stringify(c.body)); cid = c.body.cohort_id;
  assertEquals((await acc(boss, "update", { cohort_id: cid, changes: { status: "live" } })).status, 200);
  const r = await acc(boss, "invite", { cohort_id: cid, rows: [{ email: hub.email, role: "admin", name: "Hub Lead" }] });
  assert(r.body.results[0].emailed, JSON.stringify(r.body));
  const m = (await emails()).find((e) => e.to === hub.email)!;
  assert(m.text.includes("/?to=%2Fjoin#") && m.text.includes(`Hub ${run}`));
  const p = await acc(null, "preview", { token: tokenFrom(m.text) });
  assertEquals([p.status, p.body.state, p.body.role], [200, "open", "admin"]);
  assertEquals((await acc(null, "preview", { token: "0".repeat(64) })).status, 404);
  assertEquals((await acc(out, "accept", { token: tokenFrom(m.text) })).status, 403, "someone else's invite");
  const a = await acc(hub, "accept", { token: tokenFrom(m.text) });
  assertEquals([a.status, a.body.account_role], [200, "programme"], JSON.stringify(a.body));
  assertEquals((await sql`select count(*)::int n from public.cohort_invites where token_hash = ${tokenFrom(m.text)}`)[0].n, 0, "the link itself is never stored");
} });

Deno.test({ name: "a list of founders: good rows go, a bounced one says so, and both join", ...T, fn: async () => {
  const r = await acc(hub, "invite", { cohort_id: cid, rows: [{ email: ada.email, startup: "PesaFlow", name: "Ada A" }, { email: ben.email, startup: "Shamba" }, { email: `bounce-${run}@test.local`, startup: "Gone" }, { email: "x", startup: "Y" }] });
  assertEquals(r.body.results.map((x: { ok: boolean; emailed?: boolean }) => [x.ok, !!x.emailed]), [[true, true], [true, true], [true, false], [false, false]]);
  mailed = Object.fromEntries((await emails()).map((e) => [e.to, e.text]));
  const a = await acc(ada, "accept", { token: tokenFrom(mailed[ada.email]), sharing: { progress: true, tracker: true, numbers: true } });
  assertEquals(a.status, 200, JSON.stringify(a.body)); startup = a.body.startup_id;
  assertEquals((await acc(ben, "accept", { token: tokenFrom(mailed[ben.email]), sharing: {} })).status, 200);
  assertEquals((await acc(out, "accept", { token: tokenFrom(mailed[ada.email]) })).status, 400);
  const people = await acc(hub, "people", { cohort_id: cid });
  assertEquals(people.body.members.length, 3);
  assert(people.body.invites.some((i: { error: string }) => i.error), "the bounce is on the people page");
} });

Deno.test({ name: "who may open what", ...T, fn: async () => {
  assertEquals((await acc(hub, "startup", { startup_id: startup })).status, 200);
  assertEquals((await acc(ben, "startup", { startup_id: startup })).status, 403);
  assertEquals((await acc(out, "startup", { startup_id: startup })).status, 404);
  assertEquals((await acc(boss, "startup", { startup_id: startup })).status, 404, "nor VenturePrep's own admin");
  assertEquals((await acc(boss, "overview", { cohort_id: cid })).status, 404);
  assertEquals((await acc(ada, "overview", { cohort_id: cid })).status, 403);
  assertEquals((await acc(ada, "home", { cohort_id: cid })).body.opened.length, 1, "Ada sees that the hub opened her page");
  const direct = await fetch(`${ENV.SUPABASE_URL}/rest/v1/cohort_notes?select=*`, { headers: { apikey: ENV.SUPABASE_ANON_KEY, authorization: `Bearer ${ada.token}` } });
  assert(direct.status >= 400, "the tables aren't readable from a browser"); await direct.body?.cancel();
  const rpc = await fetch(`${ENV.SUPABASE_URL}/rest/v1/rpc/cohort_overview`, { method: "POST", headers: { apikey: ENV.SUPABASE_ANON_KEY, authorization: `Bearer ${ada.token}`, "content-type": "application/json" }, body: JSON.stringify({ _actor: hub.id, _cohort: cid }) });
  assert(rpc.status >= 400, "nor can a browser call the functions as someone else"); await rpc.body?.cancel();
  await sql`update public.cohorts set require_two_step = true where id = ${cid}`;
  const two = await acc(hub, "overview", { cohort_id: cid });
  assertEquals([two.status, two.body.code], [403, "two_step"]);
  assertEquals((await acc(ada, "home", { cohort_id: cid })).status, 200, "founders aren't asked");
  await sql`update public.cohorts set require_two_step = false where id = ${cid}`;
} });

Deno.test({ name: "the checkpoint pitch: fixed by the server, paid by the programme", ...T, fn: async () => {
  const home = (await acc(ada, "home", { cohort_id: cid })).body;
  const m = home.milestones.find((x: { point: string; kind: string }) => x.kind === "checkpoint" && x.point === "baseline");
  const s = await fn("sim-room", ada, { action: "start", checkpoint_id: m.checkpoint_id, difficulty: "easy", stage: "series_a", persona_id: "x", mode: "coach" });
  assertEquals([s.status, s.body.stage, s.body.difficulty, s.body.mode], [200, "pre_seed", "medium", "real"], JSON.stringify(s.body));
  const [row] = await sql`select cohort_checkpoint_id, reasoning_state->'weights' as w from public.simulation_sessions where id = ${s.body.id}`;
  assertEquals(row.cohort_checkpoint_id, m.checkpoint_id);
  assertEquals((await acc(ada, "home", { cohort_id: cid })).body.package.used.meeting, 1);
  assertEquals((await fn("sim-room", out, { action: "start", checkpoint_id: m.checkpoint_id })).status, 404);
  const late = home.milestones.find((x: { point: string; kind: string }) => x.kind === "checkpoint" && x.point === "final");
  const early = await fn("sim-room", ada, { action: "start", checkpoint_id: late.checkpoint_id });
  assertEquals(early.status, 409); assert(early.body.error.includes("opens on"));
} });

Deno.test({ name: "MyGee: offers, waits for the yes, does it once, and only for its owner", ...T, fn: async () => {
  const [f] = await sql`insert into public.founder_profiles (user_id, startup_name) values (${ada.id}, 'PesaFlow') on conflict (user_id) do update set startup_name = 'PesaFlow' returning id`;
  const [e] = await sql`insert into public.crm_investor_entries (founder_id, name, organization, stage_id, next_follow_up) values (${f.id}, 'Kofi Boateng', 'Fund A', 'outreach', current_date - 2) returning id`;
  const list = (await fn("gee-tasks", ada, { action: "list" })).body.tasks;
  assert(list.length >= 1 && list.length <= 3, JSON.stringify(list));
  const t = list.find((x: { kind: string }) => x.kind === "follow_up");
  assert(t.draft.startsWith("Hi Kofi,"));
  assertEquals((await fn("gee-tasks", ben, { action: "decide", task_id: t.id, yes: true })).status, 404);
  const rw = await fn("gee-tasks", ada, { action: "reword", task_id: t.id, text: t.draft });
  assertEquals([rw.body.changed, rw.body.text.endsWith("Thank you for reading.")], [true, true], JSON.stringify(rw.body));
  const bad = await fn("gee-tasks", ada, { action: "reword", task_id: t.id, text: t.draft, wish: "INVENT" });
  assertEquals([bad.body.changed, bad.body.text], [false, t.draft.trim()], "a rewrite that adds a figure is thrown away");
  const [d1, d2] = await Promise.all([fn("gee-tasks", ada, { action: "decide", task_id: t.id, yes: true }), fn("gee-tasks", ada, { action: "decide", task_id: t.id, yes: true })]);
  assertEquals([d1.body.task.status, d2.body.task.status], ["done", "done"]);
  assertEquals((await sql`select count(*)::int n from public.crm_investor_interactions where entry_id = ${e.id}`)[0].n, 1, "a double tap logs one email");
  const calls = await sql`select count(*)::int n from public.ai_calls where agent = 'gee-tasks' and user_id = ${ada.id}`;
  assert(calls[0].n >= 2, "the calls are counted under Ada");
} });

Deno.test({ name: "chat: a request becomes a card, a made-up investor doesn't", ...T, fn: async () => {
  const d = day(9);
  const r = await fn("vee-chat", ada, { message: `Please follow up with Kofi Boateng on ${d}` });
  assertEquals((await sql`select count(*)::int as n from public.vee_messages where user_id = ${ada.id}`)[0].n, 2, "the question and the answer are both kept");
  assertEquals(r.status, 200, JSON.stringify(r.body));
  assert(!r.body.reply.includes("ACTION"), r.body.reply);
  assertEquals(r.body.task.status, "open");
  const before = await sql`select next_follow_up::text d from public.crm_investor_entries where name = 'Kofi Boateng' and founder_id in (select id from public.founder_profiles where user_id = ${ada.id})`;
  assert(before[0].d !== d, "not before the yes");
  await fn("gee-tasks", ada, { action: "decide", task_id: r.body.task.id, yes: true });
  const after = await sql`select next_follow_up::text d from public.crm_investor_entries where name = 'Kofi Boateng' and founder_id in (select id from public.founder_profiles where user_id = ${ada.id})`;
  assertEquals(after[0].d, d);
  assertEquals((await fn("vee-chat", ada, { message: `follow up with Nobody Known on ${d}` })).body.task, undefined);
  const p = await fn("vee-chat", ada, { message: "tell my programme we are stuck on pricing" });
  await fn("gee-tasks", ada, { action: "decide", task_id: p.body.task.id, yes: true });
  const v = (await acc(hub, "overview", { cohort_id: cid })).body;
  assert(v.attention.some((a: { rule: string; reason: string }) => a.rule === "help" && a.reason.includes("stuck on pricing")), JSON.stringify(v.attention));
  const calls = await sql`select count(*)::int n from public.ai_calls where agent = 'vee-chat' and user_id = ${ada.id}`;
  assert(calls[0].n >= 3);
} });

Deno.test({ name: "the hub answers from a drafted message, runs a session, marks attendance", ...T, fn: async () => {
  const t = (await fn("gee-tasks", hub, { action: "staff", cohort_id: cid })).body.tasks.find((x: { kind: string }) => x.kind === "message_help");
  assert(t, "a draft for the founder who asked");
  await fn("gee-tasks", hub, { action: "decide", task_id: t.id, yes: true, edit: { text: "Hi Ada, let's talk pricing at 3 today." } });
  assert((await acc(ada, "home", { cohort_id: cid })).body.notes.some((n: { kind: string; body: string }) => n.kind === "message" && n.body.includes("at 3 today")));
  assertEquals((await fn("gee-tasks", ada, { action: "staff", cohort_id: cid })).status, 404);
  const s = await acc(hub, "session", { cohort_id: cid, session: { title: "Pricing clinic", local: `${day(1)}T10:00`, link: "https://meet.example/abc", minutes: 45 } });
  assertEquals(s.status, 200, JSON.stringify(s.body));
  const h = (await acc(ada, "home", { cohort_id: cid })).body;
  assertEquals(new Date(h.sessions[0].at).toISOString().slice(11, 16), "07:00", "10:00 in Nairobi");
  assertEquals((await acc(ada, "reply", { session_id: h.sessions[0].id, reply: "going" })).status, 200);
  assertEquals((await acc(out, "reply", { session_id: h.sessions[0].id, reply: "going" })).status, 404);
} });

Deno.test({ name: "scheduled emails: only with the secret, once each", ...T, fn: async () => {
  assertEquals((await fn("cohort-jobs", ada, { job: "weekly" })).status, 401);
  const w = await fn("cohort-jobs", null, { job: "weekly" }, "local-cron-secret");
  assertEquals(w.status, 200, JSON.stringify(w.body));
  const mine = (await emails()).filter((e) => e.to === ada.email && e.subject.startsWith("Your week in"));
  assertEquals(mine.length, 1); assert(mine[0].text.includes("Pricing clinic") && mine[0].text.includes("First deck review"), mine[0].text);
  assert((await emails()).some((e) => e.to === hub.email && e.subject.includes("Monday brief")));
  await fn("cohort-jobs", null, { job: "weekly" }, "local-cron-secret");
  assertEquals((await emails()).filter((e) => e.to === ada.email && e.subject.startsWith("Your week in")).length, 1, "a second run sends nothing twice");
  const d = await fn("cohort-jobs", null, { job: "daily" }, "local-cron-secret");
  assertEquals(d.status, 200); assert((await emails()).some((e) => e.to === ada.email && e.subject === "Coming up: Pricing clinic"));
} });

Deno.test({ name: "the test cohort: eight sign-ins, made twice, never a real person", ...T, fn: async () => {
  const inbox = `me${run}@test.local`;
  assertEquals((await fn("admin-users", hub, { action: "test_cohort", email: inbox, password: PW })).status, 403);
  await admin.auth.admin.createUser({ email: `taken${run}+vp-f3@test.local`, password: PW, email_confirm: true });
  await sql`update auth.users set created_at = now() - interval '2 days' where email = ${`taken${run}+vp-f3@test.local`}`;
  const clash = await fn("admin-users", boss, { action: "test_cohort", email: `taken${run}@test.local`, password: PW });
  assertEquals([clash.status, clash.body.code], [400, "exists"]);
  const a = await fn("admin-users", boss, { action: "test_cohort", email: inbox, password: PW });
  assertEquals(a.status, 200, JSON.stringify(a.body)); assertEquals(a.body.accounts.length, 8);
  const b = await fn("admin-users", boss, { action: "test_cohort", email: inbox, password: PW });
  assertEquals(b.status, 200, JSON.stringify(b.body));
  const lead = await signIn(`me${run}+vp-hub@test.local`), f1 = await signIn(`me${run}+vp-f1@test.local`), mentor = await signIn(`me${run}+vp-mentor@test.local`);
  const v = (await acc(lead, "overview", { cohort_id: b.body.cohort_id })).body;
  assertEquals(v.startups.length, 6); assert(v.attention.length >= 3 && v.group.deck_now > 0);
  assertEquals((await acc(mentor, "overview", { cohort_id: b.body.cohort_id })).body.startups.length, 2);
  assert((await fn("gee-tasks", f1, { action: "list" })).body.tasks.length > 0);
  assertEquals((await acc(lead, "report", { cohort_id: b.body.cohort_id })).body.startups.length, 5);
  const j = await acc(boss, "test_run", { cohort_id: b.body.cohort_id, job: "weekly" });
  assertEquals(j.body.emails_sent, 8, JSON.stringify(j.body));
  assertEquals((await acc(boss, "test_run", { cohort_id: cid, job: "weekly" })).status, 403, "a real cohort's emails can't be sent by hand");
  assertEquals((await acc(boss, "delete", { cohort_id: cid })).status, 400);
  assertEquals((await acc(boss, "delete", { cohort_id: b.body.cohort_id })).status, 200);
} });

Deno.test({ name: "leaving", ...T, fn: async () => {
  assertEquals((await acc(ada, "leave", { cohort_id: cid })).status, 200);
  assertEquals((await acc(ada, "home", { cohort_id: cid })).status, 404);
  assertEquals((await acc(hub, "startup", { startup_id: startup })).body.founders?.length ?? 0, 0);
  await sql.end();
} });
