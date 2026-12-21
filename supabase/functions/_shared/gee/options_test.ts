import { assert, assertEquals } from "jsr:@std/assert@1";
import { answerOptionsMessages, AnswerOptionsSchema, OPTION_STYLES } from "./ai-workflows.ts";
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
