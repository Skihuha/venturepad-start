import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanCard, cleanDeck, compareVersions, deckHealth, formatCheck, guardNumbers, inText, structureMap, type PageFacts } from "./deck-core.ts";

const page = (n: number, words: number, portrait = false): PageFacts => ({ n, text: "word ".repeat(words), words, portrait });

Deno.test("formatCheck: a normal deck passes", () => {
  const r = formatCheck(Array.from({ length: 12 }, (_, i) => page(i + 1, 30)));
  assert(r.is_deck);
  assertEquals(r.reasons, []);
});

Deno.test("formatCheck: a business plan is not a deck", () => {
  const r = formatCheck(Array.from({ length: 45 }, (_, i) => page(i + 1, 400, true)));
  assert(!r.is_deck);
  assertEquals(r.reasons.length, 3);
});

Deno.test("formatCheck: image-only slides are warned, short deck warned", () => {
  const r = formatCheck([page(1, 30), page(2, 0), page(3, 30), page(4, 30)]);
  assert(r.is_deck);
  assertEquals(r.unreadable, [2]);
  assertEquals(r.warnings.length, 2);
});

Deno.test("structureMap: missing, out of order, crammed", () => {
  const { rows, crammed } = structureMap([
    { n: 1, jobs: ["cover"] }, { n: 2, jobs: ["solution"] }, { n: 3, jobs: ["problem"] },
    { n: 4, jobs: ["market"] }, { n: 5, jobs: ["traction", "business_model", "gtm"] }, { n: 6, jobs: ["team"] },
  ], "seed");
  const st = Object.fromEntries(rows.map((r) => [r.job, r.status]));
  assertEquals(st.cover, "present");
  assert(st.problem === "out_of_order" || st.solution === "out_of_order");
  assertEquals(st.ask, "missing");
  assertEquals(st.competition, "missing");
  assertEquals(st.why_now, "optional_missing");
  assertEquals(st.team, "present");
  assertEquals(crammed, [5]);
});

Deno.test("guardNumbers: invented numbers become [your number]", () => {
  const deck = "We have 1,200 users and $40k MRR";
  assertEquals(guardNumbers("Grow from 1,200 users to 5,000 users", deck), "Grow from 1,200 users to [your number] users");
  assertEquals(guardNumbers("$40k MRR, up 30% month on month", deck), "$40k MRR, up [your number] month on month");
  assertEquals(guardNumbers("Top 3 reasons", deck), "Top 3 reasons");
});

Deno.test("cleanCard: replacements must quote the slide", () => {
  const slide = "We are the Uber for farmers. Huge market.";
  const c = cleanCard({
    jobs: ["solution", "bogus"], verdict: "fix", doing: "explain",
    pushbacks: [
      { question: "What do you actually do?", why: "analogy", from: "We are the Uber for farmers", to: "We connect 200 farmers to buyers" },
      { question: "How big?", why: "vague", from: "made-up words", to: "Say the size" },
    ],
    edits: [{ from: "Huge market.", issue: "unsupported", to: "A $2bn market" }, { from: "not there", issue: "weak", to: "x" }],
  }, 3, slide, slide);
  assertEquals(c.jobs, ["solution"]);
  assertEquals(c.pushbacks[0].to, "We connect [your number] farmers to buyers");
  assertEquals(c.pushbacks[1].from, undefined);
  assertEquals(c.pushbacks[1].prepare, "Say the size");
  assertEquals(c.edits.length, 1);
  assertEquals(c.edits[0].to, "A [your number] market");
  assert(inText("“We are the  Uber”", slide));
});

Deno.test("deckHealth + cleanDeck + compareVersions", () => {
  const { rows } = structureMap([{ n: 1, jobs: ["cover"] }, { n: 2, jobs: ["problem"] }], "pre_seed");
  const cards = [cleanCard({ jobs: ["cover"], verdict: "works" }, 1, "", ""), cleanCard({ jobs: ["problem"], verdict: "rewrite" }, 2, "", "")];
  const h = deckHealth(cards, rows, "pre_seed");
  assert(h > 0 && h < 60, String(h));
  const d = cleanDeck({ verdict: "ok", top_changes: [{ slide: 9, change: "Add 500 users" }], drafts: [{ job: "ask", headline: "Raising", bullets: ["a"] }, { job: "cover" }] }, "", ["ask"], 2);
  assertEquals(d.top_changes[0].slide, null);
  assertEquals(d.top_changes[0].change, "Add [your number] users");
  assertEquals(d.drafts.length, 1);
  const after = [cleanCard({ jobs: ["cover"], verdict: "works" }, 1, "", ""), cleanCard({ jobs: ["problem"], verdict: "works" }, 2, "", ""), cleanCard({ jobs: ["ask"], verdict: "fix" }, 3, "", "")];
  const diff = compareVersions(cards, after);
  assertEquals(diff.map((x) => [x.job, x.better]), [["problem", true], ["ask", true]]);
});

Deno.test("unspace: letter-spaced headings count as one word", async () => {
  const { unspace, wordCount } = await import("./deck-core.ts");
  assertEquals(unspace("T H E P R O B L E M Kenya's fastest cargo"), "THEPROBLEM Kenya's fastest cargo");
  assertEquals(wordCount("B U S I N E S S M O D E L One price list, two engines."), 6);
  assertEquals(unspace("a big deal at 3 a.m."), "a big deal at 3 a.m.");
  assertEquals(wordCount(""), 0);
});

Deno.test("formatCheck: a wordy landscape deck is still a deck (warned)", () => {
  const r = formatCheck(Array.from({ length: 16 }, (_, i) => page(i + 1, 220)));
  assertEquals(r.is_deck, true);
  assertEquals(r.warnings.some((w) => w.includes("average 220 words")), true);
  assertEquals(r.walls.length, 16);
});

Deno.test("the Simulator's brief takes the verdict, strong slides and top changes from a Deck Doctor review", async () => {
  const { deckBriefFromReview } = await import("./deck-core.ts");
  const b = deckBriefFromReview({
    health: 64,
    cards: [{ n: 1, verdict: "works", headline: "Farmers lose 30% to pests" }, { n: 2, verdict: "fix", headline: "Market" }],
    deck: { verdict: "Strong problem, weak traction proof.", top_changes: [{ slide: 4, change: "Show paying customers", why: "x" }], consistency: [{ what: "Revenue differs on slides 3 and 9", slides: [3, 9], fix: "y" }] },
  });
  assertEquals(b.deck_concerns, ["Show paying customers", "Inconsistent: Revenue differs on slides 3 and 9"]);
  assertEquals(b.deck_summary, "Strong problem, weak traction proof. Strongest slides: Farmers lose 30% to pests. Deck health 64/100.");
  assertEquals(deckBriefFromReview(null), { deck_summary: undefined, deck_concerns: undefined });
});

Deno.test("a re-uploaded deck is matched to its earlier review, whatever the version suffix", async () => {
  const { deckKey, sameDeck } = await import("./deck-core.ts");
  assertEquals(deckKey("Shamba Deck v3 FINAL (1).pdf"), "shamba deck");
  assertEquals(deckKey("shamba-deck-v4.pdf"), "shamba deck");
  assertEquals(deckKey("Shamba Deck Dec 2026.pptx"), "shamba deck");
  assertEquals(sameDeck({ title: "Shamba Sense deck", file_name: "deck v2.pdf" }, { title: "Shamba Sense Deck (final)", file_name: "x.pdf" }), true);
  assertEquals(sameDeck({ title: "Shamba deck" }, { title: "Pesa Bridge deck" }), false);
  assertEquals(sameDeck({ title: "v2" }, { title: "v3" }), false, "names that are only a version never match");
});
