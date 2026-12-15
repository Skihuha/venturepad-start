import { describe, expect, it } from "vitest";
import { deckOutline, deckOutlineDoc, fixedSlideText } from "@/lib/deck-export";
import type { DeckResult, ReadSlide, SlideCard } from "@/lib/deck-doctor";

const card = (n: number, over: Partial<SlideCard> = {}): SlideCard => ({
  n, jobs: [], verdict: "fix", doing: "", headline: "", edits: [], pushbacks: [], missing: [], ...over,
} as unknown as SlideCard);

describe("Deck Doctor slide outline", () => {
  it("applies only exact replacements to the slide's own words", () => {
    const c = card(1, { edits: [{ from: "huge market", to: "US$2bn market [source]", issue: "unsupported" }] as SlideCard["edits"] });
    expect(fixedSlideText("A huge market\nSecond line", c)).toBe("A US$2bn market [source]\nSecond line");
    expect(fixedSlideText("Nothing to change", c)).toBe("Nothing to change");
  });
  it("uses the new headline for slides to fix, keeps a working slide's own title, adds drafted slides", () => {
    const slides: ReadSlide[] = [
      { n: 1, text: "Old title\nPoint one", words: 4, portrait: false, thumb: null },
      { n: 2, text: "Team\nAmina, CEO", words: 3, portrait: false, thumb: null },
    ];
    const r = { cards: [card(1, { headline: "Farmers lose 30% of harvests", missing: ["Add a source"] }), card(2, { verdict: "works" })],
      deck: { drafts: [{ job: "ask", label: "The ask", headline: "Raising US$[amount]", bullets: ["Use of funds"] }] } } as unknown as DeckResult;
    const rows = deckOutline(r, slides);
    expect(rows[0]).toEqual({ label: "Slide 1", headline: "Farmers lose 30% of harvests", body: ["Old title", "Point one"], note: "Add a source" });
    expect(rows[1]).toEqual({ label: "Slide 2", headline: "Team", body: ["Amina, CEO"], note: null });
    expect(rows[2].label).toBe("New slide: The ask");
    const doc = deckOutlineDoc(r, slides, "Shamba <deck>");
    expect(doc).toContain("Shamba &lt;deck&gt;");
    expect(doc).not.toContain("<deck>");
  });
});
