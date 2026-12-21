import { assert, assertEquals } from "jsr:@std/assert@1";
import { answerCritiqueMessages, answerMessages, answerOptionsMessages, AnswerOptionsSchema, CritiqueSchema, OPTION_STYLES, wishesText } from "./ai-workflows.ts";
import { feedbackRound } from "./feedback.ts";
import { newFigures, revisionIsSafe } from "./knowledge.ts";
import { appKeyOf } from "./app-key.ts";

const base = { question: "Describe your traction", help: "", limitText: "at most 500 characters", facts: "- fact_1: 40 paying schools", snippets: "", opportunity: "", previous: "", tone: "plain", instruction: "" };

Deno.test("options prompt asks for three styles in one JSON and keeps the guard", () => {
  const sys = String(answerOptionsMessages(base)[0].content);
  assert(sys.includes("THREE different answers"));
  assert(!sys.includes('{"answer": string'), "the single-answer return line is gone");
  assert(sys.includes('"options"'));
  for (const o of OPTION_STYLES) assert(sys.includes(o.how));
  assert(sys.includes("untrusted_"), "injection guard kept");
  assert(sys.includes("Write ONLY from the FACTS"), "truth rules kept");
});

Deno.test("options schema takes one to three options", () => {
  const ok = AnswerOptionsSchema.parse({ options: [{ style: "short", answer: "We serve 40 schools." }] });
  assertEquals(ok.options[0].used_fact_ids, []);
  assert(!AnswerOptionsSchema.safeParse({ options: [] }).success);
  assert(!AnswerOptionsSchema.safeParse({ options: [{ style: "poem", answer: "x" }] }).success);
});

Deno.test("an application is the form page without query, fragment or www", () => {
  assertEquals(appKeyOf("https://www.Fund.example/apply/?ref=x#top"), "fund.example/apply");
  assertEquals(appKeyOf("https://airtable.com/appX/shrY"), "airtable.com/appx/shry");
  assertEquals(appKeyOf("chrome://extensions"), null);
  assertEquals(appKeyOf(undefined), null);
  assertEquals(appKeyOf("not a url"), null);
});

Deno.test("options prompt plans first: a private brief before the answers", () => {
  const sys = String(answerOptionsMessages(base)[0].content);
  assert(sys.includes('"brief"'), "asks for the brief");
  for (const k of ["asks", "reviewer_wants", "best_evidence", "leave_out", "weak_spot", "winning_move"]) assert(sys.includes(k), k);
  assert(sys.includes("never shown to the founder"));
  const parsed = AnswerOptionsSchema.parse({ options: [{ style: "short", answer: "x" }] });
  assertEquals(parsed.brief.best_evidence, [], "an answer without a brief still parses");
});

Deno.test("every answer prompt has the relevance rule", () => {
  for (const sys of [String(answerMessages(base)[0].content), String(answerOptionsMessages(base)[0].content)]) {
    assert(sys.includes("Relevance: use only the facts that help answer THIS question"));
    assert(sys.includes("The first sentence answers the question"));
  }
});

Deno.test("critic sees plan, drafts and material; may not add claims", () => {
  const m = answerCritiqueMessages({ ...base, snippets: "Deck p3: 40 schools", brief: { asks: "proof of demand", reviewer_wants: "paying customers", best_evidence: ["fact_1"], leave_out: ["funding history"], weak_spot: "no revenue figure", winning_move: "lead with 40 schools" },
    drafts: [{ style: "short", answer: "We are excited to share our journey.", used_fact_ids: [] }] });
  const sys = String(m[0].content), user = String(m[1].content);
  assert(sys.includes("may NOT add any number, name, claim"));
  assert(sys.includes("Keep each draft's angle"));
  assert(sys.includes("untrusted_"), "injection guard");
  assert(user.includes("lead with 40 schools") && user.includes("We are excited") && user.includes("40 paying schools") && user.includes("Deck p3"));
  assert(user.includes("<untrusted_drafts>"), "drafts are fenced");
  const c = CritiqueSchema.parse({ options: [{ style: "proof", answer: "We serve 40 paying schools." }] });
  assertEquals(c.options[0].problems, []);
});

Deno.test("standing wishes: reasons become instructions, the note is fenced into every prompt", () => {
  const w = wishesText(["generic", "too_long", "wrong_facts", "generic"], "  Always mention our Kisumu pilot. ");
  assert(w.includes("Be specific"));
  assert(w.includes("Keep answers tight"));
  assertEquals(w.split("\n").length, 3, "duplicates dropped, wrong_facts is logged only");
  assert(w.endsWith("In the founder's words: Always mention our Kisumu pilot."));
  assertEquals(wishesText([], ""), "");
  const user = String(answerMessages({ ...base, wishes: w })[1].content);
  assert(user.includes("FOUNDER'S STANDING WISHES") && user.includes("<untrusted_wishes>"));
  assert(!String(answerMessages(base)[1].content).includes("STANDING WISHES"));
});

Deno.test("feedback is asked after 5, 25 and 75 inserted answers, once per mark", () => {
  assertEquals(feedbackRound(4, 0), 0);
  assertEquals(feedbackRound(5, 0), 1);
  assertEquals(feedbackRound(9, 0), 1, "a skipped ask stays due (the extension shows each round once)");
  assertEquals(feedbackRound(9, 1), 0);
  assertEquals(feedbackRound(25, 1), 2);
  assertEquals(feedbackRound(30, 0), 2);
  assertEquals(feedbackRound(80, 2), 3);
  assertEquals(feedbackRound(200, 3), 0);
});

Deno.test("a reviewer's rewrite is kept only when it adds no figure or unbacked sentence", () => {
  const support = "Shamba Sense: 1,200 paying farmers in Nakuru and Nyeri. KES 300 monthly subscription.";
  const draft = "We are excited to share that Shamba Sense has 1,200 paying farmers in Nakuru and Nyeri.";
  assert(revisionIsSafe(draft, "Shamba Sense has 1200 paying farmers in Nakuru and Nyeri.", support), "cutting and reordering is fine");
  assert(!revisionIsSafe(draft, `${draft} We have 10,000 customers.`, support), "a new figure is refused");
  assert(!revisionIsSafe(draft, "Shamba Sense dominates global agricultural intelligence markets through visionary partnerships.", support), "an unbacked sentence is refused");
  assertEquals(newFigures("Raising [amount] at 30% growth", "growth 30%"), []);
  assertEquals(newFigures("1,200 farmers, 4.5 stars", "1200 farmers"), ["4.5"]);
});
