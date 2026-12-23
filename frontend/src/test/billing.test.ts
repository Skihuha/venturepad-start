import { describe, expect, it } from "vitest";
import { allowanceList, duration, kenyanPhone, packageSummary, remaining, timeLeft, type Pass } from "@/lib/billing";

describe("billing helpers", () => {
  it("lists what a package includes", () => {
    expect(allowanceList({ deck: 2, meeting: 2, investor: 5 })).toEqual(["2 deck reviews", "2 pitch practices", "5 investor profiles"]);
    expect(allowanceList({ dna: 1, deck: 0 })).toEqual(["1 Founder DNA retake"]);
  });
  it("adds up what's left across passes", () => {
    const p = (a: Pass["allowances"], u: Pass["used"]): Pass => ({ id: "x", product_id: "day", starts_at: "", ends_at: "", allowances: a, used: u });
    expect(remaining([p({ deck: 2, meeting: 2 }, { deck: 2 }), p({ deck: 1, investor: 5 }, { investor: 1 })])).toEqual({ meeting: 2, deck: 1, investor: 4 });
  });
  it("formats durations and time left", () => {
    expect(duration(24)).toBe("24 hours");
    expect(duration(168)).toBe("7 days");
    const now = Date.parse("2026-12-06T10:00:00Z");
    expect(timeLeft("2026-12-07T09:00:00Z", now)).toBe("23h left");
    expect(timeLeft("2026-12-06T10:20:00Z", now)).toBe("20 min left");
    expect(timeLeft("2026-12-10T10:00:00Z", now)).toBe("4 days left");
    expect(timeLeft("2026-12-06T09:00:00Z", now)).toBe("ended");
  });
  it("the gift never ends, and a paid package's time comes first", () => {
    const now = Date.parse("2026-12-24T10:00:00Z");
    const p = (id: string, ends: string, a: Pass["allowances"], used: Pass["used"] = {}): Pass => ({ id, product_id: id, starts_at: "", ends_at: ends, allowances: a, used });
    const gift = p("welcome", "2126-12-01T00:00:00Z", { deck: 2, meeting: 2 });
    const day = p("day", "2026-12-25T09:00:00Z", { deck: 2 });
    expect(timeLeft(gift.ends_at, now)).toBe("yours until used");
    expect(packageSummary({ passes: [gift], left: remaining([gift]) }, now).long).toBe("2 deck reviews left +1 more · yours until used");
    expect(packageSummary({ passes: [day, gift], left: remaining([day, gift]) }, now).short).toBe("23h left");
    expect(packageSummary({ passes: [{ ...gift, used: { deck: 2, meeting: 2 } }], left: {} }, now).active).toBe(false);
  });
  it("normalises Kenyan numbers like the server", () => {
    expect(kenyanPhone("0712 345 678")).toBe("+254712345678");
    expect(kenyanPhone("0112345678")).toBe("+254112345678");
    expect(kenyanPhone("0812345678")).toBeNull();
  });
});
