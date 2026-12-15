import { assert, assertEquals } from "jsr:@std/assert@1";
import { originAllowed, withCors } from "./cors.ts";

Deno.test("our sites, local dev and extensions are allowed; other sites aren't", () => {
  for (const o of ["https://ventureprepservices.com", "https://www.ventureprepservices.com", "https://venture-prep-start.lovable.app", "http://127.0.0.1:4173", "chrome-extension://algiceeelbknbelopohdhihoeaijhnda"]) assert(originAllowed(o, ""), o);
  for (const o of ["https://evil.example", "https://ventureprepservices.com.evil.example", "https://someone.lovable.app", null]) assert(!originAllowed(o, ""), String(o));
  assert(originAllowed("https://staging.example", "https://staging.example"));
});

Deno.test("withCors echoes allowed origins and drops the header for others", async () => {
  const h = withCors(() => new Response("{}", { headers: { "Access-Control-Allow-Origin": "*" } }));
  const ok = await h(new Request("https://x/f", { headers: { origin: "https://ventureprepservices.com" } }));
  assertEquals(ok.headers.get("access-control-allow-origin"), "https://ventureprepservices.com");
  assertEquals(ok.headers.get("vary"), "Origin");
  const bad = await h(new Request("https://x/f", { headers: { origin: "https://evil.example" } }));
  assertEquals(bad.headers.get("access-control-allow-origin"), null);
  const server = await h(new Request("https://x/f"));
  assertEquals(server.headers.get("access-control-allow-origin"), "*");
});
