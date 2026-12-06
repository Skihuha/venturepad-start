import { describe, expect, it } from "vitest";
import { briefFileName, briefHtml, deckBrief } from "@/lib/deck-export";
import type { DeckResult, ReadSlide } from "@/lib/deck-doctor";

const slides: ReadSlide[] = [
  { n: 1, text: "FishCold", words: 1, portrait: false, thumb: null },
  { n: 2, text: "Traders lose lots of fish. It is a huge problem.", words: 120, portrait: false, thumb: null },
];
const r = {
  id: "x", status: "done", version: 2, charged: 0, stage: "seed", health: 61, previous_health: 54,
  format: { is_deck: true, reasons: [], warnings: ["Your slides average 120 words."], unreadable: [], walls: [2] },
  cards: [
    { n: 1, jobs: ["cover"], verdict: "works", doing: "", pushbacks: [], edits: [], missing: [] },
    { n: 2, jobs: ["problem"], verdict: "fix", doing: "explain the pain", headline: "Fish traders lose 30% of their catch",
      pushbacks: [{ question: "How do you know?", why: "Unsupported", from: "Traders lose lots of fish", to: "Traders lose [your number]% of their catch" }],
      edits: [{ from: "huge problem", issue: "unsupported", to: "a costly problem" }], missing: ["A source for the loss figure"] },
  ],
  map: { rows: [{ job: "ask", label: "The ask & use of funds", status: "missing", slides: [] }], crammed: [] },
  deck: { verdict: "Clear problem, no ask.", top_changes: [{ slide: null, change: "Add an ask slide", why: "Investors need to know how much." }], consistency: [],
    drafts: [{ job: "ask", label: "The ask & use of funds", headline: "Raising [your number]", bullets: ["60% sales"] }] },
} as unknown as DeckResult;

describe("deck redesign brief", () => {
  const md = deckBrief(r, slides, "FishCold deck");
  it("tells the designer what to change, slide by slide", () => {
    expect(md).toContain("# Redesign brief: FishCold deck (v2)");
    expect(md).toContain("**61/100** (was 54)");
    expect(md).toContain("Keep as they are: slide 1.");
    expect(md).not.toContain("### Slide 1");
    expect(md).toContain("**New headline:** “Fish traders lose 30% of their catch”");
    expect(md).toContain("**Replace** “Traders lose lots of fish” **with** “Traders lose [your number]% of their catch”");
    expect(md).toContain("**Replace** “huge problem” **with** “a costly problem” (no proof)");
    expect(md).toContain("Cut the text: 120 words now");
    expect(md).toContain("### The ask & use of funds\nHeadline: “Raising [your number]”");
    expect(md).toContain("don't invent numbers");
  });
  it("renders to safe HTML", () => {
    const html = briefHtml(md + "\n- <script>x</script>");
    expect(html).toContain("<h1>Redesign brief: FishCold deck (v2)</h1>");
    expect(html).toContain("<b>New headline:</b>");
    expect(html).not.toContain("<script>");
  });
  it("makes a tidy file name", () => {
    expect(briefFileName("ThatcherX Pre-Seed Deck: Final!", 1)).toBe("ThatcherX-Pre-Seed-Deck-Final-v1-redesign-brief.md");
  });
});
