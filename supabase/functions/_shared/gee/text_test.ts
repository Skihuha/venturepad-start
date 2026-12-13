import { assert, assertEquals } from "jsr:@std/assert@1";
import { bulletLines, forceShape, readsLikeAList, sentencesOf, shapeFromText, shapeProblems, shapeText, checkLimits, countChars, countUnits, countWords, fitToLimit, limitsFromText, questionKey, resolveLimits } from "./text.ts";

Deno.test("characters count spaces and punctuation; emoji is one character but two maxlength units", () => {
  assertEquals(countChars("We sell solar, in Kenya."), 24);
  assertEquals(countChars("Hi 👋"), 4);
  assertEquals(countUnits("Hi 👋"), 5);
  assertEquals(countChars("Café"), 4);
});

Deno.test("words: hyphens and apostrophes stay inside a word; numbers count", () => {
  assertEquals(countWords("We're a women-led agri-tech startup, founded in 2021."), 8);
  assertEquals(countWords("   "), 0);
  assertEquals(countWords("one\ntwo\tthree"), 3);
});

Deno.test("limits are read from question text, minimums ignored, stricter wins", () => {
  assertEquals(limitsFromText("Describe your product (max 1,000 characters)"), { char_limit: 1000, word_limit: null });
  assertEquals(limitsFromText("In no more than 250 words, explain your traction"), { char_limit: null, word_limit: 250 });
  assertEquals(limitsFromText("At least 50 words, maximum 300 words"), { char_limit: null, word_limit: 300 });
  assertEquals(limitsFromText("Tell us about your team"), { char_limit: null, word_limit: null });
  assertEquals(resolveLimits(500, "Up to 400 characters").char_limit, 400);
  assertEquals(resolveLimits(300, "Up to 400 characters").char_limit, 300);
  assertEquals(resolveLimits(300, "Up to 400 characters").source, "both");
});

Deno.test("checkLimits reports exact overage for characters, maxlength units and words", () => {
  const c = checkLimits("a".repeat(210), { char_limit: 200, word_limit: null });
  assertEquals(c.within_limit, false);
  assertEquals(c.over_by.characters, 10);
  const e = checkLimits("👋".repeat(60), { char_limit: 100, word_limit: null, maxlength: 100 });
  assertEquals(e.character_count, 60);
  assertEquals(e.within_limit, false, "120 UTF-16 units break a maxlength of 100");
  const w = checkLimits("one two three four", { char_limit: null, word_limit: 3 });
  assertEquals(w.over_by.words, 1);
});

Deno.test("fitToLimit keeps whole sentences, never cuts a word or number", () => {
  const text = "We serve 1,200 farmers in Nakuru. Revenue is US$5,000 a month. We plan to reach Uganda next year.";
  const f = fitToLimit(text, { char_limit: 70, word_limit: null });
  assertEquals(f.trimmed, true);
  assertEquals(f.text, "We serve 1,200 farmers in Nakuru. Revenue is US$5,000 a month.");
  assertEquals(countChars(f.text) <= 70, true);
  const w = fitToLimit("Alpha beta gamma delta epsilon", { char_limit: null, word_limit: 3 });
  assertEquals(w.text, "Alpha beta gamma");
  const same = fitToLimit("Short.", { char_limit: 100, word_limit: null });
  assertEquals(same.trimmed, false);
});

Deno.test("questionKey ignores limits and punctuation, so the same question matches", () => {
  assertEquals(questionKey("Describe your product (max 500 characters)"), questionKey("Describe your product?"));
});

Deno.test("the box's own instructions give the shape of the answer", () => {
  assertEquals(shapeFromText("Top reasons that we should invest in you\nTry to do this in 3-5 bullet points").bullets, { min: 3, max: 5 });
  assertEquals(shapeFromText("Description\nTwo to three lines that describe what your startup does.").sentences, { min: 2, max: 3 });
  assertEquals(shapeFromText("In one sentence, what do you do?").sentences, { min: 1, max: 1 });
  assertEquals(shapeFromText("Tagline").sentences, { min: 1, max: 1 });
  assertEquals(shapeFromText("List your milestones as bullet points").bullets, { min: 3, max: 5 });
  assertEquals(shapeFromText("Describe your team"), { bullets: null, sentences: null, words: null });
  assertEquals(shapeFromText("What are your key points of difference?").bullets, null);
  assertEquals(shapeText(shapeFromText("Two to three lines")), "2 to 3 sentences in all (one short paragraph, about 60 words at most). No more.");
});

Deno.test("shape problems are found and, as a last resort, fixed without inventing anything", () => {
  const long = "We are ThatcherX, a cargo-drone startup in Kenya. We fly hub to hub. We hold a KCAA licence. Six couriers have signed. We are raising $500K.";
  assertEquals(sentencesOf(long).length, 5);
  assertEquals(sentencesOf("It flies at 115.5 km/h, e.g. on 250 km routes. It carries 25 kg.").length, 2);
  const three = shapeFromText("Two to three lines");
  assertEquals(shapeProblems(long, three), ["5 sentences, 3 at most"]);
  assertEquals(forceShape(long, three), "We are ThatcherX, a cargo-drone startup in Kenya. We fly hub to hub. We hold a KCAA licence.");
  const bullets = shapeFromText("3-5 bullet points");
  assertEquals(shapeProblems(long, bullets), ["not in bullet points"]);
  const b = forceShape(long, bullets);
  assertEquals(bulletLines(b).length, 5);
  assertEquals(shapeProblems(b, bullets), []);
  assertEquals(shapeProblems("Intro line\n- one\n- two\n- three", bullets), ["text outside the bullets"]);
});

Deno.test("a sentence that strings specs together reads like a list; a plain one doesn't", () => {
  assert(readsLikeAList("Our product is the Cargo X1, a VTOL aircraft that carries up to 25 kg, flies at 115 km/h on routes up to 500 km, and lands without a runway."));
  assert(readsLikeAList("Traction: six couriers, two hospitals, one county, and more."));
  assertEquals(readsLikeAList("We fly urgent parcels between Kenyan cities above the traffic. Six courier customers have already signed with us."), false);
});
