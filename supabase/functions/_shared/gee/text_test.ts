import { assertEquals } from "jsr:@std/assert@1";
import { checkLimits, countChars, countUnits, countWords, fitToLimit, limitsFromText, questionKey, resolveLimits } from "./text.ts";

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

Deno.test("form language: French, Portuguese, Swahili and Arabic forms are recognised; English by default", async () => {
  const { detectFormLanguage } = await import("./text.ts");
  assertEquals(detectFormLanguage("Décrivez votre entreprise et le problème que vous résolvez."), "fr");
  assertEquals(detectFormLanguage("Quel est votre chiffre d'affaires annuel ?"), "fr");
  assertEquals(detectFormLanguage("Descreva a sua empresa e o problema que resolve."), "pt");
  assertEquals(detectFormLanguage("Eleza biashara yako na kwa nini ni muhimu kwa jamii."), "sw");
  assertEquals(detectFormLanguage("صف شركتك والمشكلة التي تحلها"), "ar");
  assertEquals(detectFormLanguage("Describe your company and the problem you solve."), "en");
  assertEquals(detectFormLanguage("Company name"), "en");
  assertEquals(detectFormLanguage(""), "en");
});
