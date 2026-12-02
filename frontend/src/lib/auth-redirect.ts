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
