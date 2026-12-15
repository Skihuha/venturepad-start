import { assertEquals } from "jsr:@std/assert@1";
import { agentFromModule, costUsd, parsePrices, usageFrom } from "./ai-usage.ts";

Deno.test("agentFromModule names the Edge Function", () => {
  assertEquals(agentFromModule("file:///home/deno/functions/deck-doctor/index.ts"), "deck-doctor");
  assertEquals(agentFromModule("file:///var/tmp/sb-compile-edge-runtime/functions/gee/index.ts"), "gee");
  assertEquals(agentFromModule(undefined), "unknown");
});

Deno.test("usageFrom reads both providers' token counts", () => {
  assertEquals(usageFrom({ usage: { prompt_tokens: 120, completion_tokens: 30 } }), { tokensIn: 120, tokensOut: 30 });
  assertEquals(usageFrom({ usage: { input_tokens: 9, output_tokens: 4 } }), { tokensIn: 9, tokensOut: 4 });
  assertEquals(usageFrom({}), { tokensIn: null, tokensOut: null });
});

Deno.test("cost is only computed for priced models", () => {
  const prices = parsePrices('{"groq:a":[1,2],"bad":["x",1],"neg":[-1,1]}');
  assertEquals(Object.keys(prices), ["groq:a"]);
  assertEquals(costUsd("groq:a", { tokensIn: 1_000_000, tokensOut: 500_000 }, prices), 2);
  assertEquals(costUsd("groq:b", { tokensIn: 10, tokensOut: 10 }, prices), null);
  assertEquals(costUsd("groq:a", { tokensIn: null, tokensOut: 10 }, prices), null);
  assertEquals(parsePrices("not json"), {});
});
