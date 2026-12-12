// ── Sign-in for the extension ───────────────────────────────────────────────
// Same VenturePrep accounts (Supabase Auth, email code). Storage:
//   • the Supabase session (1-hour access token + rotating refresh token) lives in
//     chrome.storage.local: extension-only storage that web pages can't read, kept
//     across browser restarts so the founder stays signed in. Refresh tokens rotate
//     on every use and are revoked on logout. Content scripts don't read it.
//   • the Gee session id lives next to it; the server can revoke it at any time.
// localStorage is never used.
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { PUBLISHABLE_KEY, SUPABASE_URL } from "./config";

const store = {
  async getItem(key: string) { const v = await chrome.storage.local.get(key); return (v[key] as string | undefined) ?? null; },
  async setItem(key: string, value: string) { await chrome.storage.local.set({ [key]: value }); },
  async removeItem(key: string) { await chrome.storage.local.remove(key); },
};

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  client ??= createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { storage: store, storageKey: "gee.auth", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: "implicit" },
  });
  return client;
}

const GEE_SESSION = "gee.session_id";
export async function geeSessionId(): Promise<string | null> {
  return ((await chrome.storage.local.get(GEE_SESSION))[GEE_SESSION] as string | undefined) ?? null;
}
export async function setGeeSessionId(id: string | null) {
  if (id) await chrome.storage.local.set({ [GEE_SESSION]: id }); else await chrome.storage.local.remove(GEE_SESSION);
}

export async function currentSession(): Promise<Session | null> {
  const { data } = await supabase().auth.getSession();
  return data.session;
}

export async function sendCode(email: string) {
  const { error } = await supabase().auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) {
    if (/signups? not allowed|not found|user/i.test(error.message)) throw new Error("There's no VenturePrep account with that email. Create one on VenturePrep first.");
    if (/rate|too many|seconds/i.test(error.message)) throw new Error("Please wait a minute before asking for another code.");
    throw new Error("Gee couldn't send the code. Check your connection and try again.");
  }
}

export async function verifyCode(email: string, code: string): Promise<Session> {
  const { data, error } = await supabase().auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.session) throw new Error("That code didn't work. Check it, or ask for a new one.");
  return data.session;
}

/** Ends the local sign-in (the server side is ended by POST /auth/logout first). */
export async function clearLocal() {
  await setGeeSessionId(null);
  try { await supabase().auth.signOut({ scope: "local" }); } catch { /* already gone */ }
  await chrome.storage.local.remove("gee.auth");
}
