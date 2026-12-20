import { describe, it, expect } from "vitest";
import { roughRect, roughLine, funnelFrom, funnelWidths } from "@/lib/sketch";
import { goalNext, STEPS, planFor, GOALS } from "@/lib/goals";
import { G_SKETCH } from "@/content/g-copy";

describe("sketch: hand-drawn shapes", () => {
  it("the same seed draws the same shape; another seed wobbles differently", () => {
    expect(roughRect(0, 0, 100, 40, 3)).toBe(roughRect(0, 0, 100, 40, 3));
    expect(roughRect(0, 0, 100, 40, 3)).not.toBe(roughRect(0, 0, 100, 40, 4));
  });
  it("lines stay close to where they were asked to go", () => {
    const nums = roughLine(10, 10, 200, 10, 1).match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.abs(nums[0] - 10)).toBeLessThan(2);
    expect(Math.abs(nums[nums.length - 2] - 200)).toBeLessThan(2);
  });
});

describe("sketch: the tracker funnel uses only the founder's own rows", () => {
  it("no rows, no numbers", () => {
    expect(funnelFrom([])).toBeNull();
  });
  it("counts contacted (anything past lead) and meetings (first call or later)", () => {
    const f = funnelFrom([
      { stage_id: "lead" }, { stage_id: "outreach" }, { stage_id: "my-custom" },
      { stage_id: "first-call" }, { stage_id: "term-sheet" }, { stage_id: null },
    ]);
    expect(f).toEqual({ listed: 6, contacted: 4, meetings: 2, termSheets: 1 });
  });
  it("band widths shrink with the numbers but never vanish", () => {
    expect(funnelWidths({ listed: 20, contacted: 5, meetings: 0 }, 200, 20)).toEqual([200, 50, 20]);
    expect(funnelWidths(null, 200, 20)[0]).toBe(200);
  });
});

describe("goals: next step follows the plan", () => {
  it("a term-sheet founder is sent to the Deal Room first, then advisors", () => {
    const a = { goal: "termsheet" as const, win_30d: "understand_terms" };
    expect(goalNext(a, {})).toBe("dealroom");
    expect(goalNext(a, { dealroom: true })).toBe("advisors");
  });
  it("null when every tool in the plan has been used", () => {
    const a = { goal: "grant" as const, win_30d: "shortlist_calls" };
    expect(goalNext(a, Object.fromEntries(planFor(a).map((k) => [k, true])))).toBeNull();
  });
  it("every tool a plan can name has a sketch card and a link", () => {
    for (const g of GOALS) for (const k of planFor({ goal: g.key, win_30d: null })) {
      expect(G_SKETCH[k], k).toBeTruthy();
      expect(STEPS[k].href.startsWith("/")).toBe(true);
    }
    for (const k of Object.keys(STEPS)) expect(G_SKETCH[k], k).toBeTruthy();
  });
});
