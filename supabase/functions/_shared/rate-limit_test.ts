import { assertEquals } from "jsr:@std/assert@1";
import { allow, daily } from "./rate-limit.ts";

// A fake database limiter: counts hits per key.
function fakeAdmin(failWith?: string) {
  const hits = new Map<string, number>();
  return {
    hits,
    rpc(_fn: string, a: Record<string, unknown>) {
      if (failWith) return Promise.resolve({ data: null, error: { message: failWith } });
      const k = String(a._key); const n = hits.get(k) ?? 0;
      if (n >= Number(a._limit)) return Promise.resolve({ data: false, error: null });
      hits.set(k, n + 1);
      return Promise.resolve({ data: true, error: null });
    },
  };
}

Deno.test("allow stops at the limit", async () => {
  const admin = fakeAdmin();
  const rule = { key: "k", limit: 2, windowS: 60 };
  assertEquals(await allow(admin, rule), true);
  assertEquals(await allow(admin, rule), true);
  assertEquals(await allow(admin, rule), false);
});

Deno.test("allow checks every rule; the daily one can refuse", async () => {
  const admin = fakeAdmin();
  const hour = { key: "h", limit: 10, windowS: 3600 };
  const day = daily("vee", "u1", 1);
  assertEquals(await allow(admin, hour, day), true);
  assertEquals(await allow(admin, hour, day), false);
  assertEquals(day.key, "day:vee:u1");
  assertEquals(day.windowS, 86_400);
});

Deno.test("a limiter error lets the request through", async () => {
  assertEquals(await allow(fakeAdmin("db down"), { key: "k", limit: 1, windowS: 60 }), true);
});
