import { describe, it, expect } from "vitest";
import { buildPath, raiseTips } from "@/lib/founder-path";

const zero = { dna: 0, deck: 0, sim: 0, investors: 0, dataroom: 0, outreach: 0 };

describe("buildPath", () => {
  it("starts with Founder DNA", () => {
    const p = buildPath(zero);
    expect(p.next?.key).toBe("dna");
    expect(p.doneCount).toBe(0);
  });
  it("next is the first unfinished step, even out of order", () => {
    const p = buildPath({ ...zero, dna: 1, sim: 2 });
    expect(p.next?.key).toBe("deck");
    expect(p.doneCount).toBe(2);
  });
  it("no next step when everything is done", () => {
    const p = buildPath({ dna: 1, deck: 1, sim: 1, investors: 1, dataroom: 1, outreach: 1 });
    expect(p.next).toBeNull();
  });
});

describe("raiseTips", () => {
  it("lists every pillar when nothing is done", () => {
    expect(raiseTips({}).map((t) => t.points)).toEqual([35, 35, 30]);
  });
  it("shows the gap for done pillars and drops full ones", () => {
    const t = raiseTips({ dna: 100, deck: 60, simulator: 90 });
    expect(t).toEqual([
      { label: "Upload a new version of your deck", points: 14, href: "/deck/review" },
      { label: "Do another practice meeting", points: 3.5, href: "/simulation" },
    ]);
  });
});
