import { assert, assertEquals } from "jsr:@std/assert@1";
import { buildFounderContext, contextForPrompt } from "./founder-context.ts";

Deno.test("founder context: profile, ledger facts with conflicts, DNA, deck and practice in one place", () => {
  const c = buildFounderContext("u1", {
    identity: { profile: { startup_name: "Shamba Sense" }, dna: { traction: "1,200 paying farmers." }, updated_at: "2026-12-01T00:00:00Z" },
    profile: { full_name: "Amina Otieno", startup_name: "Shamba Sense", sector: "Agritech", stage: "seed", country: "Kenya" },
    ledger: [{ id: "l1", key: "revenue_monthly", value_text: "US$5,000", value_num: 5000, source: "founder", verification: "verified", created_at: "2026-12-02T00:00:00Z", updated_at: "2026-12-02T00:00:00Z" },
      { id: "l2", key: "revenue_monthly", value_text: "US$9,000", value_num: 9000, source: "document", verification: "ai_extracted", created_at: "2026-12-03T00:00:00Z", updated_at: "2026-12-03T00:00:00Z" }],
    dnaReport: { archetype: "The Builder", raise: { ready: false, money: "grant", why: "No paying customers outside the pilot yet." }, receipts: [{ kind: "risk", means: "Pricing untested" }, { kind: "strength", means: "Deep farmer access" }] },
    review: { health: 62, deck: { verdict: "Clear problem, thin traction.", top_changes: [{ change: "Show retention" }] }, cards: [] },
    simReports: [{ score: 48, dimensions: [{ key: "traction", label: "Traction", score: 30 }, { key: "team", label: "Team", score: 80 }] }],
  });
  assertEquals(c.profile?.company, "Shamba Sense");
  assert(c.facts.some((f) => f.key === "traction"));
  assertEquals(c.conflicts.length, 1, "two different monthly revenues are flagged, not chosen");
  assertEquals(c.dna?.blind_spots, ["Pricing untested"]);
  assert(c.dna?.verdict?.startsWith("not ready yet (grant)"));
  assertEquals([c.deck?.score, c.deck?.concerns], [62, ["Show retention"]]);
  assertEquals([c.sim.meetings, c.sim.last_score, c.sim.weak_areas], [1, 48, ["Traction"]]);
  const text = contextForPrompt(c);
  assert(text.includes("Amina Otieno of Shamba Sense"));
  assert(text.includes("These facts disagree"));
  assert(text.includes("weak on Traction"));
  assert(contextForPrompt(c, { include: ["facts"] }).indexOf("Founder DNA") === -1);
  assert(contextForPrompt(c, { maxChars: 50 }).length <= 51);
});

Deno.test("founder context: a brand-new founder has an empty but valid context", () => {
  const c = buildFounderContext("u2", {});
  assertEquals([c.profile, c.dna, c.deck, c.sim.meetings, c.facts.length], [null, null, null, 0, 0]);
  assertEquals(contextForPrompt(c), "");
});

Deno.test("founder context: the goal from the first-sign-in interview reaches every agent", () => {
  const c = buildFounderContext("u3", { goal: { goal: "termsheet", goal_text: null, win_30d: "fair_valuation", win_30d_text: null, raising_status: "term_sheet" } });
  assertEquals(c.goal, { goal: "understand a term sheet they've received", win_30d: "knowing if the valuation is fair", raising: "has a term sheet" });
  assert(contextForPrompt(c).includes("Goal (the founder's own choice or words): understand a term sheet"));
  const typed = buildFounderContext("u4", { goal: { goal: "raise_first", goal_text: "Close a $200k pre-seed by March", win_30d: null, win_30d_text: "Ten investor calls", raising_status: null } });
  assertEquals(typed.goal, { goal: "Close a $200k pre-seed by March", win_30d: "Ten investor calls", raising: null });
  assertEquals(buildFounderContext("u5", {}).goal, null);
});

Deno.test("Founder DNA v4: traits and how investors read the strongest ones reach every agent", () => {
  const c = buildFounderContext("u4", {
    dnaReport: {
      archetype: "The Hustler", version: 4,
      raise: { ready: false, money: "grants", why: "Grants fit first." },
      traits: [{ key: "energy", score: 70, label: "Persuader" }, { key: "risk", score: 5, label: "Balanced" }],
      room: [{ label: "Persuader", reads: "The story is ahead of the product.", question: "Show me it working." }],
    },
  });
  assertEquals(c.dna?.blind_spots, ["The story is ahead of the product."]);
  assertEquals(c.dna?.traits?.energy, { score: 70, label: "Persuader" });
  const p = contextForPrompt(c);
  assert(p.includes("energy Persuader (70)"));
  assert(p.includes("In an investor meeting: Persuader: investors may think"));
});
