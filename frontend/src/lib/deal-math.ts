// ── Deal maths ───────────────────────────────────────────────────────────────
// One place for every number the Deal Interrogator shows: ownership after a round,
// SAFE / note conversion, the option-pool shuffle, exit payouts with liquidation
// preferences, loan cost and the raise a runway needs. The AI never does maths: it
// only reads terms out of documents; these functions turn terms into numbers, so the
// same deal shows the same numbers on every screen. Unit-tested in
// src/test/deal-math.test.ts.

export type Instrument = "safe" | "note" | "equity" | "loan";
export type AntiDilution = "none" | "broad_wa" | "narrow_wa" | "full_ratchet";

/** Everything a term sheet can say that changes money or control. null = not stated. */
export interface DealTerms {
  instrument: Instrument;
  currency: string;
  investor_name?: string | null;
  amount: number | null;                 // money in
  pre_money: number | null;              // priced round
  valuation_cap: number | null;          // SAFE / note
  cap_type?: "post" | "pre" | null;      // post-money SAFE (YC) or pre-money cap
  discount_pct: number | null;           // SAFE / note
  interest_pct: number | null;           // note / loan, per year
  term_months: number | null;            // note maturity / loan term
  mfn?: boolean | null;
  pro_rata?: boolean | null;
  option_pool_pct: number | null;        // target pool, % of post-money
  pool_pre_money?: boolean | null;       // pool created before the money (the "shuffle")
  liq_pref_multiple: number | null;      // 1 = 1x
  participating?: boolean | null;
  participation_cap?: number | null;     // e.g. 3 = capped at 3x
  anti_dilution?: AntiDilution | null;
  board_investor?: number | null;
  board_founder?: number | null;
  board_independent?: number | null;
  vesting_months?: number | null;
  vesting_cliff_months?: number | null;
  vesting_credit_months?: number | null; // time already served that counts
  dividends_pct?: number | null;
  cumulative_dividends?: boolean | null;
  redemption?: boolean | null;
  redemption_years?: number | null;
  drag_along?: boolean | null;
  no_shop_days?: number | null;
  protective_provisions?: string[] | null;
  governing_law?: string | null;
  holding_company?: string | null;       // where the company that issues shares sits
  security?: string | null;              // loan collateral / personal guarantee
}

/** Who owns the company before this deal, in % (fully diluted). */
export interface CapTable { founders: number; investors: number; pool: number }

export const EMPTY_TERMS: DealTerms = {
  instrument: "safe", currency: "USD", amount: null, pre_money: null, valuation_cap: null, cap_type: "post",
  discount_pct: null, interest_pct: null, term_months: null, option_pool_pct: null, liq_pref_multiple: null,
};
export const DEFAULT_CAP_TABLE: CapTable = { founders: 90, investors: 0, pool: 10 };

const pos = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** Normalise a cap table to fractions that sum to 1 (anything missing goes to founders). */
export function capFractions(c: CapTable) {
  const f = Math.max(0, c.founders), i = Math.max(0, c.investors), p = Math.max(0, c.pool);
  const sum = f + i + p || 100;
  return { founders: f / sum, investors: i / sum, pool: p / sum };
}

export interface RoundResult {
  ok: boolean;
  reason?: string;                       // why numbers can't be computed yet
  newInvestor: number;                   // fraction after the deal
  founders: number;
  priorInvestors: number;
  pool: number;
  postMoney: number | null;              // priced round / post-money SAFE
  effectivePreMoney: number | null;      // after the pool shuffle
  poolShuffleCost: number | null;        // value moved from existing holders into the pool
  convertsAt?: "cap" | "discount" | null;
  conversionValuation?: number | null;   // the valuation the SAFE / note converts at
  owed?: number | null;                  // note principal + interest at conversion
}

/**
 * Ownership right after the deal. SAFEs and notes are shown as converted at the next
 * priced round (`nextPreMoney`, the expected pre-money of that round) — the moment
 * they actually turn into shares.
 */
export function round(terms: DealTerms, cap: CapTable, nextPreMoney?: number | null): RoundResult {
  const c = capFractions(cap);
  const none = (reason: string): RoundResult => ({
    ok: false, reason, newInvestor: 0, founders: c.founders, priorInvestors: c.investors, pool: c.pool,
    postMoney: null, effectivePreMoney: null, poolShuffleCost: null,
  });
  if (terms.instrument === "loan") {
    return { ...none(""), ok: true, reason: undefined }; // a loan takes no shares
  }
  if (!pos(terms.amount)) return none("Enter the amount being invested.");

  if (terms.instrument === "equity") {
    if (!pos(terms.pre_money)) return none("Enter the pre-money valuation.");
    return pricedRound(terms.amount, terms.pre_money, c, terms.option_pool_pct, !!terms.pool_pre_money);
  }

  // SAFE / note: the share of the company the investor converts into.
  const owed = terms.instrument === "note" && pos(terms.interest_pct) && pos(terms.term_months)
    ? terms.amount * (1 + (terms.interest_pct / 100) * (terms.term_months / 12)) : terms.amount;
  const viaCap = pos(terms.valuation_cap)
    ? (terms.cap_type === "pre" ? terms.valuation_cap + owed : terms.valuation_cap) : null;
  const viaDiscount = pos(terms.discount_pct) && pos(nextPreMoney)
    ? nextPreMoney * (1 - terms.discount_pct / 100) + (terms.cap_type === "pre" ? owed : 0) : null;
  if (!viaCap && !viaDiscount) {
    return none(pos(terms.discount_pct) ? "Enter the next round's expected valuation to see the discount at work." : "Enter the valuation cap (or a discount and the next round's valuation).");
  }
  // The investor converts at whichever gives them more shares: the lower valuation.
  const conv = Math.min(viaCap ?? Infinity, viaDiscount ?? Infinity);
  const share = Math.min(owed / conv, 0.95);
  const rest = 1 - share;
  return {
    ok: true, newInvestor: share, founders: c.founders * rest, priorInvestors: c.investors * rest, pool: c.pool * rest,
    postMoney: terms.cap_type === "pre" ? null : conv, effectivePreMoney: null, poolShuffleCost: null,
    convertsAt: viaCap !== null && conv === viaCap ? "cap" : "discount", conversionValuation: conv, owed,
  };
}

function pricedRound(amount: number, pre: number, c: ReturnType<typeof capFractions>, poolTargetPct: number | null, poolPreMoney: boolean): RoundResult {
  // Work in shares: today's fully diluted company = 1 share.
  const post = pre + amount;
  const k = post / pre;
  const target = pos(poolTargetPct) ? poolTargetPct / 100 : 0;
  let newPoolShares = 0, investorShares: number, total: number;
  if (target > 0 && poolPreMoney) {
    // Pool topped up before the money, so the price per share drops and only existing holders pay for it.
    newPoolShares = Math.max(0, (target * k - c.pool) / (1 - target * k));
    const sharesBefore = 1 + newPoolShares;
    investorShares = amount / (pre / sharesBefore);
    total = sharesBefore + investorShares;
  } else {
    investorShares = amount / pre;
    total = 1 + investorShares;
    if (target > 0) {
      newPoolShares = Math.max(0, (target * total - c.pool) / (1 - target));
      total += newPoolShares;
    }
  }
  const pricePerShare = pre / (1 + (poolPreMoney ? newPoolShares : 0));
  const effectivePreMoney = poolPreMoney ? pricePerShare * 1 : pre; // what existing holders' shares are worth
  return {
    ok: true,
    newInvestor: investorShares / total,
    founders: c.founders / total,
    priorInvestors: c.investors / total,
    pool: (c.pool + newPoolShares) / total,
    postMoney: post,
    effectivePreMoney,
    poolShuffleCost: poolPreMoney ? pre - effectivePreMoney : 0,
  };
}

/** Ownership after a further round that sells `dilutionPct` of the company. */
export const afterNextRound = (fraction: number, dilutionPct = 20) => fraction * (1 - dilutionPct / 100);

export interface Payout { exit: number; founders: number; newInvestor: number; others: number; investorTakesPreference: boolean; debtRepaid: number }

/**
 * Who gets what if the company is sold for `exit`, right after this deal.
 * Preferred (this deal) is paid first; SAFEs/notes get the greater of their money back
 * or their converted share, as in the standard SAFE. Earlier investors are treated as
 * common (their own preferences are not modelled).
 */
export function payout(terms: DealTerms, r: RoundResult, exit: number): Payout {
  const base = { exit, debtRepaid: 0, investorTakesPreference: false };
  if (terms.instrument === "loan") {
    const debt = pos(terms.amount) ? Math.min(exit, terms.amount + loanCost(terms).interest) : 0;
    const left = exit - debt;
    const c = { founders: r.founders, others: r.priorInvestors + r.pool };
    const sum = c.founders + c.others || 1;
    return { ...base, debtRepaid: debt, newInvestor: 0, founders: left * c.founders / sum, others: left * c.others / sum };
  }
  if (!r.ok) return { ...base, founders: 0, newInvestor: 0, others: 0 };
  const amount = r.owed ?? terms.amount ?? 0;
  const commonShare = 1 - r.newInvestor;
  const split = (rest: number) => ({
    founders: commonShare > 0 ? rest * r.founders / commonShare : 0,
    others: commonShare > 0 ? rest * (r.priorInvestors + r.pool) / commonShare : 0,
  });
  const asCommon = exit * r.newInvestor;

  let investor: number;
  let tookPref = false;
  if (terms.instrument === "equity") {
    const mult = pos(terms.liq_pref_multiple) ? terms.liq_pref_multiple : 1;
    const pref = Math.min(exit, mult * amount);
    if (terms.participating) {
      let part = pref + (exit - pref) * r.newInvestor;
      if (pos(terms.participation_cap)) part = Math.min(part, terms.participation_cap * amount);
      investor = Math.max(part, asCommon);
      tookPref = part >= asCommon;
    } else {
      investor = Math.max(pref, asCommon);
      tookPref = pref > asCommon;
    }
  } else {
    investor = Math.max(Math.min(exit, amount), asCommon); // SAFE / note: money back or converted share
    tookPref = Math.min(exit, amount) > asCommon;
  }
  investor = Math.min(investor, exit);
  return { ...base, newInvestor: investor, investorTakesPreference: tookPref, ...split(exit - investor) };
}

/** Exit values worth showing: around 0.5x, 2x and 5x the post-money (or cap). */
export function suggestedExits(r: RoundResult, terms: DealTerms): number[] {
  const anchor = r.postMoney ?? r.conversionValuation ?? (pos(terms.pre_money) ? terms.pre_money : null) ?? (pos(terms.amount) ? terms.amount * 10 : 5_000_000);
  return [0.5, 2, 5].map((m) => roundNice(anchor * m));
}

export function roundNice(n: number): number {
  if (n <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

/** Monthly repayment and total interest of an amortising loan (or bullet if term unknown). */
export function loanCost(terms: Pick<DealTerms, "amount" | "interest_pct" | "term_months">) {
  if (!pos(terms.amount) || !pos(terms.interest_pct)) return { monthly: null as number | null, interest: 0, total: terms.amount ?? 0 };
  const n = pos(terms.term_months) ? Math.round(terms.term_months) : 12;
  const r = terms.interest_pct / 100 / 12;
  const monthly = terms.amount * r / (1 - Math.pow(1 + r, -n));
  const total = monthly * n;
  return { monthly, interest: total - terms.amount, total };
}

/** How much to raise to last `months` with a monthly burn, given cash in the bank and a 20% buffer. */
export function raiseForRunway(monthlyBurn: number, months: number, cashNow: number, bufferPct = 20): number {
  if (!(monthlyBurn > 0) || !(months > 0)) return 0;
  return Math.max(0, roundNice(monthlyBurn * months * (1 + bufferPct / 100) - Math.max(0, cashNow)));
}

/** Terms that differ between two versions of a deal, for "what changed". */
export function diffTerms(a: Partial<DealTerms>, b: Partial<DealTerms>): Array<{ key: keyof DealTerms; before: unknown; after: unknown }> {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof DealTerms>;
  const norm = (v: unknown) => (v === undefined || v === "" ? null : Array.isArray(v) ? JSON.stringify(v) : v);
  return [...keys].filter((k) => norm(a[k]) !== norm(b[k])).map((k) => ({ key: k, before: a[k] ?? null, after: b[k] ?? null }));
}

export function money(n: number | null | undefined, currency = "USD"): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const sym = currency === "USD" ? "$" : currency === "KES" ? "KSh " : currency === "NGN" ? "₦" : currency === "ZAR" ? "R" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : `${currency} `;
  const abs = Math.abs(n);
  const s = abs >= 1e9 ? `${(abs / 1e9).toFixed(abs >= 1e10 ? 0 : 1)}B` : abs >= 1e6 ? `${(abs / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`
    : abs >= 1e3 ? `${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k` : abs.toFixed(0);
  return `${n < 0 ? "-" : ""}${sym}${s.replace(/\.0+([MBk])$/, "$1").replace(/(\.\d*?)0+([MBk])$/, "$1$2")}`;
}
export const pct = (f: number | null | undefined, digits = 1) => (f === null || f === undefined || !Number.isFinite(f) ? "—" : `${(f * 100).toFixed(digits)}%`);
