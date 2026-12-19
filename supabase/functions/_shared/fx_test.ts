import { assertEquals } from "jsr:@std/assert@1";
import { currencyApiUrls, daysBetween, frankfurterUrl, parseCurrencyApi, parseFrankfurter } from "./fx.ts";

Deno.test("currency-api: dollars per unit for the currencies we keep", () => {
  const rows = parseCurrencyApi(JSON.stringify({ date: "2024-03-02", usd: { kes: 143.5, ngn: 1600, btc: 0.00001, xyz: "x" } }));
  assertEquals(rows.map((r) => [r.day, r.currency, r.source]), [["2024-03-02", "KES", "currency-api"], ["2024-03-02", "NGN", "currency-api"]]);
  assertEquals(rows[1].usd_per_unit, 0.000625);
  assertEquals(parseCurrencyApi("<html>"), []);
  assertEquals(parseCurrencyApi(JSON.stringify({ date: "yesterday", usd: { kes: 1 } })), []);
});

Deno.test("currency-api: the main address, then its mirror", () => {
  const [a, b] = currencyApiUrls("2024-05-01");
  assertEquals(a, "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@2024-05-01/v1/currencies/usd.min.json");
  assertEquals(b, "https://2024-05-01.currency-api.pages.dev/v1/currencies/usd.min.json");
});

Deno.test("ECB history: one year, dollar base", () => {
  assertEquals(frankfurterUrl(2015), "https://api.frankfurter.app/2015-01-01..2015-12-31?from=USD&to=EUR,GBP,ZAR,JPY,CAD,CHF,CNY,INR");
  const rows = parseFrankfurter(JSON.stringify({ rates: { "2015-01-02": { EUR: 0.8, ZAR: 11.5 }, "bad": { EUR: 1 } } }));
  assertEquals(rows.map((r) => [r.day, r.currency, r.usd_per_unit]), [["2015-01-02", "EUR", 1.25], ["2015-01-02", "ZAR", 0.086956522]]);
  assertEquals(parseFrankfurter("nope"), []);
});

Deno.test("days between two dates, capped", () => {
  assertEquals(daysBetween("2024-02-28", "2024-03-02", 10), ["2024-02-28", "2024-02-29", "2024-03-01", "2024-03-02"]);
  assertEquals(daysBetween("2024-01-01", "2024-12-31", 3).length, 3);
});
