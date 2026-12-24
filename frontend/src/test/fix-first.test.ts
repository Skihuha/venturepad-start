import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import { rankFixes, unchecked, type DeckResult } from "@/lib/fix-first";

const card = (n: number, jobs: string[], verdict: string, q?: string) => ({ n, jobs, verdict, doing: "", edits: [], missing: [], pushbacks: q ? [{ question: q, why: "", prepare: "" }] : [] });
const deck = (cards: unknown[], rows: unknown[] = []) => ({ cards, rows }) as unknown as DeckResult;
const dna = [{ id: "a", text: "Write down your exact user count.", done_at: null, session_id: "s", idx: 0 }, { id: "b", text: "Done one", done_at: "2026-12-01", session_id: "s", idx: 1 }];

describe("fix this first", () => {
  it("puts a gap seen in both the deck and the pitch on top, as one line", () => {
    const r = rankFixes({ dna, sim: { dimensions: [{ key: "traction", label: "Traction", weight: 30, score: 40 }, { key: "team", label: "Team", weight: 20, score: 85 }] },
      deck: deck([card(5, ["traction"], "rewrite", "Growing from what base?"), card(9, ["cover"], "rewrite")]) });
    expect(r[0].sources).toEqual(["sim", "deck"]);
    expect(r[0].detail).toContain("Growing from what base?");
    expect(r.filter((x) => x.id.startsWith("deck:"))).toHaveLength(1);
    expect(r.some((x) => x.title === "Team")).toBe(false);
  });
  it("names a missing slide, and links it to the same weak area in the pitch", () => {
    const rows = [{ job: "competition", label: "Competition", status: "missing", slides: [] }];
    expect(rankFixes({ dna: [], sim: null, deck: deck([], rows) })[0].title).toBe("Missing: Competition");
    const both = rankFixes({ dna: [], sim: { dimensions: [{ key: "moat", label: "Moat", weight: 10, score: 20 }] }, deck: deck([], rows) });
    expect(both).toHaveLength(1);
    expect(both[0].detail).toMatch(/no slide for it/);
  });
  it("leaves out ticked to-dos, areas never reached and strong ones", () => {
    const r = rankFixes({ dna, deck: null, sim: { dimensions: [{ key: "ask", label: "The ask", weight: 5, score: null }] } });
    expect(r.map((x) => x.dnaId)).toEqual(["a"]);
    expect(rankFixes({ dna: [], deck: null, sim: null })).toEqual([]);
  });
  it("says which tools haven't been used", () => {
    expect(unchecked({ dnaAny: true, deck: null, sim: {} }).map((x) => x.href)).toEqual(["/deck/review"]);
  });
});
