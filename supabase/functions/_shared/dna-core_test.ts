import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  applyNudges, cleanAi, dialsFrom, findQuote, FOUNDER_TYPES, junkReason, LEVELS, localSpecificity, QUESTIONS, readiness, typeFor,
} from "./dna-core.ts";

Deno.test("bank: every level has taps and one written answer; ids unique", () => {
  for (const l of LEVELS) {
    const qs = QUESTIONS.filter((q) => q.level === l.level);
    assertEquals(qs.filter((q) => q.kind === "text").length, 1);
    assert(qs.filter((q) => q.kind === "tap").length >= 3);
  }
  assertEquals(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length);
});

Deno.test("all 8 types are reachable from the taps", () => {
  const taps = QUESTIONS.filter((q) => q.kind === "tap");
  const seen = new Set<string>();
  // try every choice of every question independently in a few patterns
  const n = taps.length;
  for (let mask = 0; mask < 4 ** Math.min(n, 6); mask += 7) {
    const answers = taps.map((q, i) => ({ question_id: q.id, choice_id: q.choices![(Math.floor(mask / 4 ** (i % 6)) + i) % 4].id }));
    seen.add(typeFor(dialsFrom(answers)).id);
  }
  assertEquals(seen.size, 8);
  assertEquals(new Set(FOUNDER_TYPES.map((t) => `${t.build}${t.risk}${t.decide}`)).size, 8);
  for (const t of FOUNDER_TYPES) assert(FOUNDER_TYPES.some((x) => x.id === t.cofounder), t.id);
});

Deno.test("same taps, same type; unknown answers ignored", () => {
  const a = [{ question_id: "saturday", choice_id: "b" }, { question_id: "launch", choice_id: "d" }, { question_id: "nope", choice_id: "a" }];
  assertEquals(dialsFrom(a), { build: 4, risk: 1, decide: 1 });
  assertEquals(typeFor(dialsFrom(a)).id, "growth_machine");
  assertEquals(typeFor({ build: 0, risk: 0, decide: 0 }).id, "rocket_engineer");
});

Deno.test("junk answers get a nudge, real ones pass", () => {
  for (const j of ["asdf asdf", "ok", "aaaaaaa bbbbb cccc", "lorem ipsum dolor sit", "xkcd zzz qrst bcdf", "test test test test test"]) {
    assert(junkReason(j), j);
  }
  assertEquals(junkReason("We help clinics in Kisumu track stock so they stop running out of malaria tests."), null);
  assertEquals(junkReason("Mama Wanjiku paid KSh 2,000 in March"), null);
});

Deno.test("specificity without AI", () => {
  assertEquals(localSpecificity("lots of interest"), 0);
  assert(localSpecificity("Mama Wanjiku paid KSh 2,000 in March") >= 2);
});

Deno.test("AI output: quotes must be real, nudges one step", () => {
  const texts = { what: "We help clinics track stock.", paid: "Nobody yet, but lots of interest", kill: "If M-Pesa changes fees we die." };
  const ai = cleanAi({
    receipts: [
      { quote: "lots of interest", kind: "risk", means: "No revenue.", fix: "Charge 5 users." },
      { quote: "We have 400 paying customers", kind: "strength", means: "invented" },
      { quote: "“If M-Pesa changes fees”", kind: "strength", means: "Knows the risk." },
    ],
    contradictions: [{ a: "We help clinics", b: "track stock", why: "same answer" }, { a: "track stock", b: "Nobody yet", why: "ok" }],
    nudges: [{ dial: "build", dir: 1, quote: "lots of interest" }, { dial: "build", dir: 1, quote: "lots of interest" }, { dial: "risk", dir: -1, quote: "made up" }],
    plan: [{ action: "Charge your next 5 users", tool: "deal" }, { action: "x", tool: "hack" }],
    specificity: { what: 2, paid: 9 },
  }, texts);
  assertEquals(ai.receipts.map((r) => r.question_id), ["paid", "kill"]);
  assertEquals(ai.contradictions.length, 1);
  assertEquals(ai.nudges.length, 2);
  assertEquals(applyNudges({ build: 0, risk: 0, decide: 0 }, ai.nudges), { build: 1, risk: 0, decide: 0 });
  assertEquals(ai.plan[1].tool, "none");
  assertEquals(ai.specificity, { what: 2, paid: 3, kill: 1 });
  assertEquals(findQuote("ab", texts), null);
});

Deno.test("readiness rewards specifics", () => {
  assert(readiness({ a: 3, b: 3, c: 3 }, 0, "seed") > readiness({ a: 0, b: 1, c: 0 }, 1, "seed"));
  assertEquals(readiness({}, 5, "idea"), 10);
});

// ── Questions per stage ───────────────────────────────────────────────────────
import { followupPrompt, questionsFor, STAGES } from "./dna-core.ts";

Deno.test("every stage gets the same question ids, order and dials", () => {
  for (const s of STAGES) {
    const qs = questionsFor(s.id);
    assertEquals(qs.map((q) => q.id), QUESTIONS.map((q) => q.id));
    qs.forEach((q, i) => assertEquals(q.choices?.map((c) => [c.id, c.d]), QUESTIONS[i].choices?.map((c) => [c.id, c.d])));
    for (const q of qs) for (const c of q.choices ?? []) assertEquals(c.label.length > 0, true);
  }
});

Deno.test("an idea-stage founder is never asked about payments, revenue or acquisition cost", () => {
  const words = questionsFor("idea").map((q) => [q.text, q.hint ?? "", q.placeholder ?? "", ...(q.choices ?? []).map((c) => c.label)].join(" ")).join(" ");
  for (const bad of [/paid you/i, /revenue/i, /acquisition cost/i, /hasn't paid/i, /customer loves/i, /three customers/i, /20 customers/i]) {
    assertEquals(bad.test(words), false, String(bad));
  }
  // traction founders still get the payment question
  assertEquals(questionsFor("traction").find((q) => q.id === "paid")!.text, QUESTIONS.find((q) => q.id === "paid")!.text);
});

Deno.test("a follow-up answer can be just a number", () => {
  assertEquals(junkReason("KSh 50,000", { short: true }), null);
  assertEquals(junkReason("$12k", { short: true }), null);
  assertEquals(junkReason("12 traders", { short: true }), null);
  assertEquals(junkReason("about twelve traders", { short: true }), null);
  assertEquals(typeof junkReason("1234", { short: true }), "string");
  assertEquals(typeof junkReason("asdf", { short: true }), "string");
  // main questions still need a real sentence
  assertEquals(typeof junkReason("KSh 50,000"), "string");
});

Deno.test("follow-ups are told the founder's stage", () => {
  const p = followupPrompt({ question: "q", answer: "a", tone: "honest", stage: "idea" });
  assertEquals(/never ask about revenue, sales, volumes/i.test(p), true);
});
