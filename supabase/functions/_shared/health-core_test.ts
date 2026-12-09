import { assertEquals } from "jsr:@std/assert@1";
import { digestWorthSending, healthChecks, type Snapshot } from "./health-core.ts";

const base: Snapshot = { at: "", active_jobs: 5, failed_jobs: [], emails_sent_24h: 40, emails_failed_24h: 0, errors_24h: 0, errors_by_feature: [], ai_calls_24h: 10 };

Deno.test("all healthy", () => {
  assertEquals(healthChecks(base, { aiLimit: 3000, aiKey: true }), { database: true, scheduled_jobs: true, email: true, ai: true });
  assertEquals(digestWorthSending(base), false);
});
Deno.test("database down fails everything", () => {
  assertEquals(Object.values(healthChecks(null, { aiLimit: 3000, aiKey: true })).some(Boolean), false);
});
Deno.test("a failed job fails scheduled_jobs and triggers the digest", () => {
  const s = { ...base, failed_jobs: [{ job: "email-sweep" }] };
  assertEquals(healthChecks(s, { aiLimit: 3000, aiKey: true }).scheduled_jobs, false);
  assertEquals(digestWorthSending(s), true);
});
Deno.test("a few email failures are tolerated, many are not", () => {
  assertEquals(healthChecks({ ...base, emails_failed_24h: 3 }, { aiLimit: 3000, aiKey: true }).email, true);
  assertEquals(healthChecks({ ...base, emails_sent_24h: 10, emails_failed_24h: 8 }, { aiLimit: 3000, aiKey: true }).email, false);
});
Deno.test("AI budget used up or no key", () => {
  assertEquals(healthChecks({ ...base, ai_calls_24h: 3000 }, { aiLimit: 3000, aiKey: true }).ai, false);
  assertEquals(healthChecks(base, { aiLimit: 3000, aiKey: false }).ai, false);
});
