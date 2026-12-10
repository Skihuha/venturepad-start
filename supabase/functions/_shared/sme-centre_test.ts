import { assertEquals, assert } from "jsr:@std/assert@1";
import * as c from "./sme-centre.ts";

Deno.test("table data URL from the page settings", () => {
  const html = `x"data_request_url":"https:\\/\\/sme-supportcentre.com\\/wp-admin\\/admin-ajax.php?action=a\\u0026table_id=9176\\u0026n=1"y`;
  assertEquals(c.tableDataUrl(html), "https://sme-supportcentre.com/wp-admin/admin-ajax.php?action=a&table_id=9176&n=1");
  assertEquals(c.tableDataUrl(`"data_request_url":"https:\\/\\/evil.example\\/x"`), null);
});

Deno.test("event dates", () => {
  assertEquals(c.parseEventDates("08 - 11 December 2026"), { start: "2026-12-08", end: "2026-12-11" });
  assertEquals(c.parseEventDates("30 November - 03 December 2026"), { start: "2026-11-30", end: "2026-12-03" });
  assertEquals(c.parseEventDates("28 December - 02 January 2027"), { start: "2026-12-28", end: "2027-01-02" });
  assertEquals(c.parseEventDates("02 December 2026"), { start: "2026-12-02", end: null });
  assertEquals(c.parseEventDates("10 - 11 March 2027 (Cape Town); 16 - 17 March 2027 (Johannesburg)"), { start: "2027-03-10", end: "2027-03-11" });
  assertEquals(c.parseEventDates("2027 TBC"), null);
  assertEquals(c.parseEventDates("Dates TBC (2025 edition: 26 - 27 November 2025)"), { start: "2025-11-26", end: "2025-11-27" }); // old edition: dropped later as past
});

Deno.test("deadlines", () => {
  const t = "2026-12-06";
  assertEquals(c.parseDeadline("11/12/2026", t), { date: "2026-12-11", rolling: false, past: false });
  assertEquals(c.parseDeadline("02/12/2026", t), { date: null, rolling: false, past: true });
  assertEquals(c.parseDeadline("Round 1: 29-11-2026, Round 2: 01-03-2027", t).date, "2027-03-01");
  assertEquals(c.parseDeadline("Bi-annual: 30/06 and 31/12", t).date, "2026-12-31");
  assertEquals(c.parseDeadline("Rolling", t), { date: null, rolling: true, past: false });
  assertEquals(c.parseDeadline("Open", t).rolling, true);
  assertEquals(c.parseDeadline("Specific deadline for each opportunity", t), { date: null, rolling: false, past: false });
});

Deno.test("countries", () => {
  assertEquals(c.countryCodes("Kenya and Nigeria").sort(), ["KE", "NG"]);
  assertEquals(c.countryCodes("South Sudan"), ["SS"]);
  assertEquals(c.countryCodes("Global "), ["GLOBAL"]);
  assertEquals(c.countryCodes("Sub-Saharan Africa"), ["AFRICA"]);
  assertEquals(c.countryCodes("East Africa"), ["EAST_AFRICA"]);
  assertEquals(c.countryCodes("ODA-eligible countries"), ["GLOBAL"]);
});

Deno.test("rows", () => {
  const ev = c.smeEvent({ id: 7, value: { eventname: "Hardware Expo Africa 2027", country: "Kenya", venue: "KICC, Nairobi, Kenya", date: "08 - 10 April 2027",
    eventdescription: "Hardware &amp; building expo.", link: '<a href="https://hardwareexpo.africa/">site</a>' } })!;
  assertEquals(ev.url, "https://hardwareexpo.africa/");
  assertEquals(ev.description, "Hardware & building expo.");
  assertEquals(ev.source, "sme");
  assert(c.smeEvent({ id: 8, value: { eventname: "X", date: "2027 TBC" } }) === null);

  const f = c.smeFunding({ id: 9, value: { funder: "JICA", update: "Applications are open for the NINJA Innovation Bridge: East-West Edition, a pilot programme.",
    sector: "Startups, Partnerships, Pilot Projects, Agritech", countries: "Kenya and Nigeria", applicationdeadline: "Rolling",
    link: '<a href="https://a.example/ke">Kenya</a><br /><a href="https://a.example/ng">Nigeria</a>' } }, "2026-12-06")!;
  assertEquals(f.source_url, "https://sme-supportcentre.com/funding-opportunities/#nt-9");
  assertEquals(f.apply.map((a) => a.url), ["https://a.example/ke", "https://a.example/ng"]);
  assertEquals(f.sectors, ["Startups", "Partnerships", "Pilot Projects"]);
  assert(f.rolling);
  assertEquals(c.fundingTitle(f), "NINJA Innovation Bridge: East-West Edition");
});

Deno.test("same call listed twice", () => {
  assertEquals(c.applyKey("https://www.vilcap.com/programs/?utm=x#a"), "vilcap.com/programs");
  assertEquals(c.applyKey("https://africaeuropeinnovation.net/"), null);
  assertEquals(c.applyKey(null), null);
  const S = "feed:sme-supportcentre.com";
  const row = (id: string, status: string, url: string, created: string, src = S, deadline: string | null = null) =>
    ({ id, slug: id, status, deadline, application_url: url, data_source: src, created_at: created });
  const dups = c.duplicateCalls([
    row("a", "needs_review", "https://vilcap.com/programs", "2026-01-01"),
    row("b", "open", "https://vilcap.com/programs/", "2026-02-01"),
    row("c", "needs_review", "https://vilcap.com/programs?x=1", "2026-03-01"),
    row("d", "open", "https://other.org/apply", "2026-01-01", "manual"),
    row("e", "open", "https://other.org/apply", "2026-02-01"),
    row("f", "open", "https://x.org/apply", "2026-01-01", "manual"),
    row("g", "needs_review", "https://x.org/apply", "2026-01-02", "manual"),
    row("h", "open", "https://y.org/apply", "2026-01-01", S, "2026-01-05"),
    row("i", "open", "https://y.org/apply", "2026-02-01", S, "2027-01-05"),
  ], S, "2026-12-10");
  const m = Object.fromEntries(dups.map((d) => [d.id, d.keeper.id]));
  assertEquals(m, { a: "b", c: "b", e: "d", h: "i" }); // open first, then still dated; other sources never dropped
});
