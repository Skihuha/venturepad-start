import { describe, expect, it } from "vitest";
import { coinvestReadiness, ledBy, networkTakeaway, ring, type Coinvestors } from "@/lib/market-coinvestors";

const base = (over: Partial<Coinvestors> = {}): Coinvestors => ({
  filters: {} as Coinvestors["filters"], today: "2026-12-20", year: 2026,
  fund: { id: "1", name: "Fund A", slug: "fund-a", country: "KE", type: "vc" }, own: null,
  tiles: { rounds: 16, led: 10, partners: 69, shared: 16, top: { name: "Partner B", slug: "b", rounds: 6 }, with_repeat: 12 },
  network: [], follows_its_leads: [], leads_it_follows: [], by_stage: {}, syndicate_size: {},
  partner_base: [], syndicates: [], new_partners: [], grid: { columns: [], rows: [] } as unknown as Coinvestors["grid"],
  fill: { rounds: 16, stage: 15, read_v2: 2, partners: 69, base_known: 5 },
  ...over,
});

describe("ledBy", () => {
  it("names who led the shared rounds", () => {
    expect(ledBy({ it_led: 1, they_led: 0 })).toBe("fund");
    expect(ledBy({ it_led: 0, they_led: 2 })).toBe("partner");
    expect(ledBy({ it_led: 1, they_led: 1 })).toBe("both");
    expect(ledBy({ it_led: 0, they_led: 0 })).toBe("neither");
  });
});

describe("coinvestReadiness", () => {
  it("shows stage at 80% stated, waits on partner base under 50%", () => {
    const r = coinvestReadiness(base());
    expect(r.stage.ok).toBe(true);
    expect(r.base.ok).toBe(false);
  });
  it("needs at least 10 rounds", () => {
    const r = coinvestReadiness(base({ fill: { rounds: 5, stage: 5, read_v2: 5, partners: 20, base_known: 20 } }));
    expect(r.stage.ok).toBe(false);
    expect(r.stage.why).toContain("at least 10 rounds");
    expect(r.base.ok).toBe(true);
  });
});

describe("networkTakeaway", () => {
  it("says how many funds and the top partner", () => {
    expect(networkTakeaway(base())).toBe("69 funds have been in a round with Fund A; 75% of its rounds include a fund it has backed with before. Most often with Partner B (6 rounds).");
  });
  it("handles one partner and no rounds", () => {
    expect(networkTakeaway(base({ tiles: { rounds: 2, led: 1, partners: 1, shared: 1, top: null, with_repeat: 0 } }))).toMatch(/^1 fund has been/);
    expect(networkTakeaway(base({ tiles: { rounds: 0, led: 0, partners: 0, shared: 0, top: null, with_repeat: 0 } }))).toBeNull();
  });
});

describe("ring", () => {
  it("starts at the top and spaces points evenly", () => {
    const p = ring(4, 100, 100, 50);
    expect(p[0].x).toBeCloseTo(100); expect(p[0].y).toBeCloseTo(50);
    expect(p[1].x).toBeCloseTo(150); expect(p[2].y).toBeCloseTo(150);
  });
});
