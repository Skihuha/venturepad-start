import { describe, it, expect } from "vitest";
import { planFor, pathOrder, guessGoal, asksRaising, toRow, GOALS, WINS, WINS_FOR } from "@/lib/goals";
import { buildPath } from "@/lib/founder-path";

describe("goals: answers to plan", () => {
  it("a term sheet founder starts in the Deal Room, not Founder DNA", () => {
    expect(planFor({ goal: "termsheet", win_30d: "understand_terms" })[0]).toBe("dealroom");
    expect(planFor({ goal: "termsheet", win_30d: "understand_terms" })).not.toContain("dna");
  });
  it("the 30-day win decides the first tool", () => {
    expect(planFor({ goal: "raise_first", win_30d: "investor_shortlist" })).toEqual(["investors", "crm", "dna"]);
    expect(planFor({ goal: "raise_first", win_30d: "deck_ready" })[0]).toBe("deck");
    expect(planFor({ goal: "grant", win_30d: "shortlist_calls" })[0]).toBe("funding");
  });
  it("a typed win falls back to the goal's own order; never more than three, never repeats", () => {
    for (const g of GOALS) {
      const p = planFor({ goal: g.key, win_30d: null });
      expect(p.length).toBeGreaterThan(0);
      expect(p.length).toBeLessThanOrEqual(3);
      expect(new Set(p).size).toBe(p.length);
    }
  });
  it("every win offered for a goal exists", () => {
    for (const [g, wins] of Object.entries(WINS_FOR)) for (const w of wins) expect(WINS[w], `${g}:${w}`).toBeTruthy();
  });
});

describe("goals: Home's path follows the goal", () => {
  const none = { dna: 0, deck: 0, sim: 0, investors: 0, dataroom: 0, outreach: 0 };
  it("without a goal the order is unchanged", () => {
    expect(buildPath(none).next?.key).toBe("dna");
    expect(pathOrder(null)).toEqual(["dna", "deck", "sim", "investors", "dataroom", "outreach"]);
  });
  it("a founder after investors sees Investor Match first", () => {
    expect(buildPath(none, pathOrder({ goal: "raise_next", win_30d: "investor_shortlist" })).next?.key).toBe("investors");
  });
  it("a founder getting ready for a meeting practises first", () => {
    expect(buildPath(none, pathOrder({ goal: "meeting", win_30d: "hard_questions" })).next?.key).toBe("sim");
  });
  it("keeps all six steps", () => {
    expect(buildPath(none, pathOrder({ goal: "deck", win_30d: null })).steps).toHaveLength(6);
  });
});

describe("goals: typed answers", () => {
  it("guesses the nearest goal", () => {
    expect(guessGoal("An angel sent me a SAFE, what does it mean?")).toBe("termsheet");
    expect(guessGoal("Apply to the Tony Elumelu programme")).toBe("grant");
    expect(guessGoal("Raise $150k pre-seed")).toBe("raise_first");
    expect(guessGoal("Our Series A next year")).toBe("raise_next");
    expect(guessGoal("fix my slides")).toBe("deck");
    expect(guessGoal("hello")).toBe("explore");
  });
  it("skips the raise question when the goal already says", () => {
    expect(asksRaising("termsheet")).toBe(false);
    expect(asksRaising("raise_first")).toBe(true);
  });
  it("trims what is saved to the database limits and drops unknown keys", () => {
    const r = toRow("u", { goal: "termsheet", goal_text: "x".repeat(400), win_30d: "made_up", heard_from: "carrier_pigeon", heard_from_text: "  " });
    expect(r.goal_text).toHaveLength(300);
    expect(r.win_30d).toBeNull();
    expect(r.heard_from).toBeNull();
    expect(r.heard_from_text).toBeNull();
    expect(r.raising_status).toBe("term_sheet");
  });
});
