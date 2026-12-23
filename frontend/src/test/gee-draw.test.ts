import { describe, expect, it } from "vitest";
import { dilution, drawFor, parseMoney, roundFrom, timelinePoints } from "@/lib/gee-draw";

describe("MyGee draws the answer: which drawing", () => {
  it("knows the founder's funnel and deadlines", () => {
    expect(drawFor("How is my outreach going?")).toEqual({ kind: "funnel" });
    expect(drawFor("show me my pipeline")).toEqual({ kind: "funnel" });
    expect(drawFor("What's due this week?")).toEqual({ kind: "timeline" });
    expect(drawFor("when are my deadlines")).toEqual({ kind: "timeline" });
  });
  it("reads the round from the question for dilution", () => {
    expect(drawFor("How much dilution if I raise $500k at a $2M pre-money?")).toEqual({ kind: "dilution", raise: 500_000, pre: 2_000_000 });
    expect(drawFor("how much equity do I give up raising 1.5 million at 6m post money")).toEqual({ kind: "dilution", raise: 1_500_000, pre: 4_500_000 });
    expect(drawFor("explain dilution")).toEqual({ kind: "dilution", raise: null, pre: null });
  });
  it("finds the fund for investor questions, keeping its spelling", () => {
    expect(drawFor("Who does Partech Africa co-invest with?")).toEqual({ kind: "investor", name: "Partech Africa" });
    expect(drawFor("What round sizes does Novastar lead?")).toEqual({ kind: "investor", name: "Novastar" });
    expect(drawFor("who do investors co-invest with")).toBeNull();
  });
  it("leaves ordinary questions alone", () => {
    expect(drawFor("How do I write a good problem slide?")).toBeNull();
    expect(drawFor("hi")).toBeNull();
  });
});

describe("the maths and the line", () => {
  it("parses money", () => {
    expect(parseMoney("$2.5M")).toBe(2_500_000);
    expect(parseMoney("KES 10 million")).toBe(10_000_000);
    expect(parseMoney("1,200,000")).toBe(1_200_000);
    expect(roundFrom("raise 300k").pre).toBeNull();
  });
  it("computes dilution", () => {
    const d = dilution(500_000, 2_000_000);
    expect(d.investors).toBeCloseTo(0.2);
    expect(d.existing).toBeCloseTo(0.8);
  });
  it("puts upcoming deadlines on a line, none from the past", () => {
    const p = timelinePoints([
      { title: "Old", deadline: "2026-12-01", href: "/a" },
      { title: "Later", deadline: "2027-01-30", href: "/b" },
      { title: "Soon", deadline: "2026-12-27", href: "/c" },
      { title: "No date", deadline: null, href: "/d" },
    ], "2026-12-20");
    expect(p.map((x) => x.title)).toEqual(["Soon", "Later"]);
    expect(p[0].days).toBe(7);
    expect(p[1].at).toBe(1);
  });
});
