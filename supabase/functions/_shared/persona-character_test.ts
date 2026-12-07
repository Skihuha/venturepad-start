import { assert, assertEquals } from "jsr:@std/assert@1";
import { characterName, fundDescriptor, scrubNames } from "./persona-character.ts";

Deno.test("same id gives the same invented name", () => {
  assertEquals(characterName("abc-123"), characterName("abc-123"));
  assert(characterName("x").length > 3);
});
Deno.test("fund descriptor reads naturally", () => {
  assertEquals(fundDescriptor({ stages: ["Seed"], geography: ["Africa"] }), "a pan-African seed fund");
  assertEquals(fundDescriptor({ stages: ["Series A"], geography: ["East Africa"], is_impact: true }), "an impact-focused East Africa early-stage fund");
  assertEquals(fundDescriptor({}), "an early-stage fund");
});
Deno.test("real names are removed from descriptions", () => {
  assertEquals(scrubNames("TLcom Capital backs tech in Africa. Omobola Johnson leads.", ["TLcom Capital", "Omobola Johnson"]), "the fund backs tech in Africa. the fund leads.");
});
