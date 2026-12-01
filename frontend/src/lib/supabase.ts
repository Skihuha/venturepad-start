import { createClient } from '@supabase/supabase-js';

// ── Single backend: Lovable Cloud ────────────────────────────────────────────
// Every build must talk to the SAME Supabase project as Lovable's Google sign-in
// broker (supabase/config.toml → project bnqlbdlvxrhqebdmtrsp). A previous
// fallback pointed at the old Python backend's project (eeojaflz…), so any build
// without env vars signed users in against a different database than the one
// Google tokens were issued for. The fallback values below are the Lovable Cloud
// project's public URL and publishable key (safe to ship in browser code).
const LOVABLE_CLOUD_URL = 'https://bnqlbdlvxrhqebdmtrsp.supabase.co';
const LOVABLE_CLOUD_PUBLISHABLE_KEY = 'sb_publishable_AjVgzkPGS9ivLuM79g4Jsw_gGr3lsYb';

const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const envKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

if (!envUrl || !envKey) {
  console.warn('[supabase] VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY not set — using the Lovable Cloud defaults.');
} else if (!envUrl.includes('bnqlbdlvxrhqebdmtrsp')) {
  console.warn(`[supabase] VITE_SUPABASE_URL points at ${envUrl}, not the Lovable Cloud project. Google sign-in will not work against another project.`);
}

export const supabaseUrl = envUrl || LOVABLE_CLOUD_URL;
export const supabaseAnonKey = envKey || LOVABLE_CLOUD_PUBLISHABLE_KEY;

export const isSupabaseConfigured = true;

// Implicit flow for this pure React SPA. PKCE needs the code verifier to survive
// a full browser redirect, which is fragile in localStorage-only SPAs ("PKCE code
// verifier not found in storage"). The callback page still handles ?code= too.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    flowType: 'implicit',
    persistSession: true,
    detectSessionInUrl: true,
    autoRefreshToken: true,
  },
});
