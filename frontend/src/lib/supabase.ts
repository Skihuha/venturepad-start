import { createClient } from '@supabase/supabase-js';
import { backend } from '@/lib/backend-config';

// ── Single backend ───────────────────────────────────────────────────────────
// The project is chosen in lib/backend-config.ts (default: our own Supabase
// project). Lovable-injected VITE_SUPABASE_* values are deliberately ignored:
// they point at Lovable Cloud, and builds without them previously fell back to a
// third project, so users could sign in against a different database depending on
// how the site was built.
export const supabaseUrl = backend.supabaseUrl;
export const supabaseAnonKey = backend.publishableKey;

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
