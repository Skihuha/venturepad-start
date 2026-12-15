import { assert, assertEquals } from "jsr:@std/assert@1";
import { callsCheck, deckCheck, investorsCheck, newStrongFits, staleDeckFacts, weekOf } from "./gee-checks-core.ts";

const DAY = 86_400_000;
const now = Date.parse("2026-12-15T06:00:00Z");
const ago = (d: number) => new Date(now - d * DAY).toISOString();

Deno.test("first investor check only records a baseline", () => {
  assertEquals(newStrongFits(null, ["a", "b"]), null);
  assertEquals(newStrongFits(["a"], ["a", "b", "b", "c"]), ["b", "c"]);
  assertEquals(newStrongFits(["a", "b"], ["a"]), []);
});

Deno.test("investor check says how many, never who, and that nothing is charged", () => {
  const c = investorsCheck("u", "fintech", 2, "2026-12-14", { local: 1 });
  assertEquals(c.title, "2 new strong-fit investors for your fintech raise");
  assert(c.body.includes("nothing is charged"));
  assert(c.body.includes("1 backed a company like yours"));
  assertEquals(c.dedupe_key, "investors:u:2026-12-14");
  assertEquals(investorsCheck("u", "agritech", 1, "w", { local: 1 }).body.includes("It backed"), true);
});

Deno.test("calls check lists up to three and links to one call", () => {
  assertEquals(callsCheck("u", "d", []), null);
  const one = callsCheck("u", "2026-12-15", [{ id: "1", title: "Fund X", organization: "Org" }])!;
  assertEquals(one.title, "A new funding call fits you: Fund X");
  assertEquals(one.link, "/opportunities");
  const many = callsCheck("u", "d", [1, 2, 3, 4, 5].map((i) => ({ id: String(i), title: `C${i}` })))!;
  assertEquals(many.title, "5 new funding calls fit you");
  assert(many.body.includes("and 2 more"));
});

Deno.test("deck is stale only when it is old and the Vault has newer numbers", () => {
  const facts = [
    { key: "revenue_monthly", updated_at: ago(3) },
    { key: "revenue_monthly", updated_at: ago(5) },
    { key: "customers", updated_at: ago(20) },
    { key: "users", updated_at: ago(29.5) },  // within a day of the review: same upload
  ];
  assertEquals(staleDeckFacts(ago(10), facts, now), []);             // review too recent to nag
  const s = staleDeckFacts(ago(30), facts, now);
  assertEquals(s.map((f) => f.key), ["revenue_monthly", "customers"]);
  assertEquals(s[0].updated_at, ago(3));
  const c = deckCheck("u", "r1", s)!;
  assert(c.body.includes("monthly revenue and customers"));
  assertEquals(c.dedupe_key, "deck_stale:u:r1");
  assertEquals(deckCheck("u", "r1", []), null);
});

Deno.test("weekOf gives the Monday", () => {
  assertEquals(weekOf("2026-12-15"), "2026-12-14");
  assertEquals(weekOf("2026-12-14"), "2026-12-14");
  assertEquals(weekOf("2026-12-20"), "2026-12-14");
});
