import { assert, assertEquals } from "jsr:@std/assert@1";
import { profileStage, type Stage, stageGuide } from "./sim-engine.ts";

Deno.test("every stage's guide has areas in order, a question and what a strong answer has", () => {
  for (const s of ["pre_seed", "seed", "series_a", "series_b"] as Stage[]) {
    const g = stageGuide(s);
    assert(g.areas.length >= 5 && g.questions >= 10);
    assertEquals(g.areas.reduce((n, a) => n + a.weight, 0), 100);
    for (const a of g.areas) assert(a.question.length > 10 && a.strong.length > 0, a.key);
  }
});
Deno.test("the guide follows the weights set by an admin, and leaves out an area switched off", () => {
  const g = stageGuide("seed", { traction: 60, round: 0 });
  assert(!g.areas.some((a) => a.key === "round"));
  assertEquals(g.areas[0].weight, 50); // 60 of 120
});
Deno.test("the founder's profile stage picks the meeting", () => {
  assertEquals(["mvp", "Seed", "pre-seed", "Pre Seed", "Series A", "series_b", "", null].map(profileStage),
    ["pre_seed", "seed", "pre_seed", "pre_seed", "series_a", "series_b", null, null]);
});
