import { assertEquals } from "jsr:@std/assert@1";
import { codeForStatus, withErrorCode } from "./respond.ts";

Deno.test("withErrorCode adds a code from the status", () => {
  assertEquals(withErrorCode({ error: "Sign in first" }, 401), { error: "Sign in first", code: "unauthenticated" });
  assertEquals(withErrorCode({ error: "x" }, 429), { error: "x", code: "rate_limited" });
  assertEquals(withErrorCode({ error: "x" }, 599), { error: "x", code: "server_error" });
});

Deno.test("withErrorCode keeps an existing code and leaves success bodies alone", () => {
  assertEquals(withErrorCode({ error: "x", code: "no_credits" }, 402), { error: "x", code: "no_credits" });
  assertEquals(withErrorCode({ ok: true }, 200), { ok: true });
  assertEquals(withErrorCode({ ok: false }, 400), { ok: false });
  assertEquals(withErrorCode([1], 400), [1]);
  assertEquals(codeForStatus(418), "bad_request");
});
