// ── Which backend this build talks to ────────────────────────────────────────
// ONE switch for the whole app. "own" is the Supabase project we control
// (VentureprepStart, eu-west-1). "lovable-cloud" is Lovable's managed project, kept
// as a fallback: set VITE_BACKEND=lovable-cloud (or change DEFAULT_BACKEND) to roll back.
//
// Hard-coded on purpose: Lovable injects its own VITE_SUPABASE_URL into builds, and
// an earlier build without env vars silently used yet another project. The values
// below are public (URL + publishable key), safe to ship in browser code.
export type BackendId = "own" | "lovable-cloud";

export interface BackendConfig {
  id: BackendId;
  label: string;
  supabaseUrl: string;
  publishableKey: string;
  /** Google sign-in: Supabase's own OAuth, or Lovable's broker (only works on Lovable Cloud). */
  googleAuth: "supabase" | "lovable";
  /** Google web client ID (public; the one in Supabase → Auth → Google). Powers the "Sign in with Google" prompt. */
  googleClientId: string | null;
  /** Run Edge Functions next to the database (null = nearest to the user). */
  functionRegion: string | null;
  /** Python API (Render). Used when VITE_API_BASE_URL isn't set. */
  pythonApiBase: string;
}

export const BACKENDS: Record<BackendId, BackendConfig> = {
  own: {
    id: "own",
    label: "VentureprepStart (own Supabase, eu-west-1)",
    supabaseUrl: "https://bujqxjqwhrisugtipdfn.supabase.co",
    publishableKey: "sb_publishable_9PqivgdUQycrLdMZJ-of5Q_d3p2tJEK",
    googleAuth: "supabase",
    googleClientId: "1085915721280-9923kq48n1t6d47tpqmaljtpuc5bodkd.apps.googleusercontent.com",
    functionRegion: "eu-west-1",
    pythonApiBase: "https://ventureprep-v.onrender.com/api/v1",
  },
  "lovable-cloud": {
    id: "lovable-cloud",
    label: "Lovable Cloud",
    supabaseUrl: "https://bnqlbdlvxrhqebdmtrsp.supabase.co",
    publishableKey: "sb_publishable_AjVgzkPGS9ivLuM79g4Jsw_gGr3lsYb",
    googleAuth: "lovable",
    googleClientId: null,
    functionRegion: null,
    pythonApiBase: "/api/v1",
  },
};

const DEFAULT_BACKEND: BackendId = "own";

function resolve(): BackendConfig {
  const requested = (import.meta.env.VITE_BACKEND as string | undefined)?.trim();
  if (requested === "own" || requested === "lovable-cloud") return BACKENDS[requested];
  return BACKENDS[DEFAULT_BACKEND];
}

export const backend = resolve();

/** Headers that pin an Edge Function call to the database's region. */
export function functionRegionHeaders(): Record<string, string> {
  return backend.functionRegion ? { "x-region": backend.functionRegion } : {};
}

/** Base URL of the Python API (Render). VITE_API_BASE_URL overrides it. */
export const pythonApiBase: string = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || backend.pythonApiBase).replace(/\/$/, "");

/**
 * Wake the Python API (Render free plan sleeps after ~15 idle minutes and takes
 * 30–60 s to start). Fired in the background when a signed-in user is present,
 * at most every 10 minutes, so the server is up by the time they start an agent.
 * A no-cors GET to /health: no credentials, no response needed.
 */
let lastWake = 0;
export function wakePythonApi(): void {
  const now = Date.now();
  if (now - lastWake < 10 * 60_000 || typeof fetch === "undefined") return;
  lastWake = now;
  const origin = pythonApiBase.replace(/\/api\/v\d+$/, "");
  if (!/^https?:\/\//.test(origin)) return; // relative /api (dev proxy): nothing to wake
  fetch(`${origin}/health`, { mode: "no-cors", cache: "no-store" }).catch(() => { /* best effort */ });
}
