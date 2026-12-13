// ── Paths after sign-in ──────────────────────────────────────────────────────
// Sign-in always opens the role's home screen (a fresh session never resumes
// the page someone was on when they were signed out). safeReturnPath still
// vets in-app links such as notification targets.

const KEY = "vp-return-to";
/** Only same-site app paths; never auth pages (avoids loops) or protocol-relative URLs. */
export function safeReturnPath(p: unknown): string | null {
  if (typeof p !== "string" || !p.startsWith("/") || p.startsWith("//")) return null;
  if (/^\/(login|signup|auth\/callback|complete-profile)(\/|\?|$)/.test(p)) return null;
  if (p === "/" ) return null;
  return p;
}

/** Clears a path saved by an older build. */
export function forgetReturnTo(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
