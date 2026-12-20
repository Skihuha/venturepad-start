import { describe, expect, it } from "vitest";
import { homeFilters, thesisSpace } from "@/lib/investor-home";

describe("thesisSpace", () => {
  it("turns sign-up words into Market filter values and drops what has no match", () => {
    const s = thesisSpace({ target_sectors: ["Agtech", "Fintech", "Hardware / IoT"], target_stages: ["seed", "Series A+"], target_geographies: ["East Africa", "Kenya", "Global / Diaspora"] });
    expect(s.sectors).toEqual([{ label: "Agtech", value: "Agritech" }, { label: "Fintech", value: "Fintech" }]);
    expect(s.places).toEqual([{ label: "East Africa", value: "EAST_AFRICA" }, { label: "Kenya", value: "KE" }]);
    expect(s.stages).toContain("Pre-Series A");
    expect(s.stages).toContain("Series B");
    expect(s.stageLabels).toEqual(["Seed", "Series A+"]);
  });
  it("is empty without a thesis", () => {
    expect(thesisSpace(null)).toEqual({ sectors: [], places: [], stages: [], stageLabels: [] });
  });
});

describe("homeFilters", () => {
  it("uses the picked sector and place and every thesis stage", () => {
    const s = thesisSpace({ target_stages: ["idea"] });
    expect(homeFilters(s, "Fintech", "KE")).toEqual({ sector: "Fintech", country: "KE", stage: ["Pre-Seed"] });
    expect(homeFilters(thesisSpace(null), null, null)).toEqual({});
  });
});
