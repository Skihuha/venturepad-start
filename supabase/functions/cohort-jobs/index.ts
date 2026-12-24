// ── cohort-jobs: the programme's week ────────────────────────────────────────
// pg_cron, Bearer CRON_SECRET. Body {job: "daily" | "weekly" | "friday"} (what each sends:
// _shared/cohort-jobs.ts). Live cohorts only; test cohorts run from Admin › Programmes instead.
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { setAiAgent } from "../_shared/ai-usage.ts";
import { type Job, JOBS, runCohortJob } from "../_shared/cohort-jobs.ts";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { logError } from "../_shared/error-log.ts";
import { withErrorCode } from "../_shared/respond.ts";
setAiAgent("cohort-jobs");
const json = (b: unknown, status = 200) => new Response(JSON.stringify(withErrorCode(b, status)), { status, headers: { "Content-Type": "application/json" } });

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const { job } = await req.json().catch(() => ({ job: "" }));
  if (!JOBS.includes(job)) return json({ error: "unknown job" }, 400);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const { data, error } = await admin.from("cohorts").select("id").eq("status", "live").eq("is_test", false).order("created_at").limit(50);
    if (error) throw new Error(error.message);
    const tally = await runCohortJob(admin, { job: job as Job, cohortIds: (data ?? []).map((c) => c.id), maxEmails: 80, deadline: Date.now() + 110_000 });
    if (tally.cohorts_failed || tally.emails_deferred) await logError("cohort-jobs", `${job}: ${JSON.stringify(tally)}`);
    return json({ ok: true, job, ...tally });
  } catch (e) {
    await logError("cohort-jobs", `${job} failed: ${(e as Error).message}`);
    return json({ error: "cohort-jobs failed" }, 500);
  }
});
