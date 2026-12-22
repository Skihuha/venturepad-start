// ── accelerator: the accelerator / incubator portal (/portal) ────────────────
// POST {action, ...} with the user's token:
//   my_cohort                        → the user's cohort and role (404 when none)
//   dashboard   {cohort_id?}         → cohort, startups (privacy-gated), sessions
//   invite      {cohort_id, email, role, origin?}  → single-use invite link (cohort partner/admin)
//   accept      {token}              → join the cohort the invite is for (email must match)
//   session     {cohort_id, title, scheduled_at, ...} → schedule a group session (partner/admin)
//   create      {org_name, cohort_name, start_date, end_date, credit_pool?, credit_limit_per_founder?} (app admin)
// What a founder shares with their cohort is their own choice: founder_profiles.vault_data.sharing
// {share_dna, share_vault}. Without it, peers see only the name, startup, sector and stage.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { cohortInviteEmail } from "../_shared/digest-core.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { isAdminSession } from "../_shared/admin-check.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("accelerator");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAFF = ["mentor", "partner", "admin"];
const MANAGERS = ["partner", "admin"];

interface Who { id: string; email: string; isAdmin: boolean }

async function membership(admin: SupabaseClient, uid: string, cohortId?: string): Promise<Row | null> {
  let q = admin.from("cohort_members").select("cohort_id, role, credits_consumed, joined_at").eq("user_id", uid);
  if (cohortId) q = q.eq("cohort_id", cohortId);
  const { data } = await q.order("joined_at", { ascending: false }).limit(1);
  return data?.[0] ?? null;
}

async function cohortWithOrg(admin: SupabaseClient, cohortId: string) {
  const { data: cohort } = await admin.from("cohorts").select("id, name, start_date, end_date, organization_id").eq("id", cohortId).maybeSingle();
  if (!cohort) throw new HttpError(404, "Cohort not found");
  const { data: org } = await admin.from("organizations").select("id, name, credit_pool, credit_limit_per_founder").eq("id", cohort.organization_id).maybeSingle();
  return { cohort, org: org ?? { name: "", credit_pool: 0, credit_limit_per_founder: 0 } };
}

async function myCohort(admin: SupabaseClient, who: Who) {
  const m = await membership(admin, who.id);
  if (!m) throw new HttpError(404, "You're not in an accelerator cohort yet. Ask your programme manager for an invite link.");
  const { cohort, org } = await cohortWithOrg(admin, m.cohort_id);
  return { cohort_id: m.cohort_id, role: m.role, cohort_name: cohort.name, org_name: org.name };
}

async function dashboard(admin: SupabaseClient, who: Who, b: Row) {
  const m = await membership(admin, who.id, UUID.test(String(b.cohort_id ?? "")) ? b.cohort_id : undefined);
  if (!m && !(who.isAdmin && UUID.test(String(b.cohort_id ?? "")))) throw new HttpError(404, "You're not in this cohort.");
  const cohortId = m?.cohort_id ?? b.cohort_id;
  const role = m?.role ?? "admin";
  const staff = who.isAdmin || STAFF.includes(role);
  const { cohort, org } = await cohortWithOrg(admin, cohortId);
  const { data: members } = await admin.from("cohort_members").select("user_id, role, credits_consumed").eq("cohort_id", cohortId);
  const founders = (members ?? []).filter((x) => x.role === "founder");
  const ids = founders.map((f) => f.user_id);
  const { data: profiles } = ids.length
    ? await admin.from("founder_profiles").select("user_id, full_name, startup_name, sector, stage, readiness_score, investor_persona, target_raise_usd, vault_data").in("user_id", ids)
    : { data: [] as Row[] };
  const byUser = new Map((profiles ?? []).map((p) => [p.user_id, p]));
  const startups = founders.map((f) => {
    const p: Row = byUser.get(f.user_id) ?? {};
    const sharing = (p.vault_data && typeof p.vault_data === "object" ? p.vault_data.sharing : null) ?? {};
    const own = f.user_id === who.id;
    const dna = own || sharing.share_dna === true;
    return {
      user_id: f.user_id,
      founder_name: p.full_name || "Founder",
      startup_name: p.startup_name || "Unnamed startup",
      sector: p.sector || "—",
      stage: p.stage || "—",
      // Programme staff see readiness; peers only when the founder shares their DNA.
      readiness_score: staff || dna ? (p.readiness_score ?? 0) : null,
      credits_consumed: staff || own ? f.credits_consumed ?? 0 : null,
      dna_archetype: dna ? (p.investor_persona || "Not assessed") : "Private",
      target_raise_usd: own || sharing.share_vault === true ? (p.target_raise_usd ?? null) : null,
      sharing_settings: { share_dna: sharing.share_dna === true, share_vault: sharing.share_vault === true },
    };
  });
  const scored = startups.filter((s) => typeof s.readiness_score === "number");
  const { data: sessions } = await admin.from("group_sessions")
    .select("id, title, description, session_type, scheduled_at, duration_minutes, meeting_link, status")
    .eq("cohort_id", cohortId).order("scheduled_at", { ascending: true }).limit(50);
  return {
    cohort_id: cohortId,
    cohort_name: cohort.name,
    org_name: org.name,
    role,
    start_date: cohort.start_date,
    end_date: cohort.end_date,
    credit_pool: org.credit_pool,
    credit_limit_per_founder: org.credit_limit_per_founder,
    my_credits_consumed: m?.credits_consumed ?? 0,
    stats: {
      total_startups: founders.length,
      total_mentors: (members ?? []).filter((x) => ["mentor", "partner"].includes(x.role)).length,
      average_readiness: scored.length ? Math.round(scored.reduce((s, x) => s + (x.readiness_score as number), 0) / scored.length) : null,
    },
    startups,
    sessions: sessions ?? [],
  };
}

async function requireManager(admin: SupabaseClient, who: Who, cohortId: string) {
  if (!UUID.test(cohortId)) throw new HttpError(400, "Unknown cohort");
  if (who.isAdmin) return;
  const m = await membership(admin, who.id, cohortId);
  if (!m || !MANAGERS.includes(m.role)) throw new HttpError(403, "Only the programme's partners and admins can do this.");
}

async function invite(admin: SupabaseClient, who: Who, b: Row) {
  const cohortId = String(b.cohort_id ?? "");
  await requireManager(admin, who, cohortId);
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
  const role = ["founder", "mentor", "partner"].includes(b.role) ? b.role : "founder";
  const hours = Math.min(Math.max(Number(b.expires_in_hours) || 72, 1), 24 * 14);
  const { data, error } = await admin.from("cohort_invites").insert({
    cohort_id: cohortId, email, role, expires_at: new Date(Date.now() + hours * 3600_000).toISOString(), created_by: who.id,
  }).select("token, expires_at").single();
  if (error) throw error;
  const origin = /^https?:\/\/[\w.-]+(:\d+)?$/.test(String(b.origin ?? "")) ? String(b.origin) : (Deno.env.get("SITE_URL") ?? "").replace(/\/+$/, "");
  const inviteUrl = `${origin}/portal?token=${data.token}`;
  // Email the invite too; the link can still be copied if the email doesn't arrive.
  const [{ data: cohort }, { data: me }] = await Promise.all([
    admin.from("cohorts").select("name").eq("id", cohortId).maybeSingle(),
    admin.from("profiles").select("full_name").eq("id", who.id).maybeSingle(),
  ]);
  const sent = await sendLogged(admin, {
    to: email, sentBy: who.id, template: "cohort_invite", category: "essential",
    email: cohortInviteEmail({ programme: cohort?.name || "a programme", role, inviter: me?.full_name || null, url: inviteUrl, expiresAt: new Date(data.expires_at) }),
  });
  return { token: data.token, invite_url: inviteUrl, expires_at: data.expires_at, email, role, emailed: sent.status === "sent" };
}

async function accept(admin: SupabaseClient, who: Who, b: Row) {
  const token = String(b.token ?? "").trim();
  if (!/^[0-9a-f]{32,80}$/i.test(token)) throw new HttpError(400, "That invite link isn't valid.");
  const { data: inv } = await admin.from("cohort_invites").select("*").eq("token", token).maybeSingle();
  if (!inv) throw new HttpError(404, "That invite link isn't valid.");
  if (inv.email !== who.email.toLowerCase()) throw new HttpError(403, `This invite is for ${inv.email.replace(/^(.).*(@.*)$/, "$1…$2")}. Sign in with that email.`);
  const existing = await membership(admin, who.id, inv.cohort_id);
  if (existing) return { ok: true, cohort_id: inv.cohort_id, role: existing.role, message: "You're already in this cohort." };
  if (inv.accepted_at) throw new HttpError(410, "This invite has already been used.");
  if (Date.parse(inv.expires_at) < Date.now()) throw new HttpError(410, "This invite has expired. Ask for a new one.");
  const { error } = await admin.from("cohort_members").insert({ cohort_id: inv.cohort_id, user_id: who.id, role: inv.role, credits_consumed: 0 });
  if (error) throw error;
  await admin.from("cohort_invites").update({ accepted_at: new Date().toISOString(), accepted_by: who.id }).eq("id", inv.id);
  return { ok: true, cohort_id: inv.cohort_id, role: inv.role };
}

async function session(admin: SupabaseClient, who: Who, b: Row) {
  const cohortId = String(b.cohort_id ?? "");
  await requireManager(admin, who, cohortId);
  const title = String(b.title ?? "").trim().slice(0, 200);
  const when = Date.parse(String(b.scheduled_at ?? ""));
  if (!title) throw new HttpError(400, "Add a title.");
  if (!Number.isFinite(when)) throw new HttpError(400, "Choose a date and time.");
  const link = String(b.meeting_link ?? "").trim();
  const { data, error } = await admin.from("group_sessions").insert({
    cohort_id: cohortId, title, description: String(b.description ?? "").slice(0, 2000) || null,
    session_type: ["workshop", "office_hours", "masterclass", "ama"].includes(b.session_type) ? b.session_type : "workshop",
    max_attendees: Math.min(Math.max(Number(b.max_attendees) || 30, 1), 500),
    scheduled_at: new Date(when).toISOString(), duration_minutes: Math.min(Math.max(Number(b.duration_minutes) || 60, 15), 480),
    meeting_link: /^https?:\/\//i.test(link) ? link : null, status: "scheduled",
  }).select("id, title, scheduled_at").single();
  if (error) throw error;
  return { ok: true, session_id: data.id, title: data.title, scheduled_at: data.scheduled_at };
}

async function create(admin: SupabaseClient, who: Who, b: Row) {
  if (!who.isAdmin) throw new HttpError(403, "Only VenturePrep admins can set up a programme.");
  const orgName = String(b.org_name ?? "").trim().slice(0, 200);
  const cohortName = String(b.cohort_name ?? "").trim().slice(0, 200);
  const start = Date.parse(String(b.start_date ?? ""));
  const end = Date.parse(String(b.end_date ?? ""));
  if (!orgName || !cohortName) throw new HttpError(400, "Add the organisation and cohort names.");
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw new HttpError(400, "Choose a start date and a later end date.");
  const slug = `${orgName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50)}-${crypto.randomUUID().slice(0, 6)}`;
  const { data: org, error: oe } = await admin.from("organizations").insert({
    name: orgName, slug, credit_pool: Math.max(Number(b.credit_pool) || 0, 0), credit_limit_per_founder: Math.max(Number(b.credit_limit_per_founder) || 0, 0),
  }).select("id").single();
  if (oe) throw oe;
  const { data: cohort, error: ce } = await admin.from("cohorts").insert({
    organization_id: org.id, name: cohortName, start_date: new Date(start).toISOString(), end_date: new Date(end).toISOString(),
  }).select("id").single();
  if (ce) throw ce;
  await admin.from("cohort_members").insert({ cohort_id: cohort.id, user_id: who.id, role: "admin", credits_consumed: 0 });
  return { ok: true, cohort_id: cohort.id, role: "admin" };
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
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const who: Who = { id: user.id, email: user.email ?? "", isAdmin: await isAdminSession(admin, user.id, authHeader) };
  const b = await req.json().catch(() => ({}));
  const actions: Record<string, (a: SupabaseClient, w: Who, b: Row) => Promise<unknown>> = {
    my_cohort: (a, w) => myCohort(a, w), dashboard, invite, accept, session, create,
  };
  const fn = actions[String(b?.action)];
  if (!fn) return json({ error: "Unknown action" }, 400);
  try {
    return json(await fn(admin, who, b));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("[accelerator]", e);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
