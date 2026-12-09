// ── Rate limits for Edge Functions ───────────────────────────────────────────
// One limiter (SQL rl_hit) shared by every function: it records a hit and says
// whether it is allowed, safely when requests arrive at the same moment.
// If the database can't be reached the request is allowed (logged), so a
// limiter problem never takes a feature down.
// deno-lint-ignore-file no-explicit-any

export interface RateRule { key: string; limit: number; windowS: number }

/** Records one hit against each rule; false as soon as one is over its limit. */
export async function allow(admin: { rpc: (fn: string, args: Record<string, unknown>) => any }, ...rules: RateRule[]): Promise<boolean> {
  for (const r of rules) {
    try {
      const { data, error } = await admin.rpc("rl_hit", { _key: r.key, _limit: r.limit, _window_seconds: r.windowS });
      if (error) { console.warn("[rate-limit]", r.key, error.message); continue; }
      if (data === false) return false;
    } catch (e) {
      console.warn("[rate-limit]", r.key, String(e));
    }
  }
  return true;
}

/** Per-user daily ceiling, on top of each feature's hourly limit. */
export const daily = (feature: string, userId: string, limit: number): RateRule =>
  ({ key: `day:${feature}:${userId}`, limit, windowS: 86_400 });

/**
 * The whole app's AI calls per day (AI_DAILY_CALLS, default 3000): a ceiling on
 * cost if something loops or is abused. Uses the service key from the function's
 * own environment; skipped where there is none (tests, local scripts).
 */
export async function aiBudgetOk(): Promise<boolean> {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return true;
  const limit = Number(Deno.env.get("AI_DAILY_CALLS") ?? "3000") || 3000;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/rl_hit`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ _key: "ai:day", _limit: limit, _window_seconds: 86_400 }),
    });
    if (!res.ok) { console.warn("[ai-budget]", res.status); return true; }
    return (await res.json()) !== false;
  } catch (e) {
    console.warn("[ai-budget]", String(e));
    return true;
  }
}

/** The caller's address as the gateway passed it on ("unknown" if absent). */
export function clientIp(req: Request): string {
  const h = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for") ?? "";
  return h.split(",")[0].trim() || "unknown";
}

/**
 * Cloudflare Turnstile check for public forms. Switched on by setting
 * TURNSTILE_SECRET_KEY (and VITE_TURNSTILE_SITE_KEY in the web app); until then
 * every request passes and the per-address limits do the work.
 */
export async function humanCheck(token: unknown, ip: string): Promise<boolean> {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (!secret) return true;
  if (typeof token !== "string" || !token || token.length > 4096) return false;
  try {
    const form = new FormData();
    form.set("secret", secret); form.set("response", token);
    if (ip !== "unknown") form.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const j = await res.json().catch(() => ({}));
    return j?.success === true;
  } catch (e) {
    console.warn("[turnstile]", String(e));
    return true; // Cloudflare unreachable: don't lock real people out; limits still apply
  }
}
