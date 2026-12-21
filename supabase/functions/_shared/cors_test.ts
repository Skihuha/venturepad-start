import { assert, assertEquals } from "jsr:@std/assert@1";
import { originAllowed, withCors } from "./cors.ts";

Deno.test("our sites, local dev and extensions are allowed; other sites aren't", () => {
  for (const o of ["https://ventureprepservices.com", "https://www.ventureprepservices.com", "https://venture-prep-start.lovable.app", "http://127.0.0.1:4173", "chrome-extension://algiceeelbknbelopohdhihoeaijhnda"]) assert(originAllowed(o, ""), o);
  for (const o of ["https://evil.example", "https://ventureprepservices.com.evil.example", "https://someone.lovable.app", null]) assert(!originAllowed(o, ""), String(o));
  assert(originAllowed("https://staging.example", "https://staging.example"));
});

Deno.test("Vercel: our team's previews only; extensions pinned by EXTENSION_IDS when set", () => {
  assert(originAllowed("https://venturepad-start-git-claude-great-de85fa-skihuha-2554s-projects.vercel.app", ""));
  assert(originAllowed("https://venturepad-start.vercel.app", ""));
  assert(!originAllowed("https://venturepad-evil.vercel.app", ""));
  assert(!originAllowed("https://venture-prep-x-other-team.vercel.app", ""));
  Deno.env.set("EXTENSION_IDS", "algiceeelbknbelopohdhihoeaijhnda");
  try {
    assert(originAllowed("chrome-extension://algiceeelbknbelopohdhihoeaijhnda", ""));
    assert(!originAllowed("chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", ""));
  } finally { Deno.env.delete("EXTENSION_IDS"); }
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
