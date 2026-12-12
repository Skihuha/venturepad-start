import { describe, expect, it } from "vitest";
import { firstFinding, groupDeckFindings } from "@/lib/deck-findings";

const card = (n: number, verdict: "works" | "fix" | "rewrite", extra: Record<string, unknown> = {}) =>
  ({ n, jobs: ["other"], verdict, doing: `slide ${n} doing`, pushbacks: [], edits: [], missing: [], ...extra }) as never;

describe("groupDeckFindings", () => {
  it("puts missing slides and rewrites in critical, pushbacks in important, wording in minor, works in strengths", () => {
    const g = groupDeckFindings(
      [
        card(3, "works"),
        card(2, "fix", { pushbacks: [{ question: "From what base?", why: "" }] }),
        card(4, "fix", { edits: [{ from: "Huge market", issue: "unsupported", to: "x" }] }),
        card(1, "rewrite"),
      ],
      [
        { job: "ask", label: "The ask", status: "missing", slides: [] },
        { job: "team", label: "Team", status: "out_of_order", slides: [2] },
        { job: "problem", label: "Problem", status: "present", slides: [1] },
      ] as never,
    );
    expect(g.critical.map((f) => f.title)).toEqual(["Missing: The ask", "Slide 1 needs a rewrite"]);
    expect(g.important.map((f) => f.slide)).toEqual([2, 2]);
    expect(g.important[0].detail).toContain("From what base?");
    expect(g.minor[0].detail).toContain("a claim without proof");
    expect(g.strengths.map((f) => f.slide)).toEqual([3]);
    expect(firstFinding(g)?.title).toBe("Missing: The ask");
  });

  it("has nothing to point at when every slide works", () => {
    const g = groupDeckFindings([card(1, "works")], []);
    expect(firstFinding(g)).toBeNull();
    expect(g.strengths).toHaveLength(1);
  });
});
