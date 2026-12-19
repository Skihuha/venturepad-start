import { describe, expect, it } from "vitest";
import { headline, fewNote, PATTERN_KEYS, PATTERN_TITLE } from "@/lib/market-patterns";
import { change, monthLabel } from "@/components/market-intel/MonthlyReports";

describe("market patterns", () => {
  it("has a title for every pattern", () => {
    expect(PATTERN_KEYS.length).toBe(11);
    for (const k of PATTERN_KEYS) expect(PATTERN_TITLE[k]).toBeTruthy();
  });
  it("writes the sentence from the numbers, with n", () => {
    expect(headline("graduation", { all: { n: 40, graduated: 10, median_months: 22.5 }, rows: [] }))
      .toBe("10 of 40 seed-stage companies (25%) went on to raise a Series A or later, after a median of 22.5 months.");
    expect(headline("lead_follower", { rows: [{ lead: "A", lead_slug: "a", follower: "B", follower_slug: "b", times: 3, last_on: null }] }))
      .toContain("B has joined 3 times");
  });
  it("says nothing rather than something empty", () => {
    expect(headline("syndicates", { rows: [] })).toBeNull();
    expect(headline("graduation", { all: { n: 0, graduated: 0, median_months: null }, rows: [] })).toBeNull();
  });
  it("does not lead with a small sample", () => {
    expect(headline("round_sizes", { rows: [{ stage: "Seed", year: 2025, rounds: 5, sized: 4, p25: 1, median: 2, p75: 3 }] })).toBeNull();
    expect(fewNote(4)).toMatch(/only 4/);
    expect(fewNote(12)).toBeNull();
  });
  it("compares months only when there is an earlier figure", () => {
    expect(change(12, 10, "last month")).toBe("up 20% on last month");
    expect(change(5, 10, "last month")).toBe("down 50% on last month");
    expect(change(5, 0, "last month")).toBeNull();
    expect(monthLabel("2026-11-01")).toBe("November 2026");
  });
});

import { periodLabel } from "@/components/market-intel/MonthlyReports";
describe("report periods", () => {
  it("names quarters", () => {
    expect(periodLabel("2026-04-01", "quarter")).toBe("Q2 2026");
    expect(periodLabel("2026-10-01", "quarter")).toBe("Q4 2026");
    expect(periodLabel("2026-11-01")).toBe("November 2026");
  });
});
