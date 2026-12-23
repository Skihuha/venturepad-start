// ── advisor-panel: the advisor's own dashboard and job status changes ────────
// POST {action: "panel"}                         → the panel (_shared/advisor-panel-core.ts)
// POST {action: "status", job_id, status}         → move a job on, notify the other side
// Runs with the service role because an advisor also sees new requests nobody has
// claimed yet, which row-level security hides from them.
import { serve } from "../_shared/trace.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { buildPanel, canChangeStatus, statusNotice, type PanelJob } from "../_shared/advisor-panel-core.ts";
import { isAdminSession } from "../_shared/admin-check.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("advisor-panel");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const JOB_COLS = "id, advisor_id, founder_id, user_id, status, payment_status, service_type, description, price_usd, turnaround_tier, deadline, created_at, revision_count";

async function panel(admin: SupabaseClient, uid: string) {
  const { data: advisor, error } = await admin.from("advisor_profiles").select("*").eq("user_id", uid).maybeSingle();
  if (error) throw error;
  if (!advisor) return buildPanel(null, []);
  const [mine, open] = await Promise.all([
    admin.from("advisor_requests").select(JOB_COLS).eq("advisor_id", advisor.id).order("created_at", { ascending: false }).limit(500),
    // Unclaimed new requests, only while the advisor is listed.
    advisor.availability_status === "hidden"
      ? Promise.resolve({ data: [], error: null })
      : admin.from("advisor_requests").select(JOB_COLS).is("advisor_id", null).in("status", ["pending", "review_pending"])
        .order("created_at", { ascending: false }).limit(50),
  ]);
  if (mine.error) throw mine.error;
  if (open.error) throw open.error;
  const jobs: PanelJob[] = [...(mine.data ?? []), ...(open.data ?? [])];
  const ids = jobs.map((j) => j.id);
  if (ids.length) {
    const [msgs, dels] = await Promise.all([
      admin.from("advisor_messages").select("request_id, sender_id, is_read_by_advisor").in("request_id", ids),
      admin.from("advisor_deliverables").select("request_id").in("request_id", ids),
    ]);
    const unread = new Map<string, number>();
    for (const m of msgs.data ?? []) {
      if (m.sender_id !== uid && !m.is_read_by_advisor) unread.set(m.request_id, (unread.get(m.request_id) ?? 0) + 1);
    }
    const delivered = new Map<string, number>();
    for (const d of dels.data ?? []) delivered.set(d.request_id, (delivered.get(d.request_id) ?? 0) + 1);
    for (const j of jobs) {
      j.unread_messages = unread.get(j.id) ?? 0;
      j.deliverables_count = delivered.get(j.id) ?? 0;
    }
  }
  return buildPanel(advisor, jobs);
}

async function changeStatus(admin: SupabaseClient, uid: string, jobId: string, newStatus: string, authHeader: string) {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return json({ error: "Unknown job" }, 400);
  const { data: job } = await admin.from("advisor_requests").select(JOB_COLS).eq("id", jobId).maybeSingle();
  if (!job) return json({ error: "Job not found" }, 404);
  const [{ data: founders }, { data: advisor }, isAdmin] = await Promise.all([
    admin.from("founder_profiles").select("id").eq("user_id", uid),
    admin.from("advisor_profiles").select("id, full_name").eq("user_id", uid).maybeSingle(),
    isAdminSession(admin, uid, authHeader),
  ]);
  const decision = canChangeStatus(job, newStatus, {
    userId: uid,
    founderIds: (founders ?? []).map((f) => f.id),
    advisorId: advisor?.id ?? null,
    isAdmin,
  });
  if (!decision.ok) return json({ error: decision.error }, decision.status);

  const patch: Record<string, unknown> = { status: newStatus, updated_at: new Date().toISOString() };
  if (decision.assign) patch.advisor_id = advisor!.id;
  if (newStatus === "revision_requested") patch.revision_count = (job.revision_count ?? 0) + 1;
  // Founder accepts the work: money we hold is now owed to the advisor (Admin › Payouts).
  if (newStatus === "completed" && job.payment_status === "held") patch.payment_status = "released";
  let q = admin.from("advisor_requests").update(patch).eq("id", jobId);
  // Two advisors claiming the same request: only the first one wins.
  if (decision.assign) q = q.is("advisor_id", null);
  // The advisor may accept in the same moment: withdrawing only wins while it's still waiting.
  if (newStatus === "cancelled") q = q.in("status", ["pending", "review_pending"]);
  const { data: updated, error } = await q.select("id");
  if (error) return json({ error: error.message }, 500);
  if (!updated?.length) return json({ error: newStatus === "cancelled" ? "The advisor has just accepted. Message them in the workspace." : "Another advisor has already taken this request." }, 409);

  if (newStatus === "completed" && job.advisor_id) {
    const { count } = await admin.from("advisor_requests").select("id", { count: "exact", head: true })
      .eq("advisor_id", job.advisor_id).eq("status", "completed");
    await admin.from("advisor_profiles").update({ jobs_completed: count ?? 0 }).eq("id", job.advisor_id);
  }

  // Tell the other side, in the app.
  const actorIsAdvisor = !!advisor && (job.advisor_id === advisor.id || decision.assign);
  if (actorIsAdvisor) {
    let founderUser: string | null = job.user_id ?? null;
    if (!founderUser && job.founder_id) {
      const { data: fp } = await admin.from("founder_profiles").select("user_id").eq("id", job.founder_id).maybeSingle();
      founderUser = fp?.user_id ?? null;
    }
    const notice = statusNotice(newStatus, advisor!.full_name || "Your advisor", job.service_type ?? "");
    if (founderUser && notice) {
      await admin.from("notifications").insert({
        user_id: founderUser, type: "advisor", title: notice.title, message: notice.message,
        link: "/advisors", entity_id: jobId, entity_type: "advisor_request",
      });
    }
  } else if (job.advisor_id && ["completed", "revision_requested"].includes(newStatus)) {
    const { data: adv } = await admin.from("advisor_profiles").select("user_id").eq("id", job.advisor_id).maybeSingle();
    if (adv?.user_id) {
      await admin.from("notifications").insert({
        user_id: adv.user_id, type: "advisor",
        title: newStatus === "completed" ? "The founder accepted your work" : "The founder asked for changes",
        message: `"${job.service_type || "Review"}" is now ${newStatus === "completed" ? "complete" : "back with you for changes"}.`,
        link: "/advisor/panel", entity_id: jobId, entity_type: "advisor_request",
      });
    }
  }
  return json({ ok: true, status: newStatus, assigned: decision.assign });
}

/** Founder or advisor on the job flags a problem; the team sorts it out. */
async function dispute(admin: SupabaseClient, uid: string, jobId: string, reasonIn: string) {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return json({ error: "Unknown job" }, 400);
  const reason = reasonIn.trim().slice(0, 2000);
  if (!reason) return json({ error: "Say what went wrong." }, 400);
  const { data: job } = await admin.from("advisor_requests").select("id, user_id, founder_id, advisor_id, extra_data").eq("id", jobId).maybeSingle();
  if (!job) return json({ error: "Job not found" }, 404);
  const [{ data: founders }, { data: advisor }] = await Promise.all([
    admin.from("founder_profiles").select("id").eq("user_id", uid),
    admin.from("advisor_profiles").select("id").eq("user_id", uid).maybeSingle(),
  ]);
  const onJob = job.user_id === uid || (founders ?? []).some((f) => f.id === job.founder_id) || (!!advisor && advisor.id === job.advisor_id);
  if (!onJob) return json({ error: "Job not found" }, 404);
  const extra = { ...(job.extra_data ?? {}), dispute: { reason, raised_by: uid, raised_at: new Date().toISOString() } };
  const { error } = await admin.from("advisor_requests").update({ status: "disputed", extra_data: extra, updated_at: new Date().toISOString() }).eq("id", jobId);
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true, message: "Sent to the VenturePrep team. We'll contact both sides." });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in first" }, 401);
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again" }, 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  try {
    if (body?.action === "panel") return json(await panel(admin, user.id));
    if (body?.action === "status") return await changeStatus(admin, user.id, String(body.job_id ?? ""), String(body.status ?? ""), authHeader);
    if (body?.action === "dispute") return await dispute(admin, user.id, String(body.job_id ?? ""), String(body.reason ?? ""));
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("[advisor-panel]", e);
    return json({ error: "The advisor panel couldn't load. Try again in a moment." }, 500);
  }
});
