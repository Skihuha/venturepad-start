import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  buildReportV4, chapterRead, cleanAiV4, cleanContext, contextCheck, contextSteps, honestLine, prefillFrom, PROOF,
  questionsForV4, raiseVerdict, roomTraits, shuffled, traitsFrom, V4_QUESTIONS, V4_STAGES, V4_STORIES, V4_TAPS, type V4Answer,
} from "./dna-v4.ts";
import { BALANCED_BAND, CHAPTERS, endOf, LENS, TRAIT_KEYS, TRAITS } from "./dna-traits.ts";
import { FOUNDER_TYPES, PLAN_TOOLS } from "./dna-core.ts";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

Deno.test("bank: unique keys, 9 taps and 2 stories, every chapter has taps", () => {
  assertEquals(new Set(V4_QUESTIONS.map((q) => q.key)).size, V4_QUESTIONS.length);
  assertEquals(V4_TAPS.length, 9);
  assertEquals(V4_STORIES.length, 2);
  for (const c of CHAPTERS) assertEquals(V4_TAPS.filter((q) => q.chapter === c.n).length, 3);
});

Deno.test("bank: short questions, short options, at most 2 traits per option, no fundraising words", () => {
  const banned = /\b(cac|valuation|runway|equity|investor|term sheet|burn|dilution|raise)\b/i;
  for (const q of V4_TAPS) {
    assert(words(q.text) <= 20, `${q.key} question too long`);
    assert(!banned.test(q.text), `${q.key} uses fundraising words`);
    assertEquals(q.choices!.length, 4);
    for (const c of q.choices!) {
      assert(words(c.label) <= 12, `${q.key}.${c.id} option too long`);
      assert(!banned.test(c.label), `${q.key}.${c.id} uses fundraising words`);
      const moved = Object.values(c.t).filter((v) => v);
      assert(moved.length >= 1 && moved.length <= 2, `${q.key}.${c.id} moves ${moved.length} traits`);
    }
  }
});

Deno.test("bank: every trait has at least 3 questions pulling each way overall", () => {
  for (const k of TRAIT_KEYS) {
    const qs = V4_TAPS.filter((q) => q.choices!.some((c) => c.t[k]));
    assert(qs.length >= 3, `${k} has ${qs.length} questions`);
    assert(V4_TAPS.some((q) => q.choices!.some((c) => (c.t[k] ?? 0) > 0)), `${k} has no + signal`);
    assert(V4_TAPS.some((q) => q.choices!.some((c) => (c.t[k] ?? 0) < 0)), `${k} has no − signal`);
  }
});

Deno.test("stage wording changes words only, never ids or weights", () => {
  for (const s of V4_STAGES) {
    const qs = questionsForV4(s.id);
    assertEquals(qs.map((q) => q.key), V4_QUESTIONS.map((q) => q.key));
    qs.forEach((q, i) => assertEquals(q.choices?.map((c) => [c.id, c.t]), V4_QUESTIONS[i].choices?.map((c) => [c.id, c.t])));
  }
  assert(questionsForV4("idea").find((q) => q.key === "voice_note")!.text.includes("idea"));
});

Deno.test("context: proof questions never ask for users before people use it, or revenue before anyone pays", () => {
  for (const s of ["idea", "building"] as const) assert(!/\b(users?|revenue|paying|week)\b/i.test(PROOF[s].text + PROOF[s].choices.map((c) => c.label).join(" ")), s);
  assert(!/revenue|\$/i.test(PROOF.mvp.text + PROOF.mvp.choices.map((c) => c.label).join(" ")));
  assertEquals(contextSteps({ stage: null, proof: null, raise: null }), ["stage", "proof", "raise"]);
  assertEquals(contextSteps({ stage: "building", proof: null, raise: "soon" }), ["proof"]);
  assertEquals(cleanContext({ stage: "building", proof: "u10", raise: "nope" }), { stage: "building", proof: null, raise: null });
  assertEquals(cleanContext({ stage: "mvp", proof: "u10", raise: "now" }), { stage: "mvp", proof: "u10", raise: "now" });
});

Deno.test("prefill only from unambiguous answers", () => {
  assertEquals(prefillFrom("pre_seed", "soon"), { raise: "soon" });
  assertEquals(prefillFrom("Idea", null), { stage: "idea" });
  assertEquals(prefillFrom("MVP", "bogus"), { stage: "mvp" });
});

Deno.test("shuffle: same seed same order, all ids kept", () => {
  const q = V4_TAPS[0].choices!;
  const a = shuffled(q, 42, "wedding").map((c) => c.id);
  assertEquals(a, shuffled(q, 42, "wedding").map((c) => c.id));
  assertEquals([...a].sort(), ["a", "b", "c", "d"]);
  const orders = new Set(Array.from({ length: 30 }, (_, i) => shuffled(q, i, "wedding").map((c) => c.id).join("")));
  assert(orders.size > 3, "shuffle should vary with the seed");
});

const all = (pick: (q: typeof V4_TAPS[number]) => string): V4Answer[] => V4_TAPS.map((q) => ({ key: q.key, choice: pick(q) }));

Deno.test("scores run −100…100, extremes reach the ends, unknown answers ignored", () => {
  for (const k of TRAIT_KEYS) {
    const maxUp = all((q) => q.choices!.slice().sort((a, b) => (b.t[k] ?? 0) - (a.t[k] ?? 0))[0].id);
    const maxDown = all((q) => q.choices!.slice().sort((a, b) => (a.t[k] ?? 0) - (b.t[k] ?? 0))[0].id);
    assertEquals(traitsFrom(maxUp)[k].score, 100, `${k} up`);
    assertEquals(traitsFrom(maxDown)[k].score, -100, `${k} down`);
  }
  const t = traitsFrom([{ key: "nope", choice: "a" }, { key: "matatu", choice: "z" }]);
  for (const k of TRAIT_KEYS) assertEquals(t[k].score, 0);
});

Deno.test("story nudges: one per trait, ±25, confidence counts signals", () => {
  const base = traitsFrom([{ key: "matatu", choice: "a" }]);
  const n = traitsFrom([{ key: "matatu", choice: "a" }], [{ trait: "risk", dir: -1 }, { trait: "risk", dir: -1 }]);
  assertEquals(n.risk.score, base.risk.score - 25);
  assertEquals(base.risk.confidence, "low");
  assertEquals(n.risk.confidence, "medium");
});

Deno.test("all 8 archetypes are reachable and chapter reads come from that chapter", () => {
  const seen = new Set<string>();
  for (let m = 0; m < 4 ** 6; m += 3) {
    const ans = all((q) => q.choices![(Math.floor(m / 4 ** (V4_TAPS.indexOf(q) % 6)) + V4_TAPS.indexOf(q)) % 4].id);
    seen.add(buildReportV4({ context: { stage: "idea", proof: "few", raise: "not_yet" }, tone: "honest", answers: ans, stories: {}, ai: null }).type.id);
  }
  assertEquals(seen.size, FOUNDER_TYPES.length);
  const read = chapterRead(1, [{ key: "phone_dies", choice: "c" }, { key: "group_project", choice: "c" }]);
  assertEquals(read, "multiplier");
});

Deno.test("balanced traits get no lens rows; every end has a full lens row", () => {
  assertEquals(endOf("energy", BALANCED_BAND - 1), null);
  assertEquals(endOf("energy", -BALANCED_BAND), "maker");
  for (const k of TRAIT_KEYS) {
    for (const end of [TRAITS[k].low.end, TRAITS[k].high.end]) {
      const l = LENS[end];
      assert(l.reads && l.question && l.counter && l.strength && l.move, end);
      assert(l.tool in PLAN_TOOLS, end);
    }
  }
  const room = roomTraits(traitsFrom([{ key: "matatu", choice: "a" }]));
  assertEquals(room.map((r) => r.key), ["risk"]);
});

Deno.test("context check and raise verdict come from the answers, no AI", () => {
  const c = contextCheck({ stage: "idea", proof: "many", raise: "now" }, 2);
  assertEquals(c.items.map((i) => i.status), ["yes", "partly", "yes"]);
  assertEquals(c.score, 83);
  assertEquals(contextCheck({ stage: "building", proof: "team", raise: "not_yet" }, 0).score, 33);
  assertEquals(raiseVerdict({ stage: "idea", proof: "many", raise: "now" })!.ready, false);
  assertEquals(raiseVerdict({ stage: "idea", proof: "many", raise: "now" })!.money, "grants");
  assertEquals(raiseVerdict({ stage: "mvp", proof: "u1000", raise: "soon" })!.money, "angels");
  assertEquals(raiseVerdict({ stage: null, proof: null, raise: null }), null);
});

Deno.test("AI output: quotes must be real, numbers must be the founder's, room traits only", () => {
  const stories = { hard_week: "I called my two biggest customers and asked them to pay 50,000 early.", changed_mind: "I thought I could do it alone until my sister showed me the books." };
  const ai = cleanAiV4({
    headline: "You will raise $2M by June",
    personal: { energy: "You reach for the phone first, like with those customers.", risk: "You promised 3 investors." },
    receipts: [
      { quote: "called my two biggest customers", trait: "energy", means: "You sell when it gets hard." },
      { quote: "I won an award", trait: "energy", means: "Made up." },
    ],
    nudges: [{ trait: "control", dir: 1, quote: "until my sister showed me the books" }, { trait: "control", dir: 1, quote: "invented" }],
    moves: [{ text: "Practise the 50,000 story", trait: "energy", tool: "simulation" }, { text: "Hire 4 people", trait: "control", tool: "vault" }, { text: "Bad tool", trait: "energy", tool: "rocket" }],
  }, stories, ["energy", "risk"]);
  assertEquals(ai.headline, "");
  assertEquals(Object.keys(ai.personal), ["energy"]);
  assertEquals(ai.receipts.length, 1);
  assertEquals(ai.receipts[0].question_key, "hard_week");
  assertEquals(ai.nudges.length, 1);
  assertEquals(ai.moves.map((m) => m.tool), ["simulation", "none"]);
  assert(honestLine("Keep the 50,000 promise", ["paid 50,000"]));
  assert(!honestLine("Visit www.example.com", []));
});

Deno.test("report: works without the AI, has lens rows, moves, questions and since-last", () => {
  const answers = all((q) => q.choices![0].id);
  const r = buildReportV4({
    context: { stage: "building", proof: "feedback", raise: "soon" }, tone: "roast", answers,
    stories: { hard_week: "I went to the market and asked traders what broke.", changed_mind: "asdf" },
    ai: null, prevTraits: { risk: -80, energy: 0 }, prevAt: "2026-12-01T00:00:00Z",
  });
  assertEquals(r.version, 4);
  assertEquals(r.traits.length, 6);
  assert(r.room.length >= 1 && r.room.length <= 3);
  assertEquals(r.moves.length, r.room.length);
  assertEquals(r.investor_questions, r.room.map((x) => x.question));
  assert(r.room.every((x) => x.personal === null));
  assertEquals(r.context_check.items.find((i) => i.id === "story")!.status, "partly");
  assert(r.since && r.since.moved.some((m) => m.trait === "risk"));
  for (const t of r.traits) if (t.end) assert(t.because, `${t.key} has a because`);
});
