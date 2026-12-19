// ── data-api: request checks and the OpenAPI description (read-only market data) ──
// Pure functions, tested in data-api-core_test.ts; the handler is data-api/index.ts.

export const PATTERN_KEYS = [
  "lead_follower", "syndicates", "graduation", "lead_market", "local_foreign", "momentum",
  "fund_cycle", "round_sizes", "time_between", "instruments", "demand_supply",
] as const;

export interface DealQuery {
  since: string | null; until: string | null; country: string | null; sector: string | null; stage: string | null;
  investor: string | null; lead_only: boolean; limit: number; offset: number;
  /** Acquisitions and listings: kept (default), left out, or alone. */
  exits?: "include" | "exclude" | "only";
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;

/** Path after the function name: "/data-api/v1/deals" and "/functions/v1/data-api/v1/deals" → "/v1/deals". */
export function apiPath(pathname: string): string {
  return pathname.replace(/^\/(functions\/v1\/)?data-api/, "").replace(/\/+$/, "") || "/";
}

/** The key from "Authorization: Bearer vpd_…" or "X-Api-Key: vpd_…"; null when missing or malformed. */
export function apiKeyFrom(headers: Headers): string | null {
  const raw = headers.get("x-api-key") ?? headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const k = raw.trim();
  return /^vpd_[0-9a-f]{64}$/.test(k) ? k : null;
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function isSlug(s: string): boolean { return SLUG.test(s); }

/** Filters for /v1/deals; an error message instead when a value is wrong. */
export function parseDealQuery(p: URLSearchParams): DealQuery | { error: string } {
  const day = (k: string) => {
    const v = p.get(k);
    if (v == null || v === "") return null;
    return DAY.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined;
  };
  const since = day("since"), until = day("until");
  if (since === undefined || until === undefined) return { error: "since and until are dates: YYYY-MM-DD" };
  const country = p.get("country")?.trim().toUpperCase() || null;
  if (country && !/^[A-Z]{2}$/.test(country)) return { error: "country is a two-letter code, e.g. KE" };
  const sector = p.get("sector")?.trim() || null;
  if (sector && sector.length > 60) return { error: "sector is too long" };
  const stage = p.get("stage")?.trim() || null;
  if (stage && stage.length > 40) return { error: "stage is too long" };
  const investor = p.get("investor")?.trim().toLowerCase() || null;
  if (investor && !SLUG.test(investor)) return { error: "investor is an investor's slug" };
  const limit = Number(p.get("limit") ?? 50), offset = Number(p.get("offset") ?? 0);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) return { error: "limit is 1 to 100" };
  if (!Number.isInteger(offset) || offset < 0 || offset > 100_000) return { error: "offset is 0 to 100000" };
  const exits = (p.get("exits") ?? "include").trim().toLowerCase();
  if (!["include", "exclude", "only"].includes(exits)) return { error: "exits is include, exclude or only" };
  return { since, until, country, sector, stage, investor, lead_only: p.get("lead_only") === "true", limit, offset, exits: exits as DealQuery["exits"] };
}

/** One round as the API returns it, from a deals row with its company, investors and sources. */
// deno-lint-ignore no-explicit-any
export function dealOut(d: any) {
  const c = Array.isArray(d.companies) ? d.companies[0] : d.companies;
  // deno-lint-ignore no-explicit-any
  const inv = (d.deal_investors ?? []).map((x: any) => ({ ...(Array.isArray(x.investors) ? x.investors[0] : x.investors), role: x.role }))
    // deno-lint-ignore no-explicit-any
    .filter((x: any) => x?.name);
  // deno-lint-ignore no-explicit-any
  const sources = [...new Set([...(d.deal_sources ?? []).map((s: any) => s.url), d.source_url].filter(Boolean))];
  return {
    id: d.id, date: d.date_announced, type: d.scope === "exit" ? "exit" : "round", stage: d.stage, instrument: d.instrument,
    amount_usd: d.amount_usd, amount_original: d.amount_original ?? null, currency: d.currency ?? null,
    company: c ? { name: c.name, slug: c.slug, country: c.hq_country, sectors: c.sectors ?? [] } : null,
    // deno-lint-ignore no-explicit-any
    leads: inv.filter((x: any) => x.role === "lead").map((x: any) => ({ name: x.name, slug: x.slug })),
    // deno-lint-ignore no-explicit-any
    investors: inv.filter((x: any) => x.role !== "lead").map((x: any) => ({ name: x.name, slug: x.slug, role: x.role })),
    sources,
  };
}

export function openapi(serverUrl: string) {
  const err = { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
  const q = (name: string, description: string, schema: Record<string, unknown> = { type: "string" }) => ({ name, in: "query", required: false, description, schema });
  return {
    openapi: "3.1.0",
    info: {
      title: "VenturePrep market data API", version: "1.0.0",
      description: "Read-only African startup funding data: published rounds with their sources, investor and company profiles, and patterns. " +
        "Send your key as `Authorization: Bearer vpd_…`. 60 requests a minute and 10,000 a day per key. How the data is collected: /methodology.",
    },
    servers: [{ url: serverUrl }],
    security: [{ bearer: [] }],
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
      schemas: { Error: { type: "object", properties: { error: { type: "string" }, code: { type: "string" } } } },
    },
    paths: {
      "/v1/deals": {
        get: {
          summary: "Published rounds, newest first",
          parameters: [
            q("since", "From this date (YYYY-MM-DD)"), q("until", "Up to this date (YYYY-MM-DD)"), q("country", "Company country, ISO two-letter code"),
            q("sector", "Sector as written in the data, e.g. Fintech"), q("stage", "Round, e.g. Seed, Series A"), q("investor", "Investor slug"),
            q("lead_only", "With investor: only rounds it led", { type: "boolean" }),
            q("exits", "Acquisitions and listings: include (default), exclude or only", { type: "string", enum: ["include", "exclude", "only"] }), q("limit", "1–100, default 50", { type: "integer" }),
            q("offset", "Rows to skip", { type: "integer" }),
          ],
          responses: { "200": { description: "Rounds; next_offset when there may be more" }, "400": err, "401": err, "429": err },
        },
      },
      "/v1/investors/{slug}": {
        get: { summary: "An investor: profile, rounds per year, co-investors", parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Investor" }, "404": err } },
      },
      "/v1/companies/{slug}": {
        get: { summary: "A company and its rounds in order", parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Company" }, "404": err } },
      },
      "/v1/patterns/{key}": {
        get: { summary: "A market pattern, rebuilt nightly; every number with its n",
          parameters: [{ name: "key", in: "path", required: true, schema: { type: "string", enum: [...PATTERN_KEYS] } }],
          responses: { "200": { description: "Pattern" }, "404": err } },
      },
    },
  };
}
