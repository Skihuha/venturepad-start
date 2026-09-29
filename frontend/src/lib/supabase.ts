import { createClient } from '@supabase/supabase-js';

// Fall back to placeholders so the app still renders when no backend is
// connected yet. Auth/data calls will fail until real env vars are set,
// but createClient('', '') throws and blanks the whole page.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) || 'placeholder-anon-key';

export const isSupabaseConfigured = Boolean(
  import.meta.env.VITE_SUPABASE_URL && (import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
);

// Use implicit flow for this pure React SPA.
// PKCE requires the code verifier to survive a full browser redirect, which is
// fragile in localStorage-only SPAs — "PKCE code verifier not found in storage"
// is the symptom. Implicit flow puts the access token directly in the URL hash,
// which Supabase's client parses automatically with no extra round-trip.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    flowType: 'implicit',
    persistSession: true,
    detectSessionInUrl: true,   // auto-parses #access_token=... on redirect
    autoRefreshToken: true,
  },
});
