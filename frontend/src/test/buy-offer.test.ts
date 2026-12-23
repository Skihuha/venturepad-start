import { describe, expect, it } from "vitest";
import { endsLine, offerCopy, recommend } from "@/lib/buy-offer";
import type { Product } from "@/lib/billing";

const p = (id: string, allowances: Product["allowances"]): Product => ({ id, name: id, tagline: null, price_kes: 1, hours: 24, allowances, sort: 1 });
const ALL = [p("day", { deck: 2, meeting: 2, investor: 5, gee: 3 }), p("pitch", { deck: 4, meeting: 6, dna: 1, gee: 10 }), p("deal", { termsheet: 4, practice: 4 })];

describe("the buying window's offer", () => {
  it("recommends one package that includes what ran out", () => {
    expect(recommend(ALL, "deck")?.id).toBe("day");
    expect(recommend(ALL, "deck", "meeting")?.id).toBe("pitch");
    expect(recommend(ALL, "termsheet")?.id).toBe("deal");
    expect(recommend(ALL, "dna")?.id).toBe("pitch");
    expect(recommend(ALL, "gee")?.id).toBe("day");
    expect(recommend(ALL, null, "termsheet")?.id).toBe("deal");
    expect(recommend([ALL[0]], "deck", "meeting")?.id).toBe("day"); // a package off sale is never offered
    expect(recommend([], "deck")).toBeUndefined();
  });
  it("quotes only the founder's own results", () => {
    expect(offerCopy("deck", { deck: { title: "Seed deck", health: 58 } }).line).toContain('"Seed deck" scored 58');
    expect(offerCopy("deck", {}).line).not.toMatch(/\d/);
    expect(offerCopy("meeting", null).line).not.toMatch(/\d/);
  });
  it("says exactly when it ends, in Nairobi time", () => {
    const now = new Date("2026-12-24T11:05:00Z"); // 14:05 in Nairobi
    expect(endsLine(24, now)).toContain("until tomorrow, 14:05");
    expect(endsLine(168, now)).toMatch(/until Thu,? 31 Dec, 14:05/);
  });
});
