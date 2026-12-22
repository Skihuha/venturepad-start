// ── account-delete: a signed-in user deletes their own account ─────────────
// POST {confirm: "DELETE"} with the user's token. Removes the user's files in
// the vault bucket, the rows in tables that don't cascade from auth.users,
// then the auth user itself (which cascades to profiles, billing, deck
// reviews, Gee, deal files and the rest). Founder-profile children cascade
// from founder_profiles.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("account-delete");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Tables keyed by user_id with no foreign key to auth.users.
const USER_TABLES = [
  "dataroom_answer_bank", "dataroom_insights", "dataroom_updates", "dataroom_verifications", "dataroom_shares",
  "dataroom_rooms", "vault_files", "vault_identity", "crm_investors", "crm_stages", "credit_transactions",
  "user_credits", "founder_icp", "notifications", "login_history", "advisor_requests", "agent0_sessions",
  "pitch_reports", "pitch_sessions", "simulation_reports", "simulation_sessions", "article_likes",
  "chat_conversations", "cohort_members", "dashboard_activity", "finance_sessions", "referral_codes",
  "saved_pitch_scripts", "specialized_agent_sessions", "subscriptions", "user_sessions",
  "advisor_applications", "investor_applications", "ai_usage", "readiness_history", "tool_feedback",
  "funnel_events", "error_logs", "analytics_excluded", "investor_profiles", "advisors", "advisor_profiles",
  "founder_profiles",
];

async function removeFolder(admin: SupabaseClient, bucket: string, prefix: string): Promise<number> {
  let removed = 0;
  const { data } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
  for (const item of data ?? []) {
    const path = `${prefix}/${item.name}`;
    if (item.id === null) removed += await removeFolder(admin, bucket, path); // a folder
    else {
      const { error } = await admin.storage.from(bucket).remove([path]);
      if (!error) removed++;
    }
  }
  return removed;
}

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in first" }, 401);
  const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again" }, 401);
  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== "DELETE") return json({ error: "Missing confirmation" }, 400);

  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const uid = user.id;
  try {
    let files = await removeFolder(admin, "vault", uid) + await removeFolder(admin, "advisor-photos", uid);
    // Files shared in an advisor job are stored under the job's id, not the person's.
    const { data: founders } = await admin.from("founder_profiles").select("id").eq("user_id", uid);
    const mine = [`user_id.eq.${uid}`, ...(founders ?? []).map((f) => `founder_id.eq.${f.id}`)].join(",");
    const { data: jobs, error: jobsError } = await admin.from("advisor_requests").select("id").or(mine);
    if (jobsError) {
      console.error("account-delete advisor_requests", jobsError.message);
      return json({ error: "We couldn't delete everything. Nothing about your sign-in was removed; please try again or contact us." }, 500);
    }
    for (const job of jobs ?? []) files += await removeFolder(admin, "advisor-files", job.id);
    for (const table of USER_TABLES) {
      const { error } = await admin.from(table).delete().eq("user_id", uid);
      // A table that no longer exists is fine; anything else stops the delete.
      if (error && !/does not exist|schema cache/i.test(error.message)) {
        console.error("account-delete", table, error.message);
        return json({ error: "We couldn't delete everything. Nothing about your sign-in was removed; please try again or contact us." }, 500);
      }
    }
    // The old users table is keyed by id and holds the email address.
    const { error: legacyError } = await admin.from("users").delete().eq("id", uid);
    if (legacyError) {
      console.error("account-delete users", legacyError.message);
      return json({ error: "We couldn't delete everything. Nothing about your sign-in was removed; please try again or contact us." }, 500);
    }
    const { error } = await admin.auth.admin.deleteUser(uid);
    if (error) {
      console.error("account-delete auth", error.message);
      return json({ error: "Your data was removed but the sign-in could not be. Please contact us." }, 500);
    }
    console.log("account-delete", JSON.stringify({ files }));
    return json({ message: "Account deleted" });
  } catch (e) {
    console.error("account-delete", e);
    return json({ error: "Something went wrong deleting your account." }, 500);
  }
});
