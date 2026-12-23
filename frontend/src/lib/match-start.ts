// ── "See who funds startups like mine" (homepage) ────────────────────────────
// Signed out: sign up or log in, then Investor Match opens. Signed in: straight there.
import { useAuthStore } from "@/stores/auth-store";

const MATCH = "/investor-agent";
const KEY = "vp-start-match";
const WEEK = 7 * 86_400_000;   // the confirmation email may be opened days later

/** Where the homepage's main button leads. */
export const useMatchHref = () => (useAuthStore((s) => s.isAuthenticated) ? MATCH : "/login?signup=1&from=investors");

export function rememberMatchStart() { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked */ } }
/** The founder's first page if they came in through that button (once, within a week). */
export function takeMatchStart(): string | null {
  try {
    const at = Number(localStorage.getItem(KEY));
    localStorage.removeItem(KEY);
    return at && Date.now() - at < WEEK ? MATCH : null;
  } catch { return null; }
}
