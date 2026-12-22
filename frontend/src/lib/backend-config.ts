// ── Which backend this build talks to ────────────────────────────────────────
// ONE switch for the whole app. "own" is the Supabase project we control
// (VentureprepStart, eu-west-1). "lovable-cloud" is Lovable's managed project, kept
// as a fallback: set VITE_BACKEND=lovable-cloud (or change DEFAULT_BACKEND) to roll back.
//
// Hard-coded on purpose: Lovable injects its own VITE_SUPABASE_URL into builds, and
// an earlier build without env vars silently used yet another project. The values
// below are public (URL + publishable key), safe to ship in browser code.
//
// "staging" is a separate Supabase project for previews and local work, so nothing done
// there touches production data. Set on Vercel's Preview environment (or in .env.local):
//   VITE_BACKEND=staging, VITE_STAGING_SUPABASE_URL, VITE_STAGING_SUPABASE_KEY (publishable)
export type BackendId = "own" | "lovable-cloud" | "staging";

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
}

export const BACKENDS: Record<Exclude<BackendId, "staging">, BackendConfig> = {
  own: {
    id: "own",
    label: "VentureprepStart (own Supabase, eu-west-1)",
    supabaseUrl: "https://bujqxjqwhrisugtipdfn.supabase.co",
    publishableKey: "sb_publishable_9PqivgdUQycrLdMZJ-of5Q_d3p2tJEK",
    googleAuth: "supabase",
    googleClientId: "1085915721280-9923kq48n1t6d47tpqmaljtpuc5bodkd.apps.googleusercontent.com",
    functionRegion: "eu-west-1",
  },
  "lovable-cloud": {
    id: "lovable-cloud",
    label: "Lovable Cloud",
    supabaseUrl: "https://bnqlbdlvxrhqebdmtrsp.supabase.co",
    publishableKey: "sb_publishable_AjVgzkPGS9ivLuM79g4Jsw_gGr3lsYb",
    googleAuth: "lovable",
    googleClientId: null,
    functionRegion: null,
  },
};

const DEFAULT_BACKEND: BackendId = "own";

/** The staging project from its env vars. Throws when half set up: falling back would quietly use production. */
export function stagingBackend(url: string | undefined, key: string | undefined): BackendConfig {
  const u = (url ?? "").trim().replace(/\/$/, "");
  const k = (key ?? "").trim();
  if (!u || !k) throw new Error("VITE_BACKEND=staging needs VITE_STAGING_SUPABASE_URL and VITE_STAGING_SUPABASE_KEY");
  if (Object.values(BACKENDS).some((b) => b.supabaseUrl === u)) throw new Error("VITE_STAGING_SUPABASE_URL is a live project: staging needs its own");
  return { id: "staging", label: "Staging", supabaseUrl: u, publishableKey: k, googleAuth: "supabase", googleClientId: null, functionRegion: null };
}

function resolve(): BackendConfig {
  const requested = (import.meta.env.VITE_BACKEND as string | undefined)?.trim();
  if (requested === "staging") {
    return stagingBackend(import.meta.env.VITE_STAGING_SUPABASE_URL as string | undefined, import.meta.env.VITE_STAGING_SUPABASE_KEY as string | undefined);
  }
  if (requested === "own" || requested === "lovable-cloud") return BACKENDS[requested];
  return BACKENDS[DEFAULT_BACKEND];
}

export const backend = resolve();

/** Headers that pin an Edge Function call to the database's region. */
export function functionRegionHeaders(): Record<string, string> {
  return backend.functionRegion ? { "x-region": backend.functionRegion } : {};
}

/**
 * Base URL of the retired Python API: empty unless VITE_API_BASE_URL is set in local development
 * (a parked screen). Its server is gone. Never put a freed hosting address here: whoever
 * registers the name next would receive people's sign-in tokens.
 */
export const pythonApiBase: string = ((import.meta.env.DEV && (import.meta.env.VITE_API_BASE_URL as string | undefined)) || "").trim().replace(/\/$/, "");
