import { assertEquals } from "jsr:@std/assert@1";

// The Market's role signals are counted on the server (market-read) and drawn in the
// browser; both read the same file. Keep the copies equal.
Deno.test("market-signals: server copy equals frontend/src/lib/market-signals.ts", async () => {
  const here = new URL(".", import.meta.url);
  const server = await Deno.readTextFile(new URL("./market-signals.ts", here));
  const web = await Deno.readTextFile(new URL("../../../frontend/src/lib/market-signals.ts", here));
  assertEquals(server, web);
});
