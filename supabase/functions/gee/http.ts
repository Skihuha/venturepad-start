// ── gee: request context, errors, paging, audit, usage, idempotency ─────────
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import type { AccountState, DbAccountState } from "../_shared/gee/entitlement.ts";

// deno-lint-ignore no-explicit-any
export type Row = Record<string, any>;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Row) { super(message); }
}
export const notFound = (what = "That record") => new ApiError(404, "not_found", `${what} wasn't found.`);

export interface Ctx {
  req: Request;
  rid: string;
  admin: SupabaseClient;
  uid: string;
  /** Whose Vault MyGee writes from: the founder's own, or their team owner's (read-only). */
  vaultUid: string;
  team: { owner_id: string; owner_name: string | null } | null;
  email: string | null;
  jwt: string;
  authSessionId: string | null;
  session: Row | null;                // gee_sessions row (null only while registering)
  db: DbAccountState;
  state: AccountState;
  params: string[];
  query: URLSearchParams;
  body: unknown;
  today: string;
}

export const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-gee-session, idempotency-key, x-request-id",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Expose-Headers": "x-request-id",
  "Access-Control-Max-Age": "600",
};

export function json(body: unknown, status: number, rid: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store", "x-request-id": rid },
  });
}

export function paging(q: URLSearchParams): { page: number; limit: number; from: number; to: number } {
  const page = Math.max(1, Math.min(1000, Number(q.get("page")) || 1));
  const limit = Math.max(1, Math.min(20, Number(q.get("limit")) || 20));
  const from = (page - 1) * limit;
  return { page, limit, from, to: from + limit }; // one extra row tells whether there's more
}
export function paged<T>(rows: T[] | null, p: { page: number; limit: number }) {
  const list = rows ?? [];
  return { items: list.slice(0, p.limit), page: p.page, limit: p.limit, has_more: list.length > p.limit };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuidParam(v: string | undefined, what = "That record"): string {
  if (!v || !UUID.test(v)) throw notFound(what);
  return v.toLowerCase();
}

/** Database errors never reach the client: they are logged with the request id. */
export function dbFail(ctx: Ctx, where: string, error: { message?: string; code?: string } | null): never | void {
  if (!error) return;
  console.error(JSON.stringify({ rid: ctx.rid, where, db_error: error.code ?? "", msg: (error.message ?? "").slice(0, 200) }));
  throw new ApiError(500, "server_error", "Something went wrong on our side. Try again in a moment.");
}

/** Ids and counts only: never page text, answers or document contents. */
export async function audit(ctx: Ctx, action: string, target_type?: string, target_id?: string | null, meta: Row = {}) {
  const { error } = await ctx.admin.from("gee_audit_log").insert({ user_id: ctx.uid, action, target_type: target_type ?? null, target_id: target_id ?? null, meta, request_id: ctx.rid });
  if (error) console.warn(JSON.stringify({ rid: ctx.rid, where: "audit", msg: error.message }));
}

export async function usage(ctx: Ctx, row: { operation: string; units?: number; pass_id?: string | null; model?: string | null; prompt_version?: string | null;
  tokens_in_est?: number | null; tokens_out_est?: number | null; latency_ms?: number | null; status: "ok" | "failed" | "refunded" }) {
  const { error } = await ctx.admin.from("gee_usage").insert({ user_id: ctx.uid, request_id: ctx.rid, units: 0, ...row });
  if (error) console.warn(JSON.stringify({ rid: ctx.rid, where: "usage", msg: error.message }));
}

/** A handler result with a status other than 200. */
export class Reply { constructor(public status: number, public body: unknown) {} }

/** Replays the stored response when the same Idempotency-Key is sent again for the same route.
 *  A "pending" row (status 0) is written before the work starts: the primary key is the lock,
 *  so two copies of the same request sent at the same moment can't both run (and charge). */
export async function idempotent(ctx: Ctx, route: string, run: () => Promise<{ status: number; body: unknown }>): Promise<Reply> {
  const key = ctx.req.headers.get("idempotency-key")?.trim();
  if (!key) { const o = await run(); return new Reply(o.status, o.body); }
  if (key.length < 8 || key.length > 100) throw new ApiError(400, "bad_idempotency_key", "Idempotency-Key must be 8–100 characters.");
  const claim = await ctx.admin.from("gee_idempotency").insert({ user_id: ctx.uid, key, route, status: 0, response: {} });
  if (claim.error) {
    if (claim.error.code !== "23505") dbFail(ctx, "idempotency.claim", claim.error);
    const { data } = await ctx.admin.from("gee_idempotency").select("route,status,response,created_at").eq("user_id", ctx.uid).eq("key", key).maybeSingle();
    if (!data) throw new ApiError(409, "request_in_progress", "MyGee is still working on that. Wait a moment.");
    if (data.route !== route) throw new ApiError(409, "idempotency_key_reused", "That Idempotency-Key was already used for a different request.");
    if (data.status === 0) throw new ApiError(409, "request_in_progress", "MyGee is still working on that. Wait a moment.");
    return new Reply(data.status, data.response);
  }
  let out: { status: number; body: unknown };
  try { out = await run(); } catch (e) {
    await ctx.admin.from("gee_idempotency").delete().eq("user_id", ctx.uid).eq("key", key);
    throw e;
  }
  if (out.status < 500) await ctx.admin.from("gee_idempotency").update({ status: out.status, response: out.body }).eq("user_id", ctx.uid).eq("key", key);
  else await ctx.admin.from("gee_idempotency").delete().eq("user_id", ctx.uid).eq("key", key);
  return new Reply(out.status, out.body);
}

/** A product event for /admin/funnel (funnel_events). Names and small props only: never page text or answers. */
export async function track(ctx: Ctx, event: string, props: Row = {}) {
  const { error } = await ctx.admin.from("funnel_events").insert({ user_id: ctx.uid, event, props: { source: "gee", ...props } });
  if (error) console.warn(JSON.stringify({ rid: ctx.rid, where: "track", msg: error.message }));
}

// ── Extension versions ──────────────────────────────────────────────────────
/** "gee-extension/1.2.3" (or "gee-web/…") → "1.2.3". */
export function clientVersion(info: string | null): string | null {
  return /^gee-extension\/(\d+\.\d+\.\d+)/.exec(info ?? "")?.[1] ?? null;
}
/** -1, 0 or 1, comparing dotted versions numerically. */
export function compareVersions(a: string, b: string): number {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}
export function versionInfo() {
  return {
    min_version: Deno.env.get("GEE_MIN_EXTENSION") || null,
    latest_version: Deno.env.get("GEE_LATEST_EXTENSION") || null,
    update_url: Deno.env.get("GEE_STORE_URL") || null,
  };
}
