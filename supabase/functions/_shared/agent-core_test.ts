import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanDrafts, cleanPrep, draftPrompt, founderBlock, introVia, investorBlock, OUTCOME_STAGE, prepPrompt, topCoinvestors } from "./agent-core.ts";

Deno.test("founder block skips empty facts and says when there's nothing", () => {
  assertEquals(founderBlock({}), "(The founder hasn't filled in a profile yet.)");
  const b = founderBlock({ startup: "Pesa", sector: "Fintech", proof: ["Paying customers: 40 shops pay KSh 2,000 a month"], revenue: "" });
  assert(b.includes("Startup: Pesa") && b.includes("Proof they have") && !b.includes("Monthly revenue"));
});

Deno.test("draft prompt asks for an intro only when there's someone to ask", () => {
  const i = { name: "Quiet Fund", evidence: ["Backed 3 Fintech companies (A, B, C)"], quotes: ["We back founders fixing payments."] };
  assert(draftPrompt({}, i).user.includes('"intro_ask": null'));
  const withIntro = draftPrompt({}, { ...i, intro_via: "Jane Doe (CEO, Pesa)" });
  assert(withIntro.user.includes("Jane Doe (CEO, Pesa)"));
  assert(investorBlock(i).includes('"We back founders fixing payments."'));
  assert(draftPrompt({}, i).system.includes("placeholder"));
});

Deno.test("drafts and prep are cleaned", () => {
  assertEquals(cleanDrafts({ email: "too short" }), null);
  const d = cleanDrafts({ subject: "", email: "Hi Amina — we're Pesa, a payments app for 40 shops in Nairobi. You backed Lipa, so…", intro_ask: "", linkedin: "Hi" })!;
  assertEquals(d.subject, "Introduction");
  assertEquals(d.intro_ask, null);
  assertEquals(cleanPrep({ questions: ["one?"] }, [], []), null);
  const p = cleanPrep({ questions: ["How do you acquire shops?", "What is churn after 3 months?", "x"], angle: "Lead with payments", avoid: "" }, ["Paying customers"], ["Large raise"])!;
  assertEquals(p.questions.length, 2);
  assertEquals(p.gaps, ["Paying customers"]);
  assert(prepPrompt({ gaps: ["Unit economics"] }, { name: "X" }).user.includes("Gaps an investor will spot: Unit economics"));
});

Deno.test("intro via prefers founders of relevant companies", () => {
  const f = [
    { company: "Other Co", people: [{ name: "Sam Lee", role: "CEO" }] },
    { company: "Pesa", people: [{ name: "Jane Doe", role: "" }] },
  ];
  assertEquals(introVia(f, ["Pesa"]), "Jane Doe (Pesa)");
  assertEquals(introVia(f, []), "Sam Lee (CEO, Other Co)");
  assertEquals(introVia([], []), null);
});

Deno.test("co-investors and outcome stages", () => {
  const rows = [
    { deal_id: "d1", investor_id: "me", name: "Me" }, { deal_id: "d1", investor_id: "a", name: "Alpha" },
    { deal_id: "d2", investor_id: "a", name: "Alpha" }, { deal_id: "d2", investor_id: "b", name: "Beta" },
    { deal_id: "d9", investor_id: "c", name: "Gamma" },
  ];
  assertEquals(topCoinvestors(rows, "me", new Set(["d1", "d2"])), ["Alpha", "Beta"]);
  assertEquals(OUTCOME_STAGE.meeting, "first-call");
  assertEquals(OUTCOME_STAGE.passed, null);
});
