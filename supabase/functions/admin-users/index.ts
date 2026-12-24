// ── admin-users ─────────────────────────────────────────────────────────────
// Admin › All users. Admins only (two-step rule included, see _shared/admin-check).
//   POST { action: "list", page }             → { users: [...], page, has_more }
//   POST { action: "suspend", user_id }       → bans sign-in and ends their sessions
//   POST { action: "unsuspend", user_id }
//   POST { action: "test_investor", email, type, password } → a verified test investor of that type
//        with a ready-made thesis (admin_test_investor_setup); signs in with that email and password.
//   POST { action: "test_password", user_id, password } → a new password, for test accounts only.
//        Test accounts can't contact founders or claim funds (20261231450000_test_investors.sql).
//   POST { action: "test_cohort", email, password } → a test cohort with a hub admin, a mentor and six
//        founders (cohort_test_seed). email is the tester's own inbox: the accounts are its +vp- addresses.
// Suspending uses Supabase Auth's ban: the person can't sign in or refresh a
// session; a token already in hand stops working when it expires (≤ 1 hour).
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { isAdminSession } from "../_shared/admin-check.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("admin-users");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const PER_PAGE = 20;
const PASSWORD_RULE = "Use a password of at least 10 characters";
const passwordOk = (p: string) => p.length >= 10 && p.length <= 72;
const TEST_TYPES = ["VC", "Angel", "DFI", "Family Office", "Accelerator", "Corporate", "Impact fund"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST", code: "method" }, 405);

  const supaUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supaUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(supaUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Sign in as an admin", code: "auth" }, 401);
  if (!(await isAdminSession(admin, user.id, auth))) return json({ error: "Admins only", code: "forbidden" }, 403);

  let body: { action?: string; page?: number; user_id?: string; email?: string; type?: string; password?: string } = {};
  try { body = await req.json(); } catch { /* empty */ }

  if (body.action === "list") {
    const page = Math.max(1, Math.min(10_000, Math.floor(Number(body.page) || 1)));
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) return json({ error: "Couldn't load users", code: "list" }, 500);
    const list = data.users;
    const ids = list.map((u) => u.id);
    const [roles, profs] = await Promise.all([
      admin.from("user_roles").select("user_id, role").in("user_id", ids),
      admin.from("profiles").select("id, full_name").in("id", ids),
    ]);
    const roleOf = new Map<string, string[]>();
    for (const r of roles.data ?? []) roleOf.set(r.user_id, [...(roleOf.get(r.user_id) ?? []), r.role]);
    const nameOf = new Map((profs.data ?? []).map((p) => [p.id, p.full_name]));
    const now = Date.now();
    return json({
      page,
      has_more: list.length === PER_PAGE,
      users: list.map((u) => ({
        id: u.id,
        email: u.email ?? null,
        full_name: nameOf.get(u.id) ?? null,
        roles: roleOf.get(u.id) ?? [],
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at ?? null,
        // deno-lint-ignore no-explicit-any
        suspended: !!(u as any).banned_until && Date.parse((u as any).banned_until) > now,
        two_step: (u.factors ?? []).some((f) => f.status === "verified"),
      })),
    });
  }

  if (body.action === "suspend" || body.action === "unsuspend") {
    const target = String(body.user_id ?? "");
    if (!UUID.test(target)) return json({ error: "Pick a user", code: "bad_request" }, 400);
    if (target === user.id) return json({ error: "You can't suspend yourself", code: "self" }, 400);
    const suspend = body.action === "suspend";
    // ~100 years; "none" lifts it.
    const { error } = await admin.auth.admin.updateUserById(target, { ban_duration: suspend ? "876000h" : "none" } as never);
    if (error) return json({ error: "Couldn't update that user", code: "update" }, 500);
    await admin.from("admin_audit_log").insert({
      admin_id: user.id, action: suspend ? "suspend_user" : "unsuspend_user", target, table_name: "auth.users",
      details: {}, by_admin: true,
    });
    return json({ ok: true, suspended: suspend });
  }

  if (body.action === "test_investor") {
    const email = String(body.email ?? "").trim().toLowerCase();
    const type = String(body.type ?? "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json({ error: "Enter an email you can read", code: "bad_request" }, 400);
    if (!TEST_TYPES.includes(type)) return json({ error: "Pick an investor type", code: "bad_request" }, 400);
    const password = String(body.password ?? "");
    if (!passwordOk(password)) return json({ error: PASSWORD_RULE, code: "bad_request" }, 400);
    let uid: string | null = null;
    const { data: found } = await admin.rpc("admin_user_id_by_email", { _email: email });
    uid = (found as string | null) ?? null;
    if (uid) {
      // Only an existing test account may be set up again: a real person's account is never touched.
      const { data: isTest } = await admin.rpc("is_test_account", { _uid: uid });
      if (isTest !== true) return json({ error: "That email already has an account. Use a new address, e.g. with +vc before the @.", code: "exists" }, 400);
      const { error } = await admin.auth.admin.updateUserById(uid, { password, email_confirm: true } as never);
      if (error) return json({ error: "Couldn't set the password", code: "password" }, 500);
    } else {
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `Test ${type} investor`, role: "investor" } });
      if (error || !data.user) return json({ error: "Couldn't create that sign-in", code: "create" }, 500);
      uid = data.user.id;
    }
    const { data: made, error } = await admin.rpc("admin_test_investor_setup", { _uid: uid, _type: type, _by: user.id });
    if (error) return json({ error: error.code === "22023" ? error.message : "Couldn't set up the test investor", code: "setup" }, error.code === "22023" ? 400 : 500);
    await admin.from("admin_audit_log").insert({
      admin_id: user.id, action: "test_investor", target: uid, table_name: "test_accounts", details: { type }, by_admin: true,
    });
    return json({ ok: true, ...(made as Record<string, unknown>), email });
  }

  if (body.action === "test_cohort") {
    const m = String(body.email ?? "").trim().toLowerCase().match(/^([^\s@+]+)(?:\+[^\s@]*)?@([^\s@]+\.[^\s@]+)$/);
    const password = String(body.password ?? "");
    if (!m || m[0].length > 180) return json({ error: "Enter an email inbox you can open", code: "bad_request" }, 400);
    if (!passwordOk(password)) return json({ error: PASSWORD_RULE, code: "bad_request" }, 400);
    const people = [
      { tag: "hub", kind: "Cohort admin", name: "Test Hub Admin" }, { tag: "mentor", kind: "Cohort mentor", name: "Test Mentor" },
      ...["Achieng", "Brian", "Chioma", "Dennis", "Efua", "Felix"].map((n, i) => ({ tag: `f${i + 1}`, kind: "Cohort founder", name: `${n} Test` })),
    ].map((p) => ({ ...p, email: `${m[1]}+vp-${p.tag}@${m[2]}`, uid: "" }));
    // look at all eight first: nothing is made if one address belongs to a real person
    for (const p of people) {
      const { data: found } = await admin.rpc("admin_user_id_by_email", { _email: p.email });
      p.uid = (found as string | null) ?? "";
      if (p.uid && (await admin.rpc("is_test_account", { _uid: p.uid })).data !== true) return json({ error: `${p.email} is already a real account. Use another inbox.`, code: "exists" }, 400);
    }
    for (const p of people) {
      if (p.uid) {
        const { error } = await admin.auth.admin.updateUserById(p.uid, { password, email_confirm: true } as never);
        if (error) return json({ error: "Couldn't set the password", code: "password" }, 500);
      } else {
        const { data, error } = await admin.auth.admin.createUser({ email: p.email, password, email_confirm: true, user_metadata: { full_name: p.name } });
        if (error || !data.user) return json({ error: `Couldn't create ${p.email}`, code: "create" }, 500);
        p.uid = data.user.id;
      }
      const { error } = await admin.rpc("cohort_test_account", { _uid: p.uid, _kind: p.kind, _name: p.name, _by: user.id });
      if (error) return json({ error: error.code === "22023" ? error.message : `Couldn't set up ${p.email}`, code: "setup" }, error.code === "22023" ? 400 : 500);
    }
    const { data: cohortId, error } = await admin.rpc("cohort_test_seed", { _actor: user.id, _p: { admin: people[0].uid, mentor: people[1].uid, founders: people.slice(2).map((p) => p.uid) } });
    if (error) { console.error("[admin-users] test cohort", error.message); return json({ error: "The accounts are ready but the cohort isn't. Try again.", code: "setup" }, 500); }
    await admin.from("admin_audit_log").insert({ admin_id: user.id, action: "test_cohort", target: String(cohortId), table_name: "cohorts", details: { accounts: people.length }, by_admin: true });
    return json({ ok: true, cohort_id: cohortId, accounts: people.map(({ email, kind, name }) => ({ email, kind, name })) });
  }

  if (body.action === "test_password") {
    const target = String(body.user_id ?? "");
    const password = String(body.password ?? "");
    if (!UUID.test(target)) return json({ error: "Pick a test account", code: "bad_request" }, 400);
    if (!passwordOk(password)) return json({ error: PASSWORD_RULE, code: "bad_request" }, 400);
    const { data: isTest } = await admin.rpc("is_test_account", { _uid: target });
    if (isTest !== true) return json({ error: "Passwords can be set here for test accounts only", code: "forbidden" }, 403);
    const { error } = await admin.auth.admin.updateUserById(target, { password } as never);
    if (error) return json({ error: "Couldn't set the password", code: "password" }, 500);
    await admin.from("admin_audit_log").insert({
      admin_id: user.id, action: "test_password", target, table_name: "auth.users", details: {}, by_admin: true,
    });
    return json({ ok: true });
  }

  return json({ error: "Unknown action", code: "bad_request" }, 400);
});
