import { assertEquals } from "jsr:@std/assert@1";
import { coInvestors, percentile, roundSize } from "./record.ts";

Deno.test("percentile matches percentile_cont", () => {
  assertEquals(percentile([1, 2, 3, 4], 0.5), 2.5);
  assertEquals(percentile([10, 20, 30, 40, 50], 0.25), 20);
});

Deno.test("round size needs 3 sized rounds and skips blanks", () => {
  assertEquals(roundSize([1e6, null, 2e6]), null);
  assertEquals(roundSize([1e6, "3000000", 2e6, 0, null]), { p25: 1500000, median: 2000000, p75: 2500000, n: 3 });
});

Deno.test("co-investors: most shared rounds first, inactive and nameless dropped", () => {
  const rows = [
    { rounds: 2, led_other_joined: 1, other_led_joined: 0, last_on: "2026-01-01", investors: { slug: "a", name: "A" } },
    { rounds: 5, led_other_joined: 0, other_led_joined: 3, last_on: "2025-01-01", investors: { slug: "b", name: "B" } },
    { rounds: 2, led_other_joined: 0, other_led_joined: 0, last_on: "2026-06-01", investors: { slug: "c", name: "C" } },
    { rounds: 9, led_other_joined: 0, other_led_joined: 0, investors: { slug: "d", name: "D", is_active: false } },
    { rounds: 9, led_other_joined: 0, other_led_joined: 0, investors: null },
  ];
  assertEquals(coInvestors(rows).map((c) => c.slug), ["b", "c", "a"]);
  assertEquals(coInvestors(rows)[0], { slug: "b", name: "B", rounds: 5, they_led: 3, you_led: 0 });
});
