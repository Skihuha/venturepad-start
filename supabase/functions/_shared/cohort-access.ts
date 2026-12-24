// ── Programmes: errors and the two-step rule, shared by the functions ────────
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { tokenAal } from "./admin-check.ts";

export class HttpError extends Error { constructor(public status: number, msg: string, public code?: string) { super(msg); } }

/** The refusals written in SQL are for people to read; anything else is ours to log. */
export function dbError(e: { code?: string; message: string }): Error {
  if (e.code === "42501") return new HttpError(403, e.message);
  if (e.code === "P0002") return new HttpError(404, e.message);
  if (e.code === "54000") return new HttpError(429, e.message, "rate_limited");
  if (e.code === "22023") return new HttpError(400, e.message);
  if (/^22/.test(e.code ?? "")) return new HttpError(400, "Check what you filled in and try again.");
  return new Error(`${e.code ?? ""} ${e.message}`);
}

/** Runs one SQL function as this person and turns a refusal into the right answer. */
export async function call<T>(admin: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw dbError(error);
  return data as T;
}

/** Programme admins read founders' work, so they sign in with a code when their cohort asks for it. */
export async function needTwoStep(admin: SupabaseClient, uid: string, authHeader: string | null): Promise<void> {
  if (tokenAal(authHeader) === "aal2") return;
  const { data, error } = await admin.from("cohort_members").select("cohorts!inner(require_two_step, status)").eq("user_id", uid).eq("role", "admin").is("left_at", null)
    .eq("cohorts.require_two_step", true).neq("cohorts.status", "archived").limit(1);
  if (error) throw new Error(`two-step: ${error.message}`);
  if (data?.length) throw new HttpError(403, "Programme admins sign in with two steps. Set it up in Settings, then sign in with your code.", "two_step");
}
