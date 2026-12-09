// ── Return-to after sign-in ──────────────────────────────────────────────────
// ProtectedRoute sends signed-out visitors to /login with state.from. The
// path is kept in sessionStorage so it survives the Google OAuth redirect,
// and is read once after sign-in so people land where they were heading.

const KEY = "vp-return-to";

/** Only same-site app paths; never auth pages (avoids loops) or protocol-relative URLs. */
export function safeReturnPath(p: unknown): string | null {
  if (typeof p !== "string" || !p.startsWith("/") || p.startsWith("//")) return null;
  if (/^\/(login|signup|auth\/callback|complete-profile)(\/|\?|$)/.test(p)) return null;
  if (p === "/" ) return null;
  return p;
}

export function rememberReturnTo(p: unknown): void {
  const safe = safeReturnPath(p);
  try {
    if (safe) sessionStorage.setItem(KEY, safe);
  } catch { /* storage blocked */ }
}

/** Reads and clears the saved path. */
export function takeReturnTo(): string | null {
  try {
    const v = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return safeReturnPath(v);
  } catch {
    return null;
  }
}
