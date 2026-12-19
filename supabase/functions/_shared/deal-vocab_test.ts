import { assertEquals } from "jsr:@std/assert@1";
import { instrumentFromStage, normCurrency, normInstrument, normRole, normStage } from "./deal-vocab.ts";

// The same cases are checked against the SQL functions in supabase/tests/deal_data_v2_test.sql.
export const STAGE_CASES: [string | null, string | null][] = [
  ["seed", "Seed"], ["Seed", "Seed"], ["Seed round", "Seed"], ["Pre-Seed", "Pre-Seed"], ["pre-seed", "Pre-Seed"], ["Pre-seed", "Pre-Seed"],
  ["series a", "Series A"], ["Series A+", "Series A"], ["series a extension", "Series A"], ["series_c", "Series C"],
  ["series b2", "Series B"], ["Series D", "Series D+"], ["series e", "Series D+"],
  ["pre-series a", "Pre-Series A"], ["Pre-Series C", "Pre-Series C"],
  ["debt", "Debt"], ["Debt", "Debt"], ["debt & equity", "Debt"], ["Grant", "Grant"], ["bridge", "Bridge"],
  ["Growth", "Growth"], ["Post-IPO", "Growth"], ["pipe", "Growth"], ["IPO", "IPO"], ["Acquisition", "Acquisition"],
  ["Undisclosed", null], ["Series", null], ["Series 1", null], ["Strategic", null], ["convertible note", null], [null, null],
];
export const INSTRUMENT_CASES: [string | null, string | null][] = [
  ["Priced Equity", "Equity"], ["priced_equity", "Equity"], ["safe", "SAFE"], ["SAFE", "SAFE"],
  ["convertible_note", "Convertible note"], ["Convertible Note", "Convertible note"], ["Venture Debt", "Venture debt"],
  ["Grant", "Grant"], ["grant", "Grant"], ["Securitization", "Securitisation"], ["CP", "Commercial paper"],
  ["Corporate Bond", "Bond"], ["All-Stock Deal", "Acquisition"], ["Undisclosed", null],
  ["https://disrupt-africa.com/2023/08/marketforce/", null], [null, null],
];

Deno.test("stages: every spelling seen in production maps to one label", () => {
  for (const [raw, want] of STAGE_CASES) assertEquals(normStage(raw), want, `stage ${raw}`);
});

Deno.test("instruments: one label each; links and 'Undisclosed' are not instruments", () => {
  for (const [raw, want] of INSTRUMENT_CASES) assertEquals(normInstrument(raw), want, `instrument ${raw}`);
});

Deno.test("a debt or grant round implies its instrument", () => {
  assertEquals(instrumentFromStage("Debt"), "Venture debt");
  assertEquals(instrumentFromStage("Grant"), "Grant");
  assertEquals(instrumentFromStage("Seed"), null);
});

Deno.test("roles: known values kept, anything else is participant", () => {
  assertEquals(normRole("lead"), "lead");
  assertEquals(normRole("co-lead"), "co_lead");
  assertEquals(normRole("Follow on"), "follow_on");
  assertEquals(normRole("debt_provider"), "debt_provider");
  assertEquals(normRole("boss"), "participant");
  assertEquals(normRole(undefined), "participant");
});

Deno.test("currencies as articles write them", () => {
  assertEquals(normCurrency("$"), "USD");
  assertEquals(normCurrency("₦"), "NGN");
  assertEquals(normCurrency("KSh"), "KES");
  assertEquals(normCurrency("rand"), "ZAR");
  assertEquals(normCurrency("eur"), "EUR");
  assertEquals(normCurrency("money"), null);
});
