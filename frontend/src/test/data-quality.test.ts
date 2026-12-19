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

import { parseRecallPaste, usdNumber } from "@/lib/data-quality";

describe("recall paste", () => {
  it("reads amounts as dollars", () => {
    expect(usdNumber("$2.5M")).toBe("2500000");
    expect(usdNumber("USD 300k")).toBe("300000");
    expect(usdNumber("1,200,000")).toBe("1200000");
    expect(usdNumber("undisclosed")).toBeNull();
  });
  it("reads tab or comma rows, skips headers, counts bad lines", () => {
    const text = "company\tamount\tstage\tlead\tdate\turl\nAcme\t$2M\tSeed\tMX Lead\t2025-03-04\thttps://x.test/a\n\"Beta, Ltd\",$1M,Seed,,2025-05,\nno date,$1M\n";
    const { rows, bad } = parseRecallPaste(text, "Briter");
    expect(bad).toBe(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ tracker: "Briter", company: "Acme", amount_usd: "2000000", lead: "MX Lead", date: "2025-03-04", url: "https://x.test/a" });
    expect(rows[1]).toMatchObject({ company: "Beta, Ltd", date: "2025-05", lead: undefined });
  });
});
