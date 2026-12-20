import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import { leadsReadiness, median, pointsChange, rankingTakeaway, type Leads } from "@/lib/market-leads";

const leads = (over: Partial<Leads> = {}): Leads => ({
  filters: {}, today: "2026-12-20",
  tiles: { leads: 40, leads_before: 30, rounds: 100, rounds_before: 80, with_lead: 50, with_lead_before: 60, slots: 60, top5_slots: 15, new_this_year: 20, year: 2026 },
  ranking: [], per_stage: {}, by_type: {}, quarters: [], concentration: [], sizes: [],
  by_country: { columns: [], rows: [] }, by_sector: { columns: [], rows: [] }, this_quarter: [], new_leads: [], gone_quiet: [],
  fill: { rounds: 100, stage: 60, read_v2: 20, led_rounds: 50, led_stage: 30, led_read_v2: 42, slots: 60, typed: 40, base_known: 30 }, ...over,
});
const row = (name: string, rounds: number) => ({ id: name, name, slug: name, rounds, country: null, type: "vc", usd: 0, stages: {}, pace: [], first: "2025-01-01" });

describe("market leads", () => {
  it("a view shows only past its bar", () => {
    const r = leadsReadiness(leads());
    expect(r.stage.ok).toBe(true);   // 42 of 50 re-read = 84%
    expect(r.type.ok).toBe(false);   // 40 of 60 = 67%
    expect(r.base.ok).toBe(true);    // 30 of 50 = 60%
  });
  it("shares compare in points; few rounds compare nothing", () => {
    expect(pointsChange(50, 100, 60, 80)).toBe("−25 pts");
    expect(pointsChange(3, 5, 1, 4)).toBeNull();
  });
  it("median and the ranking sentence", () => {
    expect(median([1, 3, 10])).toBe(3);
    expect(median([1, 3])).toBe(2);
    expect(median([])).toBeNull();
    expect(rankingTakeaway(leads({ ranking: [row("A Fund", 6), row("B Fund", 4)] }))).toBe("A Fund led the most: 6 rounds. 40 funds led at least one round; the top 5 hold 25% of all leads.");
    expect(rankingTakeaway(leads({ ranking: [row("A", 3), row("B", 3)] }))).toContain("2 funds share the top spot with 3 rounds each");
  });
});
