// ── Sign-in for the extension ───────────────────────────────────────────────
// Same VenturePrep accounts (Supabase Auth): Google, or a code sent by email. Storage:
//   • the Supabase session (1-hour access token + rotating refresh token) lives in
//     chrome.storage.local: extension-only storage that web pages can't read, kept
//     across browser restarts so the founder stays signed in. Refresh tokens rotate
//     on every use and are revoked on logout. Content scripts don't read it.
//   • the MyGee session id lives next to it; the server can revoke it at any time.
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
    auth: { storage: store, storageKey: "gee.auth", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: "pkce" },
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
    throw new Error("MyGee couldn't send the code. Check your connection and try again.");
  }
}

export async function verifyCode(email: string, code: string): Promise<Session> {
  const { data, error } = await supabase().auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.session) throw new Error("That code didn't work. Check it, or ask for a new one.");
  return data.session;
}

/**
 * Google: Chrome opens Google's account picker in its own window (chrome.identity), Supabase
 * sends the founder back to https://<extension-id>.chromiumapp.org/ with a one-time code
 * (PKCE: tokens never travel in a URL), and the code becomes a session here.
 * Google sign-in creates an account for an address VenturePrep hasn't seen. Such an account
 * isn't set up yet (sign-up asks for the founder's details, like the website's
 * /complete-profile step), so MyGee sends it to the website to finish and doesn't keep it.
 */
export async function signInWithGoogle(): Promise<Session> {
  const redirectTo = chrome.identity.getRedirectURL();
  const { data, error } = await supabase().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) throw new Error("MyGee couldn't start Google sign-in. Check your connection and try again.");
  let back: string | undefined;
  try { back = await chrome.identity.launchWebAuthFlow({ url: data.url, interactive: true }); }
  catch (e) {
    const why = String((e as Error)?.message ?? e);
    if (/did not approve|closed|cancel/i.test(why)) throw new Error("The Google window was closed before sign-in finished. Press Continue with Google to try again.");
    // Chrome allows one sign-in window per extension; a stuck one blocks the next until MyGee restarts
    throw new Error(`Chrome couldn't open Google sign-in (${why.slice(0, 120)}). Close any open Google sign-in window, reload MyGee in chrome://extensions, and try again, or use a code by email.`);
  }
  const u = new URL(back ?? "");
  const params = new URLSearchParams(u.hash.slice(1));
  u.searchParams.forEach((v, k) => params.set(k, v));
  if (params.get("error")) throw new Error("Google sign-in didn't finish. Try again, or use a code by email.");
  const code = params.get("code");
  if (!code) throw new Error("Google sign-in didn't finish. Try again, or use a code by email.");
  const { data: ex, error: exErr } = await supabase().auth.exchangeCodeForSession(code);
  if (exErr || !ex.session) throw new Error("Google sign-in didn't finish. Try again, or use a code by email.");
  if (await unfinishedSignup(ex.session)) {
    await clearLocal();
    throw new NewAccountError();
  }
  return ex.session;
}
/** New in the last day and no startup details yet: the website's sign-up isn't finished. */
async function unfinishedSignup(session: Session): Promise<boolean> {
  const created = Date.parse(session.user.created_at);
  if (!Number.isFinite(created) || Date.now() - created > 24 * 3600_000) return false;
  const { data, error } = await supabase().from("founder_profiles").select("startup_name, sector, stage").eq("user_id", session.user.id).maybeSingle();
  if (error) return false; // can't tell: let the server's own checks decide
  return !data || !(data.startup_name && data.sector && data.stage);
}
export class NewAccountError extends Error {
  constructor() { super("This Google account isn't set up on VenturePrep yet. Finish creating your account on VenturePrep (it takes a minute), then sign in to MyGee."); }
}

/** Ends the local sign-in (the server side is ended by POST /auth/logout first). */
export async function clearLocal() {
  await setGeeSessionId(null);
  try { await supabase().auth.signOut({ scope: "local" }); } catch { /* already gone */ }
  await chrome.storage.local.remove("gee.auth");
}
