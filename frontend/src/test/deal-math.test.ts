import { describe, expect, it } from "vitest";
import {
  EMPTY_TERMS, round, payout, loanCost, raiseForRunway, diffTerms, money, afterNextRound, type DealTerms,
} from "@/lib/deal-math";
import { checkClauses, topAsks, verdict } from "@/lib/deal-clauses";

const T = (t: Partial<DealTerms>): DealTerms => ({ ...EMPTY_TERMS, ...t });
const solo = { founders: 100, investors: 0, pool: 0 };

describe("round", () => {
  it("post-money SAFE: amount ÷ cap", () => {
    const r = round(T({ instrument: "safe", amount: 500_000, valuation_cap: 5_000_000, cap_type: "post" }), { founders: 90, investors: 0, pool: 10 });
    expect(r.newInvestor).toBeCloseTo(0.1);
    expect(r.founders).toBeCloseTo(0.81);
    expect(r.pool).toBeCloseTo(0.09);
    expect(r.convertsAt).toBe("cap");
  });
  it("note with pre-money cap adds interest to what converts", () => {
    const r = round(T({ instrument: "note", amount: 100_000, valuation_cap: 2_000_000, cap_type: "pre", interest_pct: 8, term_months: 12 }), solo);
    expect(r.owed).toBeCloseTo(108_000);
    expect(r.newInvestor).toBeCloseTo(108_000 / 2_108_000);
  });
  it("discount wins when the next round is priced low", () => {
    const r = round(T({ amount: 1_000_000, valuation_cap: 20_000_000, discount_pct: 20 }), solo, 10_000_000);
    expect(r.convertsAt).toBe("discount");
    expect(r.newInvestor).toBeCloseTo(0.125);
  });
  it("explains what's missing", () => {
    expect(round(T({ amount: 1000 }), solo).ok).toBe(false);
    expect(round(T({ instrument: "equity", amount: 1000 }), solo).reason).toMatch(/pre-money/);
  });
  it("priced round without a pool", () => {
    const r = round(T({ instrument: "equity", amount: 1_000_000, pre_money: 4_000_000 }), { founders: 90, investors: 10, pool: 0 });
    expect(r.newInvestor).toBeCloseTo(0.2);
    expect(r.founders).toBeCloseTo(0.72);
    expect(r.postMoney).toBe(5_000_000);
  });
  it("pre-money pool shuffle: only existing holders pay", () => {
    const r = round(T({ instrument: "equity", amount: 2_000_000, pre_money: 8_000_000, option_pool_pct: 10, pool_pre_money: true }), solo);
    expect(r.newInvestor).toBeCloseTo(0.2);
    expect(r.pool).toBeCloseTo(0.1);
    expect(r.founders).toBeCloseTo(0.7);
    expect(r.effectivePreMoney).toBeCloseTo(7_000_000);
    expect(r.poolShuffleCost).toBeCloseTo(1_000_000);
  });
  it("post-money pool: everyone is diluted", () => {
    const r = round(T({ instrument: "equity", amount: 2_000_000, pre_money: 8_000_000, option_pool_pct: 10, pool_pre_money: false }), solo);
    expect(r.newInvestor).toBeCloseTo(0.18);
    expect(r.pool).toBeCloseTo(0.1);
    expect(r.founders).toBeCloseTo(0.72);
  });
  it("next round dilution", () => expect(afterNextRound(0.72, 20)).toBeCloseTo(0.576));
});

describe("payout", () => {
  const eq = T({ instrument: "equity", amount: 1_000_000, pre_money: 4_000_000, liq_pref_multiple: 1 });
  const cap = { founders: 90, investors: 10, pool: 0 };
  it("1x non-participating: money back in a small exit, converts in a big one", () => {
    const r = round(eq, cap);
    const small = payout(eq, r, 3_000_000);
    expect(small.newInvestor).toBeCloseTo(1_000_000);
    expect(small.investorTakesPreference).toBe(true);
    expect(small.founders).toBeCloseTo(1_800_000);
    const big = payout(eq, r, 20_000_000);
    expect(big.newInvestor).toBeCloseTo(4_000_000);
    expect(big.founders).toBeCloseTo(14_400_000);
  });
  it("participating preference is paid twice", () => {
    const t = { ...eq, participating: true };
    const p = payout(t, round(t, cap), 3_000_000);
    expect(p.newInvestor).toBeCloseTo(1_400_000);
    expect(p.founders).toBeCloseTo(1_440_000);
  });
  it("participation cap limits the double dip", () => {
    const t = { ...eq, participating: true, participation_cap: 1.2 };
    expect(payout(t, round(t, cap), 3_000_000).newInvestor).toBeCloseTo(1_200_000);
  });
  it("SAFE gets the greater of its money back or its share", () => {
    const t = T({ amount: 500_000, valuation_cap: 5_000_000 });
    expect(payout(t, round(t, solo), 2_000_000).newInvestor).toBeCloseTo(500_000);
    expect(payout(t, round(t, solo), 50_000_000).newInvestor).toBeCloseTo(5_000_000);
  });
  it("loans are repaid before shareholders", () => {
    const t = T({ instrument: "loan", amount: 100_000, interest_pct: 12, term_months: 12 });
    const p = payout(t, round(t, solo), 1_000_000);
    expect(p.debtRepaid).toBeGreaterThan(100_000);
    expect(p.founders).toBeCloseTo(1_000_000 - p.debtRepaid);
  });
});

describe("helpers", () => {
  it("loan cost", () => {
    const c = loanCost({ amount: 120_000, interest_pct: 12, term_months: 12 });
    expect(c.monthly).toBeCloseTo(10_661.85, 1);
    expect(c.interest).toBeCloseTo(7_942.26, 1);
  });
  it("raise for runway", () => expect(raiseForRunway(50_000, 18, 100_000)).toBe(980_000));
  it("diff", () => {
    expect(diffTerms(T({ discount_pct: 20 }), T({ discount_pct: 25 }))).toEqual([{ key: "discount_pct", before: 20, after: 25 }]);
    expect(diffTerms(T({}), T({}))).toEqual([]);
  });
  it("money", () => {
    expect(money(2_500_000)).toBe("$2.5M");
    expect(money(1_000_000)).toBe("$1M");
    expect(money(1_250_000)).toBe("$1.25M");
    expect(money(15_000)).toBe("$15k");
    expect(money(12_500_000, "KES")).toBe("KSh 12.5M");
  });
});

describe("clauses", () => {
  const cap = { founders: 90, investors: 0, pool: 10 };
  it("standard seed SAFE is all standard", () => {
    const c = checkClauses(T({ amount: 500_000, valuation_cap: 5_000_000, discount_pct: 20, mfn: true }), cap);
    expect(c.every((x) => x.rating === "standard" || x.rating === "info")).toBe(true);
    expect(verdict(c).tone).toBe("good");
    expect(topAsks(c)).toEqual([]);
  });
  it("tough equity terms are flagged worst first", () => {
    const c = checkClauses(T({
      instrument: "equity", amount: 2_000_000, pre_money: 3_000_000, liq_pref_multiple: 2, participating: true,
      anti_dilution: "full_ratchet", option_pool_pct: 15, pool_pre_money: true, board_investor: 2, board_founder: 1,
      protective_provisions: ["Hiring of employees earning over $50k", "Issuing new shares"],
    }), cap);
    expect(c[0].rating).toBe("walk_away");
    const keys = c.filter((x) => x.rating === "walk_away").map((x) => x.key);
    expect(keys).toEqual(expect.arrayContaining(["ownership", "liq_pref", "anti_dilution", "board", "vetoes"]));
    expect(topAsks(c)).toHaveLength(3);
    expect(verdict(c).tone).toBe("bad");
  });
});
