import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import {
  change, focusFor, GROUPS, grouped, monthRange, quarterLabel, readiness, rolling3, updatedAgo, whatChanged, type Pulse, type PulseQuarter,
} from "@/lib/market-pulse";

const q = (quarter: string, rounds: number, over: Partial<PulseQuarter> = {}): PulseQuarter => ({
  quarter, rounds, stage: {}, instrument: {}, size: {}, lead: {}, first_time: 0, equity_usd: 0, debt_usd: 0, exits: 0, ...over,
});
const pulse = (over: Partial<Pulse> = {}): Pulse => ({
  filters: {}, today: "2026-12-20", updated_at: null, new_this_week: 0,
  tiles: { now: { rounds: 40, usd: 1e8, sized: 30, median: 2e6, first_time: 10 }, before: { rounds: 20, usd: 5e7, sized: 15, median: 2e6, first_time: 5 } },
  months: [], quarters: [], countries: [], sectors: [], newest: [], largest: [], exits: [],
  fill: { rounds: 100, stage: 50, instrument: 30, read_v2: 85, lead_named: 60 }, ...over,
});

describe("market pulse", () => {
  it("groups stages, with Not stated apart and unknown stages under Other", () => {
    const g = grouped("stage", q("2026-07-01", 10, { stage: { Seed: 3, "Pre-Series A": 1, "Series C": 2, "Not stated": 3, Bridge: 1 } }));
    expect(g).toMatchObject({ seed: 4, b: 2, none: 3, other: 1, pre: 0 });
    const l = grouped("lead", q("2026-07-01", 5, { lead: { "African lead": 2, "No lead named": 2, "Lead base unknown": 1 } }));
    expect(l).toMatchObject({ "African lead": 2, unknown: 3 });
  });

  it("tap to focus sets the matching filter; grey bands can't be focused", () => {
    expect(focusFor("stage", GROUPS.stage[1], { country: "KE" })).toEqual({ country: "KE", stage: ["Seed", "Pre-Series A"] });
    expect(focusFor("instrument", GROUPS.instrument[2], {})).toEqual({ instrument: "Venture debt" });
    expect(focusFor("size", GROUPS.size[0], {})).toEqual({ min_usd: undefined, max_usd: 999_999 });
    expect(focusFor("stage", GROUPS.stage[6], {})).toBeNull();
    expect(focusFor("lead", GROUPS.lead[0], {})).toBeNull();
  });

  it("a chart shows only past its bar", () => {
    const r = readiness(pulse());
    expect(r.stage.ok).toBe(true);        // 85% read again
    expect(r.instrument.ok).toBe(false);  // 30% < 70%
    expect(readiness(pulse({ fill: { rounds: 5, stage: 5, instrument: 5, read_v2: 5, lead_named: 5 } })).stage.ok).toBe(false); // too few
  });

  it("changes and words", () => {
    expect(change(40, 20)).toBe("+100%");
    expect(change(15, 20)).toBe("−25%");
    expect(change(3, 0)).toBe("new");
    expect(change(null, 3)).toBeNull();
    expect(quarterLabel("2026-07-01")).toBe("Q3 2026");
    expect(monthRange("2024-02")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(rolling3([3, 6, 9, 12])).toEqual([null, null, 6, 9]);
    expect(updatedAgo("2026-12-20T10:00:00Z", Date.parse("2026-12-20T10:14:00Z"))).toBe("Updated 14 min ago");
  });

  it("what changed: biggest moves first, at most three, never on few rounds", () => {
    const p = pulse({
      quarters: [q("2026-04-01", 20, { size: { "Under $1M": 4 }, lead: { "African lead": 5 } }), q("2026-07-01", 20, { size: { "Under $1M": 12 }, lead: { "African lead": 6 } }), q("2026-10-01", 3)],
      sectors: [{ sector: "Fintech", recent: 12, before: 5 }],
    });
    const c = whatChanged(p);
    expect(c.length).toBeLessThanOrEqual(3);
    expect(c.map((x) => x.size)).toEqual([...c.map((x) => x.size)].sort((a, b) => b - a));
    expect(c[0].text).toContain("Fintech: 12 rounds");           // +140%
    expect(c[1].text).toContain("40 rounds in the last 90 days, up from 20"); // +100%
    expect(c.some((x) => x.text.includes("from 20% to 60%"))).toBe(true);
    expect(c.some((x) => x.text.includes("African") || x.text.includes("from Africa"))).toBe(false); // 25% → 30% is under 10 points
    const few = whatChanged(pulse({ tiles: { now: { rounds: 4, usd: 0, sized: 0, median: null, first_time: 0 }, before: { rounds: 2, usd: 0, sized: 0, median: null, first_time: 0 } } }));
    expect(few).toEqual([]);
  });
});
