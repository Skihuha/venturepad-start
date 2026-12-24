import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SIM_EXAMPLES, SIM_QUALITY, SIM_SAMPLE_RESULT, SIM_SCORING } from "@/content/sim-examples";

const engine = readFileSync(resolve(__dirname, "../../../supabase/functions/_shared/sim-engine.ts"), "utf8");

describe("Pitch Simulator examples", () => {
  it("only shows questions the practice investor really asks", () => {
    for (const e of SIM_EXAMPLES) {
      expect(engine).toContain(`"${e.question}"`);
      expect(engine).toContain(`label: "${e.area}"`);
      expect(SIM_QUALITY[e.quality]).toBeTruthy();
    }
  });
  it("explains the same limits the score uses", () => {
    expect(engine).toContain("score >= 73 ?");
    expect(engine).toContain("score >= 52 ?");
    expect(engine).toContain("Math.min(state.contradictions.length * 5, 15)");
    expect(SIM_SCORING.rules.join(" ")).toMatch(/52.*73/);
  });
  it("adds up: the sample score is its areas times their weights", () => {
    const { areas, score } = SIM_SAMPLE_RESULT;
    expect(areas.reduce((s, a) => s + a.weight, 0)).toBe(100);
    expect(Math.round(areas.reduce((s, a) => s + a.weight * a.score, 0) / 100)).toBe(score);
    for (const a of areas) expect(engine).toMatch(new RegExp(`weight: ${a.weight}, dim: \\{ key: "[a-z_]+", label: "${a.label}"`));
  });
});
