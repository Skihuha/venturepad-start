import { describe, expect, it } from "vitest";
import { appFunnel, barWidths, deadlineLine, money, roughRect } from "../../src/lib/sketch";

describe("sketch", () => {
  it("draws the same wobble every time", () => {
    expect(roughRect(0, 0, 10, 10, 3)).toBe(roughRect(0, 0, 10, 10, 3));
  });
  it("formats money", () => {
    expect(money(1_250_000)).toBe("$1.3M");
    expect(money(350_000)).toBe("$350K");
  });
  it("places today, the reminder and the deadline", () => {
    const l = deadlineLine("2027-01-11", "2026-12-20")!;
    expect(l.days).toBe(22);
    expect(l.points.map((p) => p.key)).toEqual(["today", "remind", "deadline"]);
    expect(l.points[1].day).toBe("2027-01-08");
    expect(l.points[1].at).toBeCloseTo(19 / 22);
  });
  it("has no reminder point when the deadline is today or tomorrow", () => {
    expect(deadlineLine("2026-12-20", "2026-12-20")!.points.map((p) => p.key)).toEqual(["today", "deadline"]);
    expect(deadlineLine("2026-12-21", "2026-12-20")!.points.map((p) => p.key)).toEqual(["today", "deadline"]);
  });
  it("draws nothing for a passed or missing deadline", () => {
    expect(deadlineLine("2026-12-01", "2026-12-20")).toBeNull();
    expect(deadlineLine(null, "2026-12-20")).toBeNull();
  });
  it("counts the applications funnel from real statuses", () => {
    expect(appFunnel([
      { status: "discovered" }, { status: "eligible" }, { status: "in_progress" },
      { status: "submitted" }, { status: "successful" }, { status: "withdrawn", submitted_at: "2026-01-01" },
    ])).toEqual({ checked: 6, working: 3, submitted: 2, successful: 1 });
  });
  it("sizes bars against the largest count", () => {
    expect(barWidths([10, 5, 0], 200)).toEqual([200, 100, 0]);
  });
});
