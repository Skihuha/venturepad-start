import { assertEquals } from "jsr:@std/assert@1";
import { nairobiDay, nairobiDayOf } from "./tz.ts";

Deno.test("late UTC evening is already tomorrow in Nairobi", () => {
  const t = Date.parse("2026-12-09T22:30:00Z");
  assertEquals(nairobiDay(0, t), "2026-12-10");
  assertEquals(nairobiDay(8, t), "2026-12-18");
  assertEquals(nairobiDayOf("2026-12-09T22:30:00Z"), "2026-12-10");
});
Deno.test("daytime is the same day", () => {
  assertEquals(nairobiDay(0, Date.parse("2026-12-09T10:00:00Z")), "2026-12-09");
});
