import { assertEquals } from "jsr:@std/assert@1";
import { digestWorthSending, healthChecks, type Infra, infraChecks, infraWarnings, limitsFromEnv, type Snapshot } from "./health-core.ts";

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

const MB = 1024 * 1024;
const infra: Infra = {
  db_bytes: 128 * MB, storage_bytes: 117 * MB, connections: 15, max_connections: 60, longest_query_s: 1, queue_depth: 0,
  background_calls: 400, background_failed: 9, ai_calls_24h: 1000, ai_failed_24h: 3, ai_p95_ms: 1300,
};
const free = limitsFromEnv(() => undefined);
Deno.test("today's load passes and warns about nothing", () => {
  assertEquals(infraChecks(infra, free), { capacity: true, background_calls: true });
  assertEquals(infraWarnings(infra, free), []);
});
Deno.test("a filling database warns at 75% and fails at 90%, unless the plan is raised", () => {
  assertEquals(infraWarnings({ ...infra, db_bytes: 400 * MB }, free), ["database size is 80% full (400 MB of 500 MB)"]);
  assertEquals(infraChecks({ ...infra, db_bytes: 400 * MB }, free).capacity, true);
  assertEquals(infraChecks({ ...infra, db_bytes: 460 * MB }, free).capacity, false);
  assertEquals(infraChecks({ ...infra, db_bytes: 460 * MB }, limitsFromEnv((k) => (k === "DB_LIMIT_MB" ? "8192" : undefined))).capacity, true);
});
Deno.test("background calls failing or piling up", () => {
  assertEquals(infraChecks({ ...infra, background_failed: 150 }, free).background_calls, false);
  assertEquals(infraChecks({ ...infra, background_calls: 4, background_failed: 4 }, free).background_calls, true); // too few to judge
  assertEquals(infraChecks({ ...infra, queue_depth: 900 }, free).background_calls, false);
  assertEquals(infraWarnings({ ...infra, background_failed: 60 }, free), ["60 of the last 400 background calls failed"]);
});
Deno.test("no reading: no check, and a warning alone sends the digest", () => {
  assertEquals(infraChecks(null, free), {});
  assertEquals(digestWorthSending(base, ["x"]), true);
});
