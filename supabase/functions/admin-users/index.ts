// ── admin-users ─────────────────────────────────────────────────────────────
// Admin › All users. Admins only (two-step rule included, see _shared/admin-check).
//   POST { action: "list", page }             → { users: [...], page, has_more }
//   POST { action: "suspend", user_id }       → bans sign-in and ends their sessions
//   POST { action: "unsuspend", user_id }
//   POST { action: "test_investor", email, type, password } → a verified test investor of that type
//        with a ready-made thesis (admin_test_investor_setup); signs in with that email and password.
//   POST { action: "test_password", user_id, password } → a new password, for test accounts only.
//        Test accounts can't contact founders or claim funds (20261231450000_test_investors.sql).
// Suspending uses Supabase Auth's ban: the person can't sign in or refresh a
// session; a token already in hand stops working when it expires (≤ 1 hour).
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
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

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST", code: "method" }, 405);

  const supaUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supaUrl, getServiceKey(), { auth: { persistSession: false } });
  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(supaUrl, getAnonKey(), { global: { headers: { Authorization: auth } } });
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
    // Sign them out now; otherwise an open session keeps working until its token ends.
    if (suspend) {
      const { error: se } = await admin.rpc("end_user_sessions", { _uid: target });
      if (se) console.error("[admin-users] end sessions:", se.message);
    }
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
