import { createClient } from '@supabase/supabase-js';
import { brokeredPreviewStorage } from '../../../src/integrations/supabase/previewAuthStorage';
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

function createSupabaseFetch(publishableKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    if (
      publishableKey.startsWith('sb_publishable_') &&
      headers.get('Authorization') === `Bearer ${publishableKey}`
    ) {
      headers.delete('Authorization');
    }

    headers.set('apikey', publishableKey);
    return fetch(input, { ...init, headers });
  };
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    fetch: createSupabaseFetch(supabaseAnonKey),
  },
  auth: {
    storage: brokeredPreviewStorage(),
    flowType: 'pkce',
    persistSession: true,
    detectSessionInUrl: true,
    autoRefreshToken: true,
  },
});
