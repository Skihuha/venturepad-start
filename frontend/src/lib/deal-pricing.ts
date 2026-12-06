// ── "Price my round": 5 questions → instrument, a valuation range, ownership ──
// Deterministic. The valuation range is NOT a market benchmark: it is maths — the
// raise divided by how much of the company founders usually sell at this stage. The
// only external numbers are in BENCHMARKS, each with its source, link and period.
// No source publishes a reliable median valuation for African pre-seed / seed rounds,
// so we don't show one.
import { afterNextRound, roundNice, type DealTerms } from "@/lib/deal-math";

export type PriceStage = "idea" | "pre_seed" | "seed" | "series_a";
export type Investors = "angels" | "accelerator" | "vc" | "dfi_or_impact" | "not_sure";
export type Registered = "local" | "delaware" | "mauritius_uk_other" | "not_sure";

export interface PriceInputs {
  stage: PriceStage;
  monthly_revenue: number | null;   // in `currency`
  growth_pct: number | null;        // month on month, %
  raise: number | null;             // in `currency`
  currency: string;
  investors: Investors;
  registered: Registered;
  founders_pct?: number;            // founders' share today (default 90)
}

export interface Benchmark { label: string; value: string; source: string; url: string; period: string }

/** Sourced, dated figures only. Shown with their source; check the source before quoting them. */
export const BENCHMARKS: Benchmark[] = [
  {
    label: "Median seed round: share of the company sold",
    value: "19.5%",
    source: "Carta, analysis of 5,118 priced seed rounds (mostly US companies)",
    url: "https://carta.com/data/linkedin-seed-dilution-30-percent-under-10/",
    period: "published August 2025",
  },
  {
    label: "Seed rounds selling 30% or more",
    value: "fewer than 10%",
    source: "Carta, same analysis",
    url: "https://carta.com/data/linkedin-seed-dilution-30-percent-under-10/",
    period: "published August 2025",
  },
  {
    label: "Median African tech deal size (all stages)",
    value: "about US$1 million",
    source: "Briter Bridges, Africa Venture Pulse 2025",
    url: "https://briterbridges.com/",
    period: "January–August 2025",
  },
  {
    label: "Average African seed round (rounds of US$200k+)",
    value: "about US$1.7 million",
    source: "Partech, 2025 Africa Tech Venture Capital Report",
    url: "https://partechpartners.com/africa-reports/2025-africa-tech-venture-capital-report",
    period: "full year 2025",
  },
];

/** Share of the company to sell: [low, high] as fractions. */
export function dilutionBand(i: Pick<PriceInputs, "stage" | "monthly_revenue" | "growth_pct">): { low: number; high: number; why: string } {
  const rev = (i.monthly_revenue ?? 0) > 0;
  const fast = rev && (i.growth_pct ?? 0) >= 10;
  switch (i.stage) {
    case "idea":
      return { low: 0.1, high: 0.15, why: "Before a product, raise small (friends, angels, an accelerator) and sell little — 10–15%." };
    case "pre_seed":
      return fast ? { low: 0.1, high: 0.15, why: "Paying customers growing 10%+ a month lets you sell less." }
        : { low: 0.12, high: 0.2, why: "A typical pre-seed sells 12–20%. Selling 30% or more this early hurts every later round." };
    case "seed":
      return fast ? { low: 0.15, high: 0.2, why: "Strong growth puts you below the ~20% seed median." }
        : { low: 0.18, high: 0.25, why: "The median seed round sells about 20%; 25% is the top of normal." };
    case "series_a":
      return fast ? { low: 0.15, high: 0.2, why: "Series A usually sells 15–25%; your growth puts you at the lower end." }
        : { low: 0.18, high: 0.25, why: "Series A usually sells 15–25%." };
  }
}

export interface PriceResult {
  ok: boolean;
  reason?: string;
  instrument: DealTerms["instrument"];
  instrumentWhy: string;
  band: { low: number; high: number; why: string };
  /** Post-money valuation range implied by the raise and the band (high valuation ↔ low dilution). */
  postLow: number; postHigh: number; preLow: number; preHigh: number; postMid: number;
  foundersNow: number; foundersAfter: [number, number]; foundersAfterNext: [number, number];
  terms: Partial<DealTerms>;
  script: string[];
  warnings: string[];
}

export function priceRound(i: PriceInputs): PriceResult {
  const band = dilutionBand(i);
  const founders = Math.min(100, Math.max(1, i.founders_pct ?? 90)) / 100;
  const warnings: string[] = [];
  const { instrument, why } = pickInstrument(i);
  const base = { instrument, instrumentWhy: why, band, foundersNow: founders, warnings };
  if (!i.raise || i.raise <= 0) {
    return { ...base, ok: false, reason: "Add how much you want to raise.", postLow: 0, postHigh: 0, preLow: 0, preHigh: 0, postMid: 0, foundersAfter: [founders, founders], foundersAfterNext: [founders, founders], terms: {}, script: [] };
  }
  const raise = i.raise;
  const postLow = roundNice(raise / band.high), postHigh = roundNice(raise / band.low);
  const postMid = roundNice(raise / ((band.low + band.high) / 2));
  const after: [number, number] = [founders * (1 - band.high), founders * (1 - band.low)];
  const next: [number, number] = [afterNextRound(after[0]), afterNextRound(after[1])];

  const annualRev = (i.monthly_revenue ?? 0) * 12;
  if (annualRev > 0 && postMid / annualRev > 40) warnings.push(`That valuation is over 40× your yearly revenue. Expect investors to push it down unless you're growing very fast.`);
  if (i.stage === "idea" && raise > 250_000 && i.currency === "USD") warnings.push("Raising more than about US$250k before you have a product is hard. Consider a smaller first cheque to get to a working product.");
  if (i.currency === "USD" && i.stage === "seed" && raise > 3_000_000) warnings.push("That is larger than most African seed rounds (Partech's 2025 average is about US$1.7M).");

  const terms: Partial<DealTerms> = {
    instrument, currency: i.currency, amount: raise,
    ...(instrument === "equity" ? { pre_money: roundNice(postMid - raise), option_pool_pct: 10, pool_pre_money: false, liq_pref_multiple: 1, participating: false, anti_dilution: "broad_wa", pro_rata: true }
      : instrument === "safe" ? { valuation_cap: postMid, cap_type: "post", discount_pct: 20, mfn: false, pro_rata: false }
      : instrument === "note" ? { valuation_cap: postMid, cap_type: "post", discount_pct: 20, interest_pct: 8, term_months: 24 }
      : { interest_pct: null, term_months: 36 }),
  };
  const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const priceWord = instrument === "equity" ? `a pre-money valuation of ${i.currency} ${fmt(postMid - raise)}` : `a ${i.currency} ${fmt(postMid)} post-money valuation cap`;
  const script = [
    `"We're raising ${i.currency} ${fmt(raise)} on ${instrument === "equity" ? "priced equity" : instrument === "safe" ? "a SAFE" : instrument === "note" ? "a convertible note" : "a loan"} at ${priceWord}."`,
    `"That gives us about ${i.stage === "idea" ? "12" : "18"} months to reach [the milestone that gets you the next round]."`,
    i.monthly_revenue ? `"We're at ${i.currency} ${fmt(i.monthly_revenue)} a month${i.growth_pct ? `, growing ${i.growth_pct}% month on month` : ""}."` : `"Here's what we've proven so far: [your strongest evidence]."`,
    `If they push on price: "What would you need to see to get comfortable at that number?" — don't drop the price in the first meeting.`,
  ];
  return { ...base, ok: true, postLow, postHigh, preLow: roundNice(postLow - raise), preHigh: roundNice(postHigh - raise), postMid, foundersAfter: after, foundersAfterNext: next, terms, script };
}

function pickInstrument(i: PriceInputs): { instrument: DealTerms["instrument"]; why: string } {
  if (i.investors === "dfi_or_impact" && (i.monthly_revenue ?? 0) > 0 && i.stage !== "idea") {
    return { instrument: "loan", why: "Development and impact funders often lend to businesses with revenue. A loan costs no shares — but you must repay it, so only borrow against steady revenue." };
  }
  if (i.stage === "seed" && i.investors === "vc" || i.stage === "series_a") {
    return { instrument: "equity", why: "Larger rounds led by a VC are usually priced: you agree a valuation and sell shares, with a full set of investor terms." };
  }
  if (i.registered === "delaware") {
    return { instrument: "safe", why: "A post-money SAFE is the standard first cheque for a Delaware company: fast, cheap, no interest or repayment date." };
  }
  if (i.registered === "local") {
    return { instrument: "note", why: "For a company registered at home, a convertible note is well understood by local lawyers and courts. A SAFE can work too — ask a local lawyer to adapt it." };
  }
  return { instrument: "safe", why: "Early rounds are usually SAFEs or convertible notes: quick to agree and you set the price later. Check with a lawyer which works where your company is registered." };
}
