import { describe as group, it, expect, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import {
  filtersFromParams, paramsWithFilters, clean, filterCount, describe, summaryLine, coverageLine, csvCell, toCsv, usd, asWritten, roundDate,
} from "@/lib/market-explorer";
import { whenOf } from "@/components/market-intel/ExplorerFilters";
import { nairobiDay } from "@/lib/tz";

group("explorer filters in the URL", () => {
  it("round-trips every filter and keeps other params", () => {
    const f = { q: "solar", country: "KE", sector: "Fintech", stage: ["Seed", "Series A"], instrument: "SAFE", min_usd: 1000000, max_usd: 10000000,
      from: "2025-01-01", to: "2025-12-31", investor: "mx-lead", lead_only: true, exits: "only" as const, sort: "amount" as const };
    const p = paramsWithFilters(new URLSearchParams("tab=deals&round=abc"), f);
    expect(p.get("tab")).toBe("deals");
    expect(p.get("round")).toBe("abc");
    expect(filtersFromParams(p)).toEqual(f);
  });
  it("drops bad values", () => {
    const f = filtersFromParams(new URLSearchParams("from=yesterday&min=lots&exits=maybe&lead=yes&stage=,,"));
    expect(f).toEqual({});
  });
  it("leaves defaults out so equal searches look equal", () => {
    expect(clean({ exits: "include", sort: "date", lead_only: false, stage: [], q: "" })).toEqual({});
    expect(filterCount({ country: "KE", sort: "amount", exits: "exclude" })).toBe(2);
  });
  it("names the period chosen", () => {
    expect(whenOf({ from: "2024-01-01", to: "2024-12-31" })).toBe("2024");
    expect(whenOf({ from: nairobiDay(-365) })).toBe("12m");
    expect(whenOf({})).toBe("");
    expect(whenOf({ from: "2024-03-01" })).toBe("custom");
  });
});

group("explorer words", () => {
  it("describes a search for its saved name", () => {
    expect(describe({})).toBe("All rounds");
    expect(describe({ sector: "Fintech", country: "WEST_AFRICA", stage: ["Seed"], from: "2025-01-01", to: "2025-12-31", investor: "x", lead_only: true }, { investor: "MX Lead" }))
      .toBe("Fintech · West Africa · Seed · 2025 · led by MX Lead");
    expect(describe({ min_usd: 1000000, exits: "only" })).toBe("$1M–any · exits only");
  });
  it("sums up rounds with exits apart", () => {
    const s = { rounds: 3, usd: 2500000, sized: 2, median_usd: 1000000, companies: 3, exits: 1, exits_usd: 0, first: null, last: null };
    expect(summaryLine(s)).toBe("3 startup rounds, $2.5M disclosed in 2 of them");
    expect(summaryLine(s, "only")).toBe("1 exit");
  });
  it("says how complete a year is", () => {
    expect(coverageLine(2025, 117, 635, "Briter")).toContain("about 1 in 5");
    expect(coverageLine(2025, 600, 635, "Briter")).toBe("For 2025 we have 600 of the 635 that Briter counts.");
    expect(coverageLine(2025, 0, 635, "Briter")).toBeNull();
  });
  it("formats money and dates", () => {
    expect(usd(null)).toBe("Undisclosed");
    expect(usd(3_200_000_000)).toBe("$3.2B");
    expect(usd(250_000)).toBe("$250K");
    expect(asWritten(120_000_000, "KES")).toBe("KES 120M");
    expect(asWritten(5, "USD")).toBeNull();
    expect(roundDate("2026-07-14")).toBe("14 Jul 2026");
    expect(roundDate("2026-07-01", "month")).toBe("Jul 2026");
    expect(roundDate("2019-01-01", "year")).toBe("2019");
    expect(roundDate(null)).toBe("Date unknown");
  });
});

group("CSV", () => {
  it("defuses formulas and quotes", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(toCsv([{ a: 1, b: null }, { a: "-2", b: "x" }])).toBe("a,b\n1,\n'-2,x");
    expect(toCsv([])).toBe("");
  });
});

import { headlineReady } from "@/pages/AfricaFundingPage";
group("public totals", () => {
  it("wait until 90% of the window is checked", () => {
    expect(headlineReady({ in_window: 300, checked: 100 })).toBe(false);
    expect(headlineReady({ in_window: 300, checked: 270 })).toBe(true);
    expect(headlineReady({})).toBe(true);
  });
});
