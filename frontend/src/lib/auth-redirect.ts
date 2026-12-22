// ── Where sign-in providers send the browser back ────────────────────────────
// The host that serves the published app (Lovable) answers deep links such as
// /auth/callback with a bare "Not Found" instead of the app, so OAuth and email
// links come back to the HOME page (always served) with ?auth=callback. Before the
// router mounts, we move the browser to /auth/callback client-side, keeping the
// #access_token=… fragment that Supabase appended.

export const AUTH_CALLBACK_PARAM = "auth";

export function authCallbackUrl(): string {
  return `${window.location.origin}/?${AUTH_CALLBACK_PARAM}=callback`;
}

/** Call once before rendering the app. Returns true if it rewrote the URL. */
export function rerouteAuthCallback(loc: Location = window.location, hist: History = window.history): boolean {
  if (loc.pathname !== "/") return false;
  const params = new URLSearchParams(loc.search);
  if (params.get(AUTH_CALLBACK_PARAM) !== "callback") return false;
  params.delete(AUTH_CALLBACK_PARAM);
  const rest = params.toString();
  hist.replaceState(hist.state, "", `/auth/callback${rest ? `?${rest}` : ""}${loc.hash}`);
  return true;
}

// ── Password reset links ─────────────────────────────────────────────────────
// Supabase sends the reset link back with #…&type=recovery and a session. Whichever
// page it lands on, move it to the page that sets the new password; otherwise the
// person is simply signed in and still doesn't know their password. A link that is
// too old comes back with #error… to the same address (?auth=reset).
export const RESET_PATH = "/reset-password";
export function passwordResetUrl(origin = window.location.origin): string {
  return `${origin}/?${AUTH_CALLBACK_PARAM}=reset`;
}

/** Call once before rendering the app, before rerouteAuthCallback. Returns true if it rewrote the URL. */
export function rerouteRecovery(loc: Location = window.location, hist: History = window.history): boolean {
  const recovery = new URLSearchParams(loc.hash.replace(/^#/, "")).get("type") === "recovery";
  const asked = loc.pathname === "/" && new URLSearchParams(loc.search).get(AUTH_CALLBACK_PARAM) === "reset";
  if (!recovery && !asked) return false;
  hist.replaceState(hist.state, "", `${RESET_PATH}${loc.hash}`);
  return true;
}

// ── Deep links that survive the host ─────────────────────────────────────────
// Same host limitation: any path other than "/" answers "Not Found" on a fresh page
// load. Links that leave the app (investor links, emails, new tabs) therefore point
// at the home page:
//   /?d=<token>        investor data room link; rendered at "/" so a reload works too
//   /?to=/some/path    any other page; moved to that path before the router mounts
export const DATAROOM_PARAM = "d";
export const GO_PARAM = "to";
const TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;

export function dataroomUrl(token: string, origin = window.location.origin): string {
  return `${origin}/?${DATAROOM_PARAM}=${encodeURIComponent(token)}`;
}
export function appUrl(path: string, origin = window.location.origin): string {
  return `${origin}/?${GO_PARAM}=${encodeURIComponent(path)}`;
}
/** The data room token in "/?d=<token>", or null. */
export function dataroomTokenFrom(search: string): string | null {
  const t = new URLSearchParams(search).get(DATAROOM_PARAM);
  return t && TOKEN_RE.test(t) ? t : null;
}

/** Call once before rendering the app. Moves "/?to=/path" to "/path". Returns true if it rewrote the URL. */
export function rerouteDeepLink(loc: Location = window.location, hist: History = window.history): boolean {
  if (loc.pathname !== "/") return false;
  const params = new URLSearchParams(loc.search);
  const to = params.get(GO_PARAM);
  // Same-origin paths only: "/x", never "//evil.com" or "/\\evil.com".
  if (!to || !to.startsWith("/") || to.startsWith("//") || to.startsWith("/\\")) return false;
  params.delete(GO_PARAM);
  const target = new URL(to, "https://app.invalid");
  if (target.origin !== "https://app.invalid") return false;
  for (const [k, v] of params) target.searchParams.append(k, v);
  hist.replaceState(hist.state, "", `${target.pathname}${target.search}${loc.hash || target.hash}`);
  return true;
}
