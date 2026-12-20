import { describe, expect, it } from "vitest";
import { stageText } from "@/lib/market-explorer";
import { estNote } from "@/lib/market-pulse";

describe("estimated stages are always labelled", () => {
  it("marks an estimated stage, long and short", () => {
    expect(stageText({ stage: "Seed", stage_estimated: true })).toBe("Seed, estimated from size");
    expect(stageText({ stage: "Seed", stage_estimated: true }, true)).toBe("Seed (est.)");
  });
  it("leaves a stated stage alone and falls back to the round label", () => {
    expect(stageText({ stage: "Series A" })).toBe("Series A");
    expect(stageText({ stage: null, round_label: "Bridge" })).toBe("Bridge");
    expect(stageText({ stage: null })).toBeNull();
  });
  it("charts say how many stages are estimated, and how good the estimate is", () => {
    expect(estNote(0)).toBe("");
    expect(estNote(1)).toContain("1 round states no stage");
    expect(estNote(115)).toContain("115 rounds state no stage");
    expect(estNote(115)).toContain("63%");
  });
});
