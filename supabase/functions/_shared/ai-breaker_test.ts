import { assertEquals } from "jsr:@std/assert@1";
import { __resetBreakers, breakerOpen, breakerReset, breakerTrip } from "./ai-breaker.ts";

const E = "groq:openai/gpt-oss-120b";
const now = 1_000_000;

Deno.test("a terminal error (402 credits) trips the entry at once", () => {
  __resetBreakers();
  assertEquals(breakerOpen(E, now), false);
  breakerTrip(E, 402, now);
  assertEquals(breakerOpen(E, now), true);
  // and it reopens after the cooldown (default 60s)
  assertEquals(breakerOpen(E, now + 61_000), false);
});

Deno.test("401/403/404 are terminal too", () => {
  for (const s of [401, 403, 404]) {
    __resetBreakers();
    breakerTrip(E, s, now);
    assertEquals(breakerOpen(E, now), true);
  }
});

Deno.test("a single transient failure does not trip it; three in a row do", () => {
  __resetBreakers();
  breakerTrip(E, 503, now);
  assertEquals(breakerOpen(E, now), false);
  breakerTrip(E, 504, now);
  assertEquals(breakerOpen(E, now), false);
  breakerTrip(E, 500, now);
  assertEquals(breakerOpen(E, now), true);
});

Deno.test("429 (busy) never trips the breaker", () => {
  __resetBreakers();
  for (let i = 0; i < 10; i++) breakerTrip(E, 429, now);
  assertEquals(breakerOpen(E, now), false);
});

Deno.test("a success resets the failure count", () => {
  __resetBreakers();
  breakerTrip(E, 503, now);
  breakerTrip(E, 503, now);
  breakerReset(E);              // a good call cleared it
  breakerTrip(E, 503, now);     // count starts over
  assertEquals(breakerOpen(E, now), false);
});

Deno.test("entries are independent", () => {
  __resetBreakers();
  breakerTrip(E, 402, now);
  assertEquals(breakerOpen("anthropic:claude-haiku-5-5", now), false);
});
