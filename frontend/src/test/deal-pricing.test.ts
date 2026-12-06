import { describe, expect, it } from "vitest";
import { BENCHMARKS, dilutionBand, priceRound } from "@/lib/deal-pricing";
import { round, DEFAULT_CAP_TABLE, type DealTerms } from "@/lib/deal-math";

const base = { stage: "pre_seed" as const, monthly_revenue: null, growth_pct: null, raise: 300_000, currency: "USD", investors: "angels" as const, registered: "delaware" as const };

describe("priceRound", () => {
  it("turns the raise and a dilution band into a valuation range", () => {
    const r = priceRound(base);
    expect(r.ok).toBe(true);
    expect(r.band).toMatchObject({ low: 0.12, high: 0.2 });
    expect(r.postLow).toBe(1_500_000);   // 300k / 20%
    expect(r.postHigh).toBe(2_500_000);  // 300k / 12%
    expect(r.instrument).toBe("safe");
    expect(r.terms).toMatchObject({ instrument: "safe", amount: 300_000, cap_type: "post", valuation_cap: r.postMid });
    expect(r.foundersAfter[0]).toBeCloseTo(0.72);
    expect(r.foundersAfterNext[0]).toBeCloseTo(0.576);
  });
  it("lets fast growth sell less, and VC seed rounds price equity", () => {
    expect(dilutionBand({ stage: "seed", monthly_revenue: 20_000, growth_pct: 15 }).high).toBe(0.2);
    const r = priceRound({ ...base, stage: "seed", investors: "vc", raise: 1_000_000 });
    expect(r.instrument).toBe("equity");
    const t = { instrument: "equity", currency: "USD", ...r.terms } as DealTerms;
    const rr = round(t, DEFAULT_CAP_TABLE, null);
    expect(rr.ok).toBe(true);
    expect(rr.newInvestor).toBeGreaterThan(0.17);
    expect(rr.newInvestor).toBeLessThan(0.26);
  });
  it("suggests a loan only for impact funders with revenue, a note for local companies", () => {
    expect(priceRound({ ...base, investors: "dfi_or_impact", monthly_revenue: 5000 }).instrument).toBe("loan");
    expect(priceRound({ ...base, investors: "dfi_or_impact" }).instrument).toBe("safe");
    expect(priceRound({ ...base, registered: "local" }).instrument).toBe("note");
  });
  it("warns on rich multiples and needs a raise", () => {
    expect(priceRound({ ...base, raise: null }).ok).toBe(false);
    expect(priceRound({ ...base, monthly_revenue: 1000 }).warnings.length).toBe(1);
  });
  it("every benchmark carries a source, link and period", () => {
    for (const b of BENCHMARKS) expect(b.source && b.url.startsWith("https://") && b.period && b.value).toBeTruthy();
  });
});
