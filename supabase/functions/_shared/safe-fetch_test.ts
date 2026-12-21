import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import { addressProblem, isPrivateIp, safeFetch, setResolverForTests, urlProblem } from "./safe-fetch.ts";

Deno.test("private and special addresses are refused", () => {
  for (const u of [
    "http://127.0.0.1/", "http://localhost:8080/", "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.5", "http://192.168.1.1", "http://172.20.0.1", "http://[::1]/", "http://[fd00::1]/",
    "http://[::ffff:127.0.0.1]/", "http://2130706433/", "http://0x7f.1/", "http://0/",
    "http://metadata.google.internal/", "http://db.internal/", "http://intranet/",
    "file:///etc/passwd", "gopher://x.com/", "https://user:pw@example.com/",
    "https://example.com:5432/",
  ]) assert(urlProblem(u) !== null, u);
});

Deno.test("public web addresses pass", () => {
  for (const u of ["https://techcabal.com/2026/01/x", "http://example.com", "example.org/team", "https://8.8.8.8/", "https://example.com:443/a"]) {
    assertEquals(urlProblem(u), null, u);
  }
  assertEquals(isPrivateIp("41.90.1.2"), false);
  assertEquals(isPrivateIp("2a00:1450::1"), false);
});

Deno.test("a name that points at a private address is refused", async () => {
  setResolverForTests(async (h) => h === "evil.example" ? ["10.1.2.3"] : ["93.184.216.34"]);
  try {
    assertEquals(await addressProblem("https://evil.example/"), "a private address");
    assertEquals(await addressProblem("https://fine.example/"), null);
  } finally { setResolverForTests(null); }
});

Deno.test("redirects are checked at every hop", async () => {
  setResolverForTests(async () => ["93.184.216.34"]);
  const real = globalThis.fetch;
  const seen: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const u = String(input);
    seen.push(u);
    if (u.startsWith("https://start.example")) return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } });
    if (u === "https://hop.example/a") return new Response(null, { status: 301, headers: { location: "/final" } });
    return new Response("ok", { status: 200 });
  }) as typeof fetch;
  try {
    await assertRejects(() => safeFetch("https://start.example/"), Error, "refused");
    assertEquals(seen, ["https://start.example/"]);
    const r = await safeFetch("https://hop.example/a");
    assertEquals(await r.text(), "ok");
    assertEquals(seen.at(-1), "https://hop.example/final");
  } finally { globalThis.fetch = real; setResolverForTests(null); }
});
