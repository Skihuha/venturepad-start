// Build-time settings (scripts/build.mjs). The publishable key is public by design:
// it identifies the project, and every protected call still needs the founder's own
// sign-in. No secret is ever bundled into the extension.
declare const __GEE_SUPABASE_URL__: string;
declare const __GEE_PUBLISHABLE_KEY__: string;
declare const __GEE_SITE_URL__: string;
declare const __GEE_VERSION__: string;

export const SUPABASE_URL = __GEE_SUPABASE_URL__;
export const PUBLISHABLE_KEY = __GEE_PUBLISHABLE_KEY__;
export const SITE_URL = __GEE_SITE_URL__;
export const VERSION = __GEE_VERSION__;
export const API_BASE = `${SUPABASE_URL}/functions/v1/gee/v1`;
