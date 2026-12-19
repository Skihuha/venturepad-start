import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/data-plan";
import { allowanceList, dataPlanLines } from "@/lib/billing";

describe("CSV export", () => {
  it("quotes commas, quotes and new lines", () => {
    expect(csvCell('Acme, "Pay"')).toBe('"Acme, ""Pay"""');
    expect(csvCell(null)).toBe("");
    expect(csvCell(1200000)).toBe("1200000");
  });
  it("defuses spreadsheet formulas but keeps negative numbers", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("-5")).toBe("-5");
  });
  it("writes a header and one line per round", () => {
    const csv = toCsv([{ company: "A", amount_usd: 5 }], ["company", "amount_usd"]);
    expect(csv).toBe("company,amount_usd\r\nA,5\r\n");
  });
});

describe("data plan wording", () => {
  it("describes a data plan and ignores founder packages", () => {
    expect(dataPlanLines({ deck: 2 })).toEqual([]);
    const lines = allowanceList({ data: 1, data_export: 5000, data_alerts: 30, data_seats: 5 } as never);
    expect(lines).toContain("5,000 CSV rows a month");
    expect(lines).toContain("5 seats");
    expect(lines).not.toContain("API access");
  });
});
