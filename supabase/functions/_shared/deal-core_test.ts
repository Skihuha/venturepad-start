import { assertEquals, assert } from "jsr:@std/assert@1";
import * as d from "./deal-core.ts";

Deno.test("numbers as written", () => {
  assertEquals(d.toNumber("$2,500,000"), 2_500_000);
  assertEquals(d.toNumber("2.5M"), 2_500_000);
  assertEquals(d.toNumber("KES 10m"), 10_000_000);
  assertEquals(d.toNumber("USD 250k"), 250_000);
  assertEquals(d.toNumber("18 months"), 18);
  assertEquals(d.toNumber("twenty"), null);
});

Deno.test("terms are clamped", () => {
  const t = d.cleanTerms({ instrument: "Post-money SAFE", amount: "$250,000", valuation_cap: "2.5M", cap_type: "post-money",
    discount_pct: 0.2, liq_pref_multiple: 50, anti_dilution: "Full ratchet", mfn: "yes", protective_provisions: ["Sale of company", 3] });
  assertEquals(t.instrument, "safe");
  assertEquals(t.amount, 250_000);
  assertEquals(t.valuation_cap, 2_500_000);
  assertEquals(t.cap_type, "post");
  assertEquals(t.discount_pct, 20);
  assertEquals(t.liq_pref_multiple, null);
  assertEquals(t.anti_dilution, "full_ratchet");
  assertEquals(t.mfn, null); // only real booleans
  assertEquals(t.protective_provisions, ["Sale of company"]); // non-text dropped
  assertEquals(t.currency, "USD");
  assertEquals(d.cleanTerms({ instrument: "Series A preferred shares", interest_pct: 150 }).instrument, "equity");
  assertEquals(d.cleanTerms({ interest_pct: 150 }).interest_pct, null);
});

Deno.test("extracted output", () => {
  const x = d.cleanExtracted({ terms: { instrument: "loan" }, clauses: [{ topic: "liq_pref", quote: "1x", plain: "money back first", unusual: false },
    { topic: "weird", quote: "x" }, {}], summary: "A loan", missing: ["no maturity", 4] });
  assertEquals(x.clauses.length, 2);
  assertEquals(x.clauses[1].topic, "other");
  assertEquals(x.missing, ["no maturity"]);
  assert(d.parseJson('Sure! {"a": 1} hope that helps') !== null);
  assertEquals(d.parseJson("no json"), null);
});

Deno.test("prompts carry the asks", () => {
  const p = d.counterPrompt({ investor: "Amina", founder: "Joe", company: "Acme", tone: "warm", asks: [{ title: "Liquidation preference", ask: "1x non-participating" }] });
  assert(p.includes("Amina") && p.includes("1x non-participating"));
  assert(d.investorSystem({ investor: "Amina", terms: "SAFE", asks: [{ title: "Pool" }] }).includes("Pool"));
  assert(d.extractPrompt("hello").includes("hello"));
});
