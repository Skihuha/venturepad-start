import { assert, assertEquals } from "jsr:@std/assert@1";
import { apiKeyFrom, apiPath, dealOut, openapi, parseDealQuery, sha256Hex } from "./data-api-core.ts";

Deno.test("path after the function name", () => {
  assertEquals(apiPath("/data-api/v1/deals"), "/v1/deals");
  assertEquals(apiPath("/functions/v1/data-api/v1/investors/tlcom/"), "/v1/investors/tlcom");
  assertEquals(apiPath("/data-api"), "/");
});

Deno.test("keys: bearer or x-api-key, exact shape only", () => {
  const k = "vpd_" + "a".repeat(64);
  assertEquals(apiKeyFrom(new Headers({ authorization: `Bearer ${k}` })), k);
  assertEquals(apiKeyFrom(new Headers({ "x-api-key": k })), k);
  assertEquals(apiKeyFrom(new Headers({ authorization: "Bearer eyJhbGciOi" })), null);
  assertEquals(apiKeyFrom(new Headers()), null);
});

Deno.test("sha256 matches the database's hash", async () => {
  assertEquals(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

Deno.test("deal filters are checked", () => {
  const ok = parseDealQuery(new URLSearchParams("since=2024-01-01&country=ke&investor=TLcom-capital&lead_only=true&limit=20"));
  assert(!("error" in ok));
  assertEquals(ok.country, "KE");
  assertEquals(ok.investor, "tlcom-capital");
  assertEquals(ok.lead_only, true);
  assert("error" in parseDealQuery(new URLSearchParams("since=2024-13-45x")));
  assert("error" in parseDealQuery(new URLSearchParams("limit=500")));
  assert("error" in parseDealQuery(new URLSearchParams("country=Kenya")));
  assert("error" in parseDealQuery(new URLSearchParams("investor=a;drop")));
  const ex = parseDealQuery(new URLSearchParams("exits=exclude"));
  assert(!("error" in ex));
  assertEquals(ex.exits, "exclude");
  const def = parseDealQuery(new URLSearchParams(""));
  assert(!("error" in def));
  assertEquals(def.exits, "include");
  assert("error" in parseDealQuery(new URLSearchParams("exits=maybe")));
});

Deno.test("a round lists leads apart from the others, and every source once", () => {
  const d = dealOut({
    id: "d1", date_announced: "2025-01-02", stage: "Seed", instrument: "Equity", amount_usd: 1e6, source_url: "https://a.test/1",
    companies: { name: "Acme", slug: "acme", hq_country: "KE", sectors: ["Fintech"] },
    deal_investors: [{ role: "lead", investors: { name: "Alpha", slug: "alpha" } }, { role: "participant", investors: { name: "Beta", slug: "beta" } }],
    deal_sources: [{ url: "https://a.test/1" }, { url: "https://b.test/2" }],
  });
  assertEquals(d.leads, [{ name: "Alpha", slug: "alpha" }]);
  assertEquals(d.investors, [{ name: "Beta", slug: "beta", role: "participant" }]);
  assertEquals(d.sources, ["https://a.test/1", "https://b.test/2"]);
});

Deno.test("the spec lists every route", () => {
  const s = openapi("https://x.test/functions/v1/data-api");
  assertEquals(Object.keys(s.paths).sort(), ["/v1/companies/{slug}", "/v1/deals", "/v1/investors/{slug}", "/v1/patterns/{key}"]);
});
