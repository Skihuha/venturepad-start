// ── Investor Home › Rounds that fit your thesis ──────────────────────────────
// From investor_fits (supabase/migrations/20261231390000_thesis_alerts.sql): startup rounds
// of the last 30 days in the thesis, each with why it fits (thesis_fit), companies whose
// latest round was 12–24 months ago, how long companies in our records took between rounds,
// and the thesis alert (thesis_alert_set; the email is market-alerts, kind 'thesis').
// Thesis v2 (20261231420000_thesis_v2.sql) adds sections by kind of investor: small and
// early rounds (angels, accelerators), fund closes and DFI co-investment (DFIs), and
// companies matching strategic words (corporates).
import { supabase } from "@/lib/supabase";

export interface Fit {
  score: number; sector: string | null; place: string | null; stage: string | null; stage_estimated: boolean;
  no_lead: boolean; share: number | null; small: boolean; why: string;
}
export interface FitRound { id: string; company: string; slug: string; country: string | null; amount_usd: number | null; date: string; leads: string | null; one_liner?: string | null; fit: Fit }
/** Angels and accelerators: rounds ≤ $1M, Pre-Seed or grants, or companies founded in the last two years (90 days). */
export interface EarlyRound { id: string; company: string; slug: string; country: string | null; amount_usd: number | null; date: string; one_liner: string | null; founded_year: number | null; fit: Fit }
/** DFIs, impact funds, family offices, fund investors: funds announced in 180 days (fund_news). */
export interface FundClose { title: string; amount_usd: number | null; url: string | null; date: string | null; investor: string | null; slug: string | null; hq_country: string | null; type: string | null }
export interface Named { slug: string; name: string; type?: string }
export interface DfiRound { id: string; company: string; slug: string; country: string | null; amount_usd: number | null; date: string; instrument: string | null; dfis: Named[] | null; private: Named[] | null }
export interface DfiRounds { total: number; with_private: number; debt: number; rows: DfiRound[] }
/** Corporates (anyone with strategic words): companies whose latest round in 3 years matches the words. */
export interface StrategicMatch { company: string; slug: string; country: string | null; one_liner: string | null; words: string[] | null; date: string; stage: string | null; amount_usd: number | null }
export interface RaisedBefore {
  id: string; company: string; slug: string; country: string | null; amount_usd: number | null; date: string; months: number;
  leads: string | null; stage: string | null; stage_estimated: boolean;
}
export interface Gap { pairs: number; p25: number | null; median: number | null; p75: number | null }
export interface ThesisTerms { sector_labels: string[]; stage_labels: string[]; place_labels: string[]; cheque_min: number | null; cheque_max: number | null }
export type AlertFrequency = "daily" | "weekly";
export type ThesisKind = "vc" | "angel" | "dfi" | "family_office" | "accelerator" | "cvc" | "impact_fund";
export interface Fits {
  has_thesis: boolean; thesis: ThesisTerms | null; today: string; kind?: ThesisKind;
  early?: EarlyRound[]; fund_closes?: FundClose[]; dfi_rounds?: DfiRounds; strategic?: StrategicMatch[];
  page?: number; page_size?: number; total?: number; this_week?: number; no_lead?: number;
  rounds?: FitRound[]; raised_before?: RaisedBefore[]; raised_before_total?: number; gap?: Gap | null; alert?: AlertFrequency | null;
}

const fail = (e: { message?: string } | null) => { if (e) throw new Error(e.message || "Something went wrong"); };

export const fitsApi = {
  get: async (page = 0): Promise<Fits> => {
    const { data, error } = await supabase.rpc("investor_fits" as never, { _page: page } as never);
    fail(error);
    const f = data as unknown as Fits;
    const n = (x: unknown) => Number(x ?? 0);
    return { ...f, total: n(f.total), this_week: n(f.this_week), no_lead: n(f.no_lead), raised_before_total: n(f.raised_before_total) };
  },
  setAlert: async (frequency: AlertFrequency | "off"): Promise<AlertFrequency | null> => {
    const { data, error } = await supabase.rpc("thesis_alert_set" as never, { _frequency: frequency } as never);
    fail(error);
    return (data as unknown as AlertFrequency | null) ?? null;
  },
};

/** The reasons as chips; "the article names no lead" is the one an investor acts on, so it is marked. */
export function fitChips(fit: Fit): { text: string; flag: boolean }[] {
  return fit.why.split(" · ").filter(Boolean).map((t) => ({ text: t, flag: t === "the article names no lead" }));
}

/** Which extra sections Home shows, in order, for each kind of investor. */
export function kindSections(kind: ThesisKind | undefined): ("early" | "picks" | "rounds" | "raised" | "dfi" | "funds" | "strategic")[] {
  switch (kind) {
    case "angel": case "accelerator": return ["early", "picks", "rounds", "strategic", "raised"];
    case "dfi": case "impact_fund": return ["rounds", "dfi", "funds", "strategic", "raised"];
    case "family_office": return ["rounds", "funds", "strategic", "raised"];
    case "cvc": return ["strategic", "rounds", "raised"];
    default: return ["rounds", "raised", "funds", "strategic"];
  }
}

/** "In our records, companies raised again after 14 months (middle half: 11–24 months; 133 companies)." */
export function gapLine(g: Gap | null | undefined): string | null {
  if (!g || !g.pairs || g.median == null) return null;
  const range = g.p25 != null && g.p75 != null ? ` (middle half: ${g.p25}–${g.p75} months)` : "";
  return `In our records, a company's next round came a median ${g.median} months after the one before${range}, from ${g.pairs} pairs of rounds.`;
}

export function thesisLine(t: ThesisTerms | null | undefined): string {
  if (!t) return "";
  return [t.sector_labels.join(", "), t.stage_labels.join(", "), t.place_labels.join(", ") || "All of Africa"].filter(Boolean).join(" · ");
}
