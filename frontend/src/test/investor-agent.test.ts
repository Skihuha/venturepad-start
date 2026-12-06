import { describe, expect, it } from "vitest";
import { parseUsd, raiseFromProfile, resultsCsv, toCountry, toStage, type AgentResult } from "@/lib/investor-agent";

describe("investor agent helpers", () => {
  it("reads raise amounts", () => {
    expect(parseUsd("500k")).toBe(500_000);
    expect(parseUsd("$1.2M")).toBe(1_200_000);
    expect(parseUsd("250,000")).toBe(250_000);
    expect(parseUsd("lots")).toBeNull();
    expect(raiseFromProfile(null, "$750k")).toBe(750_000);
    expect(raiseFromProfile(300000, "1M")).toBe(300_000);
  });
  it("maps sign-up stage and country", () => {
    expect(toStage("idea")).toBe("pre_seed");
    expect(toStage("Series A")).toBe("series_a");
    expect(toStage("")).toBe("seed");
    expect(toCountry("Kenya")).toBe("KE");
    expect(toCountry("ng")).toBe("NG");
    expect(toCountry("Ivory Coast")).toBe("CI");
    expect(toCountry("France")).toBe("");
  });
  it("exports a CSV with quoting", () => {
    const r = {
      name: "Acme, Ventures", type: "vc", strength: "strong", score: 70, reasons: ["Backed 3 Fintech companies"], ticket: null, website: "x.vc",
      application_url: null, people: [{ name: "Amina O", role: "Partner", linkedin: null, source: "https://x.vc/team" }],
      contacts: [{ name: "Info", title: null, email: "hi@x.vc", source: null }], portfolio: [{ id: "1", name: "Pesa", website: null, country: "KE", sectors: [], relevant: true }],
      founders: [{ company: "Pesa", people: [{ name: "Jo Doe", role: "CEO", linkedin: null, source: "https://pesa.co" }] }],
    } as unknown as AgentResult;
    const csv = resultsCsv([r]).split("\n");
    expect(csv).toHaveLength(2);
    expect(csv[1]).toContain('"Acme, Ventures"');
    expect(csv[1]).toContain("Info <hi@x.vc>");
    expect(csv[1]).toContain("Pesa: Jo Doe");
  });
});
