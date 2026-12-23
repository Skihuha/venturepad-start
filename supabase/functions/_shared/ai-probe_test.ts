import { assertEquals } from "jsr:@std/assert@1";
import { agentVerdicts, effectiveChains } from "./ai-probe.ts";

Deno.test("an agent is OK while any model in its chain answers", () => {
  const v = agentVerdicts({ A: ["groq:x", "groq:y"], B: ["groq:x"] }, [
    { model: "x", ok: false, status: 429, ms: 1 }, { model: "y", ok: true, status: 200, ms: 1 },
  ]);
  assertEquals(v.A, { ok: true, first_working: "y", failing: ["x"] });
  assertEquals(v.B.ok, false);
});

Deno.test("a chain secret overrides the default", () => {
  const c = effectiveChains((k) => (k === "VEE_CHAIN" ? "groq:a, groq:b" : undefined));
  assertEquals(c.MyGee, ["groq:a", "groq:b"]);
  assertEquals(c["Investor Match"][0], "groq:openai/gpt-oss-20b");
});

Deno.test("effectiveChains never asks the environment for an empty name", () => {
  const chains = effectiveChains((k) => { if (!k) throw new TypeError("Key is empty"); return undefined; });
  assertEquals(Object.keys(chains).length > 0, true);
});
