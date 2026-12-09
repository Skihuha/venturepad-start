// ── Is this request from an admin? ───────────────────────────────────────────
// The same rule as the database's has_role(): admin role, plus the
// authenticator-app step (aal2) when Admin › Email › "two-step sign-in for
// admins" is on. Call only after auth.getUser() has verified the token.

/** The aal claim of a verified bearer token ("aal1" if missing). */
export function tokenAal(authHeader: string | null): string {
  try {
    const token = (authHeader ?? "").replace(/^Bearer\s+/i, "");
    const part = token.split(".")[1] ?? "";
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")));
    return typeof json?.aal === "string" ? json.aal : "aal1";
  } catch {
    return "aal1";
  }
}

// deno-lint-ignore no-explicit-any
export async function isAdminSession(admin: { rpc: (fn: string, args: Record<string, unknown>) => any }, userId: string, authHeader: string | null): Promise<boolean> {
  const { data, error } = await admin.rpc("is_admin_session", { _user_id: userId, _aal: tokenAal(authHeader) });
  if (error) { console.error("[admin-check]", error.message); return false; }
  return data === true;
}
