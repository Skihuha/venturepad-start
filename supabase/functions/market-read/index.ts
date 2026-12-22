// ── market-read: Market lists and profiles for signed-in people ─────────────
// Body: { route, query?, key? }. route is one of ROUTES; query is the page's own
// query string (sector=…&page=2); key is the slug or id in profile routes.
// The tables behind the Market are closed to browsers (review 2026-12, D1); this
// function reads them with the service key and limits each person to
// HOURLY reads an hour and DAILY a day, so nobody can copy the whole database.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { allow, daily } from "../_shared/rate-limit.ts";
import { logError } from "../_shared/error-log.ts";
import { withErrorCode } from "../_shared/respond.ts";
import { serveWithCors } from "../_shared/cors.ts";
import { marketRead } from "../_shared/market-read.ts";

export const HOURLY = 150;
export const DAILY = 600;
export const ROUTES = [
  "deals", "companies", "company", "insights", "market-signals", "role-signals", "raising-like-you", "map",
  "directory", "investor", "investors-all",
] as const;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const userDb = createClient(url, getAnonKey(), {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false },
  });
  const { data: { user } } = await userDb.auth.getUser();
  if (!user) return json({ error: "Sign in to see the Market", code: "auth_required" }, 401);
  const { data: viewer } = await userDb.rpc("can_view_graph");
  if (viewer !== true) return json({ error: "Sign in as a founder, advisor or investor to see the Market" }, 403);

  const b = await req.json().catch(() => ({}));
  const route = String(b.route ?? "") as typeof ROUTES[number];
  if (!ROUTES.includes(route)) return json({ error: "Unknown Market view" }, 400);
  const query = typeof b.query === "string" ? b.query.slice(0, 1000) : "";
  const key = typeof b.key === "string" ? b.key.slice(0, 200) : "";
  if ((route === "company" || route === "investor") && !key) return json({ error: "Which one?" }, 400);

  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const ok = await allow(admin, { key: `market_read:${user.id}`, limit: HOURLY, windowS: 3600 }, daily("market_read", user.id, DAILY));
  if (!ok) return json({ error: "You've looked at a lot of the Market today. Try again tomorrow, or ask us about a data plan.", code: "rate_limited" }, 429);

  const h = marketRead(admin, userDb, user.id);
  const ctx = { url: new URL(`https://market.local/?${query.replace(/^\?/, "")}`), m: ["", key] as unknown as RegExpMatchArray };
  try {
    const out = await ({
      "deals": h.marketIntelDeals, "companies": h.marketIntelCompanies, "company": h.marketIntelCompanyById,
      "insights": h.marketIntelInsights, "market-signals": () => h.marketIntelMarketSignals(), "role-signals": h.marketIntelRoleSignals,
      "raising-like-you": h.marketIntelRaisingLikeYou, "map": () => h.marketIntelMap(), "directory": h.investorDirectory,
      "investor": h.investorProfile, "investors-all": h.allInvestorsLegacy,
    } as Record<string, (c: typeof ctx) => Promise<unknown>>)[route](ctx);
    return json(out);
  } catch (e) {
    const err = e as { detail?: string; status_code?: number; message?: string };
    if (err?.status_code && err.status_code < 500) return json({ error: err.detail ?? "Not found" }, err.status_code);
    await logError("market-read", err?.detail ?? err?.message ?? String(e), { route }, user.id);
    return json({ error: "The Market couldn't load. Try again in a minute." }, 500);
  }
});
