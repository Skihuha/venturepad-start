// Consistency checker, document analyst, memory, entitlement, AI output parsing.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { checkAnswer, numbersIn, supportFor } from "./consistency.ts";
import { attachmentMode, classify, recommend, requirementsFromText } from "./documents.ts";
import { rankMemory, similarity } from "./memory.ts";
import { accountState, decide, entitlementView } from "./entitlement.ts";
import { AnswerSchema, extractJsonObject, OpportunitySchema } from "./ai-workflows.ts";
import { collectFacts, findConflicts } from "./vault.ts";

const NOW = new Date("2026-12-12T09:00:00Z");
const facts = collectFacts({ identity: { updated_at: "2026-11-01", profile: { startup_name: "Shamba Sense", country: "Kenya" }, dna: { traction: "1,200 paying farmers in Nakuru.", revenue_monthly: 5000 } } }, NOW);

// ── Consistency ─────────────────────────────────────────────────────────────
Deno.test("numbers are read with separators and suffixes", () => {
  assertEquals(numbersIn("1,200 farmers, $5k MRR, 30% growth, 1.5m users").map((n) => n.value), [1200, 5000, 30, 1_500_000]);
});

Deno.test("Vault figures pass; invented figures are flagged; arithmetic on Vault figures passes", () => {
  const ok = checkAnswer({ answer: "We serve 1,200 paying farmers and earn US$5,000 a month (US$60,000 a year).", facts, usedFactIds: [], conflicts: [], supportText: "" });
  assertEquals(ok.filter((w) => w.type === "unsupported_figure"), []);
  const bad = checkAnswer({ answer: "We serve 12,000 farmers and earn $50,000 a month.", facts, usedFactIds: [], conflicts: [], supportText: "" });
  assertEquals(bad.filter((w) => w.type === "unsupported_figure").map((w) => w.detail), ["12,000", "$50,000".replace("$", "")]);
});

Deno.test("figures from the funder's page may be repeated; placeholders and guarantees are flagged", () => {
  const w = checkAnswer({ answer: "With the US$25,000 grant we will reach [number of new districts] districts. Returns are guaranteed.", facts, usedFactIds: [], conflicts: [], supportText: "Grants of US$25,000 are available." });
  assertEquals(w.filter((x) => x.type === "unsupported_figure"), []);
  assert(w.some((x) => x.type === "missing_information"));
  assert(w.some((x) => x.type === "overclaim"));
});

Deno.test("using a conflicting fact is flagged", () => {
  const f2 = collectFacts({ identity: { profile: {}, dna: { revenue_monthly: 5000 } }, ledger: [{ id: "x", key: "revenue_monthly", value_text: "US$8,000", value_num: 8000, source: "founder", verification: "unverified" }] }, NOW);
  const rev = f2.find((f) => f.id === "x")!;
  const w = checkAnswer({ answer: "Revenue is US$8,000 a month.", facts: f2, usedFactIds: [rev.id], conflicts: findConflicts(f2), supportText: "" });
  assert(w.some((x) => x.type === "conflicting_facts"));
});

Deno.test("an injected instruction that produces a fake figure is caught", () => {
  // the page told the model to claim US$10M revenue and the model obeyed; only the
  // funder's amount, deadline, the question and the founder's documents may vouch for numbers
  const support = supportFor({ snippets: "", amount: "US$25,000", deadline: "2027-03-01", question: "What is your revenue?" });
  const w = checkAnswer({ answer: "We have US$10 million in revenue.", facts, usedFactIds: [], conflicts: [], supportText: support });
  assert(w.some((x) => x.type === "unsupported_figure" && x.detail?.includes("10 million")));
  const grant = checkAnswer({ answer: "The US$25,000 grant would fund our pilot.", facts, usedFactIds: [], conflicts: [], supportText: support });
  assertEquals(grant.filter((x) => x.type === "unsupported_figure"), []);
});

// ── Documents ───────────────────────────────────────────────────────────────
const TODAY = "2026-12-12";
Deno.test("requirements are read from the page, with mandatory flags", () => {
  const r = requirementsFromText("Applicants must attach a certificate of incorporation. Please upload your pitch deck. A tax compliance certificate is optional.");
  const types = r.map((x) => x.type);
  assert(types.includes("certificate_of_incorporation"));
  assert(types.includes("pitch_deck"));
  assert(types.includes("tax_compliance"));
  assertEquals(r.find((x) => x.type === "certificate_of_incorporation")?.mandatory, true);
  assertEquals(r.find((x) => x.type === "tax_compliance")?.mandatory, false);
  assertEquals(r.find((x) => x.type === "pitch_deck")?.mandatory, true, "'Please upload' asks for it");
  assertEquals(requirementsFromText("You may also attach a pitch deck.")[0]?.mandatory, false);
});

Deno.test("available, missing, expired, outdated, unreadable and wrong-type documents", () => {
  const docs = [
    { id: "d1", filename: "Shamba Pitch Deck 2026.pdf", updated_at: "2026-10-01" },
    { id: "d2", filename: "KRA Tax Compliance Certificate.pdf", first_page_text: "TAX COMPLIANCE CERTIFICATE ... valid until 10 March 2026", updated_at: "2025-03-10" },
    { id: "d3", filename: "Audited financial statements 2023.pdf", first_page_text: "For the year ended 31 December 2023. Signed 15 March 2024", updated_at: "2024-03-20" },
    { id: "d4", filename: "Certificate of Incorporation.pdf", render_status: "failed", file_size: 1000 },
    { id: "d5", filename: "team photo.jpg" },
  ];
  const reqs = ["pitch_deck", "tax_compliance", "audited_financials", "certificate_of_incorporation", "cap_table"].map((t) => ({ type: t, label: t, evidence: null, mandatory: true }));
  const r = Object.fromEntries(recommend(reqs, docs, TODAY).map((x) => [x.requirement, x.status]));
  assertEquals(r, { pitch_deck: "available", tax_compliance: "expired", audited_financials: "outdated", certificate_of_incorporation: "unreadable", cap_table: "missing" });
  assertEquals(classify(docs[4]).types, [], "a photo isn't mistaken for a required document");
});

Deno.test("attachment mode: uploads, links or both", () => {
  assertEquals(attachmentMode([{ type: "file" }], "").mode, "uploads");
  assertEquals(attachmentMode([{ type: "url", label: "Link to your pitch deck or data room" }], "").mode, "links");
  assertEquals(attachmentMode([{ type: "file" }], "You may also share a link to a Google Drive folder with your documents.").mode, "both");
  assertEquals(attachmentMode([{ type: "url", label: "Company website" }], "").mode, "unknown");
});

// ── Memory ──────────────────────────────────────────────────────────────────
Deno.test("similar questions match; unrelated ones don't; changed facts mark outdated", async () => {
  assert(similarity("Describe your product and how it works", "Describe how your product works") > 0.5);
  assert(similarity("Describe your product", "How many employees do you have?") < 0.2);
  const rows = [{ id: "m1", question: "What problem does your company solve?", answer: "Pests.", category: "problem", fact_keys: ["problem"], facts_hash: "old", updated_at: "2026-12-01" }];
  const m = await rankMemory("What problem are you solving?", ["problem"], rows, () => Promise.resolve("new"));
  assertEquals(m.length, 1);
  assertEquals(m[0].outdated, true);
});

// ── Entitlement ─────────────────────────────────────────────────────────────
Deno.test("every account state maps to the right decision", () => {
  const pass = (remaining: number) => ({ id: "p", product_id: "month", product_name: "Raise Month", ends_at: "2027-01-01", allowance: 50, used: 50 - remaining, remaining });
  const cases: Array<[Parameters<typeof accountState>[0], string]> = [
    [{ exists: false }, "suspended"],
    [{ exists: true, suspended: true, gee_pass: pass(10) }, "suspended"],
    [{ exists: true, has_any_pass: false, has_active_pass: false }, "no_subscription"],
    [{ exists: true, has_any_pass: true, has_active_pass: false }, "expired"],
    [{ exists: true, has_any_pass: true, has_active_pass: true }, "no_entitlement"],
    [{ exists: true, has_any_pass: true, has_active_pass: true, last_gee_pass_ended_at: "2026-11-01" }, "expired"],
    [{ exists: true, has_any_pass: true, has_active_pass: true, gee_pass: pass(0) }, "allowance_used"],
    [{ exists: true, has_any_pass: true, has_active_pass: true, gee_pass: pass(3) }, "active"],
    [{ exists: true, has_any_pass: false, has_active_pass: false, free: { allowance: 10, used: 2, remaining: 8 } }, "free"],
    [{ exists: true, has_any_pass: false, has_active_pass: false, free: { allowance: 10, used: 10, remaining: 0 } }, "no_subscription"],
    [{ exists: true, has_any_pass: true, has_active_pass: true, gee_pass: pass(0), free: { allowance: 10, used: 0, remaining: 10 } }, "free"],
    [{ exists: true, suspended: true, free: { allowance: 10, used: 0, remaining: 10 } }, "suspended"],
  ];
  for (const [db, want] of cases) assertEquals(accountState(db), want, JSON.stringify(db));
  assertEquals(decide("active", "metered").allowed, true);
  assertEquals(decide("allowance_used", "metered").status, 402);
  assertEquals(decide("allowance_used", "premium").allowed, true);
  assertEquals(decide("free", "metered").allowed, true, "free uses pay for AI calls");
  assertEquals(decide("expired", "premium").allowed, true, "non-AI features are free for every signed-in founder");
  assertEquals(decide("expired", "metered").code, "subscription_expired");
  assertEquals(decide("expired", "open").allowed, true, "history stays readable after a package ends");
  assertEquals(decide("no_subscription", "metered").code, "subscription_required");
  assertEquals(decide("no_entitlement", "metered").code, "not_entitled");
  assertEquals(decide("no_subscription", "premium").allowed, true);
  assertEquals(decide("suspended", "open").status, 403, "suspended accounts can't even read");
  assertEquals(entitlementView({ exists: true, gee_pass: pass(3) }, "active").renews, false);
});

// ── AI output validation ────────────────────────────────────────────────────
Deno.test("model output: fenced JSON parses; malformed output is rejected; unknown kinds become 'other'", () => {
  assertEquals(extractJsonObject('```json\n{"a":1}\n```'), { a: 1 });
  assertEquals(extractJsonObject("not json"), null);
  assertEquals(AnswerSchema.safeParse({ answer: 42 }).success, false);
  const o = OpportunitySchema.parse({ is_funding_opportunity: true, criteria: [{ kind: "astrology", text: "Born in May" }] });
  assertEquals(o.criteria[0].kind, "other");
  assertEquals(o.criteria[0].hard, true);
});

Deno.test("questions asked in other words still match a saved answer", async () => {
  const { similarity } = await import("./memory.ts");
  assert(similarity("What problem does your startup solve?", "Describe the challenge your company addresses") >= 0.34);
  assert(similarity("How will you use the funds?", "How do you plan to spend the funding?") >= 0.34);
  assert(similarity("How many paying customers do you have?", "Number of paying clients") >= 0.34);
  assert(similarity("What problem does your startup solve?", "Who is on your team?") < 0.34);
});
