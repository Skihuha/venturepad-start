import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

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
