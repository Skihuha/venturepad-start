import { describe, it, expect } from "vitest";
import { parseCsv, csvToInvestors } from "@/lib/crm-csv";

describe("parseCsv", () => {
  it("handles quotes, commas and newlines in cells", () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi""\nok"\r\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"\nok']]);
  });
});

describe("csvToInvestors", () => {
  const stages = ["lead", "outreach", "first-call"];
  it("reads our own export", () => {
    const csv = "Investor Name,Organization/Fund,Stage,Last Contact,Target Amount,Email\nAmina,Fund A,first-call,,50000,a@fund.example";
    expect(csvToInvestors(csv, stages).rows).toEqual([
      { name: "Amina", organization: "Fund A", stageId: "first-call", amount: "50000", email: "a@fund.example", website: undefined, notes: undefined },
    ]);
  });
  it("accepts loose headings, unknown stages go to lead, empty rows skipped", () => {
    const csv = "Fund,Contact,Status\nFund B,,Talking\n,,\n,,x";
    const r = csvToInvestors(csv, stages);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ name: "Fund B", organization: "Fund B", stageId: "lead" });
    expect(r.skipped).toBe(1);
  });
});
