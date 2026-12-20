// ── Thesis v2 options ────────────────────────────────────────────────────────
// The words the thesis editor saves; update_my_investor_profile keeps only these
// (supabase/migrations/20261231420000_thesis_v2.sql), and thesis_terms_of maps the stages
// to deal stages exactly as THESIS_STAGE_DEALS does (test/investor-fits.test.ts).

export const INVESTOR_TYPES = ["VC", "Angel", "DFI", "Family Office", "Accelerator", "Corporate", "Impact fund"];

export type InvestorKind = "vc" | "angel" | "dfi" | "family_office" | "accelerator" | "cvc" | "impact_fund";
/** Same as SQL thesis_kind. */
export function investorKind(t: string | null | undefined): InvestorKind {
  const k = (t ?? "").replace(/[^a-zA-Z]/g, "").toLowerCase();
  const map: Record<string, InvestorKind> = {
    vc: "vc", venturecapital: "vc", angel: "angel", angelnetwork: "angel", dfi: "dfi", familyoffice: "family_office",
    accelerator: "accelerator", corporate: "cvc", cvc: "cvc", corporatevc: "cvc", impactfund: "impact_fund",
  };
  return map[k] ?? "vc";
}

export const THESIS_STAGES = [
  { value: "pre_seed", label: "Pre-Seed" },
  { value: "seed", label: "Seed" },
  { value: "series_a", label: "Series A" },
  { value: "series_b", label: "Series B" },
  { value: "series_c_plus", label: "Series C+" },
  { value: "growth", label: "Growth" },
];
export const THESIS_STAGE_DEALS: Record<string, string[]> = {
  pre_seed: ["Pre-Seed"], seed: ["Seed", "Pre-Series A"], series_a: ["Series A", "Pre-Series B"],
  series_b: ["Series B", "Pre-Series C"], series_c_plus: ["Series C", "Series D+"], growth: ["Growth"],
};
/** Sign-up stages ("Idea Stage", "Series A+") as precise stages, covering the same rounds. */
export function stagesFromSignup(old: string[] | null | undefined): string[] {
  const m: Record<string, string[]> = {
    "Idea Stage": ["pre_seed"], idea: ["pre_seed"], MVP: ["pre_seed"], mvp: ["pre_seed"], Seed: ["seed"], seed: ["seed"],
    "Series A+": ["series_a", "series_b", "series_c_plus", "growth"], series_a: ["series_a", "series_b", "series_c_plus", "growth"],
  };
  const keys = new Set((old ?? []).flatMap((s) => m[s] ?? []));
  return THESIS_STAGES.map((s) => s.value).filter((v) => keys.has(v));
}

export const THESIS_MODELS = [
  { value: "b2b", label: "B2B" }, { value: "b2c", label: "B2C" }, { value: "b2b2c", label: "B2B2C" },
  { value: "marketplace", label: "Marketplace" }, { value: "b2g", label: "Government (B2G)" },
];
export const THESIS_INSTRUMENTS = [
  { value: "equity", label: "Equity" }, { value: "convertible", label: "Convertible / SAFE" },
  { value: "debt", label: "Debt" }, { value: "grant", label: "Grants" },
];
export const THESIS_IMPACT = [
  { value: "climate", label: "Climate" }, { value: "financial_inclusion", label: "Financial inclusion" },
  { value: "health_access", label: "Health access" }, { value: "food_security", label: "Food security" },
  { value: "education_access", label: "Education access" }, { value: "jobs", label: "Jobs" },
  { value: "gender", label: "Gender" }, { value: "women_led", label: "Women-led" },
];

/** Comma-separated words → up to 10 distinct words of 2–40 letters (SQL thesis_words keeps the same). */
export function keywordList(s: string): string[] {
  const out: string[] = [];
  for (const w of s.split(",").map((x) => x.trim().toLowerCase())) {
    if (w.length >= 2 && w.length <= 40 && !out.includes(w)) out.push(w);
    if (out.length === 10) break;
  }
  return out;
}

export const labelOf = (list: { value: string; label: string }[], v: string) => list.find((x) => x.value === v)?.label ?? v;
