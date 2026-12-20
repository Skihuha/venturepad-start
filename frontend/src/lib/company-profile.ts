// ── Company profile: one call for the page ───────────────────────────────────
// company_profile (supabase/migrations/20261231410000_company_profiles.sql): the company's
// facts, each with the words and the page they came from, rounds summary, investors across
// rounds, founders, similar companies and who backed them, articles, and what we don't know.
import { supabase } from "@/lib/supabase";

export interface CompanyFact { field: string; value: string; quote: string; source_url: string }
export interface CompanyInvestor { id: string; slug: string; name: string; type: string | null; hq_country: string | null; rounds: number; led: number; first_date: string | null; last_date: string | null; roles: string[] | null }
export interface SimilarCompany {
  slug: string; name: string; hq_country: string | null; one_liner: string | null;
  last_round: { id: string; date: string | null; stage: string | null; stage_estimated: boolean; amount_usd: number | null; leads: { slug: string; name: string }[] | null } | null;
}
export interface CompanyProfile {
  company: {
    id: string; slug: string; name: string; one_liner: string | null; description: string | null; website: string | null; logo_url: string | null;
    hq_country: string | null; hq_country_name: string | null; city: string | null; sectors: string[]; business_model: string | null;
    customers: string[]; revenue_models: string[]; women_led: boolean | null; impact: string[]; employee_count: number | null;
    founded_year: number | null; countries: string[]; regulator_licensed: boolean | null; regulator_country: string | null; checked_at: string | null;
  };
  facts: CompanyFact[];
  founders: { name: string; role: string | null; linkedin_url: string | null; source_url: string | null }[];
  summary: {
    rounds: number; sized: number; total_usd: number | null; largest_usd: number | null; first_date: string | null; last_date: string | null;
    months_since_last: number | null; last_stage: string | null; investors: number; leads: number; exited: boolean;
    market_gap_median: number | null; market_gap_pairs: number;
  };
  investors: CompanyInvestor[];
  similar: SimilarCompany[];
  articles: { url: string; site: string | null; date: string | null }[];
  corrections: { note: string; date: string }[];
  missing: string[];
}

export const companyProfile = async (idOrSlug: string): Promise<CompanyProfile | null> => {
  const { data, error } = await supabase.rpc("company_profile" as never, { _company: idOrSlug } as never);
  if (error) throw new Error(error.message || "Something went wrong");
  return (data as unknown as CompanyProfile) ?? null;
};

export const BUSINESS_MODEL_LABEL: Record<string, string> = {
  b2b: "Sells to businesses (B2B)", b2c: "Sells to consumers (B2C)", b2b2c: "Through businesses to consumers (B2B2C)",
  marketplace: "Marketplace", b2g: "Sells to governments (B2G)",
};
const WORDS: Record<string, string> = {
  smes: "small businesses", financial_institutions: "banks and lenders", health_providers: "health providers", logistics_firms: "logistics firms",
  ngos: "NGOs", transaction_fees: "transaction fees", product_sales: "product sales", pay_as_you_go: "pay-as-you-go",
  financial_inclusion: "financial inclusion", health_access: "health access", food_security: "food security", education_access: "education access",
};
/** "financial_inclusion" → "financial inclusion". */
export const word = (w: string) => WORDS[w] ?? w.replace(/_/g, " ");

/** The words behind a field, when we kept them. */
export function factFor(facts: CompanyFact[], field: string): CompanyFact | undefined {
  return facts.find((f) => f.field === field);
}

/** "Raised again after a median 17 months in our records; it has been 21." */
export function timingLine(s: CompanyProfile["summary"]): string | null {
  if (s.months_since_last == null || s.exited) return null;
  const base = `Last round ${s.months_since_last} ${s.months_since_last === 1 ? "month" : "months"} ago`;
  return s.market_gap_median != null && s.market_gap_pairs > 0
    ? `${base}. In our records, companies' next round came a median ${s.market_gap_median} months after the one before.`
    : `${base}.`;
}

export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
