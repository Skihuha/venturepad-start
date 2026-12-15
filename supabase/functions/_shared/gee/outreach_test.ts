import { assertEquals } from "jsr:@std/assert@1";
import { domainCandidates } from "../../gee/handlers/investors.ts";

Deno.test("a fund's site is found from its subdomains, never from a public suffix or shared hosting", () => {
  assertEquals(domainCandidates("apply.kilimo.example.com"), ["apply.kilimo.example.com", "kilimo.example.com", "example.com"]);
  assertEquals(domainCandidates("www.fund.co.ke"), ["fund.co.ke"]);
  assertEquals(domainCandidates("apply.fund.co.ke"), ["apply.fund.co.ke", "fund.co.ke"]);
  assertEquals(domainCandidates("ourfund.notion.site"), ["ourfund.notion.site"]);
  assertEquals(domainCandidates("fund.com"), ["fund.com"]);
});
