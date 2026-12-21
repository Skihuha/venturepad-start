// ── Market Intelligence on Lovable Cloud ─────────────────────────────────────
// Route handlers for /market-intel/* and /investors/*, registered in
// cloud-routes.ts. The investor, company and deal tables are read on the server
// by the `market-read` Edge Function (logic in supabase/functions/_shared/
// market-read.ts), which limits how much one person can read (review 2026-12).
// Countries (ref_countries) are still read here: other pages use them.
import { supabase } from "@/lib/supabase";
import { callFunction } from "@/lib/routes/shared";

type Ctx = { url: URL; m: RegExpMatchArray; body: any };

// ── Countries & regions ──────────────────────────────────────────────────────
export const REGION_LABELS: Record<string, string> = {
  AFRICA: "Pan-Africa", EAST_AFRICA: "East Africa", WEST_AFRICA: "West Africa", NORTH_AFRICA: "North Africa",
  SOUTHERN_AFRICA: "Southern Africa", CENTRAL_AFRICA: "Central Africa", GLOBAL: "Global", EMERGING_MARKETS: "Emerging markets",
};

interface CountryRow { iso2: string; name: string; region: string; aliases: string[] }
let countriesPromise: Promise<CountryRow[]> | null = null;

export function loadCountries(): Promise<CountryRow[]> {
  if (!countriesPromise) {
    countriesPromise = Promise.resolve(supabase.from("ref_countries").select("iso2, name, region, aliases"))
      .then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as CountryRow[];
      })
      .catch((e) => {
        countriesPromise = null; // retry next time
        throw { detail: e?.message || "Could not load countries", status_code: 503 };
      });
  }
  return countriesPromise;
}

export async function countryName(code: string | null | undefined): Promise<string> {
  if (!code) return "";
  if (REGION_LABELS[code]) return REGION_LABELS[code];
  const c = (await loadCountries()).find((r) => r.iso2 === code);
  return c?.name ?? code;
}

/** Accepts an ISO2 code, a country name or an alias; returns ISO2 (or null). */
export async function toIso2(value: string | null | undefined): Promise<string | null> {
  if (!value) return null;
  const v = value.trim();
  if (REGION_LABELS[v.toUpperCase()]) return v.toUpperCase();
  const rows = await loadCountries();
  const lower = v.toLowerCase();
  const hit = rows.find((r) => r.iso2 === v.toUpperCase() || r.name.toLowerCase() === lower || r.aliases.some((a) => a.toLowerCase() === lower));
  return hit?.iso2 ?? null;
}


// ── Market reads (server) ────────────────────────────────────────────────────
const read = (route: string, url?: URL, key?: string) =>
  callFunction("market-read", { route, query: url ? url.search.replace(/^\?/, "") : "", key }, "The Market couldn't load. Try again in a minute.");

export const marketIntelDeals = ({ url }: Ctx) => read("deals", url);
export const marketIntelCompanies = ({ url }: Ctx) => read("companies", url);
export const marketIntelRaisingLikeYou = ({ url }: Ctx) => read("raising-like-you", url);
export const marketIntelCompanyById = ({ url, m }: Ctx) => read("company", url, decodeURIComponent(m[1]));
export const marketIntelInsights = ({ url }: Ctx) => read("insights", url);
export const marketIntelMarketSignals = () => read("market-signals");
export const marketIntelRoleSignals = ({ url }: Ctx) => read("role-signals", url);
export const marketIntelMap = () => read("map");
export const investorDirectory = ({ url }: Ctx) => read("directory", url);
export const investorProfile = ({ url, m }: Ctx) => read("investor", url, decodeURIComponent(m[1]));
export const allInvestorsLegacy = ({ url }: Ctx): Promise<{ items: any[]; source: string; total: number; page: number }> => read("investors-all", url);
