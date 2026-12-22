// ── data-api: read-only market data for Data licence keys ────────────────────
// GET /v1/openapi.json (no key) · /v1/deals · /v1/investors/{slug} · /v1/companies/{slug}
// · /v1/patterns/{key}. A key ("Authorization: Bearer vpd_…") is looked up by its SHA-256
// through data_api_resolve, which also checks the plan still includes the API. 60 calls a
// minute and 10,000 a day per key (_shared/rate-limit.ts). Only published rounds.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { allow } from "../_shared/rate-limit.ts";
import { logError } from "../_shared/error-log.ts";
import { withErrorCode } from "../_shared/respond.ts";
import { apiKeyFrom, apiPath, dealOut, isSlug, openapi, parseDealQuery, PATTERN_KEYS, sha256Hex } from "../_shared/data-api-core.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-api-key, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const DEAL_SELECT = "id, date_announced, stage, instrument, amount_usd, amount_original, currency, source_url, scope, " +
  "companies!deals_company_id_fkey!inner(name, slug, hq_country, sectors), deal_investors(role, investors(name, slug)), deal_sources(url)";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "GET") return json({ error: "Only GET" }, 405);
  const url = new URL(req.url);
  const path = apiPath(url.pathname);
  if (path === "/v1" || path === "/v1/openapi.json") {
    return json(openapi(`${Deno.env.get("SUPABASE_URL")}/functions/v1/data-api`));
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  const key = apiKeyFrom(req.headers);
  if (!key) return json({ error: "Send your API key: Authorization: Bearer vpd_…" }, 401);
  const { data: who, error: whoErr } = await admin.rpc("data_api_resolve", { _hash: await sha256Hex(key) });
  if (whoErr) { await logError("data-api", whoErr.message); return json({ error: "Try again shortly" }, 503); }
  if (!who) return json({ error: "Unknown or revoked key" }, 401);
  if (who.expired) return json({ error: "The plan behind this key has ended" }, 403);
  const kid = String(who.key_id);
  if (!(await allow(admin, { key: `data-api:m:${kid}`, limit: 60, windowS: 60 }, { key: `data-api:d:${kid}`, limit: 10_000, windowS: 86_400 }))) {
    return json({ error: "Rate limit: 60 a minute, 10,000 a day" }, 429);
  }

  try {
    if (path === "/v1/deals") {
      const q = parseDealQuery(url.searchParams);
      if ("error" in q) return json({ error: q.error }, 400);
      let ids: string[] | null = null;
      if (q.investor) {
        const { data: inv } = await admin.from("investors").select("id").eq("slug", q.investor).maybeSingle();
        if (!inv) return json({ error: "No investor with that slug" }, 404);
        let r = admin.from("deal_investors").select("deal_id").eq("investor_id", inv.id).limit(5000);
        if (q.lead_only) r = r.eq("role", "lead");
        const { data } = await r;
        ids = (data ?? []).map((x) => x.deal_id);
        if (!ids.length) return json({ deals: [], next_offset: null });
      }
      let s = admin.from("deals").select(DEAL_SELECT).eq("status", "published").order("date_announced", { ascending: false, nullsFirst: false });
      if (q.since) s = s.gte("date_announced", q.since);
      if (q.until) s = s.lte("date_announced", q.until);
      if (q.country) s = s.eq("companies.hq_country", q.country);
      if (q.sector) s = s.contains("companies.sectors", [q.sector]);
      if (q.stage) s = s.ilike("stage", q.stage);
      if (q.exits === "exclude") s = s.eq("scope", "startup");
      if (q.exits === "only") s = s.eq("scope", "exit");
      if (ids) s = s.in("id", ids.slice(0, 1000));
      const { data, error } = await s.range(q.offset, q.offset + q.limit - 1);
      if (error) throw new Error(error.message);
      const rows = (data ?? []).map(dealOut);
      return json({ deals: rows, next_offset: rows.length === q.limit ? q.offset + q.limit : null });
    }

    const m = path.match(/^\/v1\/(investors|companies|patterns)\/([^/]+)$/);
    if (m) {
      const [, kind, raw] = m;
      const id = decodeURIComponent(raw).toLowerCase();
      if (kind === "patterns") {
        if (!(PATTERN_KEYS as readonly string[]).includes(id)) return json({ error: "Unknown pattern" }, 404);
        const { data } = await admin.from("market_patterns").select("key, computed_at, result").eq("key", id).maybeSingle();
        return data ? json(data) : json({ error: "Not built yet; patterns are rebuilt nightly" }, 404);
      }
      if (!isSlug(id)) return json({ error: "Not found" }, 404);
      if (kind === "investors") {
        const { data: inv } = await admin.from("investors").select("id, name, slug, investor_type, hq_country, website, description").eq("slug", id).maybeSingle();
        if (!inv) return json({ error: "Not found" }, 404);
        const [{ data: years }, { data: co }] = await Promise.all([
          admin.from("investor_stats").select("year, rounds, rounds_led, sized_n, round_median_usd, local_rounds, foreign_rounds").eq("investor_id", inv.id).order("year"),
          admin.from("investor_relationships").select("rounds, led_other_joined, other_led_joined, last_on, other:investors!investor_relationships_other_id_fkey(name, slug)")
            .eq("investor_id", inv.id).order("rounds", { ascending: false }).limit(20),
        ]);
        const { id: _drop, ...profile } = inv;
        return json({
          ...profile, per_year: years ?? [],
          // deno-lint-ignore no-explicit-any
          co_investors: (co ?? []).map((c: any) => ({ ...(Array.isArray(c.other) ? c.other[0] : c.other), rounds: c.rounds, it_led_they_joined: c.led_other_joined, they_led_it_joined: c.other_led_joined, last_on: c.last_on })),
        });
      }
      const { data: co } = await admin.from("companies").select("id, name, slug, hq_country, sectors, website").eq("slug", id).maybeSingle();
      if (!co) return json({ error: "Not found" }, 404);
      const { data: deals } = await admin.from("deals").select(DEAL_SELECT).eq("company_id", co.id).eq("status", "published").order("date_announced");
      const { id: _drop, ...company } = co;
      return json({ ...company, rounds: (deals ?? []).map(dealOut).map(({ company: _c, ...r }) => r) });
    }
    return json({ error: "Not found. See /v1/openapi.json" }, 404);
  } catch (e) {
    await logError("data-api", (e as Error).message);
    return json({ error: "Something went wrong" }, 500);
  }
});
