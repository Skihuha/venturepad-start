import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { agentCsv, agentEmail, dealEmail, deckEmail, dnaEmail, simEmail } from "./report-emails.ts";

Deno.test("dna email: type, score, gaps, next step; guest links to sign-up", () => {
  const d = { type: { name: "The Builder" }, readiness_score: 62, headline: "You ship fast.", receipts: [{ kind: "risk", means: "No proof of demand", fix: "Talk to 10 buyers" }], plan: [{ action: "Write your one-liner" }] };
  const e = dnaEmail(d, "abc", {});
  assertStringIncludes(e.subject, "The Builder");
  assertStringIncludes(e.text, "62/100");
  assertStringIncludes(e.text, "Talk to 10 buyers");
  assertStringIncludes(e.text, "Write your one-liner");
  assertStringIncludes(e.text, encodeURIComponent("/agent0?report=abc"));
  const g = dnaEmail(d, null, { guest: true });
  assertStringIncludes(g.text, "Create your free account");
});

Deno.test("dna email v3: stage score, raise verdict, investor questions", () => {
  const e = dnaEmail({ version: 3, type: { name: "X" }, readiness_score: 40,
    raise: { ready: false, money: "grants", why: "No one has paid yet.", before: "Talk to 10 shop owners." },
    investor_questions: ["Who has paid you?"] }, "a", {});
  assertStringIncludes(e.text, "Ready for your stage: 40/100");
  assertStringIncludes(e.text, "Not yet. No one has paid yet.");
  assertStringIncludes(e.text, "Before you ask anyone: Talk to 10 shop owners.");
  assertStringIncludes(e.text, "Who has paid you?");
});

Deno.test("shared report says who shared it and escapes their name", () => {
  const e = dnaEmail({ type: { name: "X" } }, "a", { sharedBy: "<b>Amina</b>" });
  assertStringIncludes(e.html, "&lt;b&gt;Amina&lt;/b&gt;");
  assert(!e.html.includes("<b>Amina</b>"));
});

Deno.test("sim email names the investor as fictional and lists fixes", () => {
  const e = simEmail({ score: 51, outcome: "second_meeting", persona: { name: "Wanjiru", firm: "Savanna Capital" }, next_meeting_prep: ["Bring cohort data", "Cut the market slide", "Name your ask"] });
  assertStringIncludes(e.text, "fictional");
  assertStringIncludes(e.text, "Wants a second meeting");
  assertStringIncludes(e.text, "3. Name your ask");
});

Deno.test("empty parts are left out", () => {
  const e = deckEmail({ id: "d1", health: null, result: {} });
  assert(!e.text.includes("Deck health"));
  assert(!e.html.includes("<ol"));
});

Deno.test("agent csv guards formulas and quotes commas", () => {
  const csv = agentCsv([{ name: "=HYPERLINK(1)", type: "vc", hq: "Nairobi, Kenya", reasons: ["a", "b"] }]);
  assertStringIncludes(csv, `"'=HYPERLINK(1)"`);
  assertStringIncludes(csv, `"Nairobi, Kenya"`);
  const e = agentEmail({ id: "r", results: [{ name: "Fund A", type: "vc" }] });
  assertEquals(e.attachments?.[0].filename, "investor-shortlist.csv");
});

Deno.test("deal email splits push-back from standard", () => {
  const e = dealEmail({ id: "x", investor_name: "Acme" }, { summary: "A SAFE.", clauses: [{ topic: "Liq pref", plain: "2x", unusual: true }, { topic: "Cap", plain: "$5M", unusual: false }], missing: ["Pro rata"] });
  assertStringIncludes(e.text, "Worth pushing back on\n1. Liq pref: 2x");
  assertStringIncludes(e.text, "Looks standard\n1. Cap: $5M");
  assertStringIncludes(e.text, "Pro rata");
});
