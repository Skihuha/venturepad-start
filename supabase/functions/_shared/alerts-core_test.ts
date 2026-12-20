import { assert, assertEquals } from "jsr:@std/assert@1";
import { alertsEmail, roundLine, usd, type AlertItem } from "./alerts-core.ts";

const item = (o: Partial<AlertItem> = {}): AlertItem => ({
  alert: "Fintech", kind: "sector", company: "Acme <Pay>", company_slug: "acme-pay", stage: "Seed", amount_usd: 1_200_000,
  date: "2026-12-18", leads: "Alpha Ventures", source_url: "https://news.test/a", ...o,
});

Deno.test("round line: only what is known", () => {
  assertEquals(roundLine(item()), "Seed, $1.2M, led by Alpha Ventures");
  assertEquals(roundLine(item({ stage: null, amount_usd: null, leads: null })), "New round");
  assertEquals(usd(950), "$950");
});

Deno.test("alerts email: grouped by alert, escaped, with article links", () => {
  const e = alertsEmail("Wanjiru", [item(), item({ alert: "Kenya", kind: "country", company: "Beta" })]);
  assertEquals(e.subject, "2 new rounds match your alerts");
  assert(e.html.includes("Acme &lt;Pay&gt;"));
  assert(!e.html.includes("Acme <Pay>"));
  assert(e.html.includes("https://news.test/a"));
  assert(e.text.includes("Kenya\n- Beta: Seed, $1.2M, led by Alpha Ventures"));
});

Deno.test("alerts email: one round names it in the subject; long lists are cut", () => {
  assertEquals(alertsEmail("", [item()]).subject, "New round: Acme <Pay> (Fintech)");
  const many = Array.from({ length: 35 }, (_, i) => item({ company: `Co ${i}` }));
  assert(alertsEmail("", many).text.includes("And 5 more"));
});

Deno.test("alerts email: thesis rounds say why they fit and link to Home", () => {
  const e = alertsEmail("Amina", [item({ alert: "Rounds that fit your thesis", kind: "thesis", leads: null, why: "Fintech · Kenya · Seed · no lead named <x>" })]);
  assert(e.html.includes("Fits: Fintech · Kenya · Seed · no lead named &lt;x&gt;"));
  assert(e.html.includes(encodeURIComponent("/investor/dashboard#fits")));
  assert(e.text.includes("  Fits: Fintech · Kenya · Seed · no lead named <x>"));
  assert(!alertsEmail("Amina", [item()]).html.includes("Fits:"));
});
