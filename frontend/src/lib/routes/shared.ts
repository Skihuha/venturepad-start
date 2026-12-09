// Shared helpers for the cloud routes.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export type Params = Record<string, string | number | undefined>;
export type Ctx = { url: URL; m: RegExpMatchArray; body: any };
export type Handler = (ctx: Ctx) => Promise<unknown>;

export const fail = (error: { message: string } | null) => {
  if (error) throw { detail: error.message, status_code: 500 };
};

// Tags may arrive as a JSON array or (older rows) a comma-separated string.
export const asTagList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((t): t is string => typeof t === "string")
  : typeof v === "string" ? v.split(",").map((t) => t.trim()).filter(Boolean)
  : [];

// Reads the signed-in user from the locally stored session (no network call).
// Authorization is still enforced server-side: every query carries the JWT and
// RLS checks it, so this is only used to know *who* to ask for.
export async function sessionUser() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
}

// Profile fetched by getMe moments ago; lets getSettings skip a duplicate
// round trip right after sign-in. Cleared whenever settings are saved.
let recentProfile: { id: string; at: number; row: any } | null = null;
export const getRecentProfile = () => recentProfile;
export const setRecentProfile = (v: typeof recentProfile) => { recentProfile = v; };

export async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user?.id;
  if (!id) throw { detail: "Please sign in", status_code: 401 };
  return id;
}

/** Calls an Edge Function and turns its {error} into the {detail} pages expect. */
export async function callFunction<T = any>(name: string, body: unknown, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { headers: functionRegionHeaders(), body });
  if (error) {
    let detail = fallback;
    let status = 500;
    let code: string | undefined;
    try {
      const ctx = (error as any).context;
      status = ctx?.status ?? 500;
      const j = await ctx?.json();
      detail = j?.error || detail;
      code = typeof j?.code === "string" ? j.code : undefined;
    } catch { /* keep default */ }
    throw { detail, status_code: status, ...(code ? { code } : {}) };
  }
  return data as T;
}
