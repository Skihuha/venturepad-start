// ── accelerator: hub and accelerator cohorts ─────────────────────────────────
// Founders' "My programme" (/programme), the programme team's portal (/portal) and Admin ›
// Programmes. POST {action, …} with the user's token. Who may do what is decided in one place,
// cohort_can() in 20261231600000_cohort_core.sql: this function checks who is calling, applies
// two-step sign-in for programme admins, makes and emails invite links, and passes the rest on.
//   anyone     preview {token}                          what an invite link is for
//   signed in  accept {token, sharing}, mine, home, share, tick, write, share_report, open_report,
//              reply, numbers, leave, checkpoint
//   the team   overview, startup, people, invite, invite_again, invite_cancel, assign, milestone,
//              session, register, handled, report, update, remove
//   VenturePrep admins  admin_list, create, update, invite…, delete, test_run
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { isAdminSession } from "../_shared/admin-check.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
import { BodyError, readJson } from "../_shared/body.ts";
import { call, HttpError, needTwoStep } from "../_shared/cohort-access.ts";
import { type Job, JOBS, runCohortJob } from "../_shared/cohort-jobs.ts";
import { serveWithCors } from "../_shared/cors.ts";
import { cohortInviteEmail } from "../_shared/digest-core.ts";
import { siteUrl } from "../_shared/email.ts";
import { logError } from "../_shared/error-log.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { allow, clientIp, daily } from "../_shared/rate-limit.ts";
import { withErrorCode } from "../_shared/respond.ts";
setAiAgent("accelerator");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v: unknown, what = "Something's missing. Refresh and try again."): string => { if (!UUID.test(String(v ?? ""))) throw new HttpError(400, what); return String(v); };
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? v as Row : {});

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
/** Only the hash is stored, so a copy of the database opens no invite. */
async function hashOf(token: unknown): Promise<string> {
  const t = String(token ?? "").trim();
  if (!/^[0-9a-f]{64}$/i.test(t)) throw new HttpError(404, "This invite link isn't valid. Ask your programme for a new one.");
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t.toLowerCase()))));
}
async function newToken() { const token = hex(crypto.getRandomValues(new Uint8Array(32))); return { token, hash: await hashOf(token) }; }
// through "/" like every emailed link (appLink); the token stays after the #, so it is never in a server log
const joinUrl = (token: string) => `${siteUrl()}/?to=%2Fjoin#${token}`;

interface Ctx { admin: SupabaseClient; uid: string; auth: string; b: Row }

async function emailInvite(c: Ctx, inviteId: string, token: string): Promise<{ emailed: boolean; url: string }> {
  const { data: i } = await c.admin.from("cohort_invites").select("email, role, expires_at, send_count, cohorts(name, organizations(name)), cohort_startups(name)").eq("id", inviteId).single();
  const { data: me } = await c.admin.from("profiles").select("full_name").eq("id", c.uid).maybeSingle();
  const row = i as unknown as Row;
  const programme = row.cohorts.organizations?.name && !row.cohorts.name.includes(row.cohorts.organizations.name) ? `${row.cohorts.organizations.name}: ${row.cohorts.name}` : row.cohorts.name;
  const r = await sendLogged(c.admin, { to: row.email, sentBy: c.uid, template: "cohort_invite", category: "essential",
    email: cohortInviteEmail({ programme, role: row.role, startup: row.cohort_startups?.name, inviter: me?.full_name || null, url: joinUrl(token), expiresAt: new Date(row.expires_at) }) });
  const sent = r.status === "sent";
  await c.admin.from("cohort_invites").update(sent ? { sent_at: new Date().toISOString(), send_count: row.send_count + 1, last_error: null } : { last_error: String(r.reason ?? "not sent").slice(0, 300) }).eq("id", inviteId);
  return { emailed: sent, url: joinUrl(token) };
}

async function invite(c: Ctx) {
  const rows: Row[] = Array.isArray(c.b.rows) ? c.b.rows.slice(0, 100) : [];
  if (!rows.length) throw new HttpError(400, "Add at least one person");
  const made = await Promise.all(rows.map(async (r) => ({ r, ...(await newToken()) })));
  const tokenOf = new Map(made.map((m) => [m.hash, m.token]));
  const out = await call<Row[]>(c.admin, "cohort_invite_many", { _actor: c.uid, _cohort: id(c.b.cohort_id), _rows: made.map(({ r, hash }) => ({ email: r.email, name: r.name, startup: r.startup, role: r.role, token_hash: hash })) });
  const results: Row[] = out.map((o) => ({ email: o.email, role: o.role, ok: o.ok, why: o.why, id: o.invite_id }));
  // three at a time: quick enough for a full cohort, gentle on the mail service
  const queue = out.map((o, i) => ({ o, i })).filter((x) => x.o.ok);
  await Promise.all([0, 1, 2].map(async () => { for (let q = queue.shift(); q; q = queue.shift()) Object.assign(results[q.i], await emailInvite(c, q.o.invite_id, tokenOf.get(q.o.token_hash)!)); }));
  return { results };
}

async function inviteAgain(c: Ctx) {
  const { token, hash } = await newToken();
  await call(c.admin, "cohort_invite_change", { _actor: c.uid, _invite: id(c.b.invite_id), _token_hash: hash });
  return emailInvite(c, c.b.invite_id, token);
}

/** Hides one reason on the attention list for a week. */
async function handled(c: Ctx) {
  const { data: s } = await c.admin.from("cohort_startups").select("id, cohort_id").eq("id", id(c.b.startup_id)).maybeSingle();
  await call(c.admin, "cohort_need", { _actor: c.uid, _cohort: s?.cohort_id ?? null, _startup: c.b.startup_id, _scope: "coach" });
  const rule = String(c.b.rule ?? "");
  if (!["help", "baseline", "late", "quiet", "stuck"].includes(rule)) throw new HttpError(400, "Unknown reason");
  await c.admin.from("cohort_attention_marks").upsert({ startup_id: c.b.startup_id, rule, marked_by: c.uid, until: new Date(Date.now() + 7 * 86_400_000).toISOString() });
  return { ok: true };
}

async function testRun(c: Ctx) {
  if (!JOBS.includes(c.b.job)) throw new HttpError(400, "Unknown job");
  const { data } = await c.admin.from("cohorts").select("id, is_test").eq("id", id(c.b.cohort_id)).maybeSingle();
  if (!data?.is_test) throw new HttpError(403, "Only a test cohort's emails can be sent by hand");
  return runCohortJob(c.admin, { job: c.b.job as Job, cohortIds: [data.id], maxEmails: 12, deadline: Date.now() + 60_000, again: String(Date.now()) });
}

const rpc = (fn: string, args: (c: Ctx) => Row) => (c: Ctx) => call(c.admin, fn, { _actor: c.uid, ...args(c) }).then((r) => r ?? { ok: true });
const cohort = (c: Ctx) => ({ _cohort: id(c.b.cohort_id) });

const MEMBER: Record<string, (c: Ctx) => Promise<unknown>> = {
  accept: async (c) => {
    if (!(await allow(c.admin, { key: `hour:cohort-accept:${c.uid}`, limit: 20, windowS: 3600 }))) throw new HttpError(429, "Too many tries. Wait an hour, or ask your programme.", "rate_limited");
    const s = obj(c.b.sharing);
    return call(c.admin, "cohort_accept", { _actor: c.uid, _token_hash: await hashOf(c.b.token), _sharing: { progress: s.progress === true, tracker: s.tracker === true, numbers: s.numbers === true } });
  },
  mine: async (c) => ({ cohorts: await call(c.admin, "cohort_mine", { _actor: c.uid }) }),
  home: rpc("cohort_home", cohort),
  share: rpc("cohort_set_sharing", (c) => ({ ...cohort(c), _scope: String(c.b.scope), _on: c.b.on === true })),
  tick: rpc("cohort_tick", (c) => ({ _what: c.b.what === "milestone" ? "milestone" : "action", _id: id(c.b.id), _done: c.b.done !== false })),
  share_report: rpc("cohort_share_report", (c) => ({ ...cohort(c), _kind: String(c.b.kind), _report: id(c.b.report_id), _note: c.b.note ? String(c.b.note) : null, _on: c.b.on !== false })),
  reply: rpc("cohort_session_reply", (c) => ({ _session: id(c.b.session_id), _reply: String(c.b.reply) })),
  numbers: rpc("cohort_submit_numbers", (c) => ({ ...cohort(c), _p: obj(c.b.numbers) })),
  checkpoint: rpc("cohort_checkpoint_open", (c) => ({ _checkpoint: id(c.b.checkpoint_id) })),
  leave: rpc("cohort_leave", (c) => ({ ...cohort(c), _who: c.uid })),
};
// Used by founders and by the team: the two-step rule applies to whoever is a programme admin.
const TEAM: Record<string, (c: Ctx) => Promise<unknown>> = {
  overview: rpc("cohort_overview", cohort),
  startup: rpc("cohort_startup", (c) => ({ _startup: id(c.b.startup_id) })),
  write: rpc("cohort_write", (c) => ({ _startup: id(c.b.startup_id), _p: obj(c.b.note) })),
  open_report: rpc("cohort_open_report", (c) => ({ _share: id(c.b.share_id) })),
  people: rpc("cohort_people", cohort),
  invite, invite_again: inviteAgain,
  invite_cancel: rpc("cohort_invite_change", (c) => ({ _invite: id(c.b.invite_id), _token_hash: null })),
  assign: rpc("cohort_assign", (c) => ({ _startup: id(c.b.startup_id), _mentor: id(c.b.mentor_id), _on: c.b.on !== false })),
  milestone: rpc("cohort_save_milestone", (c) => ({ ...cohort(c), _p: obj(c.b.milestone) })),
  session: rpc("cohort_save_session", (c) => ({ ...cohort(c), _p: obj(c.b.session) })),
  register: rpc("cohort_register", (c) => ({ _session: id(c.b.session_id), _marks: c.b.marks ? obj(c.b.marks) : null })),
  report: rpc("cohort_report", cohort),
  update: rpc("cohort_update", (c) => ({ ...cohort(c), _p: obj(c.b.changes) })),
  remove: rpc("cohort_leave", (c) => ({ ...cohort(c), _who: id(c.b.user_id) })),
  handled,
};
const ADMIN: Record<string, (c: Ctx) => Promise<unknown>> = {
  admin_list: async (c) => ({ cohorts: await call(c.admin, "cohort_admin_list", { _actor: c.uid }) }),
  create: async (c) => ({ cohort_id: await call(c.admin, "cohort_create", { _actor: c.uid, _p: { ...obj(c.b.cohort), is_test: false } }) }),
  delete: rpc("cohort_delete", cohort),
  test_run: testRun,
};
// Admin actions that change something are in the change log like every other (admin_audit_log).
const LOGGED = new Set(["create", "delete", "test_run"]);
const READS = new Set(["mine", "home", "overview", "startup", "people", "report", "open_report", "admin_list", "checkpoint"]);

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let uid: string | null = null;
  try {
    const b = obj(await readJson(req, 64_000));
    const action = String(b.action ?? "");
    if (action === "preview") {
      if (!(await allow(admin, { key: `hour:cohort-preview:${clientIp(req)}`, limit: 60, windowS: 3600 }))) throw new HttpError(429, "Too many tries. Wait an hour, then open the link again.", "rate_limited");
      const p = await call(admin, "cohort_invite_preview", { _token_hash: await hashOf(b.token) });
      if (!p) throw new HttpError(404, "This invite link isn't valid. Ask your programme for a new one.");
      return json(p);
    }
    const { data: { user } } = await createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } }).auth.getUser();
    if (!user) throw new HttpError(401, "Your session has ended — sign in again", "auth_required");
    uid = user.id;
    const c: Ctx = { admin, uid, auth, b };
    const fn = MEMBER[action] ?? TEAM[action] ?? ADMIN[action];
    if (!fn) throw new HttpError(400, "Unknown action");
    if (!(await allow(admin, { key: `min:cohort:${uid}`, limit: 90, windowS: 60 }, ...(READS.has(action) ? [] : [daily("cohort-write", uid, 500)])))) throw new HttpError(429, "Slow down a little and try again in a minute.", "rate_limited");
    if (ADMIN[action] && !(await isAdminSession(admin, uid, auth))) throw new HttpError(403, "Admins only");
    if (TEAM[action]) {
      // A VenturePrep admin's own powers here (setting up) need their admin session too.
      const { data: vp } = await admin.rpc("has_role", { _user_id: uid, _role: "admin" });
      if (vp === true && !(await isAdminSession(admin, uid, auth))) throw new HttpError(403, "Sign in with your code first", "two_step");
      await needTwoStep(admin, uid, auth);
    }
    const out = await fn(c);
    if (LOGGED.has(action)) await admin.from("admin_audit_log").insert({ admin_id: uid, action: `cohort_${action}`, target: String((out as Row)?.cohort_id ?? b.cohort_id ?? ""), table_name: "cohorts", details: action === "test_run" ? { job: b.job } : {}, by_admin: true });
    return json(out);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    if (e instanceof BodyError) return json({ error: e.message, code: e.code }, e.status);
    await logError("accelerator", (e as Error).message, null, uid);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
