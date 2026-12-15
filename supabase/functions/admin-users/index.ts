// ── admin-users ─────────────────────────────────────────────────────────────
// Admin › All users. Admins only (two-step rule included, see _shared/admin-check).
//   POST { action: "list", page }             → { users: [...], page, has_more }
//   POST { action: "suspend", user_id }       → bans sign-in and ends their sessions
//   POST { action: "unsuspend", user_id }
// Suspending uses Supabase Auth's ban: the person can't sign in or refresh a
// session; a token already in hand stops working when it expires (≤ 1 hour).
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST", code: "method" }, 405);

  const supaUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supaUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(supaUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Sign in as an admin", code: "auth" }, 401);
  if (!(await isAdminSession(admin, user.id, auth))) return json({ error: "Admins only", code: "forbidden" }, 403);

  let body: { action?: string; page?: number; user_id?: string } = {};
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

  return json({ error: "Unknown action", code: "bad_request" }, 400);
});
