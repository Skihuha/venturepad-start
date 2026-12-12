import { assert, assertEquals } from "jsr:@std/assert@1";
import { categorise, collectFacts, factsHash, findConflicts, parseRange, questionType, retrieve } from "./vault.ts";

const NOW = new Date("2026-12-12T09:00:00Z");
const identity = {
  updated_at: "2026-11-01T00:00:00Z",
  profile: { startup_name: "Shamba Sense", country: "Kenya", sector: "Agritech", stage: "seed", full_name: "Amina Otieno" },
  dna: { problem: "Smallholder farmers lose 30% of harvests to pests.", solution: "SMS pest alerts.", traction: "1,200 paying farmers in Nakuru.", revenue_monthly: 5000, team: "3 founders" },
};

Deno.test("facts come from every Vault source with provenance", () => {
  const facts = collectFacts({ identity, profile: { startup_name: "Shamba Sense", country: "Kenya", website: "https://shamba.example" }, ledger: [] }, NOW);
  const name = facts.filter((f) => f.key === "company_name");
  assertEquals(name.length, 1, "the same value from two places is one fact");
  const rev = facts.find((f) => f.key === "revenue_monthly")!;
  assertEquals(rev.num, 5000);
  assertEquals(rev.origin, "vault_identity");
  assertEquals(rev.verification, "unverified");
  assertEquals(facts.find((f) => f.key === "website")?.origin, "founder_profile");
});

Deno.test("conflicting revenue figures are flagged, not resolved", () => {
  const facts = collectFacts({ identity, ledger: [{ id: "f1", key: "revenue_monthly", value_text: "US$8,000 per month", value_num: 8000, source: "founder", verification: "unverified", updated_at: "2026-12-01T00:00:00Z" }] }, NOW);
  const c = findConflicts(facts);
  assertEquals(c.length, 1);
  assertEquals(c[0].key, "revenue_monthly");
  assertEquals(c[0].values.length, 2);
});

Deno.test("a range that contains the figure is not a conflict", () => {
  const facts = collectFacts({ identity, profile: { monthly_revenue_range: "$1k-$10k" } }, NOW);
  assertEquals(findConflicts(facts).filter((c) => c.key === "revenue_monthly"), []);
  const facts2 = collectFacts({ identity, profile: { monthly_revenue_range: "$10k-$50k" } }, NOW);
  assertEquals(findConflicts(facts2).length, 1);
});

Deno.test("stage written differently is the same stage", () => {
  const facts = collectFacts({ identity, profile: { stage: "Seed" } }, NOW);
  assertEquals(findConflicts(facts), []);
});

Deno.test("old financial figures are marked outdated", () => {
  const facts = collectFacts({ ledger: [{ id: "f2", key: "revenue_monthly", value_text: "US$3,000", value_num: 3000, source: "founder", verification: "unverified", as_of: "2025-01-31", updated_at: "2025-02-01" }] }, NOW);
  assert(facts[0].outdated);
});

Deno.test("questions map to Vault categories", () => {
  assertEquals(categorise("What is your monthly revenue?")[0], "revenue");
  assert(categorise("How will you use the funds?").includes("use_of_funds"));
  assert(categorise("Tell us about your founding team and their experience").includes("team"));
  assert(categorise("What problem are you solving?").includes("problem"));
  assertEquals(questionType("Company website", { tag: "input", type: "url" }), "url");
  assertEquals(questionType("Describe your product", { tag: "textarea" }), "long_text");
});

Deno.test("retrieval returns the relevant facts and lists what's missing", () => {
  const facts = collectFacts({ identity }, NOW);
  const r = retrieve("What is your competitive advantage over competitors?", facts);
  assertEquals(r.missing.map((m) => m.key), ["competition"]);
  assert(r.facts.some((f) => f.key === "company_name"));
  const t = retrieve("Describe your traction to date", facts);
  assert(t.facts.some((f) => f.key === "traction"));
  assertEquals(t.missing, []);
});

Deno.test("facts hash changes when a relied-on fact changes", async () => {
  const a = collectFacts({ identity }, NOW);
  const b = collectFacts({ identity: { ...identity, dna: { ...identity.dna, traction: "2,000 paying farmers." } } }, NOW);
  assertEquals(await factsHash(a, ["problem"]), await factsHash(b, ["problem"]));
  assert((await factsHash(a, ["traction"])) !== (await factsHash(b, ["traction"])));
});

Deno.test("parseRange", () => {
  assertEquals(parseRange("$1k-$10k"), [1000, 10000]);
  assertEquals(parseRange("US$5,000"), [5000, 5000]);
  assertEquals(parseRange("none"), null);
});
