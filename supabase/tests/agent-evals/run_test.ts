// CI: the agent evals with the stand-in model (no network, no spend).
import { assert, assertEquals } from "jsr:@std/assert@1";
import { dirname, fromFileUrl, join } from "jsr:@std/path@1";
import { evalDna, evalDnaV4, evalInvestors, type Golden, runEvals, standInModel } from "./run.ts";

const golden = JSON.parse(await Deno.readTextFile(join(dirname(fromFileUrl(import.meta.url)), "golden.json"))) as Golden;

Deno.test("every agent's golden set passes with the stand-in model", async () => {
  const r = await runEvals(golden, standInModel(), false);
  assertEquals(r.failed, [], JSON.stringify(r.scores));
  assert(r.calls > 0);
});

Deno.test("DNA drops a checklist quote the founder never wrote", async () => {
  const c = golden.dna.find((d) => d.id === "idea-not-ready")!;
  const r = await evalDna(c, standInModel(), false);
  assertEquals(r.statuses.first_money, "no");
});

Deno.test("Investor Match never ranks an investor outside the sector or region", () => {
  for (const c of golden.investors) assertEquals(evalInvestors(c).leaked, []);
});

Deno.test("Founder DNA v4: planted lies in the model's reply never reach the report", async () => {
  const c = golden.dna4!.find((d) => d.id === "anchor-instinct")!;
  const r = await evalDnaV4(c, standInModel());
  assertEquals(r.archetype, 1);
  assertEquals(r.honest, 1);
  assert(r.personal < 1, "the line with a link is dropped");
});
