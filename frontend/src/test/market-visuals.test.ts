import { describe, expect, it } from "vitest";
import { logScale, mapTakeaway, pack, smoothPath, swarm } from "@/lib/market-visuals";

describe("smoothPath", () => {
  it("starts and ends on the first and last points", () => {
    const d = smoothPath([{ x: 0, y: 0 }, { x: 10, y: 5 }, { x: 20, y: 0 }]);
    expect(d.startsWith("M0,0")).toBe(true);
    expect(d.endsWith("20.0,0.0")).toBe(true);
    expect(smoothPath([])).toBe("");
  });
});

describe("logScale", () => {
  it("maps decades evenly and clamps", () => {
    const s = logScale(1e5, 1e9, 0, 400);
    expect(s(1e5)).toBe(0);
    expect(s(1e7)).toBeCloseTo(200);
    expect(s(1e12)).toBe(400);
  });
});

describe("swarm", () => {
  it("never overlaps two dots", () => {
    const xs = [10, 10, 10, 11, 12, 40, 40];
    const ys = swarm(xs, 4);
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
      expect(Math.hypot(xs[i] - xs[j], ys[i] - ys[j])).toBeGreaterThanOrEqual(8);
    }
    expect(ys[5]).toBe(0);
  });
});

describe("pack", () => {
  it("keeps bubbles apart", () => {
    const r = [30, 20, 20, 10, 10, 5];
    const p = pack(r, 2);
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
      expect(Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y)).toBeGreaterThanOrEqual(r[i] + r[j] + 2 - 1e-6);
    }
    expect(p[0]).toEqual({ x: 0, y: 0 });
  });
});

describe("mapTakeaway", () => {
  it("names the busiest country and counts recent ones", () => {
    expect(mapTakeaway([{ country: "NG", name: "Nigeria", rounds: 72, usd: 1, recent: 9 }, { country: "GH", name: "Ghana", rounds: 7, usd: 1, recent: 0 }]))
      .toBe("Nigeria had the most rounds in 12 months (72). 1 country had a round in the last 30 days.");
    expect(mapTakeaway([])).toBeNull();
  });
});
