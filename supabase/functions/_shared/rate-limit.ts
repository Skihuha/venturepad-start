// ── Rate limits for Edge Functions ───────────────────────────────────────────
// One limiter (SQL rl_hit) shared by every function: it records a hit and says
// whether it is allowed, safely when requests arrive at the same moment.
// If the database can't be reached the request is allowed (logged), so a
// limiter problem never takes a feature down.
// deno-lint-ignore-file no-explicit-any

import { serviceKey as getServiceKey } from "./keys.ts";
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
 * AI calls per day, in two budgets (review 2026-12, B3): background jobs (news reading,
 * feeds, crawls: BACKGROUND_AI_AGENTS) may use AI_BACKGROUND_DAILY_CALLS (default 2000);
 * everything together stays under AI_DAILY_CALLS (default 3500). So a busy news day can
 * never use up what founders' tools need. Uses the function's own service key; skipped
 * where there is none (tests, local scripts).
 */
export const BACKGROUND_AI_AGENTS = new Set([
  "deal-radar", "opportunities-feeds", "opportunities-verify", "events-feed", "graph-crawl", "graph-snapshot",
  "gee-checks", "whatsapp-digest", "market-alerts", "email-sweep", "founder-nudges", "opportunity-reminders",
]);

export function aiBudgets(env: (k: string) => string | undefined = (k) => Deno.env.get(k)) {
  const total = Number(env("AI_DAILY_CALLS") ?? "3500") || 3500;
  const background = Math.min(total, Number(env("AI_BACKGROUND_DAILY_CALLS") ?? "2000") || 2000);
  return { total, background };
}

async function hit(url: string, key: string, rlKey: string, limit: number): Promise<boolean> {
  try {
    const res = await fetch(`${url}/rest/v1/rpc/rl_hit`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ _key: rlKey, _limit: limit, _window_seconds: 86_400 }),
    });
    if (!res.ok) { console.warn("[ai-budget]", res.status); return true; }
    return (await res.json()) !== false;
  } catch (e) {
    console.warn("[ai-budget]", String(e));
    return true;
  }
}

export async function aiBudgetOk(agent?: string | null): Promise<boolean> {
  const url = Deno.env.get("SUPABASE_URL");
  const key = getServiceKey();
  if (!url || !key) return true;
  const b = aiBudgets();
  if (agent && BACKGROUND_AI_AGENTS.has(agent) && !(await hit(url, key, "ai:day:background", b.background))) return false;
  return hit(url, key, "ai:day", b.total);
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
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: AbortSignal.timeout(8_000) });
    const j = await res.json().catch(() => ({}));
    return j?.success === true;
  } catch (e) {
    console.warn("[turnstile]", String(e));
    return true; // Cloudflare unreachable: don't lock real people out; limits still apply
  }
}
