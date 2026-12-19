import { describe, expect, it } from "vitest";
import { pct, yearCoverage } from "@/lib/data-quality";

describe("data quality helpers", () => {
  it("shares of a whole", () => {
    expect(pct(62, 100)).toBe("62%");
    expect(pct(1, 3)).toBe("33%");
    expect(pct(5, 0)).toBe("–");
  });
  it("a year's coverage against its published count", () => {
    const y = { year: 2015, rounds: 40, startups: 50, benchmark_source: "Disrupt Africa", benchmark_url: "u" };
    expect(yearCoverage({ ...y, benchmark: 125 })).toBe(40);
    expect(yearCoverage({ ...y, benchmark: 40 })).toBe(100);   // never above 100
    expect(yearCoverage({ ...y, benchmark: null })).toBeNull();
  });
});
