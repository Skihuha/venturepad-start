import { describe, it, expect } from "vitest";
import { computeRoleSignals, canonicalStage, stageBucket, sectorMatches, describeChange, type SignalDeal } from "@/lib/market-signals";

const NOW = Date.parse("2026-12-01T00:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString().slice(0, 10);
const inv = (id: string) => ({ id, slug: id, name: id.toUpperCase() });

function deal(p: Partial<SignalDeal> & { days: number }): SignalDeal {
  return {
    company_id: p.company_id ?? `c${Math.random()}`,
    stage: p.stage ?? "Seed",
    instrument: p.instrument ?? "equity",
    amount_usd: p.amount_usd ?? 1_000_000,
    date_announced: daysAgo(p.days),
    sectors: p.sectors ?? ["Fintech"],
    countries: p.countries ?? ["KE"],
    investors: p.investors ?? [],
  };
}

describe("helpers", () => {
  it("matches sectors loosely", () => {
    expect(sectorMatches("Climate & Energy", "Climate & energy")).toBe(true);
    expect(sectorMatches("Fintech", "fintech")).toBe(true);
    expect(sectorMatches("Healthtech", "Fintech")).toBe(false);
  });
  it("canonicalises stages", () => {
    expect(canonicalStage("Pre-seed")).toBe("Pre-Seed");
    expect(canonicalStage("Series a")).toBe("Series A");
    expect(canonicalStage("seed round")).toBe("Seed");
    expect(canonicalStage(null)).toBeNull();
  });
  it("buckets stages for the advisor chart", () => {
    expect(stageBucket("Seed")).toBe("Pre-Seed & Seed");
    expect(stageBucket("Series C")).toBe("Series B and later");
    expect(stageBucket("Debt")).toBe("Debt, grants & other");
    expect(stageBucket(null)).toBe("Undisclosed");
  });
  it("describes change", () => {
    expect(describeChange(40)).toBe("up 40%");
    expect(describeChange(-12)).toBe("down 12%");
    expect(describeChange(0)).toBe("flat");
    expect(describeChange(null, 0)).toBe("none before");
  });
});

describe("computeRoleSignals", () => {
  const deals: SignalDeal[] = [
    // Fintech Kenya: 3 this year, 1 last year
    deal({ days: 30, investors: [inv("a"), inv("b")], amount_usd: 500_000 }),
    deal({ days: 60, investors: [inv("a"), inv("b")], amount_usd: 1_000_000 }),
    deal({ days: 90, investors: [inv("a")], amount_usd: 2_000_000 }),
    deal({ days: 500, amount_usd: 3_000_000 }),
    // Agritech Nigeria, active long ago, quiet now
    deal({ days: 400, sectors: ["Agritech"], countries: ["NG"] }),
    deal({ days: 450, sectors: ["Agritech"], countries: ["NG"] }),
    deal({ days: 480, sectors: ["Agritech"], countries: ["NG"] }),
    // One company going Seed -> Series A three times over (3 companies)
    ...["x", "y", "z"].flatMap((id, i) => [
      deal({ company_id: id, days: 800 + i * 10, stage: "Seed", sectors: ["Healthtech"], countries: ["ZA"] }),
      deal({ company_id: id, days: 800 + i * 10 - 365, stage: "Series A", sectors: ["Healthtech"], countries: ["ZA"] }),
    ]),
  ];

  const s = computeRoleSignals(deals, { sector: "fintech", country: "KE" }, NOW);

  it("compares the founder's market year on year", () => {
    expect(s.founder.your_market.deals).toBe(3);
    expect(s.founder.your_market.prev_deals).toBe(1);
    expect(s.founder.your_market.deals_change_pct).toBe(200);
    expect(s.scope.widened).toBe(false);
  });

  it("gives round sizes only with enough deals", () => {
    const seed = s.founder.round_sizes.find((r) => r.stage === "Seed");
    expect(seed?.deals).toBe(4);
    expect(seed?.median_usd).toBeGreaterThan(0);
  });

  it("ranks active investors", () => {
    expect(s.founder.active_investors[0]).toMatchObject({ id: "a", deals: 3 });
  });

  it("finds time between rounds", () => {
    const g = s.founder.round_gaps.find((x) => x.from === "Seed" && x.to === "Series A");
    expect(g?.companies).toBe(3);
    expect(g?.median_months).toBeGreaterThanOrEqual(11);
    expect(g?.median_months).toBeLessThanOrEqual(13);
  });

  it("flags quiet sectors and countries for advisors", () => {
    expect(s.advisor.quiet_sectors.map((q) => q.name)).toContain("Agritech");
    expect(s.advisor.quiet_countries.map((q) => q.name)).toContain("NG");
  });

  it("finds co-investor pairs for investors", () => {
    expect(s.investor.co_investors[0]).toMatchObject({ deals: 2 });
    expect([s.investor.co_investors[0].a.id, s.investor.co_investors[0].b.id].sort()).toEqual(["a", "b"]);
  });

  it("widens the scope when the founder's slice is empty", () => {
    const w = computeRoleSignals(deals, { sector: "Fintech", country: "EG" }, NOW);
    expect(w.scope.widened).toBe(true);
    expect(w.scope.country).toBeNull();
    expect(w.founder.your_market.deals).toBe(3);
  });

  it("ignores undated deals", () => {
    const u = computeRoleSignals([{ ...deals[0], date_announced: null }], {}, NOW);
    expect(u.deals_considered).toBe(0);
  });
});
