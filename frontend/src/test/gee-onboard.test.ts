import { describe, expect, it } from "vitest";
import { readPlayBack } from "@/lib/gee-onboard";
import { colourFor, GEE_COLOURS, DEFAULT_GEE_COLOUR } from "@/lib/gee-colour";

describe("gee-onboard play-backs", () => {
  it("keeps a line and a known goal", () => {
    expect(readPlayBack({ line: " Your first round. ", goal: "raise_first" })).toEqual({ line: "Your first round.", goal: "raise_first" });
  });
  it("drops unknown goals but keeps the line", () => {
    expect(readPlayBack({ line: "Getting noticed.", goal: "fame" })).toEqual({ line: "Getting noticed.", goal: null });
  });
  it("returns null when there's nothing to show", () => {
    expect(readPlayBack(null)).toBeNull();
    expect(readPlayBack({ line: null, goal: null })).toBeNull();
    expect(readPlayBack({ line: "  " })).toBeNull();
    expect(readPlayBack({ line: "x".repeat(201) })).toBeNull();
  });
});

describe("MyGee's colour", () => {
  it("falls back to the brand green", () => {
    expect(colourFor(null).key).toBe(DEFAULT_GEE_COLOUR);
    expect(colourFor("neon").key).toBe(DEFAULT_GEE_COLOUR);
    expect(colourFor("sky").name).toBe("Sky");
  });
  it("has unique keys and HSL triples", () => {
    expect(new Set(GEE_COLOURS.map((c) => c.key)).size).toBe(GEE_COLOURS.length);
    for (const c of GEE_COLOURS) expect(c.hsl).toMatch(/^\d{1,3} \d{1,3}% \d{1,3}%$/);
  });
});
