// ── The project's own Supabase keys ─────────────────────────────────────────
// Supabase gives every function its keys: SUPABASE_SECRET_KEYS and SUPABASE_PUBLISHABLE_KEYS
// (JSON, name → sb_secret_… / sb_publishable_…) and the older JWT keys SUPABASE_SERVICE_ROLE_KEY
// and SUPABASE_ANON_KEY, which stop working once the legacy keys are switched off.
// The new ones are used when present. Setting the function secret USE_LEGACY_KEYS=1 goes back
// to the old ones without a deploy (only while the legacy keys are still switched on).

function fromJson(name: string, prefix: string): string | null {
  try {
    const all = JSON.parse(Deno.env.get(name) ?? "null");
    if (!all || typeof all !== "object") return null;
    const values = [(all as Record<string, unknown>).default, ...Object.values(all)];
    return (values.find((v) => typeof v === "string" && v.startsWith(prefix)) as string | undefined) ?? null;
  } catch { return null; }
}
const legacy = () => Deno.env.get("USE_LEGACY_KEYS") === "1";

/** Full access, server only: skips row rules. Never send it to a browser. "" when not set. */
export function serviceKey(): string {
  return (!legacy() && fromJson("SUPABASE_SECRET_KEYS", "sb_secret_")) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}
/** The public key, for calls made as the signed-in user. "" when not set. */
export function anonKey(): string {
  return (!legacy() && fromJson("SUPABASE_PUBLISHABLE_KEYS", "sb_publishable_")) || Deno.env.get("SUPABASE_ANON_KEY") || "";
}
