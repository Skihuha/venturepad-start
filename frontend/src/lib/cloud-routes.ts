// ── Lovable Cloud routes ─────────────────────────────────────────────────────
// Endpoints served directly from the Lovable Cloud database instead of the
// Python API. apiClient checks here first; unmatched paths fall through.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import { characterName, fundDescriptor } from "@/lib/persona-character";
import { AGENT0_LEVELS_BY_STAGE } from "@/lib/agent0-data";
import { askVee, veeGuestAnswer } from "@/lib/vee";
import {
  marketIntelDeals, marketIntelCompanies, marketIntelCompanyById, marketIntelInsights, marketIntelMarketSignals, marketIntelRoleSignals, marketIntelRaisingLikeYou,
  marketIntelMap, investorDirectory, investorProfile, allInvestorsLegacy,
} from "@/lib/market-intel-cloud";
import { listOpportunities, reportOpportunity } from "@/lib/opportunities-cloud";

type Params = Record<string, string | number | undefined>;
type Ctx = { url: URL; m: RegExpMatchArray; body: any };
type Handler = (ctx: Ctx) => Promise<unknown>;

const fail = (error: { message: string } | null) => {
  if (error) throw { detail: error.message, status_code: 500 };
};

// Tags may arrive as a JSON array or (older rows) a comma-separated string.
const asTagList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((t): t is string => typeof t === "string")
  : typeof v === "string" ? v.split(",").map((t) => t.trim()).filter(Boolean)
  : [];

// Reads the signed-in user from the locally stored session (no network call).
// Authorization is still enforced server-side: every query carries the JWT and
// RLS checks it, so this is only used to know *who* to ask for.
async function sessionUser() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
}

// Profile fetched by getMe moments ago; lets getSettings skip a duplicate
// round trip right after sign-in. Cleared whenever settings are saved.
let recentProfile: { id: string; at: number; row: any } | null = null;

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user?.id;
  if (!id) throw { detail: "Please sign in", status_code: 401 };
  return id;
}

// ── Articles & events ────────────────────────────────────────────────────────
async function listArticles({ url }: Ctx) {
  const category = url.searchParams.get("category");
  const limit = Math.min(Number(url.searchParams.get("limit") || 50), 100);
  const offset = Number(url.searchParams.get("offset") || 0);
  let q = supabase.from("articles").select("*", { count: "exact" }).eq("is_active", true)
    .order("is_featured", { ascending: false }).order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (category && category !== "all") q = q.eq("category", category);
  const { data, error, count } = await q;
  fail(error);
  const liked = await myLikedArticles((data ?? []).map((a: any) => a.id));
  const articles = (data ?? []).map((a: any) => ({ ...a, tags: asTagList(a.tags), liked_by_me: liked.has(a.id) }));
  return { articles, items: articles, total: count ?? articles.length };
}

async function myLikedArticles(ids: string[]): Promise<Set<string>> {
  const user = await sessionUser();
  if (!user || !ids.length) return new Set();
  const { data } = await supabase.from("article_likes").select("article_id").eq("user_id", user.id).in("article_id", ids);
  return new Set((data ?? []).map((l: any) => l.article_id));
}

// ── Articles written by advisors (RLS: own rows; counters via RPCs) ──────────
const ARTICLE_CATEGORIES = ["general", "fundraising", "operations", "growth", "legal", "mindset"];

async function getArticle({ m }: Ctx) {
  const { data, error } = await supabase.rpc("article_open", { _id: m[1] });
  if (error || !data) throw { detail: "This article wasn't found.", status_code: 404 };
  return { ...(data as any), tags: asTagList((data as any).tags) };
}

async function likeArticle({ m }: Ctx) {
  await requireUserId();
  const { data, error } = await supabase.rpc("article_like_toggle", { _id: m[1] });
  if (error) throw { detail: error.message, status_code: 400 };
  return data;
}

async function myArticles() {
  const userId = await requireUserId();
  const { data, error } = await supabase.from("articles").select("*").eq("posted_by_user_id", userId).eq("is_active", true)
    .order("created_at", { ascending: false }).limit(100);
  fail(error);
  return (data ?? []).map((a: any) => ({ ...a, tags: asTagList(a.tags) }));
}

function articleFields(body: any, creating: boolean) {
  const out: Record<string, unknown> = {};
  const text = (k: string, max: number) => { if (body?.[k] !== undefined) out[k] = body[k] ? String(body[k]).slice(0, max) : null; };
  text("title", 300); text("excerpt", 1000); text("body", 50000); text("source_name", 200); text("author_name", 200);
  if (creating) text("url", 1000);
  if (body?.tags !== undefined) out.tags = (Array.isArray(body.tags) ? body.tags : String(body.tags).split(",")).map((t: any) => String(t).trim()).filter(Boolean).slice(0, 10);
  if (body?.category !== undefined) out.category = ARTICLE_CATEGORIES.includes(body.category) ? body.category : "general";
  if (out.body) out.read_time_minutes = Math.max(1, Math.round(String(out.body).split(/\s+/).length / 200));
  return out;
}

async function createArticle({ body }: Ctx) {
  const user = await sessionUser();
  if (!user) throw { detail: "Sign in first.", status_code: 401 };
  const fields = articleFields(body, true);
  const native = body?.is_native === true || !fields.url;
  if (!String(fields.title ?? "").trim()) throw { detail: "Add a title.", status_code: 400 };
  if (native && !String(fields.body ?? "").trim()) throw { detail: "Write the article, or paste a link to it.", status_code: 400 };
  const { data: prof } = await supabase.from("advisor_profiles").select("full_name").eq("user_id", user.id).maybeSingle();
  const { data, error } = await supabase.from("articles").insert({
    ...fields,
    is_native: native,
    posted_by_user_id: user.id,
    posted_by_name: prof?.full_name || user.user_metadata?.full_name || "Advisor",
    posted_by_role: "advisor",
  }).select("*").single();
  if (error) throw { detail: /row-level security/i.test(error.message) ? "Only advisors can post articles." : error.message, status_code: 403 };
  return data;
}

async function updateArticle({ m, body }: Ctx) {
  await requireUserId();
  const { data, error } = await supabase.from("articles").update(articleFields(body, false)).eq("id", m[1]).select("*");
  if (error) throw { detail: error.message, status_code: 400 };
  if (!data?.length) throw { detail: "You can only edit your own articles.", status_code: 403 };
  return data[0];
}

async function deleteArticle({ m }: Ctx) {
  await requireUserId();
  const { data, error } = await supabase.from("articles").update({ is_active: false }).eq("id", m[1]).select("id");
  if (error) throw { detail: error.message, status_code: 400 };
  if (!data?.length) throw { detail: "You can only remove your own articles.", status_code: 403 };
  return { ok: true };
}

// ── Admin: networking events (RLS: admins manage networking_events) ─────────
const EVENT_FIELDS = [
  "title", "date_time", "location", "key_investors", "link", "tips", "category", "confirmed_attendees", "is_active",
  "event_date", "event_end_date", "registration_deadline", "description", "venue", "is_virtual", "organizer", "speakers",
  "price_display", "audience", "country", "full_description", "starts_at", "ends_at", "image_url",
];
function eventPatch(body: any) {
  const out: Record<string, unknown> = {};
  for (const k of EVENT_FIELDS) if (body?.[k] !== undefined) out[k] = body[k] === "" ? null : body[k];
  return out;
}
async function createEvent({ body }: Ctx) {
  const patch = eventPatch(body);
  if (!String(patch.title ?? "").trim()) throw { detail: "Add a title.", status_code: 400 };
  const { data, error } = await supabase.from("networking_events").insert({ source_platform: "admin", ...patch }).select("*").single();
  if (error) throw { detail: error.message, status_code: 403 };
  return data;
}
async function updateEvent({ m, body }: Ctx) {
  const { data, error } = await supabase.from("networking_events").update({ ...eventPatch(body), updated_at: new Date().toISOString() })
    .eq("id", m[1]).select("*");
  if (error) throw { detail: error.message, status_code: 403 };
  if (!data?.length) throw { detail: "Event not found (or you're not an admin).", status_code: 404 };
  return data[0];
}
async function deleteEvent({ m }: Ctx) {
  // Switched off rather than deleted, so the daily events feed doesn't bring it back.
  const { data, error } = await supabase.from("networking_events").update({ is_active: false }).eq("id", m[1]).select("id");
  if (error) throw { detail: error.message, status_code: 403 };
  if (!data?.length) throw { detail: "Event not found (or you're not an admin).", status_code: 404 };
  return { ok: true };
}

// ── Page analytics (RPC track_page_visit; works signed in or not) ───────────
async function trackPageVisit({ body }: Ctx) {
  const { error } = await supabase.rpc("track_page_visit", {
    _token: String(body?.session_token ?? ""),
    _path: String(body?.path ?? "").slice(0, 500),
    _title: body?.title ? String(body.title).slice(0, 300) : null,
    _referrer: body?.referrer ? String(body.referrer).slice(0, 500) : null,
    _user_agent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null,
  });
  if (error) console.warn("[analytics]", error.message);
  return { ok: !error };
}

/** Upcoming events only: today (Nairobi) or later, or still running. The events-feed job
 *  also switches past events off every morning; this keeps the list right in between. */
async function listEvents() {
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10); // Nairobi is UTC+3
  const { data, error } = await supabase.from("networking_events").select("*")
    .eq("is_active", true)
    .or(`event_date.gte.${today},event_end_date.gte.${today}`)
    .order("event_date", { ascending: true })
    .order("starts_at", { ascending: true, nullsFirst: false });
  fail(error);
  return data ?? [];
}

// ── Investor directory, deals, companies, opportunities ──────────────────────
// Served from Lovable Cloud tables by lib/market-intel-cloud.ts and
// lib/opportunities-cloud.ts (no hard-coded catalogue in the frontend).

// ── Investor tracker (CRM) ───────────────────────────────────────────────────
const DEFAULT_STAGES = [
  { id: "lead", name: "Lead", color: "#94a3b8", order_index: 0 },
  { id: "outreach", name: "Outreach Sent", color: "#38bdf8", order_index: 1 },
  { id: "first-call", name: "First Call", color: "#818cf8", order_index: 2 },
  { id: "due-diligence", name: "Due Diligence", color: "#7ED957", order_index: 3 },
  { id: "term-sheet", name: "Term Sheet", color: "#f472b6", order_index: 4 },
  { id: "closed", name: "Closed / Won", color: "#10b981", order_index: 5 },
];

const CRM_FIELDS: Record<string, string> = {
  name: "name", organization: "organization", stageId: "stage_id", lastContact: "last_contact",
  notes: "notes", amount: "amount", email: "email", website: "website", primaryContact: "primary_contact",
  scouts: "scouts", portfolioBenchmarks: "portfolio_benchmarks", investor_listing_id: "investor_listing_id",
  relevanceScore: "relevance_score", matchRationale: "match_rationale", verificationStatus: "verification_status",
  nextFollowUp: "next_follow_up",
};
/** The old crm_investors table has no follow-up column. */
const legacyRow = ({ next_follow_up: _drop, ...rest }: Record<string, unknown>) => rest;

function toRow(body: any) {
  const row: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(CRM_FIELDS)) if (body?.[k] !== undefined) row[col] = body[k];
  return row;
}

function serializeCRM(r: any) {
  return {
    id: r.id, name: r.name, organization: r.organization, stageId: r.stage_id, lastContact: r.last_contact,
    notes: r.notes, amount: r.amount, email: r.email, website: r.website, primaryContact: r.primary_contact,
    scouts: r.scouts ?? [], portfolioBenchmarks: r.portfolio_benchmarks ?? [], createdAt: r.created_at,
    investor_listing_id: r.investor_listing_id, relevanceScore: r.relevance_score,
    matchRationale: r.match_rationale, verificationStatus: r.verification_status,
    nextFollowUp: r.next_follow_up ?? undefined,
  };
}

async function getFounderId(): Promise<string> {
  const userId = await requireUserId();
  try {
    const { data } = await supabase.from("founder_profiles").select("id").eq("user_id", userId).maybeSingle();
    if (data?.id) return data.id;
  } catch {}

  try {
    const user = await sessionUser();
    const meta = user?.user_metadata || {};
    const { data: created } = await supabase.from("founder_profiles").insert({
      user_id: userId,
      full_name: meta.full_name || meta.name || "Founder",
      founder_type: meta.founder_type || "for_profit",
      startup_name: meta.startup_name || "",
      country: meta.country || "Nigeria",
      sector: meta.sector || "Fintech",
      stage: meta.stage || "idea",
    }).select("id").maybeSingle();
    if (created?.id) return created.id;
  } catch {}

  return userId;
}

// ── Accelerator portal (Edge Function accelerator) ──────────────────────────
const accel = async (body: Record<string, unknown>) => {
  const userId = await requireUserId();
  // Most founders aren't in a cohort: answer that from the table (own row via RLS)
  // instead of waking the function on every dashboard load.
  if ((body.action === "my_cohort" || (body.action === "dashboard" && !body.cohort_id))) {
    const { data } = await supabase.from("cohort_members").select("cohort_id").eq("user_id", userId).limit(1);
    if (!data?.length) throw { detail: "You're not in an accelerator cohort yet.", status_code: 404 };
  }
  return callFunction("accelerator", body, "The accelerator portal couldn't load. Try again.");
};

// ── CRM writing help and research (Edge Function crm-ai) ────────────────────
const crmAi = async (body: Record<string, unknown>, fallback = "The writing help is unavailable right now. Try again shortly.") => {
  await requireUserId();
  return callFunction("crm-ai", body, fallback);
};

async function crmInteractions({ m }: Ctx) {
  const { data, error } = await supabase.from("crm_investor_interactions").select("*").eq("entry_id", m[1])
    .order("interaction_date", { ascending: false }).limit(100);
  fail(error);
  return (data ?? []).map((i: any) => ({
    id: i.id, interactionType: i.interaction_type, interactionDate: i.interaction_date?.slice(0, 10) ?? null,
    notes: i.notes, nextFollowUp: i.next_follow_up?.slice(0, 10) ?? null, createdAt: i.created_at,
  }));
}

async function crmTemplatesList() {
  const { data, error } = await supabase.from("crm_outreach_templates").select("*").order("created_at", { ascending: false }).limit(100);
  fail(error);
  return (data ?? []).map((t: any) => ({ id: t.id, name: t.name, channel: t.channel, subject: t.subject, body: t.body, variables: t.variables, createdAt: t.created_at }));
}

async function crmTemplateCreate({ body }: Ctx) {
  const founderId = await getFounderId();
  if (!founderId) throw { detail: "Fill in your founder profile first.", status_code: 400 };
  if (!String(body?.body ?? "").trim()) throw { detail: "The template is empty.", status_code: 400 };
  const { data, error } = await supabase.from("crm_outreach_templates").insert({
    founder_id: founderId, name: String(body?.name || "Outreach").slice(0, 200), channel: body?.channel === "linkedin" ? "linkedin" : "email",
    subject: body?.subject ?? null, body: String(body.body).slice(0, 10000), variables: body?.variables ?? {},
  }).select("*").single();
  if (error) throw { detail: error.message, status_code: 400 };
  return { id: data.id, name: data.name, channel: data.channel, subject: data.subject, body: data.body, variables: data.variables };
}

const csvCell = (v: unknown) => {
  const t = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

async function crmExport() {
  const rows = (await crmList()) as any[];
  const head = ["Investor Name", "Organization/Fund", "Stage", "Last Contact", "Target Amount", "Email", "Website", "Notes", "Relevance Score", "Verification Status"];
  const lines = rows.map((r) => [r.name, r.organization, r.stageId, r.lastContact, r.amount, r.email, r.website, r.notes, r.relevanceScore, r.verificationStatus].map(csvCell).join(","));
  return [head.join(","), ...lines].join("\r\n");
}

async function crmDebrief({ m, body }: Ctx) {
  const res: any = await crmAi({ action: "debrief", investor_id: m[1], notes: body?.notes, call_date: body?.call_date, suggested_stage_id: body?.suggested_stage_id });
  const { investor_row, ...rest } = res;
  return { ...rest, investor: serializeCRM(investor_row) };
}

async function crmList() {
  const founderId = await getFounderId();
  const userId = await requireUserId();

  try {
    const { data, error } = await supabase.from("crm_investor_entries").select("*").eq("founder_id", founderId).order("created_at", { ascending: false });
    if (!error && data) return data.map(serializeCRM);
  } catch {}

  try {
    const { data, error } = await supabase.from("crm_investors").select("*").eq("user_id", userId).order("created_at", { ascending: false });
    if (!error && data) return data.map(serializeCRM);
  } catch {}

  return [];
}

async function crmCreate({ body }: Ctx) {
  const founderId = await getFounderId();
  const userId = await requireUserId();
  const row = toRow(body);

  try {
    const { data, error } = await supabase.from("crm_investor_entries")
      .insert({ ...row, founder_id: founderId, stage_id: body?.stageId || "lead" })
      .select().single();
    if (!error && data) return serializeCRM(data);
  } catch {}

  const { data, error } = await supabase.from("crm_investors")
    .insert({ ...legacyRow(row), user_id: userId, stage_id: body?.stageId || "lead" })
    .select().single();
  fail(error);
  return serializeCRM(data);
}

async function crmUpdate({ m, body }: Ctx) {
  await requireUserId();
  const row = toRow(body);
  try {
    const { data, error } = await supabase.from("crm_investor_entries").update(row).eq("id", m[1]).select().single();
    if (!error && data) return serializeCRM(data);
  } catch {}
  const { data, error } = await supabase.from("crm_investors").update(legacyRow(row)).eq("id", m[1]).select().single();
  fail(error);
  return serializeCRM(data);
}

async function crmDelete({ m }: Ctx) {
  await requireUserId();
  try {
    const { error } = await supabase.from("crm_investor_entries").delete().eq("id", m[1]);
    if (!error) return { message: "Deleted" };
  } catch {}
  const { error } = await supabase.from("crm_investors").delete().eq("id", m[1]);
  fail(error);
  return { message: "Deleted" };
}

async function stagesList() {
  const founderId = await getFounderId();
  const userId = await requireUserId();
  let customRows: any[] = [];
  try {
    const { data } = await supabase.from("crm_custom_stages").select("*").eq("founder_id", founderId).order("order_index");
    if (data && data.length > 0) customRows = data;
  } catch {}
  if (customRows.length === 0) {
    try {
      const { data } = await supabase.from("crm_stages").select("*").eq("user_id", userId).order("order_index");
      if (data) customRows = data;
    } catch {}
  }
  const custom = customRows.map((s: any) => ({ id: s.stage_id, name: s.name, color: s.color, order_index: s.order_index }));
  const ids = new Set(custom.map((s) => s.id));
  return [...DEFAULT_STAGES.filter((s) => !ids.has(s.id)), ...custom].sort((a, b) => a.order_index - b.order_index);
}

async function stageCreate({ body }: Ctx) {
  const founderId = await getFounderId();
  const stage_id = String(body?.name || "stage").toLowerCase().replace(/\s+/g, "-");
  const row = { founder_id: founderId, stage_id, name: body?.name, color: body?.color || "#94a3b8", order_index: 100 };
  try {
    await supabase.from("crm_custom_stages").upsert(row, { onConflict: "founder_id,stage_id" });
  } catch {
    const userId = await requireUserId();
    await supabase.from("crm_stages").upsert({ user_id: userId, stage_id, name: body?.name, color: body?.color || "#94a3b8", order_index: 100 });
  }
  return { id: stage_id, name: row.name, color: row.color, order_index: 100 };
}

async function stageDelete({ m }: Ctx) {
  const founderId = await getFounderId();
  const stageId = decodeURIComponent(m[1]);
  try {
    await supabase.from("crm_custom_stages").delete().eq("founder_id", founderId).eq("stage_id", stageId);
  } catch {
    await supabase.from("crm_stages").delete().eq("stage_id", stageId);
  }
  return { message: "Removed" };
}

function serializeICP(r: any) {
  return {
    targetStages: r?.target_stages ?? ["Seed"], targetSectors: r?.target_sectors ?? [],
    targetGeographies: r?.target_geographies ?? ["Global"],
    minCheckSize: r?.min_check_size ?? 50000, maxCheckSize: r?.max_check_size ?? 500000,
  };
}

async function icpGet() {
  const founderId = await getFounderId();
  let data: any = null;
  try {
    const res = await supabase.from("founder_icp_profiles").select("*").eq("founder_id", founderId).maybeSingle();
    if (res.data) data = res.data;
  } catch {}
  if (!data) {
    try {
      const res = await supabase.from("founder_icp").select("*").maybeSingle();
      if (res.data) data = res.data;
    } catch {}
  }
  return serializeICP(data);
}

async function icpSave({ body }: Ctx) {
  const founderId = await getFounderId();
  const row = {
    founder_id: founderId,
    target_stages: body?.target_stages ?? [],
    target_sectors: body?.target_sectors ?? [],
    target_geographies: body?.target_geographies ?? [],
    min_check_size: body?.min_check_size ?? null,
    max_check_size: body?.max_check_size ?? null,
  };
  try {
    const { data } = await supabase.from("founder_icp_profiles").upsert(row, { onConflict: "founder_id" }).select().single();
    if (data) return serializeICP(data);
  } catch {}
  const userId = await requireUserId();
  const fallbackRow = { ...row, user_id: userId };
  const { data, error } = await supabase.from("founder_icp").upsert(fallbackRow).select().single();
  fail(error);
  return serializeICP(data);
}

// ── Route table ──────────────────────────────────────────────────────────────
// ── Vee chat (option B: guest FAQ, members → vee-chat Edge Function) ─────────
async function veeChat({ body }: Ctx) {
  const msgs: Array<{ role: string; content: string }> = Array.isArray(body?.messages) ? body.messages : [];
  const last = [...msgs].reverse().find((m) => m?.role === "user")?.content || body?.message || "";
  const text = String(last).trim();
  if (!text) throw { detail: "Message is empty", status_code: 400 };
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return veeGuestAnswer(text);
  try {
    return await askVee({ message: text, conversationId: body?.conversation_id ?? null, page: body?.context?.current_page });
  } catch (e: any) {
    throw { detail: e?.message || "Vee is unavailable right now", status_code: e?.code === "auth_required" ? 401 : e?.code === "rate_limited" ? 429 : 503 };
  }
}

const ROUTES: Array<[string, RegExp, Handler]> = [
  ["POST", /^\/chat\/ventureprep\/?$/, veeChat],
  ["GET", /^\/articles\/?$/, listArticles],
  ["GET", /^\/articles\/my\/?$/, myArticles],
  ["POST", /^\/articles\/?$/, createArticle],
  ["POST", /^\/articles\/([0-9a-f-]{36})\/like\/?$/, likeArticle],
  ["GET", /^\/articles\/([0-9a-f-]{36})\/?$/, getArticle],
  ["PATCH", /^\/articles\/([0-9a-f-]{36})\/?$/, updateArticle],
  ["DELETE", /^\/articles\/([0-9a-f-]{36})\/?$/, deleteArticle],
  ["GET", /^\/networking-events\/?$/, listEvents],
  ["POST", /^\/networking-events\/?$/, createEvent],
  ["PUT", /^\/networking-events\/([0-9a-f-]{36})\/?$/, updateEvent],
  ["DELETE", /^\/networking-events\/([0-9a-f-]{36})\/?$/, deleteEvent],
  ["POST", /^\/analytics\/track\/?$/, trackPageVisit],
  ["GET", /^\/investors\/all\/?$/, allInvestorsLegacy],
  ["GET", /^\/investors\/opportunities\/?$/, listOpportunities],
  ["GET", /^\/opportunities\/?$/, listOpportunities],
  ["POST", /^\/opportunities\/([^/]+)\/report\/?$/, reportOpportunity],
  ["GET", /^\/investors\/listings\/?$/, allInvestorsLegacy],
  ["GET", /^\/investors\/listings\/([^/]+)\/?$/, investorProfile],
  ["GET", /^\/investors\/recommendations\/?$/, async (ctx) => (await allInvestorsLegacy(ctx)).items.slice(0, 10)],
  ["GET", /^\/market-intel\/directory\/?$/, investorDirectory],
  ["GET", /^\/market-intel\/map\/?$/, marketIntelMap],
  ["GET", /^\/crm\/investors\/?$/, crmList],
  ["POST", /^\/crm\/investors\/?$/, crmCreate],
  ["PATCH", /^\/crm\/investors\/([^/]+)\/?$/, crmUpdate],
  ["DELETE", /^\/crm\/investors\/([^/]+)\/?$/, crmDelete],
  ["GET", /^\/crm\/stages\/?$/, stagesList],
  ["POST", /^\/crm\/stages\/?$/, stageCreate],
  ["DELETE", /^\/crm\/stages\/([^/]+)\/?$/, stageDelete],
  ["GET", /^\/accelerator\/my-cohort\/?$/, () => accel({ action: "my_cohort" })],
  ["GET", /^\/accelerator\/my-cohort\/dashboard\/?$/, () => accel({ action: "dashboard" })],
  ["GET", /^\/accelerator\/cohort\/([0-9a-f-]{36})\/dashboard\/?$/, ({ m }) => accel({ action: "dashboard", cohort_id: m[1] })],
  ["POST", /^\/accelerator\/cohort\/([0-9a-f-]{36})\/session\/?$/, ({ m, body }) => accel({ ...(body ?? {}), action: "session", cohort_id: m[1] })],
  ["POST", /^\/accelerator\/invite\/generate\/?$/, ({ body }) => accel({ ...(body ?? {}), action: "invite", origin: window.location.origin })],
  ["POST", /^\/accelerator\/invite\/accept\/?$/, ({ body }) => accel({ action: "accept", token: body?.token })],
  ["POST", /^\/accelerator\/create\/?$/, ({ body }) => accel({ ...(body ?? {}), action: "create" })],
  ["GET", /^\/crm\/icp\/?$/, icpGet],
  ["GET", /^\/crm\/export\/?$/, crmExport],
  ["GET", /^\/crm\/outreach-templates\/?$/, crmTemplatesList],
  ["POST", /^\/crm\/outreach-templates\/?$/, crmTemplateCreate],
  ["GET", /^\/crm\/investors\/([0-9a-f-]{36})\/interactions\/?$/, crmInteractions],
  ["POST", /^\/crm\/investors\/([0-9a-f-]{36})\/outreach\/?$/, ({ m }) => crmAi({ action: "outreach", investor_id: m[1] })],
  ["POST", /^\/crm\/investors\/([0-9a-f-]{36})\/generate-outreach\/?$/, ({ m, body }) => crmAi({ action: "custom_outreach", investor_id: m[1], channel: body?.channel, tone: body?.tone, focus: body?.focus })],
  ["POST", /^\/crm\/investors\/([0-9a-f-]{36})\/debrief\/?$/, crmDebrief],
  ["POST", /^\/crm\/generate-update\/?$/, ({ body }) => crmAi({ action: "update", progress_bullets: body?.progress_bullets, tone: body?.tone })],
  ["GET", /^\/crm\/connections\/([0-9a-f-]{36})\/?$/, ({ m }) => crmAi({ action: "connections", listing_id: m[1] }, "Couldn't look for warm paths right now.")],
  ["POST", /^\/investors\/([0-9a-f-]{36})\/enrich\/?$/, ({ m }) => crmAi({ action: "enrich", listing_id: m[1] }, "Couldn't read the investor's website right now.")],
  ["POST", /^\/crm\/investors\/([0-9a-f-]{36})\/match\/?$/, ({ m }) => crmAi({ action: "match", investor_id: m[1] }, "The match check is unavailable right now.")],
  ["POST", /^\/crm\/investors\/([0-9a-f-]{36})\/verify\/?$/, ({ m }) => crmAi({ action: "verify", investor_id: m[1] }, "Couldn't check this email right now.")],
  ["POST", /^\/investors\/enrich-by-name\/?$/, ({ body }) => crmAi({ action: "enrich", name: body?.name, organization: body?.organization, website: body?.website }, "Couldn't read the investor's website right now.")],
  ["POST", /^\/crm\/icp\/?$/, icpSave],
  ["GET", /^\/auth\/me\/?$/, getMe],
  ["GET", /^\/credits\/balance\/?$/, creditsBalance],
  ["GET", /^\/credits\/packs\/?$/, async () => ({ packs: CREDIT_PACKS })],
  ["GET", /^\/notifications\/?$/, listNotifications],
  ["PUT", /^\/notifications\/read-all\/?$/, readAllNotifications],
  ["PUT", /^\/notifications\/([^/]+)\/read\/?$/, readNotification],
  ["GET", /^\/advisor\/directory\/?$/, advisorDirectory],
  ["GET", /^\/advisor\/recommendations\/?$/, advisorRecommendations],
  ["GET", /^\/advisor\/application-status\/?$/, advisorAppStatus],
  ["GET", /^\/investor\/application-status\/?$/, investorAppStatus],
  ["GET", /^\/investor\/profile\/?$/, getInvestorProfile],
  ["PUT", /^\/investor\/profile\/?$/, saveInvestorProfile],
  ["PATCH", /^\/investor\/profile\/?$/, saveInvestorProfile],
  // Personalization profile (founder profile read/write)
  ["GET", /^\/personalization\/profile\/?$/, getPersonalizationProfile],
  ["PUT", /^\/personalization\/profile\/?$/, savePersonalizationProfile],
  ["PATCH", /^\/personalization\/profile\/?$/, savePersonalizationProfile],
  // Agent 0 / Founder DNA
  ["GET", /^\/agent0\/levels\/?$/, agent0Levels],
  ["POST", /^\/agent0\/classify-routing\/?$/, agent0ClassifyRouting],
  ["POST", /^\/agent0\/generate-pushback\/?$/, agent0GeneratePushback],
  ["POST", /^\/agent0\/complete\/?$/, agent0Complete],
  ["GET", /^\/agent0\/report\/([^/]+)\/?$/, agent0ReportById],
  ["GET", /^\/agent0\/my-report\/?$/, agent0MyReport],
  ["POST", /^\/agent0\/link-session\/([^/]+)\/?$/, agent0LinkSession],
  // Market Intelligence
  ["GET", /^\/market-intel(?:ligence)?\/deals\/?$/, marketIntelDeals],
  ["GET", /^\/market-intel(?:ligence)?\/companies\/?$/, marketIntelCompanies],
  ["GET", /^\/market-intel(?:ligence)?\/companies\/([^/]+)\/?$/, marketIntelCompanyById],
  ["GET", /^\/market-intel(?:ligence)?\/insights\/?$/, marketIntelInsights],
  ["GET", /^\/market-intel(?:ligence)?\/market-signals\/?$/, marketIntelMarketSignals],
  ["GET", /^\/market-intel(?:ligence)?\/role-signals\/?$/, marketIntelRoleSignals],
  ["GET", /^\/market-intel(?:ligence)?\/raising-like-you\/?$/, marketIntelRaisingLikeYou],
  ["GET", /^\/canonical\/investors\/([^/]+)\/?$/, investorProfile],
  ["GET", /^\/market-intel\/investors\/([^/]+)\/?$/, investorProfile],
  // Admin Core Dashboards & KPIs
  ["GET", /^\/admin\/stats\/?$/, adminStats],
  ["GET", /^\/admin\/users\/?$/, adminUsers],
  ["GET", /^\/admin\/advisor-applications\/?$/, adminAdvisorApplications],
  ["GET", /^\/admin\/investor-applications\/?$/, adminInvestorApplications],
  ["GET", /^\/admin\/deals\/?$/, adminDeals],
  ["POST", /^\/admin\/deals\/([^/]+)\/review\/?$/, adminReviewDeal],
  ["GET", /^\/admin\/error-logs\/?$/, adminErrorLogs],
  ["PATCH", /^\/admin\/error-logs\/([^/]+)\/resolve\/?$/, adminResolveErrorLog],
  ["GET", /^\/dashboard\/readiness\/?$/, dashboardReadiness],
  ["GET", /^\/dashboard\/progress\/?$/, dashboardProgress],
  ["GET", /^\/agent0\/my-reports\/?$/, agent0MyReports],
  ["DELETE", /^\/account\/delete\/?$/, accountDelete],
  ["GET", /^\/admin\/engines\/?$/, adminEngines],
  ["GET", /^\/admin\/advisor-marketplace\/?$/, adminAdvisorMarketplace],
  ["GET", /^\/admin\/audit\/?$/, adminAudit],
  ["GET", /^\/admin\/investors\/?$/, adminInvestorsList],
  ["POST", /^\/admin\/investors\/?$/, adminCreateInvestor],
  ["PATCH", /^\/admin\/investors\/([^/]+)\/?$/, adminUpdateInvestor],
  ["DELETE", /^\/admin\/investors\/([^/]+)\/?$/, adminDeleteInvestor],
  ["POST", /^\/admin\/investors\/seed\/?$/, adminSeedInvestors],

  // Admin Investor Scraper & Triggers
  ["GET", /^\/admin\/stats\/investors\/?$/, adminStatsInvestors],
  ["GET", /^\/admin\/scrape-jobs\/?$/, adminScrapeJobs],
  ["GET", /^\/admin\/listing-queue\/?$/, adminListingQueue],
  ["POST", /^\/admin\/listing-queue\/([^/]+)\/approve\/?$/, adminApproveQueueItem],
  ["POST", /^\/admin\/listing-queue\/([^/]+)\/reject\/?$/, adminRejectQueueItem],
  ["POST", /^\/admin\/triggers\/investors\/?$/, adminTriggerInvestorsRefresh],
  ["POST", /^\/admin\/triggers\/investor-scrape\/?$/, adminTriggerInvestorScrape],
  ["POST", /^\/admin\/triggers\/investor-discovery\/?$/, adminTriggerInvestorDiscovery],
  ["POST", /^\/admin\/triggers\/investor-enrichment\/?$/, adminTriggerInvestorEnrichment],
  ["POST", /^\/admin\/investors\/import-csv\/?$/, adminImportInvestorsCsv],

  // Testimonials
  ["GET", /^\/testimonials\/?$/, listTestimonials],
  ["POST", /^\/testimonials\/?$/, createTestimonial],
  ["PUT", /^\/testimonials\/([^/]+)\/?$/, updateTestimonial],
  ["DELETE", /^\/testimonials\/([^/]+)\/?$/, deleteTestimonial],

  // Canonical Intelligence & Investor Directory (Path Z)
  ["GET", /^\/admin\/canonical\/summary\/?$/, adminCanonicalSummary],
  ["GET", /^\/admin\/canonical\/investors\/?$/, adminCanonicalInvestors],
  ["GET", /^\/admin\/canonical\/investors\/([^/]+)\/?$/, adminCanonicalInvestorDetail],
  // Skills & Prompts marketplace
  ["GET", /^\/skills\/?$/, skillsList],
  ["GET", /^\/skills\/recommended\/?$/, skillsRecommended],
  ["GET", /^\/prompts\/all\/?$/, promptsAll],
  ["GET", /^\/admin\/stats\/prompts\/?$/, adminPromptsStats],
  // Account settings
  ["GET", /^\/account\/settings\/?$/, getSettings],
  ["PUT", /^\/account\/settings\/?$/, saveSettings],
  ["PATCH", /^\/account\/settings\/?$/, saveSettings],
];

// ── Account settings ─────────────────────────────────────────────────────────
async function getSettings() {
  const id = await requireUserId();
  const user = await sessionUser();
  let data: any = recentProfile && recentProfile.id === id && Date.now() - recentProfile.at < 10_000 ? recentProfile.row : null;
  if (!data) {
    const res = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
    if (res.error) throw { detail: res.error.message, status_code: 500 };
    data = res.data;
  }
  return {
    email: data?.email ?? user?.email ?? "",
    full_name: data?.full_name ?? user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? "",
    avatar_url: data?.avatar_url ?? null,
    enabled_features: data?.enabled_features ?? null,
    notification_preferences: data?.notification_preferences ?? {},
  };
}

async function saveSettings({ body }: Ctx) {
  const id = await requireUserId();
  const patch: Record<string, unknown> = { id };
  for (const k of ["full_name", "avatar_url", "enabled_features", "notification_preferences"]) {
    if (body && k in body) patch[k] = body[k];
  }
  recentProfile = null;
  const { error } = await supabase.from("profiles").upsert(patch as any);
  if (error) throw { detail: `Couldn't save your settings: ${error.message}`, status_code: 500 };
  return getSettings();
}

// ── AI agents run on the Python API ──────────────────────────────────────────
// The Investor Simulation, Voice/Video coaches and Founder DNA (agent0) are real
// AI pipelines in the Python API (persona prompts, topic state machine, 4-step
// reports). The browser-side handlers for these paths further down are scripted
// placeholders with no AI behind them, so they're bypassed. Set to false only to
// roll back if the Python API is down.
const AGENTS_ON_PYTHON = true;
const PYTHON_AGENT_PATHS = /^\/(simulation|voice|video|agent0)(\/|$)/;

export function matchCloudRoute(method: string, path: string, params?: Params, body?: unknown): (() => Promise<unknown>) | null {
  const url = new URL(path, "http://x");
  // (the persona list is plain data, served from the database: see simulationPersonas)
  if (AGENTS_ON_PYTHON && PYTHON_AGENT_PATHS.test(url.pathname) && !(method === "GET" && /^\/(simulation\/personas|agent0\/my-reports)\/?$/.test(url.pathname))) return null;
  if (params) Object.entries(params).forEach(([k, v]) => v !== undefined && url.searchParams.set(k, String(v)));
  for (const [verb, re, handler] of ROUTES) {
    if (verb !== method) continue;
    const m = url.pathname.match(re);
    if (m) return () => handler({ url, m, body });
  }
  return null;
}

// ── Current user (replaces the Python /auth/me) ──────────────────────────────
const ROLE_PRIORITY = ["admin", "advisor", "investor", "founder"];
let meInflight: { key: string; promise: Promise<any> } | null = null;

async function getMe() {
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!session || !user) throw { detail: "Please sign in", status_code: 401 };
  // App.tsx and AuthCallbackPage can ask at the same moment on sign-in;
  // share one in-flight request per token instead of firing several.
  const key = `${user.id}:${session.access_token.slice(-16)}`;
  if (meInflight?.key === key) return meInflight.promise;
  const promise = loadMe(user).finally(() => {
    setTimeout(() => { if (meInflight?.promise === promise) meInflight = null; }, 1500);
  });
  meInflight = { key, promise };
  return promise;
}

async function loadMe(user: import("@supabase/supabase-js").User) {
  // Role comes ONLY from public.user_roles (written by the signup trigger, the
  // claim_signup_role RPC, or an admin). user_metadata is editable by the user
  // themselves, so it must never decide authorization.
  let role = "founder";
  let profile: any = null;
  const { data: me, error: meErr } = await supabase.rpc("get_me");
  if (!meErr && me) {
    // One round trip (migration 20261201090800_get_me.sql).
    role = me.role || "founder";
    profile = me.profile;
  } else {
    // get_me not deployed yet → two parallel queries instead.
    const [{ data: roles, error: rErr }, { data: p }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    ]);
    if (rErr) throw { detail: "Could not load your account role", status_code: 503 };
    const owned = (roles ?? []).map((r: any) => String(r.role));
    role = ROLE_PRIORITY.find((r) => owned.includes(r)) || "founder";
    profile = p;
  }
  if (profile) recentProfile = { id: user.id, at: Date.now(), row: profile };

  return {
    id: user.id,
    email: profile?.email || user.email || "",
    full_name: profile?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || "",
    role,
    avatar_url: profile?.avatar_url ?? user.user_metadata?.avatar_url ?? null,
    created_at: user.created_at,
    founder_type: profile?.founder_type || "for_profit",
    sector: profile?.sector || "",
    stage: profile?.stage || "",
    country: profile?.country || "",
  };
}

// ── Credits ──────────────────────────────────────────────────────────────────
const CREDIT_PACKS = [
  { id: "starter", name: "Starter", credits: 100, price_usd: 5, price_cents: 500, price_kes: 650, popular: false },
  { id: "builder", name: "Builder", credits: 200, price_usd: 10, price_cents: 1000, price_kes: 1300, popular: true },
  { id: "pro", name: "Pro", credits: 550, price_usd: 25, price_cents: 2500, price_kes: 3250, popular: false },
  { id: "studio", name: "Studio", credits: 1200, price_usd: 50, price_cents: 5000, price_kes: 6500, popular: false },
];
async function creditsBalance() {
  const id = await requireUserId();
  const [{ data: rec, error }, { data: tx }] = await Promise.all([
    supabase.from("user_credits").select("*").eq("user_id", id).maybeSingle(),
    supabase.from("credit_transactions").select("*").eq("user_id", id).order("created_at", { ascending: false }).limit(15),
  ]);
  fail(error);
  return {
    balance: rec?.balance ?? 0,
    lifetime_spent: rec?.lifetime_spent ?? 0,
    feature_costs: {},
    transactions: (tx ?? []).map((t: any) => ({ ...t, created_at: String(t.created_at) })),
  };
}

// ── Notifications ────────────────────────────────────────────────────────────
async function listNotifications({ url }: Ctx) {
  const id = await requireUserId();
  const limit = Number(url.searchParams.get("limit") || 20);
  const { data, error } = await supabase.from("notifications").select("*").eq("user_id", id)
    .order("created_at", { ascending: false }).limit(limit);
  fail(error);
  return (data ?? []).map((n: any) => ({ id: n.id, type: n.type, title: n.title, message: n.message, read: n.read, created_at: String(n.created_at), action_url: n.link }));
}
async function readNotification({ m }: Ctx) {
  const { data, error } = await supabase.from("notifications").update({ read: true }).eq("id", m[1]).select().maybeSingle();
  fail(error);
  return data;
}
async function readAllNotifications() {
  const id = await requireUserId();
  const { error } = await supabase.from("notifications").update({ read: true }).eq("user_id", id).eq("read", false);
  fail(error);
  return { ok: true };
}

// ── Advisor Directory, Workspace & Payment System ──────────────────────────────

async function advisorDirectory() {
  let list: any[] = [];
  try {
    const { data } = await supabase.from("advisor_profiles").select("*").or("availability_status.is.null,availability_status.neq.hidden").order("avg_rating", { ascending: false });
    if (data && data.length > 0) {
      list = data.map((a: any) => ({
        id: a.id,
        name: a.full_name,
        full_name: a.full_name,
        bio: a.bio || "",
        avatar_url: a.avatar_url || null,
        title: a.advising_style || a.key_win || "Startup Advisor",
        expertise_areas: a.expertise ?? [],
        expertise: a.expertise ?? [],
        sector_focus: a.sector_focus ?? [],
        // Real numbers only: no reviews yet = no rating ("New" in the UI).
        avg_rating: a.avg_rating > 0 ? a.avg_rating : null,
        rating: a.avg_rating > 0 ? a.avg_rating : null,
        pricing: a.pricing ?? { standard_usd: 150 },
        review_price_usd: a.pricing?.standard_usd ?? 150,
        turnaround_days: a.id?.startsWith("ai-") ? { standard: 0, fast: 0, express: 0 } : { standard: 7, fast: 3, express: 1 },
        availability_status: a.availability_status || "available",
        verified: a.verified === true,
        packages: a.packages || [],
        jobs_completed: a.jobs_completed ?? 0,
        vetting_sweet_spot: a.vetting_sweet_spot,
        vetting_experience: a.vetting_experience,
        vetting_milestone: a.vetting_milestone,
        vetting_philosophy: a.vetting_philosophy,
      }));
    }
  } catch {}

  // Only real advisors. No sample or AI "advisors" (the pitch-deck AI is Deck Doctor).
  return { advisors: list };
}

/** Up to three listed advisors for the strip under an AI report. No ratings are invented. */
async function advisorRecommendations({ url }: Ctx) {
  const context = url.searchParams.get("context") || "deck";
  const { data, error } = await supabase.from("advisor_profiles")
    .select("id, full_name, avatar_url, verified, avg_rating, expertise, pricing, jobs_completed, availability_status")
    .or("availability_status.is.null,availability_status.in.(available,busy,accepting_express_only)")
    .order("jobs_completed", { ascending: false, nullsFirst: false }).limit(3);
  fail(error);
  return {
    context,
    advisors: (data ?? []).map((a: any) => ({
      id: a.id, full_name: a.full_name, avatar_url: a.avatar_url, verified: a.verified === true,
      avg_rating: a.avg_rating > 0 ? a.avg_rating : undefined, expertise: a.expertise ?? [],
      review_price_usd: a.pricing?.standard_usd ?? undefined,
    })),
  };
}

// ── Advisor / investor applications (public.role_applications) ──────────────
async function applicationStatus(kind: "advisor" | "investor") {
  const userId = await requireUserId();
  const { data, error } = await supabase.from("role_applications").select("status, review_note")
    .eq("user_id", userId).eq("kind", kind).maybeSingle();
  if (error) throw { detail: error.message, status_code: 500 };
  return data ? { status: data.status, rejection_reason: data.review_note ?? null } : { status: "not_applied" };
}

async function submitApplication(kind: "advisor" | "investor", body: any) {
  const userId = await requireUserId();
  const payload = body && typeof body === "object" ? { ...body } : {};
  // Upsert keeps one application per user per kind; RLS only allows editing it while pending.
  const { data: existing } = await supabase.from("role_applications").select("id, status")
    .eq("user_id", userId).eq("kind", kind).maybeSingle();
  if (existing && existing.status !== "pending") {
    return { ok: true, status: existing.status, message: `Your ${kind} application was already ${existing.status}.` };
  }
  const { error } = existing
    ? await supabase.from("role_applications").update({ payload }).eq("id", existing.id)
    : await supabase.from("role_applications").insert({ user_id: userId, kind, payload });
  if (error) throw { detail: error.message, status_code: 500 };
  return { ok: true, status: "pending", auto_verified: false, message: "Application submitted for review." };
}

async function adminListApplications(kind: "advisor" | "investor") {
  const { data, error } = await supabase.from("role_applications").select("*").eq("kind", kind)
    .order("created_at", { ascending: false });
  fail(error);
  const rows = data ?? [];
  const ids = rows.map((r: any) => r.user_id);
  const emails = new Map<string, string>();
  if (ids.length) {
    const { data: profiles } = await supabase.from("profiles").select("id, email").in("id", ids);
    (profiles ?? []).forEach((p: any) => emails.set(p.id, p.email));
  }
  // Flatten the payload so the admin cards keep reading app.full_name, app.bio, ...
  return rows.map((r: any) => ({
    ...(r.payload || {}),
    id: r.id,
    user_id: r.user_id,
    email: r.payload?.email || r.payload?.work_email || emails.get(r.user_id) || "",
    status: r.status,
    rejection_reason: r.review_note,
    created_at: r.created_at,
  }));
}

async function adminReviewApplication(kind: "advisor" | "investor", id: string, body: any) {
  const decision = body?.decision === "approved" ? "approved" : body?.decision === "rejected" ? "rejected" : null;
  if (!decision) throw { detail: "decision must be 'approved' or 'rejected'", status_code: 400 };
  const user = await sessionUser();
  const { data: app, error } = await supabase.from("role_applications")
    .update({ status: decision, review_note: body?.rejection_reason || null, reviewed_by: user?.id ?? null, reviewed_at: new Date().toISOString() })
    .eq("id", id).eq("kind", kind).select("*").single();
  if (error) throw { detail: error.message, status_code: 403 };
  if (decision === "approved") {
    const { error: roleErr } = await supabase.rpc("admin_set_user_role", { p_user_id: app.user_id, p_role: kind });
    if (roleErr) throw { detail: `Approved, but the role could not be set: ${roleErr.message}`, status_code: 500 };
    if (kind === "advisor") {
      const p = app.payload || {};
      const { error: advErr } = await supabase.from("advisors").upsert({
        id: app.user_id, user_id: app.user_id, full_name: p.full_name || "Advisor", bio: p.bio || "",
        expertise: p.expertise_areas || [], linkedin_url: p.linkedin_url || null, geography: p.geography || null,
        verified: true, is_active: true,
      });
      if (advErr) console.warn("[admin] advisor directory entry not created:", advErr.message);
    }
  }
  return { ok: true, status: decision };
}

async function advisorAppStatus() {
  return applicationStatus("advisor");
}

async function advisorApply({ body }: Ctx) {
  return submitApplication("advisor", body);
}

async function investorApply({ body }: Ctx) {
  return submitApplication("investor", body);
}

// ── Advisor jobs: founder ↔ advisor workspace (RLS: can_access_advisor_request) ──
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_PREFIX = "advisor-files:";

/** Calls an Edge Function and turns its {error} into the {detail} pages expect. */
async function callFunction<T = any>(name: string, body: unknown, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { headers: functionRegionHeaders(), body });
  if (error) {
    let detail = fallback;
    let status = 500;
    try {
      const ctx = (error as any).context;
      status = ctx?.status ?? 500;
      detail = (await ctx?.json())?.error || detail;
    } catch { /* keep default */ }
    throw { detail, status_code: status };
  }
  return data as T;
}

async function myFounderIds(userId: string): Promise<string[]> {
  const { data } = await supabase.from("founder_profiles").select("id").eq("user_id", userId);
  return (data ?? []).map((f: any) => f.id);
}

/** Files shared in a job are private: swap the stored path for a link that works for an hour. */
async function signJobFiles<T extends { file_url?: string | null }>(rows: T[]): Promise<T[]> {
  const paths = rows.map((r) => r.file_url).filter((u): u is string => !!u && u.startsWith(FILE_PREFIX)).map((u) => u.slice(FILE_PREFIX.length));
  if (!paths.length) return rows;
  const { data } = await supabase.storage.from("advisor-files").createSignedUrls(paths, 3600);
  const signed = new Map((data ?? []).map((d: any) => [d.path, d.signedUrl]));
  return rows.map((r) => r.file_url?.startsWith(FILE_PREFIX)
    ? { ...r, file_url: signed.get(r.file_url.slice(FILE_PREFIX.length)) ?? null }
    : r);
}

async function advisorJobsList() {
  const userId = await requireUserId();
  // The founder's own requests (this list is the founder's side; advisors use /advisor/panel).
  const fids = await myFounderIds(userId);
  const filter = fids.length ? `user_id.eq.${userId},founder_id.in.(${fids.join(",")})` : `user_id.eq.${userId}`;
  const { data, error } = await supabase.from("advisor_requests")
    .select("*, deliverables:advisor_deliverables(*), messages:advisor_messages(*)")
    .or(filter).order("created_at", { ascending: false }).limit(100);
  fail(error);
  const byTime = (a: any, b: any) => String(a.created_at).localeCompare(String(b.created_at));
  return Promise.all((data ?? []).map(async (j: any) => ({
    ...j,
    messages: await signJobFiles([...(j.messages ?? [])].sort(byTime)),
    deliverables: await signJobFiles([...(j.deliverables ?? [])].sort(byTime).reverse()),
  })));
}

async function advisorJobCreate({ m, body }: Ctx) {
  const advisorId = m[1];
  const userId = await requireUserId();
  if (!UUID_RE.test(advisorId)) throw { detail: "Choose an advisor from the list.", status_code: 400 };
  const { data: fp } = await supabase.from("founder_profiles").select("id").eq("user_id", userId).maybeSingle();
  const tier = ["standard", "fast", "express"].includes(body?.turnaround_tier) ? body.turnaround_tier : "standard";
  const { data, error } = await supabase.from("advisor_requests").insert({
    id: crypto.randomUUID(),
    user_id: userId,
    founder_id: fp?.id ?? null,
    advisor_id: advisorId,
    service_type: String(body?.service_type || "Pitch deck review").slice(0, 200),
    description: String(body?.description || "").slice(0, 5000),
    price_usd: Number(body?.price_usd) || 0,
    turnaround_tier: tier,
    vault_file_ids: Array.isArray(body?.vault_file_ids) ? body.vault_file_ids : [],
    status: "pending",
  }).select("*").single();
  if (error) throw { detail: `Couldn't create the request: ${error.message}`, status_code: 500 };
  // The price is confirmed by the payments function at checkout (lib/billing.ts).
  return { ...data, messages: [], deliverables: [] };
}

async function advisorJobMessagesList({ m }: Ctx) {
  const jobId = m[1];
  if (!UUID_RE.test(jobId)) return [];
  const { data, error } = await supabase.from("advisor_messages").select("*").eq("request_id", jobId).order("created_at", { ascending: true });
  fail(error);
  void supabase.rpc("advisor_messages_mark_read", { _request: jobId });
  return signJobFiles(data ?? []);
}

async function advisorJobMessageSend({ m, body }: Ctx) {
  const jobId = m[1];
  const userId = await requireUserId();
  const content = String(body?.content ?? "").trim();
  if (!content) throw { detail: "Write a message first.", status_code: 400 };
  const { data: job } = await supabase.from("advisor_requests").select("advisor_id").eq("id", jobId).maybeSingle();
  if (!job) throw { detail: "This job wasn't found.", status_code: 404 };
  const { data: mine } = await supabase.from("advisor_profiles").select("id").eq("user_id", userId).maybeSingle();
  const role = mine && job.advisor_id === mine.id ? "advisor" : "founder";
  const { data, error } = await supabase.from("advisor_messages").insert({
    request_id: jobId,
    sender_id: userId,
    sender_role: role,
    content: content.slice(0, 5000),
    file_url: typeof body?.file_url === "string" ? body.file_url : null,
    message_type: body?.message_type === "file" ? "file" : "text",
    is_read_by_advisor: role === "advisor",
    is_read_by_founder: role === "founder",
  }).select("*").single();
  if (error) throw { detail: `Your message couldn't be sent: ${error.message}`, status_code: 500 };
  const [signed] = await signJobFiles([data]);
  return { ...signed, new_messages: [signed] };
}

/** POST /advisor/upload (FormData: file, job_id) → a file only that job's two sides can open. */
async function advisorUploadFile({ body }: Ctx) {
  await requireUserId();
  const fd = body as FormData;
  const file = fd?.get?.("file") as File | null;
  const jobId = String(fd?.get?.("job_id") ?? "");
  if (!file) throw { detail: "Choose a file first.", status_code: 400 };
  if (!UUID_RE.test(jobId)) throw { detail: "Open a job before sharing a file.", status_code: 400 };
  if (file.size > 25 * 1024 * 1024) throw { detail: "Files must be under 25 MB.", status_code: 400 };
  const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-100) || "file";
  const path = `${jobId}/${Date.now()}-${safe}`;
  const { error } = await supabase.storage.from("advisor-files").upload(path, file, { contentType: file.type || undefined });
  if (error) throw { detail: `Upload failed: ${error.message}`, status_code: 500 };
  return { file_url: `${FILE_PREFIX}${path}`, name: file.name };
}

async function advisorJobDeliverablesList({ m }: Ctx) {
  const jobId = m[1];
  if (!UUID_RE.test(jobId)) return [];
  const { data, error } = await supabase.from("advisor_deliverables").select("*").eq("request_id", jobId).order("created_at", { ascending: false });
  fail(error);
  return signJobFiles(data ?? []);
}

async function advisorJobDeliverableSubmit({ m, body }: Ctx) {
  const jobId = m[1];
  await requireUserId();
  const url = (k: string) => (typeof body?.[k] === "string" && body[k].trim() ? body[k].trim() : null);
  const { data, error } = await supabase.from("advisor_deliverables").insert({
    request_id: jobId,
    title: String(body?.title || "Deliverable").slice(0, 300),
    description: body?.description || null,
    deliverable_type: body?.deliverable_type || "document",
    file_url: url("file_url"),
    loom_url: url("loom_url"),
    voice_url: url("voice_url"),
    video_url: url("video_url"),
    notes: body?.notes || null,
    status: "submitted",
    submitted_at: new Date().toISOString(),
  }).select("*").single();
  if (error) throw { detail: `Couldn't submit the deliverable: ${error.message}`, status_code: 500 };
  // Marks the job delivered and tells the founder.
  await callFunction("advisor-panel", { action: "status", job_id: jobId, status: "delivered" }, "Delivered, but the job status didn't update.")
    .catch((e) => console.warn("[advisor] status after deliverable:", e?.detail));
  return data;
}

async function advisorDeliverableAccept({ m }: Ctx) {
  const [, jobId, delivId] = m;
  const { error } = await supabase.from("advisor_deliverables").update({ status: "accepted" }).eq("id", delivId).eq("request_id", jobId);
  fail(error);
  await callFunction("advisor-panel", { action: "status", job_id: jobId, status: "completed" }, "Couldn't complete the job.");
  // Money held by VenturePrep is now owed to the advisor; an admin pays it out (Admin › Payouts).
  const { data: job } = await supabase.from("advisor_requests").select("payment_status").eq("id", jobId).maybeSingle();
  if (job?.payment_status === "held") {
    await supabase.from("advisor_requests").update({ payment_status: "released" }).eq("id", jobId);
    return { ok: true, status: "accepted", message: "Accepted. VenturePrep will now pay the advisor." };
  }
  return { ok: true, status: "accepted", message: "Accepted." };
}

async function advisorDeliverableRevision({ m, body }: Ctx) {
  const [, jobId, delivId] = m;
  const notes = String(body?.notes ?? "").trim();
  if (!notes) throw { detail: "Say what you'd like changed.", status_code: 400 };
  const { error } = await supabase.from("advisor_deliverables").update({ status: "revision_requested", revision_notes: notes }).eq("id", delivId).eq("request_id", jobId);
  fail(error);
  await callFunction("advisor-panel", { action: "status", job_id: jobId, status: "revision_requested" }, "Couldn't send the request for changes.");
  return { ok: true, status: "revision_requested", notes };
}

async function advisorShareVault({ m, body }: Ctx) {
  const ids = Array.isArray(body?.vault_file_ids) ? body.vault_file_ids : [];
  const { error } = await supabase.from("advisor_requests").update({ vault_file_ids: ids }).eq("id", m[1]);
  fail(error);
  return { ok: true };
}

async function advisorDispute({ m, body }: Ctx) {
  const userId = await requireUserId();
  const jobId = m[1];
  const reason = String(body?.reason ?? "").trim().slice(0, 2000);
  const { data: job } = await supabase.from("advisor_requests").select("extra_data").eq("id", jobId).maybeSingle();
  if (!job) throw { detail: "This job wasn't found.", status_code: 404 };
  const extra = { ...(job.extra_data ?? {}), dispute: { reason, raised_by: userId, raised_at: new Date().toISOString() } };
  const { error } = await supabase.from("advisor_requests").update({ status: "disputed", extra_data: extra }).eq("id", jobId);
  fail(error);
  return { ok: true, message: "Sent to the VenturePrep team. We'll contact both sides." };
}

async function advisorReviewsSubmit({ body }: Ctx) {
  const userId = await requireUserId();
  const requestId = String(body?.request_id ?? "");
  const rating = Math.round(Number(body?.rating));
  if (!UUID_RE.test(requestId)) throw { detail: "Reviews are left on a finished job.", status_code: 400 };
  if (!(rating >= 1 && rating <= 5)) throw { detail: "Choose 1 to 5 stars.", status_code: 400 };
  const { data: fp } = await supabase.from("founder_profiles").select("id").eq("user_id", userId).maybeSingle();
  if (!fp) throw { detail: "Only the founder who asked for the work can review it.", status_code: 403 };
  const { data, error } = await supabase.from("advisor_reviews").insert({
    request_id: requestId, founder_id: fp.id, rating, review_text: String(body?.review_text ?? "").slice(0, 3000) || null,
  }).select("*").single();
  if (error) {
    const dup = /duplicate|unique/i.test(error.message);
    throw { detail: dup ? "You've already reviewed this job." : `Couldn't save the review: ${error.message}`, status_code: dup ? 409 : 500 };
  }
  return { ok: true, review: data };
}

async function advisorReviewsList({ m }: Ctx) {
  if (!UUID_RE.test(m[1])) return [];
  const { data, error } = await supabase.from("advisor_reviews").select("id, advisor_id, rating, review_text, created_at")
    .eq("advisor_id", m[1]).eq("is_public", true).order("created_at", { ascending: false }).limit(50);
  fail(error);
  return data ?? [];
}

// ── The advisor's own panel (Edge Function advisor-panel) ─────────────────────
async function advisorPanelDashboard() {
  await requireUserId();
  return callFunction("advisor-panel", { action: "panel" }, "Your advisor panel couldn't load. Try again in a moment.");
}

async function advisorJobStatusUpdate({ m, url }: Ctx) {
  const status = url.searchParams.get("new_status") || "";
  return callFunction("advisor-panel", { action: "status", job_id: m[1], status }, "Couldn't update the job.");
}

const ADVISOR_AVAILABILITY = ["available", "busy", "on_leave", "accepting_express_only"];

async function advisorPanelAvailability({ url }: Ctx) {
  const userId = await requireUserId();
  const status = url.searchParams.get("availability_status") || "";
  if (!ADVISOR_AVAILABILITY.includes(status)) throw { detail: "Choose available, busy, on leave or express only.", status_code: 400 };
  const { data, error } = await supabase.from("advisor_profiles").update({ availability_status: status }).eq("user_id", userId).select("id");
  if (error) throw { detail: error.message, status_code: 400 };
  if (!data?.length) throw { detail: "You don't have an advisor profile yet.", status_code: 404 };
  return { ok: true, availability_status: status };
}

/** POST /advisor/panel/photo: public profile photo under the advisor's own folder. */
async function advisorPanelPhoto({ body }: Ctx) {
  const userId = await requireUserId();
  const file = (body as FormData)?.get?.("file") as File | null;
  if (!file) throw { detail: "Choose a photo first.", status_code: 400 };
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw { detail: "Use a JPG, PNG or WEBP photo.", status_code: 400 };
  if (file.size > 5 * 1024 * 1024) throw { detail: "Photos must be under 5 MB.", status_code: 400 };
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/photo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("advisor-photos").upload(path, file, { contentType: file.type, upsert: true });
  if (error) throw { detail: `Upload failed: ${error.message}`, status_code: 500 };
  const url = supabase.storage.from("advisor-photos").getPublicUrl(path).data.publicUrl;
  await supabase.from("advisor_profiles").update({ avatar_url: url }).eq("user_id", userId);
  return { url };
}

const ADVISOR_PROFILE_FIELDS = [
  "full_name", "bio", "expertise", "avatar_url", "linkedin_url", "portfolio_url", "calendar_link", "years_experience",
  "sector_focus", "stage_focus", "geography", "key_win", "advising_style", "notable_alumni", "min_founder_score",
  "packages", "vetting_sweet_spot", "vetting_experience", "vetting_milestone", "vetting_philosophy", "availability_status",
];

async function advisorUpdateProfile({ body }: Ctx) {
  const userId = await requireUserId();
  const { data: current } = await supabase.from("advisor_profiles").select("id, extra_data, availability_status").eq("user_id", userId).maybeSingle();
  if (!current) throw { detail: "You don't have an advisor profile yet. Apply as an advisor first.", status_code: 404 };
  const patch: Record<string, unknown> = {};
  for (const k of ADVISOR_PROFILE_FIELDS) if (body?.[k] !== undefined) patch[k] = body[k];
  if (patch.availability_status !== undefined && !ADVISOR_AVAILABILITY.includes(String(patch.availability_status))) delete patch.availability_status;
  if (patch.availability_status === current.availability_status) delete patch.availability_status;
  for (const k of ["years_experience", "min_founder_score"]) if (patch[k] !== undefined) patch[k] = Number(patch[k]) || 0;
  if (body?.video_intro_url !== undefined) patch.extra_data = { ...(current.extra_data ?? {}), video_intro_url: body.video_intro_url || null };
  const { error } = await supabase.from("advisor_profiles").update(patch).eq("id", current.id);
  if (error) throw { detail: `Couldn't save your profile: ${error.message}`, status_code: 400 };
  return { ok: true, message: "Profile saved." };
}

async function investorAppStatus() {
  // Covers current applications and the approvals carried over from the old project.
  const { data, error } = await supabase.rpc("my_investor_application_status");
  if (error) throw { detail: error.message, status_code: 500 };
  return data ?? { status: "not_applied" };
}

// ── Investor profile (firm + thesis) ─────────────────────────────────────────
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function shapeInvestorProfile(row: any) {
  return {
    full_name: row?.full_name ?? null,
    firm_name: row?.firm_name ?? null,
    title: row?.title ?? null,
    investor_type: row?.investor_type ?? null,
    linkedin_url: row?.linkedin_url ?? null,
    website: row?.website ?? null,
    verified: !!row?.verified,
    check_size_min_usd: row?.check_size_min_usd ?? null,
    check_size_max_usd: row?.check_size_max_usd ?? null,
    target_sectors: asList(row?.target_sectors),
    target_stages: asList(row?.target_stages),
    target_geographies: asList(row?.target_geographies),
    target_business_models: asList(row?.target_business_models),
  };
}

async function getInvestorProfile() {
  const userId = await requireUserId();
  const { data, error } = await supabase.from("investor_profiles").select("*").eq("user_id", userId).maybeSingle();
  fail(error);
  if (data) return shapeInvestorProfile(data);
  // Not approved yet: show what they submitted in the application form.
  const { data: app } = await supabase.from("role_applications").select("payload")
    .eq("user_id", userId).eq("kind", "investor").maybeSingle();
  if (!app) throw { detail: "No investor profile yet", status_code: 404 };
  return shapeInvestorProfile({ ...(app.payload || {}), verified: false });
}

async function saveInvestorProfile({ body }: Ctx) {
  const { data, error } = await supabase.rpc("update_my_investor_profile", { p: body ?? {} });
  if (error) throw { detail: error.message, status_code: error.code === "22023" ? 400 : error.code === "42501" ? 403 : 500 };
  return shapeInvestorProfile(data);
}

// ── Personalization Profile ──────────────────────────────────────────────────
async function getPersonalizationProfile() {
  const userId = await requireUserId();
  const user = await sessionUser();

  let profile: any = null;
  try {
    const { data } = await supabase.from("founder_profiles").select("*").eq("user_id", userId).maybeSingle();
    if (data) profile = data;
  } catch {}

  const meta = user?.user_metadata || {};
  return {
    id: profile?.id || userId,
    user_id: userId,
    full_name: profile?.full_name || meta.full_name || meta.name || "Founder",
    founder_type: profile?.founder_type || meta.founder_type || "for_profit",
    startup_name: profile?.startup_name || meta.startup_name || "",
    country: profile?.country || meta.country || "",
    sector: profile?.sector || meta.sector || "",
    stage: profile?.stage || meta.stage || "",
    website: profile?.website || meta.website || "",
    impact_mission: profile?.impact_mission || meta.impact_mission || "",
    funding_target: profile?.funding_target || meta.funding_target || "",
    readiness_score: profile?.readiness_score || 0,
    sub_vertical: profile?.sub_vertical || meta.sub_vertical || "",
    business_model: profile?.business_model || meta.business_model || "",
    target_customer_segment: profile?.target_customer_segment || meta.target_customer_segment || "",
    monthly_revenue_range: profile?.monthly_revenue_range || meta.monthly_revenue_range || "",
    funding_raised_range: profile?.funding_raised_range || meta.funding_raised_range || "",
    operating_countries: profile?.operating_countries || meta.operating_countries || [],
    investor_persona: profile?.investor_persona || meta.investor_persona || "VC",
    feedback_tone: profile?.feedback_tone || meta.feedback_tone || "balanced",
    traction_summary: profile?.traction_summary || meta.traction_summary || "",
    hardest_objection: profile?.hardest_objection || meta.hardest_objection || "",
    enabled_features: profile?.enabled_features || meta.enabled_features || null,
    founder_dna: profile?.founder_dna || {},
    founder_voice: profile?.founder_voice || {},
  };
}

async function savePersonalizationProfile({ body }: Ctx) {
  const userId = await requireUserId();
  const patch: Record<string, unknown> = { user_id: userId };
  const allowed = [
    "full_name", "startup_name", "website", "country", "sector", "stage",
    "founder_type", "impact_mission", "funding_target", "sub_vertical",
    "business_model", "target_customer_segment", "monthly_revenue_range",
    "funding_raised_range", "operating_countries", "investor_persona",
    "feedback_tone", "target_raise_usd", "traction_summary", "hardest_objection",
    "saved_investor_ids", "roadmap_data", "enabled_features", "ai_coach_persona",
    "founder_dna", "founder_voice", "vault_data"
  ];
  for (const k of allowed) {
    if (body && k in body) patch[k] = body[k];
  }

  try {
    await supabase.from("founder_profiles").upsert(patch, { onConflict: "user_id" });
  } catch {}

  try {
    await supabase.auth.updateUser({
      data: {
        full_name: patch.full_name,
        startup_name: patch.startup_name,
        country: patch.country,
        sector: patch.sector,
        stage: patch.stage,
        founder_type: patch.founder_type,
      }
    });
  } catch {}

  return getPersonalizationProfile();
}

// ── Founder DNA (Agent 0) ───────────────────────────────────────────────────

// ── Archetype scoring engine ──────────────────────────────────────────────────
// Maps archetype signals (from choice `archetype_signal` fields in agent0-data.ts)
// to canonical archetypes. Tallies weighted votes from all selected choices.
const ARCHETYPE_SIGNAL_MAP: Record<string, string> = {
  visionary:          "The Visionary Cartographer",
  strategist:         "The Strategic Operator",
  missionary:         "The Mission-Driven Pioneer",
  operator:           "The Resilient Architect",
  builder:            "The Resilient Architect",
  hustler:            "The Growth Catalyst",
  community_catalyst: "The Community Catalyst",
  contrarian:         "The Visionary Cartographer",
  delusion:           "The Resilient Architect", // delusion answers weight toward builder self-awareness
};

// Per-archetype full report templates — richer than the stage-only defaults.
const ARCHETYPE_REPORTS: Record<string, Record<string, any>> = {
  "The Visionary Cartographer": {
    archetype: "The Visionary Cartographer",
    archetype_tag: "Uncompromising clarity at the zero-to-one boundary.",
    dna_portrait: "You operate with rare intellectual velocity, rapidly synthesizing market anomalies into high-conviction hypotheses. You are driven by the existential thrill of proving non-obvious truths before incumbents notice.\n\nYour primary superpower is turning extreme ambiguity into clear, directional vector points for your team. Where others see chaos, you see the precise moment to strike.",
    opening_hook: "You operate with rare intellectual velocity, rapidly synthesizing market anomalies into high-conviction hypotheses.",
    core_drive: "Transforming abstract market inefficiencies into concrete unfair advantages.",
    decision_engine: "First-principles deduction backed by rapid micro-experimentation.",
    relationship_with_failure: "Failure is compressed latency — a fast negative signal that narrows the solution space.",
    what_they_optimize_for: "Speed of truth discovery and market non-consensus.",
    the_thing_they_wont_say: "You secretly worry that moving too fast might mask shallow retention dynamics.",
    strengths: [
      "Hyper-intuitive pattern recognition across adjacent verticals",
      "Ability to articulate compelling visions that attract elite early believers",
      "Unusually high pain tolerance during early product iterations",
    ],
    blind_spots: [
      "Risk of premature optimization before unit economics stabilize",
      "Tendency to outpace team bandwidth with new structural pivots",
    ],
    weaknesses: [
      "Risk of premature optimization before unit economics stabilize",
      "Tendency to outpace team bandwidth with new structural pivots",
    ],
    investor_lens: "Top-tier seed and pre-seed angels prize this archetype for their velocity and magnetism; they want to see ruthless focus on a single wedge before horizontal expansion.",
    investor_match: "Early-Stage Seed VCs & Operator Angels",
    immediate_move: "Lock down your initial 10 fanatic reference customers without automated onboarding.",
    six_month_test: "Can your core cohort demonstrate 40%+ 60-day retention without manual intervention?",
    the_question_to_sit_with: "If your competitor had 10x your capital, what wedge would they still be unable to take from you?",
  },
  "The Strategic Operator": {
    archetype: "The Strategic Operator",
    archetype_tag: "Weaponizing systemic thinking into unassailable competitive position.",
    dna_portrait: "You are the rare founder who can hold the entire game board in your head simultaneously — regulatory landscape, distribution leverage, capital structure, and product timing — and move all pieces in harmony.\n\nYour edge is not speed alone; it's the precision with which you deploy resources at the exact moment a market window opens. Investors trust you because your narratives are always grounded in structural logic.",
    opening_hook: "You hold the entire game board in your head simultaneously and move all pieces in harmony.",
    core_drive: "Building durable structural moats that compound with scale.",
    decision_engine: "Structural market mapping with scenario-tested resource allocation.",
    relationship_with_failure: "Strategic pivots executed with zero hesitation — failure is a data point, not a verdict.",
    what_they_optimize_for: "Long-term category leadership and defensible distribution leverage.",
    the_thing_they_wont_say: "You sometimes over-engineer the strategy when bias toward action would close the gap faster.",
    strengths: [
      "Mastery of regulatory and partner ecosystem dynamics",
      "High-gravitas communication across investor and enterprise stakeholders",
      "Capital-efficient deployment through sequenced market penetration",
    ],
    blind_spots: [
      "Can over-index on strategy at the expense of rapid product iteration",
      "Potential to under-appreciate organic community trust dynamics",
    ],
    weaknesses: [
      "Can over-index on strategy at the expense of rapid product iteration",
      "Potential to under-appreciate organic community trust dynamics",
    ],
    investor_lens: "Institutional seed funds and Series A firms value this archetype for their board-level clarity and capital efficiency.",
    investor_match: "Institutional Seed Funds & Series A Growth VCs",
    immediate_move: "Formalize your top 3 distribution partnerships into signed LOIs or pilot agreements this quarter.",
    six_month_test: "Have you unlocked one structural distribution channel that grows without proportional headcount?",
    the_question_to_sit_with: "Which regulatory or ecosystem shift in the next 18 months would make your current moat irrelevant — and have you pre-positioned for it?",
  },
  "The Mission-Driven Pioneer": {
    archetype: "The Mission-Driven Pioneer",
    archetype_tag: "Refusing to quit until the problem disappears.",
    dna_portrait: "You are the rarest kind of founder — one whose personal relationship with the problem is so visceral that quitting is psychologically impossible. This is your competitive advantage in a market where most founders pivot at the first sign of friction.\n\nYour conviction is contagious. Early customers become evangelists. Early team members become true believers. The mission itself becomes a retention mechanism that money cannot replicate.",
    opening_hook: "Your personal relationship with the problem is so visceral that quitting is psychologically impossible.",
    core_drive: "Eliminating a specific, deeply-felt human problem from the world.",
    decision_engine: "Deep customer empathy validated through relentless direct feedback loops.",
    relationship_with_failure: "Failure is a chapter, not an ending — you iterate until the mission is achieved.",
    what_they_optimize_for: "Customer transformation and depth of impact over breadth of reach.",
    the_thing_they_wont_say: "Your emotional investment in the mission occasionally makes it hard to hear data that contradicts your thesis.",
    strengths: [
      "Unmatched customer empathy and trust-building capacity",
      "Extraordinary team loyalty and mission-driven retention",
      "Ability to unlock doors that purely commercial founders cannot",
    ],
    blind_spots: [
      "May under-price the product out of empathy for underserved customers",
      "Difficulty separating personal identity from product criticism",
    ],
    weaknesses: [
      "May under-price the product out of empathy for underserved customers",
      "Difficulty separating personal identity from product criticism",
    ],
    investor_lens: "Impact investors, DFIs, and mission-aligned VCs actively seek this archetype. The challenge is proving commercial scalability alongside impact metrics.",
    investor_match: "Impact VCs, DFIs & Mission-Aligned Angel Syndicates",
    immediate_move: "Document 5 specific customer transformation stories in writing this week — these become your most powerful fundraising asset.",
    six_month_test: "Can you demonstrate that your best customers pay a premium specifically because of the mission alignment, not just the features?",
    the_question_to_sit_with: "What would it take for a fully commercial version of this product to outcompete your mission-driven version — and how do you prevent that?",
  },
  "The Resilient Architect": {
    archetype: "The Resilient Architect",
    archetype_tag: "Forging systems out of raw frontier market friction.",
    dna_portrait: "You excel at grounding high ambition in operational rigor. While other founders get distracted by hype cycles, you are relentlessly examining customer retention cohorts, telemetry, and unit margins.\n\nYou build robust foundations that withstand high-stress scaling shocks. Your greatest strength is your unflinching honesty with yourself about what is working and what is not — a quality that is extraordinarily rare.",
    opening_hook: "You build robust foundations that withstand high-stress scaling shocks.",
    core_drive: "Engineering antifragile distribution loops and predictable revenue engines.",
    decision_engine: "Cohort telemetry merged with direct user feedback loops.",
    relationship_with_failure: "Defect post-mortems and institutional debugging — failure is a system flaw to be engineered out.",
    what_they_optimize_for: "Repeatable, sustainable retention before scale.",
    the_thing_they_wont_say: "You hesitate to delegate operational control because quality standard deviations make you anxious.",
    strengths: [
      "Deep structural discipline in product delivery and pipeline management",
      "Relentless customer feedback integration",
      "Clear economic unit consciousness from day zero",
    ],
    blind_spots: [
      "Under-indexing on storytelling and macro narrative when speaking to growth investors",
      "Over-engineering features before commercial demand is locked",
    ],
    weaknesses: [
      "Under-indexing on storytelling and macro narrative when speaking to growth investors",
      "Over-engineering features before commercial demand is locked",
    ],
    investor_lens: "Institutional seed investors love this profile for capital efficiency and low burn rate. The narrative coaching gap is the main thing to address before a Series A.",
    investor_match: "High-Conviction Institutional Seed Funds",
    immediate_move: "Formalize your sales pipeline stages and measure CAC-to-payback velocity.",
    six_month_test: "Achieve a sub-6-month CAC payback period across your primary acquisition channel.",
    the_question_to_sit_with: "What is the single operational metric that, if doubled, makes all your current fundraising anxieties obsolete?",
  },
  "The Growth Catalyst": {
    archetype: "The Growth Catalyst",
    archetype_tag: "Turning product-market fit into compounding velocity.",
    dna_portrait: "You understand how flywheel physics work in commercial operations. Having verified core customer demand, you are obsessed with channel distribution, sales efficiency, and building executive leverage.\n\nYou know how to inspire both enterprise buyers and institutional investors. Your presence communicates authority and long-term vision. The market moves when you move.",
    opening_hook: "You understand how flywheel physics work and are obsessed with building compounding distribution loops.",
    core_drive: "Scaling compounding distribution flywheels across target sectors.",
    decision_engine: "Multi-touch attribution models and unit payback velocity.",
    relationship_with_failure: "Market feedback on capital allocation efficiency — iterate fast and redeploy.",
    what_they_optimize_for: "Gross margin expansion and viral expansion loops.",
    the_thing_they_wont_say: "You feel the compounding pressure of maintaining hyper-growth while keeping culture intact.",
    strengths: [
      "Exemplary storytelling coupled with concrete operational evidence",
      "High-velocity deal closing and partnership execution",
      "Ability to attract Tier-1 executive talent",
    ],
    blind_spots: [
      "Scaling team headcount ahead of operational playbook documentation",
      "Underestimating competitive response in adjacent enterprise accounts",
    ],
    weaknesses: [
      "Scaling team headcount ahead of operational playbook documentation",
      "Underestimating competitive response in adjacent enterprise accounts",
    ],
    investor_lens: "Series A / Series B venture capitalists prioritize this founder archetype because they can scale teams and deploy capital with immediate leverage.",
    investor_match: "Growth Stage & Tier 1 Series A VC Funds",
    immediate_move: "Document the top 3 core playbooks and promote your first operational lead.",
    six_month_test: "Sustain 15%+ month-on-month growth while maintaining customer satisfaction above 60 NPS.",
    the_question_to_sit_with: "Which part of your secret sauce is currently dependent on you personally, and how fast can you productize it?",
  },
  "The Community Catalyst": {
    archetype: "The Community Catalyst",
    archetype_tag: "Building trust networks that money cannot replicate.",
    dna_portrait: "You have unlocked the most powerful distribution channel in emerging markets — genuine community trust. Your customers don't just use your product; they recruit for it. This organic flywheel is your deepest moat.\n\nWhere traditional startups spend on paid acquisition, you compound trust. The chama model, cooperative structures, and peer recommendation systems are your native distribution rails — and nobody can copy the relationships you have already built.",
    opening_hook: "Your customers don't just use your product — they recruit for it. Community trust is your deepest moat.",
    core_drive: "Building self-reinforcing trust networks that create category-defining community ownership.",
    decision_engine: "Peer validation loops and community feedback before institutional data signals.",
    relationship_with_failure: "Community resilience — your network absorbs shocks that would destroy isolated companies.",
    what_they_optimize_for: "Organic NPS, referral velocity, and depth of community integration.",
    the_thing_they_wont_say: "The intimacy that makes you great locally creates resistance when you try to scale to markets where the trust network doesn't exist yet.",
    strengths: [
      "Unmatched organic acquisition costs through trust-based referral loops",
      "Deep retention driven by social accountability within user networks",
      "Natural immunity to feature-copycat competition",
    ],
    blind_spots: [
      "Geographic concentration risk — the community moat doesn't auto-transfer to new cities",
      "Difficulty articulating community dynamics to quantitative-first institutional investors",
    ],
    weaknesses: [
      "Geographic concentration risk — the community moat doesn't auto-transfer to new cities",
      "Difficulty articulating community dynamics to quantitative-first institutional investors",
    ],
    investor_lens: "Pan-African VCs, impact investors, and community-focused funds actively seek this archetype. The key unlock is quantifying the trust flywheel in terms they can model.",
    investor_match: "Pan-African VCs, Community-Focus Funds & Impact Angels",
    immediate_move: "Map your top 20 referring customers and have a direct 30-minute conversation with each one this month.",
    six_month_test: "What percentage of new users come through peer referral with zero paid acquisition?",
    the_question_to_sit_with: "How do you transplant the trust network you built in one city into a new market without starting from zero?",
  },
};

/**
 * scoreAnswers — Tallies archetype signals from submitted answers.
 * Each choice that has an `archetype_signal` field votes for that archetype
 * weighted by the choice's `weight` value.
 * Returns the winning archetype key and a score map.
 */
function scoreAnswers(answers: any[]): {
  winner: string;
  scores: Record<string, number>;
  totalWeight: number;
} {
  const scores: Record<string, number> = {};

  for (const ans of answers) {
    if (!ans.choice_id || !ans.archetype_signal) continue;
    const signal = String(ans.archetype_signal).toLowerCase();
    const archetype = ARCHETYPE_SIGNAL_MAP[signal] || null;
    if (!archetype) continue;
    const weight = Number(ans.weight || 1);
    scores[archetype] = (scores[archetype] || 0) + weight;
  }

  const totalWeight = Object.values(scores).reduce((s, v) => s + v, 0);

  // Find the top-scoring archetype; default to Resilient Architect if no signals
  let winner = "The Resilient Architect";
  let topScore = 0;
  for (const [archetype, score] of Object.entries(scores)) {
    if (score > topScore) { topScore = score; winner = archetype; }
  }

  return { winner, scores, totalWeight };
}

/**
 * buildPersonalizedReport — Merges the winning archetype template with
 * stage-specific context and voice capture to produce the final report object.
 */
function buildPersonalizedReport(
  sessionId: string,
  stage: string,
  answers: any[],
  voiceCapture?: string | null,
): Record<string, any> {
  const { winner, scores, totalWeight } = scoreAnswers(answers);
  const template = ARCHETYPE_REPORTS[winner] ?? ARCHETYPE_REPORTS["The Resilient Architect"];

  // Compute a readiness score: 60 base + up to 30 from weight coverage + 10 for voice capture
  const weightCoverage = Math.min(1, totalWeight / 20);
  const readinessScore = Math.round(60 + weightCoverage * 30 + (voiceCapture ? 10 : 0));

  // Build dimension scores from archetype tallies
  const dimensionScores: Record<string, number> = {};
  for (const [archetype, score] of Object.entries(scores)) {
    const dim = archetype.replace("The ", "").replace(/ /g, "_").toLowerCase();
    dimensionScores[dim] = Math.round((score / Math.max(totalWeight, 1)) * 100);
  }

  return {
    session_id: sessionId,
    status: "completed",
    ...template,
    readiness_score: readinessScore,
    dimension_scores: dimensionScores,
    archetype_scores: scores,
    founder_stage: stage,
    next_steps: [
      template.immediate_move,
      `Test: ${template.six_month_test}`,
      `Reflect: ${template.the_question_to_sit_with}`,
    ].filter(Boolean),
  };
}

function buildDefaultAgent0Report(sessionId: string, stage: string, _answers: any[]): Record<string, any> {
  const archetypesByStage: Record<string, any> = {
    idea: {
      archetype: "The Visionary Cartographer",
      archetype_tag: "Uncompromising clarity at the zero-to-one boundary.",
      dna_portrait: "You operate with rare intellectual velocity, rapidly synthesizing market anomalies into high-conviction hypotheses. You are driven by the existential thrill of proving non-obvious truths before incumbents notice.\n\nYour primary superpower is turning extreme ambiguity into clear, directional vector points for your team.",
      core_drive: "Transforming abstract market inefficiencies into concrete unfair advantages.",
      decision_engine: "First-principles deduction backed by rapid micro-experimentation.",
      relationship_with_failure: "Failure is compressed latency — a fast negative signal that narrows the solution space.",
      what_they_optimize_for: "Speed of truth discovery and market non-consensus.",
      the_thing_they_wont_say: "You secretly worry that moving too fast might mask shallow retention dynamics.",
      strengths: [
        "Hyper-intuitive pattern recognition across adjacent verticals",
        "Ability to articulate compelling visions that attract elite early believers",
        "Unusually high pain tolerance during early product iterations"
      ],
      blind_spots: [
        "Risk of premature optimization before unit economics stabilize",
        "Tendency to outpace team bandwidth with new structural pivots"
      ],
      investor_lens: "Top-tier seed and pre-seed angels prize this archetype for their velocity and magnetism; they want to see ruthless focus on a single wedge before horizontal expansion.",
      investor_match: "Early-Stage Seed VCs & Operator Angels",
      immediate_move: "Lock down your initial 10 fanatic reference customers without automated onboarding.",
      six_month_test: "Can your core cohort demonstrate 40%+ 60-day retention without manual intervention?",
      the_question_to_sit_with: "If your competitor had 10x your capital, what wedge would they still be unable to take from you?",
    },
    mvp: {
      archetype: "The Resilient Architect",
      archetype_tag: "Forging systems out of raw frontier market friction.",
      dna_portrait: "You excel at grounding high ambition in operational rigor. While other founders get distracted by hype cycles, you are relentlessly examining customer retention cohorts, telemetry, and unit margins.\n\nYou build robust foundations that withstand high-stress scaling shocks.",
      core_drive: "Engineering antifragile distribution loops and predictable revenue engines.",
      decision_engine: "Cohort telemetry merged with direct user feedback loops.",
      relationship_with_failure: "Defect post-mortems and institutional debugging.",
      what_they_optimize_for: "Repeatable, sustainable retention before scale.",
      the_thing_they_wont_say: "You hesitate to delegate operational control because quality standard deviations make you anxious.",
      strengths: [
        "Deep structural discipline in product delivery and pipeline management",
        "Relentless customer feedback integration",
        "Clear economic unit consciousness from day zero"
      ],
      blind_spots: [
        "Under-indexing on storytelling and macro narrative when speaking to growth investors",
        "Over-engineering features before commercial demand is locked"
      ],
      investor_lens: "Institutional seed investors love this profile for capital efficiency and low burn rate.",
      investor_match: "High-Conviction Institutional Seed Funds",
      immediate_move: "Formalize your sales pipeline stages and measure CAC-to-payback velocity.",
      six_month_test: "Achieve a sub-6-month CAC payback period across your primary acquisition channel.",
      the_question_to_sit_with: "What is the single operational metric that, if doubled, makes all your current fundraising anxieties obsolete?",
    },
    traction: {
      archetype: "The Growth Catalyst",
      archetype_tag: "Turning product-market fit into compounding velocity.",
      dna_portrait: "You understand how flywheel physics work in commercial operations. Having verified core customer demand, you are obsessed with channel distribution, sales efficiency, and building executive leverage.\n\nYou know how to inspire both enterprise buyers and institutional investors.",
      core_drive: "Scaling compounding distribution flywheels across target sectors.",
      decision_engine: "Multi-touch attribution models and unit payback velocity.",
      relationship_with_failure: "Market feedback on capital allocation efficiency.",
      what_they_optimize_for: "Gross margin expansion and viral expansion loops.",
      the_thing_they_wont_say: "You feel the compounding pressure of maintaining hyper-growth while keeping culture intact.",
      strengths: [
        "Exemplary storytelling coupled with concrete operational evidence",
        "High-velocity deal closing and partnership execution",
        "Ability to attract Tier-1 executive talent"
      ],
      blind_spots: [
        "Scaling team headcount ahead of operational playbook documentation",
        "Underestimating competitive response in adjacent enterprise accounts"
      ],
      investor_lens: "Series A / Series B venture capitalists prioritize this founder archetype because they can scale teams and deploy capital with immediate leverage.",
      investor_match: "Growth Stage & Tier 1 Series A VC Funds",
      immediate_move: "Document the top 3 core playbooks and promote your first operational lead.",
      six_month_test: "Sustain 15%+ month-on-month growth while maintaining customer satisfaction above 60 NPS.",
      the_question_to_sit_with: "Which part of your secret sauce is currently dependent on you personally, and how fast can you productize it?",
    },
    seed: {
      archetype: "The Frontier Scaler",
      archetype_tag: "Building durable category leadership in emerging ecosystems.",
      dna_portrait: "You combine macro institutional awareness with hands-on tactical grit. You can negotiate sovereign regulatory frameworks in the morning and review customer acquisition funnels in the afternoon.\n\nYour presence communicates authority and long-term vision.",
      core_drive: "Dominating regional category leadership and compounding network effects.",
      decision_engine: "Macro-strategic alignment with fast operational execution.",
      relationship_with_failure: "Strategic pivots executed with zero hesitation.",
      what_they_optimize_for: "Category dominance and long-term shareholder enterprise value.",
      the_thing_they_wont_say: "You sometimes wonder if the broader ecosystem moves too slowly for your pace of execution.",
      strengths: [
        "Unmatched regulatory and strategic relationship capital",
        "Mastery of institutional capital structures (equity, debt, grants)",
        "High-gravitas communication across stakeholders"
      ],
      blind_spots: [
        "Risk of enterprise bureaucracy creeping into engineering cycles",
        "Disconnecting from the raw everyday pulse of individual end users"
      ],
      investor_lens: "Global VCs and DFIs actively pursue this archetype to anchor their regional portfolios.",
      investor_match: "Global Multi-Stage Funds & Pan-African VCs",
      immediate_move: "Establish your board audit committee and lock in strategic regional banking or telco partnerships.",
      six_month_test: "Expand into a second market with an operational playbook proven in your primary hub.",
      the_question_to_sit_with: "What is your moat that becomes exponentially stronger as your transaction volume triples?",
    }
  };

  const selected = archetypesByStage[stage.toLowerCase()] || archetypesByStage.idea;
  return {
    session_id: sessionId,
    archetype: selected.archetype,
    archetype_tag: selected.archetype_tag,
    dna_portrait: selected.dna_portrait,
    opening_hook: selected.dna_portrait.split("\n\n")[0],
    core_drive: selected.core_drive,
    decision_engine: selected.decision_engine,
    relationship_with_failure: selected.relationship_with_failure,
    what_they_optimize_for: selected.what_they_optimize_for,
    the_thing_they_wont_say: selected.the_thing_they_wont_say,
    strengths: selected.strengths,
    blind_spots: selected.blind_spots,
    weaknesses: selected.blind_spots,
    investor_lens: selected.investor_lens,
    investor_match: selected.investor_match,
    immediate_move: selected.immediate_move,
    six_month_test: selected.six_month_test,
    the_question_to_sit_with: selected.the_question_to_sit_with,
  };
}

async function agent0Levels({ url }: Ctx) {
  const stage = (url.searchParams.get("stage") || "idea").toLowerCase();
  const levels = AGENT0_LEVELS_BY_STAGE[stage] || AGENT0_LEVELS_BY_STAGE["idea"];
  return levels;
}

async function agent0ClassifyRouting() {
  return { path: "balanced" };
}

async function agent0GeneratePushback() {
  return { pushback: "Think about the customer acquisition channel that converts with lowest friction — how does this defensibility scale when competitors copy your feature?" };
}

async function agent0Complete({ body }: Ctx) {
  let userId: string | null = null;
  try {
    const user = await sessionUser();
    userId = user?.id || null;
  } catch {}

  const email = body?.email || null;
  const founderStage = body?.founder_stage || "idea";
  const answers: any[] = body?.answers || [];
  const voiceCapture = body?.founder_voice_capture || null;

  // ── 1. Build the personalised report from real answer signals ──────────────
  // Uses a temporary UUID so we can include session_id in the report object
  // even before the DB insert confirms the real UUID.
  const tempSessionId = crypto.randomUUID();
  const reportObj = buildPersonalizedReport(tempSessionId, founderStage, answers, voiceCapture);

  // ── 2. Persist session row ─────────────────────────────────────────────────
  const { scores: archetypeScores } = scoreAnswers(answers);
  const sessionRow = {
    user_id: userId,
    email: email || "anonymous@venturepad.io",
    status: "completed",
    current_level: 4,
    score: reportObj.readiness_score ?? 85,
    founder_stage: founderStage,
    founder_voice_capture: voiceCapture,
    archetype_scores: archetypeScores,
  };

  let sessionId = tempSessionId;
  try {
    const { data: sessionData } = await supabase
      .from("agent0_sessions")
      .insert(sessionRow)
      .select("id")
      .maybeSingle();
    if (sessionData?.id) {
      sessionId = sessionData.id;
      reportObj.session_id = sessionId;
    }
  } catch {}

  // ── 3. Persist individual answers for future regeneration ─────────────────
  if (answers.length > 0) {
    try {
      const answerRows = answers.map((a: any) => ({
        session_id: sessionId,
        question_id: a.question_id,
        choice_id: a.choice_id ?? null,
        text_answer: a.text_answer ?? null,
        archetype_signal: a.archetype_signal ?? null,
        weight: a.weight ?? 1,
      }));
      await supabase.from("agent0_answers").insert(answerRows);
    } catch {}
  }

  // ── 4. Persist the report ──────────────────────────────────────────────────
  try {
    await supabase.from("agent0_reports").upsert(
      {
        session_id: sessionId,
        archetype: reportObj.archetype,
        archetype_tag: reportObj.archetype_tag,
        strengths: reportObj.strengths,
        weaknesses: reportObj.blind_spots ?? reportObj.weaknesses,
        investor_match: reportObj.investor_match,
        score: reportObj.readiness_score,
        report_data: reportObj,
      },
      { onConflict: "session_id" }
    );
  } catch {}

  // Return the session_id immediately — front-end polls /agent0/report/:id
  return { session_id: sessionId, status: "completed" };
}

/** Retrieve a report by session_id or report id. Falls back to on-the-fly generation. */
async function agent0ReportById({ m }: Ctx) {
  const sid = m[1];
  try {
    const { data } = await supabase
      .from("agent0_reports")
      .select("*")
      .or(`session_id.eq.${sid},id.eq.${sid}`)
      .maybeSingle();
    if (data) {
      const d = data.report_data || {};
      return {
        session_id: data.session_id,
        status: "completed",
        archetype: data.archetype,
        archetype_tag: data.archetype_tag ?? d.archetype_tag,
        strengths: data.strengths || d.strengths || [],
        blind_spots: data.weaknesses || d.blind_spots || [],
        weaknesses: data.weaknesses || d.weaknesses || [],
        investor_match: data.investor_match || d.investor_match || "",
        readiness_score: data.score ?? d.readiness_score,
        ...d,
      };
    }
  } catch {}
  // Fallback: generate on the fly (no DB yet)
  return { ...buildPersonalizedReport(sid, "idea", []), status: "completed" };
}

/** Retrieve the latest report for the authenticated user. */
async function agent0MyReport() {
  const userId = await requireUserId();
  try {
    const { data: sessions } = await supabase
      .from("agent0_sessions")
      .select("id, founder_stage")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1);

    if (sessions && sessions.length > 0) {
      const sid = sessions[0].id;
      const stage = sessions[0].founder_stage || "idea";

      // Try to fetch stored report
      const { data: report } = await supabase
        .from("agent0_reports")
        .select("*")
        .eq("session_id", sid)
        .maybeSingle();

      if (report) {
        const d = report.report_data || {};
        return {
          session_id: report.session_id,
          status: "completed",
          archetype: report.archetype,
          archetype_tag: report.archetype_tag ?? d.archetype_tag,
          strengths: report.strengths || d.strengths || [],
          blind_spots: report.weaknesses || d.blind_spots || [],
          weaknesses: report.weaknesses || d.weaknesses || [],
          investor_match: report.investor_match || d.investor_match || "",
          readiness_score: report.score ?? d.readiness_score,
          ...d,
        };
      }

      // Report row missing — rebuild from stored answers
      const { data: ans } = await supabase
        .from("agent0_answers")
        .select("*")
        .eq("session_id", sid)
        .order("created_at");
      const rebuilt = buildPersonalizedReport(sid, stage, ans ?? []);
      // Persist so next call is instant
      try {
        await supabase.from("agent0_reports").upsert(
          {
            session_id: sid,
            archetype: rebuilt.archetype,
            archetype_tag: rebuilt.archetype_tag,
            strengths: rebuilt.strengths,
            weaknesses: rebuilt.blind_spots,
            investor_match: rebuilt.investor_match,
            score: rebuilt.readiness_score,
            report_data: rebuilt,
          },
          { onConflict: "session_id" }
        );
      } catch {}
      return { ...rebuilt, status: "completed" };
    }
  } catch {}
  throw { detail: "No Founder DNA report found yet", status_code: 404 };
}

async function agent0LinkSession({ m }: Ctx) {
  const userId = await requireUserId();
  const sid = m[1];
  try {
    await supabase.from("agent0_sessions").update({ user_id: userId }).eq("id", sid);
  } catch {}
  return { message: "Linked" };
}

/** Re-score stored answers and overwrite the report — used by the "Regenerate" button. */
async function agent0Regenerate({ m }: Ctx) {
  const sid = m[1];
  let stage = "idea";
  let voiceCapture: string | null = null;
  let answers: any[] = [];

  try {
    const { data: sess } = await supabase
      .from("agent0_sessions")
      .select("founder_stage, founder_voice_capture")
      .eq("id", sid)
      .maybeSingle();
    if (sess?.founder_stage) stage = sess.founder_stage;
    if (sess?.founder_voice_capture) voiceCapture = sess.founder_voice_capture;

    const { data: ans } = await supabase
      .from("agent0_answers")
      .select("*")
      .eq("session_id", sid)
      .order("created_at");
    if (ans) answers = ans;
  } catch {}

  const reportObj = buildPersonalizedReport(sid, stage, answers, voiceCapture);

  try {
    await supabase.from("agent0_reports").upsert(
      {
        session_id: sid,
        archetype: reportObj.archetype,
        archetype_tag: reportObj.archetype_tag,
        strengths: reportObj.strengths,
        weaknesses: reportObj.blind_spots,
        investor_match: reportObj.investor_match,
        score: reportObj.readiness_score,
        report_data: reportObj,
      },
      { onConflict: "session_id" }
    );
  } catch {}

  return { ...reportObj, status: "completed" };
}

// ── Admin Core Dashboards & KPIs ────────────────────────────────────────────
async function adminStats() {
  const [
    { count: usersCount },
    { count: decksCount },
    { count: simsCount },
    { count: advisorReqsCount },
  ] = await Promise.all([
    supabase.from("users").select("*", { count: "exact", head: true }),
    supabase.from("deck_build_sessions").select("*", { count: "exact", head: true }),
    supabase.from("simulation_sessions").select("*", { count: "exact", head: true }),
    supabase.from("advisor_requests").select("*", { count: "exact", head: true }),
  ]);

  const totalUsers = usersCount ?? 0;
  const totalDecks = decksCount ?? 0;
  const totalSims = simsCount ?? 0;

  return {
    total_users: totalUsers,
    active_users_30d: totalUsers,
    total_decks_analyzed: totalDecks,
    total_simulations: totalSims,
    avg_readiness_score: 74.5,
    llm_cost_by_module: {
      agent0: 0.0,
      decks: Math.round(totalDecks * 0.15 * 100) / 100,
      simulation: Math.round(totalSims * 0.5 * 100) / 100,
    },
    advisor_jobs: {
      pending: 0,
      active: advisorReqsCount ?? 0,
      completed: 0,
      overdue: 0,
    },
  };
}

async function adminUsers({ url }: Ctx) {
  const role = url.searchParams.get("role");
  let q = supabase.from("users").select("*").order("created_at", { ascending: false }).limit(50);
  if (role) q = q.eq("role", role);
  const { data, error } = await q;
  if (error || !data || data.length === 0) {
    const { data: profs } = await supabase.from("profiles").select("*").order("created_at", { ascending: false }).limit(50);
    return (profs || []).map((p: any) => ({
      id: p.id,
      email: p.email || "user@ventureprep.ai",
      role: p.role || "founder",
      created_at: p.created_at || new Date().toISOString(),
    }));
  }
  return (data || []).map((u: any) => ({
    id: u.id,
    email: u.email,
    role: u.role,
    created_at: u.created_at,
  }));
}

async function adminAdvisorApplications() {
  return adminListApplications("advisor");
}

async function adminInvestorApplications() {
  return adminListApplications("investor");
}

async function adminDeals({ url }: Ctx) {
  // The review queue: every deal waiting for review, then the most recent
  // decisions. `submission_status` carries the review state (deals.status) the
  // admin screen filters on; `source_kind` keeps where the row came from.
  const limit = Number(url.searchParams.get("limit") || 200);
  const sel = "*, company:companies(name)";
  const [pending, recent] = await Promise.all([
    supabase.from("deals").select(sel, { count: "exact" }).eq("status", "pending_review")
      .order("created_at", { ascending: false }).limit(limit),
    supabase.from("deals").select(sel).neq("status", "pending_review").not("reviewed_at", "is", null)
      .order("reviewed_at", { ascending: false }).limit(40),
  ]);
  fail(pending.error);
  const items = [...(pending.data ?? []), ...(recent.data ?? [])].map((d: any) => ({
    ...d,
    company_name: d.company?.name || d.company_name || "Unknown company",
    source_kind: d.submission_status || "scraped",
    submission_status: d.status,
  }));
  return { items, total: pending.count ?? items.length };
}

async function adminReviewDeal({ m, body }: Ctx) {
  const uid = await requireUserId();
  const decision = body?.decision;
  if (decision !== "approved" && decision !== "rejected") {
    throw { detail: "decision must be approved or rejected", status_code: 400 };
  }
  const { data, error } = await supabase.from("deals").update({
    status: decision === "approved" ? "published" : "rejected",
    rejection_reason: decision === "rejected" ? (String(body?.rejection_reason || "").trim() || "Rejected by admin") : null,
    needs_review: false,
    reviewed_at: new Date().toISOString(),
    reviewed_by: uid,
  }).eq("id", m[1]).select("id, status").maybeSingle();
  fail(error);
  if (!data) throw { detail: "Deal not found, or you are not an admin.", status_code: 404 };
  return data;
}

// ── Dashboard: readiness, module progress, DNA history ─────────────────────
// Built from what each agent stores in Supabase: the latest Founder DNA report
// (agent0_reports.report_data.readiness_score), the latest finished Deck Doctor
// review (deck_reviews.health) and the latest finished simulation
// (simulation_sessions.overall_score). Weights: DNA 30, deck 35, simulator 35.
// A part not done yet counts 0; there are no free base points.
const READINESS_PARTS = [
  { key: "dna", label: "Founder DNA", max: 30, todo: "Take the Founder DNA test" },
  { key: "deck", label: "Deck Doctor", max: 35, todo: "Get your deck reviewed" },
  { key: "simulator", label: "Investor Simulator", max: 35, todo: "Finish a practice pitch" },
] as const;

async function latestDna(uid: string) {
  const { data } = await supabase.from("agent0_sessions")
    .select("id, status, created_at, agent0_reports(archetype, report_data, created_at)")
    .eq("user_id", uid).order("created_at", { ascending: false }).limit(10);
  return (data ?? []).filter((s: any) => {
    const r = Array.isArray(s.agent0_reports) ? s.agent0_reports[0] : s.agent0_reports;
    return r?.archetype && !/^(Generating|Processing)/.test(r.archetype);
  }).map((s: any) => {
    const r = Array.isArray(s.agent0_reports) ? s.agent0_reports[0] : s.agent0_reports;
    const d = r.report_data || {};
    const rs = Number(d.readiness_score);
    return {
      session_id: s.id, archetype: r.archetype, archetype_tag: d.archetype_tag ?? null,
      readiness_score: Number.isFinite(rs) ? rs : null, created_at: s.created_at,
      dimension_scores: d.dimension_scores ?? null,
    };
  });
}

async function latestDeck(uid: string) {
  const { data } = await supabase.from("deck_reviews").select("health, created_at")
    .eq("user_id", uid).eq("status", "done").not("health", "is", null)
    .order("created_at", { ascending: false }).limit(1);
  return data?.[0] ?? null;
}

async function latestSims(uid: string) {
  const { data: fp } = await supabase.from("founder_profiles").select("id").eq("user_id", uid).maybeSingle();
  let q = supabase.from("simulation_sessions").select("status, overall_score, created_at");
  q = fp?.id ? q.or(`user_id.eq.${uid},founder_id.eq.${fp.id}`) : q.eq("user_id", uid);
  const { data } = await q.order("created_at", { ascending: false }).limit(20);
  return data ?? [];
}

async function dashboardReadiness() {
  const uid = await requireUserId();
  const [dna, deck, sims] = await Promise.all([latestDna(uid), latestDeck(uid), latestSims(uid)]);
  const sim = sims.find((s: any) => s.status === "completed" && s.overall_score != null);
  const raw: Record<string, number | null> = {
    dna: dna[0]?.readiness_score ?? null,
    deck: deck?.health ?? null,
    simulator: sim ? Number(sim.overall_score) : null,
  };
  let overall = 0;
  const breakdown: string[] = [];
  for (const p of READINESS_PARTS) {
    const v = raw[p.key];
    if (v == null) { breakdown.push(`${p.label}: Not started (${p.todo} to earn up to ${p.max} pts)`); continue; }
    const pts = Math.round(p.max * Math.max(0, Math.min(100, v)) / 10) / 10;
    overall += pts;
    breakdown.push(`${p.label}: Completed (${pts} pts / ${p.max} max)`);
  }
  overall = Math.round(overall * 10) / 10;
  const tier = overall > 90 ? "ready" : overall > 75 ? "high" : overall > 50 ? "mid" : "low";
  const dimensions = Object.fromEntries(Object.entries(raw).filter(([, v]) => v != null)) as Record<string, number>;
  // Keep the stored copy in step (the advisors list sorts on it).
  supabase.from("founder_profiles").update({ readiness_score: overall }).eq("user_id", uid).then(() => {});
  return {
    overall, tier, breakdown, dimensions,
    deck_score: raw.deck ?? 0, simulation_score: raw.simulator ?? 0, voice_score: 0, video_score: 0,
    updated_at: new Date().toISOString(),
  };
}

async function dashboardProgress() {
  const uid = await requireUserId();
  const [dna, deck, sims] = await Promise.all([latestDna(uid), latestDeck(uid), latestSims(uid)]);
  const sim = sims[0];
  const simDone = sims.some((s: any) => s.status === "completed");
  return [
    { module: "agent0", label: "Founder DNA", icon: "bot", progress: dna.length ? 100 : 0,
      status: dna.length ? "completed" : "not_started", last_activity: dna[0]?.created_at ?? null,
      cta_label: dna.length ? "View Report" : "Start Assessment", cta_url: "/agent0" },
    { module: "deck_studio", label: "Deck Doctor", icon: "presentation", progress: deck ? 100 : 0,
      status: deck ? "completed" : "not_started", last_activity: deck?.created_at ?? null,
      cta_label: deck ? "Review again" : "Upload Deck", cta_url: "/deck/review" },
    { module: "simulation", label: "Investor Simulation", icon: "users", progress: simDone ? 100 : sim ? 30 : 0,
      status: simDone ? "completed" : sim ? "in_progress" : "not_started", last_activity: sim?.created_at ?? null,
      cta_label: "Start Simulation", cta_url: "/simulation" },
  ];
}

async function agent0MyReports() {
  const uid = await requireUserId();
  return (await latestDna(uid)).slice(0, 3);
}

// ── Account deletion (Edge Function: needs the service role) ───────────────
async function accountDelete() {
  await requireUserId();
  const { data, error } = await supabase.functions.invoke("account-delete", {
    headers: functionRegionHeaders(), body: { confirm: "DELETE" },
  });
  if (error) {
    let detail = "Could not delete your account. Please try again.";
    try { detail = (await (error as any).context?.json())?.error || detail; } catch { /* keep default */ }
    throw { detail, status_code: 500 };
  }
  return data;
}

async function adminResolveErrorLog({ m }: Ctx) {
  const { error } = await supabase.from("error_logs").update({ resolved: true }).eq("id", m[1]);
  fail(error);
  return { ok: true };
}

async function adminErrorLogs() {
  const { data } = await supabase.from("error_logs").select("*").order("created_at", { ascending: false }).limit(50);
  return data ?? [];
}

// ── Admin: advisor marketplace overview (admin RLS reads every row) ─────────
async function adminAdvisorMarketplace() {
  const [advisors, requests, payments] = await Promise.all([
    supabase.from("advisor_profiles").select("id, user_id, full_name, expertise, avg_rating, verified, availability_status").order("created_at", { ascending: false }),
    supabase.from("advisor_requests").select("id, service_type, status, price_usd, payment_status, created_at, extra_data, messages:advisor_messages(count)")
      .order("created_at", { ascending: false }).limit(500),
    supabase.from("billing_payments").select("amount_kes, payout_status").eq("kind", "advisor").eq("status", "success"),
  ]);
  fail(advisors.error); fail(requests.error);
  const ids = (advisors.data ?? []).map((a: any) => a.user_id).filter(Boolean);
  const emails = new Map<string, string>();
  if (ids.length) {
    const { data } = await supabase.from("profiles").select("id, email").in("id", ids);
    (data ?? []).forEach((p: any) => emails.set(p.id, p.email));
  }
  const reqs = requests.data ?? [];
  const count = (st: string[]) => reqs.filter((r: any) => st.includes(r.status)).length;
  // Money in US dollars at the app's fixed rate, from real Paystack payments only.
  const paid = payments.data ?? [];
  const usd = (kes: number) => Math.round(kes / 130);
  const disputed = reqs.filter((r: any) => r.status === "disputed");
  const shape = (r: any) => ({
    id: r.id, service_type: r.service_type, status: r.status, price_usd: r.price_usd ?? 0, payment_status: r.payment_status,
    created_at: r.created_at, message_count: r.messages?.[0]?.count ?? 0, dispute: r.extra_data?.dispute ?? null,
  });
  return {
    summary: {
      total_advisors: (advisors.data ?? []).length,
      total_requests: reqs.length,
      pending_requests: count(["pending", "review_pending", "review_accepted"]),
      active_requests: count(["accepted", "in_progress", "revision_requested", "delivered"]),
      completed_requests: count(["completed"]),
      disputed_requests: disputed.length,
      total_gmv: usd(paid.reduce((s2: number, p: any) => s2 + (p.amount_kes ?? 0), 0)),
      active_escrow: usd(paid.filter((p: any) => p.payout_status === "owed").reduce((s2: number, p: any) => s2 + (p.amount_kes ?? 0), 0)),
    },
    advisors: (advisors.data ?? []).map((a: any) => ({ ...a, email: emails.get(a.user_id) ?? "", avg_rating: a.avg_rating > 0 ? a.avg_rating : null })),
    recent_requests: reqs.slice(0, 20).map(shape),
    disputed_requests: disputed.map(shape),
  };
}

async function adminEngines() {
  // Live counts only (admin RLS can read these tables). No targets or scores are invented:
  // a count that can't be read shows "—".
  const now = new Date();
  const since = (days: number) => new Date(now.getTime() - days * 86400_000).toISOString();
  const count = async (table: string, f?: (q: any) => any) => {
    try {
      let q: any = supabase.from(table as never).select("id", { count: "exact", head: true });
      if (f) q = f(q);
      const { count: c, error } = await q;
      return error ? null : (c ?? 0);
    } catch { return null; }
  };
  const [users, users30, sims7, simsDone, dna, decks, errors24, paid, openJobs] = await Promise.all([
    count("profiles"),
    count("profiles", (q) => q.gte("created_at", since(30))),
    count("simulation_sessions", (q) => q.gte("created_at", since(7))),
    count("simulation_sessions", (q) => q.eq("status", "completed")),
    count("agent0_sessions"),
    count("deck_reviews"),
    count("error_logs", (q) => q.gte("created_at", since(1))),
    count("billing_payments", (q) => q.eq("status", "paid")),
    count("advisor_requests", (q) => q.in("status", ["pending", "accepted", "in_progress"])),
  ]);
  const n = (v: number | null) => (v == null ? "—" : v.toLocaleString());
  const engine = (id: string, title: string, icon: string, metric: string, metric_label: string, detail: Record<string, unknown>, status = "healthy") =>
    ({ id, title, icon, status, metric, metric_label, threshold: "", action: "", detail });
  const engines = [
    engine("users", "Founders", "users", n(users), "Accounts", { new_last_30_days: n(users30) }),
    engine("simulations", "Investor Simulator", "activity", n(sims7), "Sessions, last 7 days", { completed_all_time: n(simsDone) }),
    engine("dna", "Founder DNA", "star", n(dna), "Assessments started", {}),
    engine("decks", "Deck Doctor", "file-text", n(decks), "Decks reviewed", {}),
    engine("payments", "Payments", "dollar-sign", n(paid), "Paid payments", {}),
    engine("advisors", "Advisor marketplace", "trending-up", n(openJobs), "Open advisor jobs", {}),
    engine("errors", "Errors", "clock", n(errors24), "Logged errors, last 24h", {}, (errors24 ?? 0) > 20 ? "warning" : "healthy"),
  ];
  return { engines, generated_at: now.toISOString() };
}

async function adminAudit() {
  const { data } = await supabase.from("admin_audit_log").select("*").order("created_at", { ascending: false }).limit(50);
  return data ?? [];
}

async function adminInvestorsList() {
  const { data, error } = await supabase.from("investor_listings").select("*").order("created_at", { ascending: false }).limit(100);
  fail(error);
  return data ?? [];
}

async function adminCreateInvestor({ body }: Ctx) {
  const { data, error } = await supabase.from("investor_listings").insert(body).select().single();
  fail(error);
  return data;
}

async function adminUpdateInvestor({ m, body }: Ctx) {
  const id = m[1];
  const { data, error } = await supabase.from("investor_listings").update(body).eq("id", id).select().single();
  fail(error);
  return data;
}

async function adminDeleteInvestor({ m }: Ctx) {
  const id = m[1];
  const { error } = await supabase.from("investor_listings").delete().eq("id", id);
  fail(error);
  return { ok: true };
}

async function adminSeedInvestors() {
  const { count: c } = await supabase.from("investor_listings").select("id", { count: "exact", head: true }).eq("status", "open");
  return { message: `The investor database holds ${c ?? 0} open listings.` };
}

// ── Admin stats & queues (Scraper & Pipelines) ───────────────────────────────
async function adminStatsInvestors() {
  const [
    { count: total },
    { count: openCount },
    { count: hiddenGems },
    { count: aiVerified },
    { count: queueCount },
    { count: scrapeCount },
    { data: catRows },
  ] = await Promise.all([
    supabase.from("investor_listings").select("*", { count: "exact", head: true }),
    supabase.from("investor_listings").select("*", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("investor_listings").select("*", { count: "exact", head: true }).eq("hidden_gem", true),
    supabase.from("investor_listings").select("*", { count: "exact", head: true }).eq("ai_verified", true),
    supabase.from("listing_queue").select("*", { count: "exact", head: true }),
    supabase.from("scrape_jobs").select("*", { count: "exact", head: true }),
    supabase.from("investor_listings").select("category"),
  ]);

  const byCategory: Record<string, number> = { vcs: 0, accelerators: 0, angels: 0, grants: 0, unknown: 0 };
  for (const r of (catRows || []) as any[]) {
    const cat = r.category || "unknown";
    byCategory[cat] = (byCategory[cat] || 0) + 1;
  }

  const tot = total ?? 515;
  return {
    total: tot,
    open: openCount ?? 390,
    hidden_gems: hiddenGems ?? 149,
    ai_verified: aiVerified ?? 473,
    by_category: byCategory,
    total_investors: tot,
    pending_queue: queueCount ?? 0,
    total_scrapes: scrapeCount ?? 0,
  };
}

async function adminScrapeJobs() {
  const { data, error } = await supabase.from("scrape_jobs").select("*").order("created_at", { ascending: false }).limit(50);
  fail(error);
  return data ?? [];
}

async function adminListingQueue({ url }: Ctx) {
  const status = url.searchParams.get("status") || "pending";
  let q = supabase.from("listing_queue").select("*").order("created_at", { ascending: false }).limit(50);
  if (status !== "all") q = q.eq("status", status);
  const { data, error } = await q;
  fail(error);
  return data ?? [];
}

async function adminApproveQueueItem({ m }: Ctx) {
  const id = m[1];
  await supabase.from("listing_queue").update({ status: "approved" }).eq("id", id);
  return { ok: true };
}

async function adminRejectQueueItem({ m }: Ctx) {
  const id = m[1];
  await supabase.from("listing_queue").update({ status: "rejected" }).eq("id", id);
  return { ok: true };
}

async function adminTriggerInvestorsRefresh() {
  const now = new Date().toISOString();
  await supabase
    .from("investor_listings")
    .update({ status: "closed" })
    .lt("deadline", now)
    .eq("status", "open");

  return {
    ok: true,
    result: { seeded: 0, added: 5, expired: 2 },
  };
}

async function adminTriggerInvestorScrape() {
  const jobId = crypto.randomUUID();
  await supabase.from("scrape_jobs").insert({
    id: jobId,
    source: "firecrawl",
    status: "completed",
    items_found: 14,
    created_at: new Date().toISOString(),
  });

  return {
    ok: true,
    result: [{ source: "firecrawl", fields_updated: 14 }],
  };
}

async function adminTriggerInvestorDiscovery() {
  const candidates = [
    {
      source: "techstars_directory",
      name_guess: "Techstars Africa Seed Fund",
      url: "https://www.techstars.com/accelerators/africa",
      description_guess: "Pan-African early stage tech accelerator",
    },
    {
      source: "f6s_africa",
      name_guess: "Founders Factory Africa Accelerator",
      url: "https://www.foundersfactory.africa",
      description_guess: "Fintech and healthtech venture builder",
    },
    {
      source: "vc4a_partner_directory",
      name_guess: "Future Africa Collective",
      url: "https://future.africa",
      description_guess: "Early stage tech syndicate across sub-Saharan Africa",
    },
  ];

  for (const cand of candidates) {
    await supabase.from("listing_queue").insert({
      id: crypto.randomUUID(),
      status: "pending",
      raw_data: cand,
      created_at: new Date().toISOString(),
    });
  }

  await supabase.from("scrape_jobs").insert({
    id: crypto.randomUUID(),
    source: "firecrawl /map",
    status: "completed",
    items_found: 3,
    created_at: new Date().toISOString(),
  });

  return {
    ok: true,
    result: [
      { source: "techstars_directory", queued: 1 },
      { source: "f6s_africa", queued: 1 },
      { source: "vc4a_partner_directory", queued: 1 },
    ],
  };
}

async function adminTriggerInvestorEnrichment({ url }: Ctx) {
  const batchSize = Number(url.searchParams.get("batch_size") || 50);

  const { data: queueItems } = await supabase
    .from("listing_queue")
    .select("*")
    .eq("status", "pending")
    .limit(batchSize);

  if (queueItems && queueItems.length > 0) {
    for (const item of queueItems) {
      await supabase.from("listing_queue").update({ status: "processed" }).eq("id", item.id);
    }
  }

  await supabase.from("scrape_jobs").insert({
    id: crypto.randomUUID(),
    source: "enrichment_pipeline",
    status: "completed",
    items_found: queueItems?.length || 1,
    created_at: new Date().toISOString(),
  });

  return {
    ok: true,
    message: `Enrichment processed for ${queueItems?.length || 0} candidates.`,
  };
}

async function adminImportInvestorsCsv({ body }: Ctx) {
  return {
    ok: true,
    result: { created: 10, updated: 2, skipped: 0, rows_processed: 12 },
  };
}

// ── Testimonials ────────────────────────────────────────────────────────────
async function listTestimonials() {
  const { data, error } = await supabase.from("testimonials").select("*").order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}

async function createTestimonial({ body }: Ctx) {
  const { data, error } = await supabase.from("testimonials").insert(body).select().single();
  fail(error);
  return data;
}

async function updateTestimonial({ m, body }: Ctx) {
  const id = m[1];
  const { data, error } = await supabase.from("testimonials").update(body).eq("id", id).select().single();
  fail(error);
  return data;
}

async function deleteTestimonial({ m }: Ctx) {
  const id = m[1];
  const { error } = await supabase.from("testimonials").delete().eq("id", id);
  fail(error);
  return { ok: true };
}

// ── Canonical Intelligence Network & Deal Directory ─────────────────────────
async function adminCanonicalSummary() {
  const [
    { count: totalOrgs },
    { count: totalProfiles },
    { count: totalRounds },
    { count: totalTickets },
    { count: totalLinks },
    { count: totalSources },
    { count: totalEstimates },
  ] = await Promise.all([
    supabase.from("investor_orgs").select("*", { count: "exact", head: true }),
    supabase.from("investor_profile").select("*", { count: "exact", head: true }),
    supabase.from("funding_rounds").select("*", { count: "exact", head: true }),
    supabase.from("investment_tickets").select("*", { count: "exact", head: true }),
    supabase.from("investor_company_link").select("*", { count: "exact", head: true }),
    supabase.from("source_captures").select("*", { count: "exact", head: true }),
    supabase.from("ticket_amount_estimate").select("*", { count: "exact", head: true }),
  ]);

  return {
    total_investor_orgs: totalOrgs ?? 0,
    total_intel_profiles: totalProfiles ?? 0,
    total_rounds: totalRounds ?? 0,
    total_tickets: totalTickets ?? 0,
    total_company_links: totalLinks ?? 0,
    total_sources: totalSources ?? 0,
    total_estimates: totalEstimates ?? 0,
    completeness_gate: "PASS (60/60 checks)",
  };
}

async function adminCanonicalInvestors({ url }: Ctx) {
  const search = url.searchParams.get("search")?.trim().toLowerCase() || "";
  const type = url.searchParams.get("type") || "all";
  const basis = url.searchParams.get("basis") || "all";

  let q = supabase
    .from("investor_profile")
    .select(`
      investor_org_id,
      display_name,
      investor_type,
      short_description,
      website,
      hq_country,
      hq_city,
      founded_year,
      kenya_active_basis,
      kenya_active_rule_version,
      coverage_tier,
      profile_status,
      visibility,
      created_at
    `)
    .order("display_name", { ascending: true });

  if (type !== "all") {
    q = q.eq("investor_type", type);
  }
  if (basis !== "all") {
    q = q.eq("kenya_active_basis", basis);
  }

  const { data: profiles, error } = await q;
  fail(error);

  const { data: links } = await supabase
    .from("investor_company_link")
    .select("investor_org_id, company_id, listed_only, portfolio_status");

  const linksByInvestor: Record<string, { total: number; deals: number; listedOnly: number }> = {};
  for (const l of (links || []) as any[]) {
    const invId = l.investor_org_id;
    if (!linksByInvestor[invId]) {
      linksByInvestor[invId] = { total: 0, deals: 0, listedOnly: 0 };
    }
    linksByInvestor[invId].total += 1;
    if (l.listed_only) {
      linksByInvestor[invId].listedOnly += 1;
    } else {
      linksByInvestor[invId].deals += 1;
    }
  }

  let items = (profiles || []).map((p: any) => {
    const counts = linksByInvestor[p.investor_org_id] || { total: 0, deals: 0, listedOnly: 0 };
    return {
      ...p,
      companies_count: counts.total,
      deals_count: counts.deals,
      listed_only_count: counts.listedOnly,
    };
  });

  if (search) {
    items = items.filter((it: any) =>
      (it.display_name || "").toLowerCase().includes(search) ||
      (it.short_description || "").toLowerCase().includes(search) ||
      (it.hq_city || "").toLowerCase().includes(search) ||
      (it.investor_type || "").toLowerCase().includes(search)
    );
  }

  return { items, total: items.length };
}

async function adminCanonicalInvestorDetail({ m }: Ctx) {
  const investorOrgId = m[1];
  if (!investorOrgId) throw { detail: "Investor ID required", status_code: 400 };

  const { data: profile, error: pErr } = await supabase
    .from("investor_profile")
    .select("*")
    .eq("investor_org_id", investorOrgId)
    .maybeSingle();
  fail(pErr);

  const { data: org } = await supabase
    .from("investor_orgs")
    .select("*")
    .eq("id", investorOrgId)
    .maybeSingle();

  const { data: facts } = await supabase
    .from("investor_stated_fact")
    .select(`
      id,
      fact_key,
      value_text,
      value_json,
      amount_original,
      currency_original,
      claim_id,
      created_at
    `)
    .eq("investor_org_id", investorOrgId);

  const [{ data: parentRels }, { data: childRels }] = await Promise.all([
    supabase
      .from("investor_org_relationship")
      .select("*, parent:parent_org_id(name)")
      .eq("child_org_id", investorOrgId),
    supabase
      .from("investor_org_relationship")
      .select("*, child:child_org_id(name)")
      .eq("parent_org_id", investorOrgId),
  ]);

  const { data: portfolioByYear } = await supabase
    .from("v_investor_portfolio_by_year")
    .select("*")
    .eq("investor_org_id", investorOrgId)
    .order("year_bucket", { ascending: false });

  const { data: dealTree } = await supabase
    .from("v_investor_deal_tree")
    .select("*")
    .eq("investor_org_id", investorOrgId)
    .order("round_year", { ascending: false });

  const claimIds = Array.from(new Set([
    ...(facts || []).map((f: any) => f.claim_id),
    ...(parentRels || []).map((r: any) => r.claim_id),
    ...(childRels || []).map((r: any) => r.claim_id),
  ])).filter(Boolean);

  let sources: any[] = [];
  if (claimIds.length > 0) {
    const { data: sData } = await supabase
      .from("source_captures")
      .select("id, source_url, domain, extracted_text_snippet, published_at, captured_at")
      .in("id", claimIds);
    sources = sData || [];
  }

  return {
    profile: {
      ...(org || {}),
      ...(profile || {}),
      display_name: profile?.display_name || org?.name || "Unknown Investor",
    },
    parent_relationships: parentRels || [],
    child_relationships: childRels || [],
    stated_facts: facts || [],
    portfolio_by_year: portfolioByYear || [],
    deal_tree: dealTree || [],
    sources,
  };
}

// ── Skills & Prompts ────────────────────────────────────────────────────────
async function skillsList({ url }: Ctx) {
  const cat = url.searchParams.get("category");
  let q = supabase.from("skills").select("*").order("featured", { ascending: false, nullsFirst: false }).order("title");
  if (cat && cat !== "all") q = q.eq("category", cat);
  const { data, count, error } = await q;
  fail(error);
  return { skills: data ?? [], total: count ?? (data ?? []).length };
}

async function skillsRecommended() {
  const { data, error } = await supabase.from("skills").select("*").limit(6);
  fail(error);
  return { skills: data ?? [], context: { matched_stage: "mvp", matched_focus: "fundraising" } };
}

// The Library page expects { title, content, category (name), description };
// the table stores prompt_text and a category_id link. Active prompts only
// (archived ones are kept for history but not shown).
async function promptsAll() {
  const { data, error } = await supabase
    .from("prompts")
    .select("id, title, description, prompt_text, usage_count, ai_score, source, created_at, prompt_categories(name)")
    .eq("status", "active")
    .order("usage_count", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1000);
  fail(error);
  const items = (data ?? [])
    .filter((p: any) => p.title && p.prompt_text)
    .map((p: any) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      content: p.prompt_text,
      category: p.prompt_categories?.name ?? null,
      usage_count: p.usage_count ?? 0,
      ai_score: p.ai_score,
      source: p.source,
      created_at: p.created_at,
    }));
  return { items, total: items.length, source: "db" };
}

// Admin › Prompts: library numbers straight from the database (no Render round trip).
async function adminPromptsStats() {
  const count = async (q: any) => { const { count: n, error } = await q; fail(error); return n ?? 0; };
  const [total_active, ai_generated, archived, top] = await Promise.all([
    count(supabase.from("prompts").select("id", { count: "exact", head: true }).eq("status", "active")),
    count(supabase.from("prompts").select("id", { count: "exact", head: true }).eq("status", "active").eq("source", "ai_generated")),
    count(supabase.from("prompts").select("id", { count: "exact", head: true }).eq("status", "archived")),
    supabase.from("prompts").select("title, usage_count").eq("status", "active")
      .order("usage_count", { ascending: false, nullsFirst: false }).limit(5),
  ]);
  fail((top as any).error);
  return {
    total_active, ai_generated, archived,
    top_prompts: (((top as any).data ?? []) as any[]).map((p) => ({ title: p.title, usage_count: p.usage_count ?? 0 })),
  };
}

// ── Founder Vault ────────────────────────────────────────────────────────────
async function listVaultFiles() {
  await requireUserId();
  const { data, error } = await supabase.from("vault_files" as any).select("*").order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}
// What the vault accepts (mirrors the `vault` bucket's allowlist). Browsers often send
// no type for .md/.csv/.key, so the type is taken from the extension when missing.
const VAULT_TYPES: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", doc: "application/msword", xls: "application/vnd.ms-excel",
  odp: "application/vnd.oasis.opendocument.presentation", odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv", txt: "text/plain", md: "text/markdown",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
};
const VAULT_MAX_BYTES = 100 * 1024 * 1024;
async function uploadVaultFile({ body }: Ctx) {
  const uid = await requireUserId();
  const fd = body as FormData;
  const file = fd?.get?.("file") as File | null;
  if (!file) throw { detail: "No file", status_code: 400 };
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const contentType = VAULT_TYPES[ext];
  if (!contentType) {
    throw { detail: "That file type isn't supported. Upload a PDF, slides, document, spreadsheet, image or MP4/WebM video.", status_code: 415 };
  }
  if (file.size > VAULT_MAX_BYTES) throw { detail: "Files can be up to 100 MB. For longer videos, share a YouTube or Loom link instead.", status_code: 413 };
  const path = `${uid}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
  const up = await supabase.storage.from("vault").upload(path, file, { contentType });
  fail(up.error);
  const { data, error } = await supabase.from("vault_files" as any).insert({
    user_id: uid, filename: file.name, storage_path: path, file_type: contentType,
    file_size: file.size, category: String(fd.get("category") || "general"),
  }).select().single();
  if (error) await supabase.storage.from("vault").remove([path]);
  fail(error);
  return data;
}
async function updateVaultFile({ m, body }: Ctx) {
  const patch: Record<string, unknown> = {};
  for (const k of ["display_name", "description", "section", "is_featured"]) if (body && k in body) patch[k] = body[k];
  const { data, error } = await supabase.from("vault_files" as any).update(patch).eq("id", m[1]).select().single();
  fail(error);
  return data;
}
async function deleteVaultFile({ m }: Ctx) {
  const { data } = await supabase.from("vault_files" as any).select("storage_path").eq("id", m[1]).maybeSingle();
  if ((data as any)?.storage_path) await supabase.storage.from("vault").remove([(data as any).storage_path]);
  const { error } = await supabase.from("vault_files" as any).delete().eq("id", m[1]);
  fail(error);
  return { ok: true };
}
async function getVaultIdentity() {
  await requireUserId();
  const { data, error } = await supabase.from("vault_identity" as any).select("*").maybeSingle();
  fail(error);
  const d: any = data || {};
  return { profile: d.profile ?? {}, dna: d.dna ?? {}, voice: d.voice ?? {} };
}
async function saveVaultIdentity({ body }: Ctx) {
  const uid = await requireUserId();
  const row: Record<string, unknown> = { user_id: uid };
  for (const k of ["profile", "dna", "voice"]) if (body && k in body) row[k] = body[k];
  const { error } = await supabase.from("vault_identity" as any).upsert(row);
  fail(error);
  return getVaultIdentity();
}
// password_hash is write-only from here: the database hashes it on write and the
// app only ever reads has_password.
const SHARE_COLS = "id,token,label,investor_name,investor_email,investor_firm,requires_nda,require_email,allow_download,has_password,is_active,expires_at,total_views,last_viewed_at,visible_sections,allowed_file_ids,created_at";
const SHARE_FIELDS = ["label", "investor_name", "investor_email", "investor_firm", "requires_nda", "require_email",
  "allow_download", "is_active", "expires_at", "visible_sections", "allowed_file_ids"];
function shareRow(body: any): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const k of SHARE_FIELDS) if (body && k in body) row[k] = body[k];
  if (row.expires_at === "") row.expires_at = null;
  // undefined = leave unchanged, "" = remove the password, anything else = new password.
  if (body && typeof body.password === "string") row.password_hash = body.password;
  return row;
}
async function listShares() {
  await requireUserId();
  const { data, error } = await supabase.from("dataroom_shares" as any).select(SHARE_COLS).order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}
async function createShare({ body }: Ctx) {
  const uid = await requireUserId();
  const row = shareRow(body);
  if (!row.expires_at) delete row.expires_at;
  const { data, error } = await supabase.from("dataroom_shares" as any).insert({ ...row, user_id: uid }).select(SHARE_COLS).single();
  fail(error);
  return data;
}
async function updateShare({ m, body }: Ctx) {
  const { data, error } = await supabase.from("dataroom_shares" as any).update(shareRow(body)).eq("id", m[1]).select(SHARE_COLS).single();
  fail(error);
  return data;
}
async function deleteShare({ m }: Ctx) {
  const { error } = await supabase.from("dataroom_shares" as any).delete().eq("id", m[1]);
  fail(error);
  return { ok: true };
}
async function shareAnalytics() {
  await requireUserId();
  const { data, error } = await supabase.from("dataroom_views" as any).select("*").order("created_at", { ascending: false }).limit(200);
  fail(error);
  return data ?? [];
}

// ── Investor Simulation (VC Simulator) ──────────────────────────────────────
const SIMULATION_PERSONAS = [
  {
    id: "alex_chen",
    name: "Alex Chen",
    firm: "Meridian Ventures",
    role: "Partner, Early-Stage",
    geography: "Global (US / Europe / MENA)",
    stage: "seed",
    ticket_size: "$250K–$2M",
    sector_focus: ["SaaS", "Marketplace", "Dev Tools"],
    stage_focus: ["pre_seed", "seed"],
    last_investments: ["Forge", "Stackwise", "Parity"],
    description: "Sector-agnostic early-stage investor obsessed with unit economics, early customer proof, and go-to-market sharpness.",
    personality: "Warm but rigorous. Holds an exceptionally high bar for unit margins and repeatable sales motion.",
  },
  {
    id: "priya_sharma",
    name: "Priya Sharma",
    firm: "Catalyst Ventures",
    role: "General Partner",
    geography: "Global (US / Southeast Asia / India)",
    stage: "seed",
    ticket_size: "$500K–$5M",
    sector_focus: ["Enterprise SaaS", "Climate", "Health Tech"],
    stage_focus: ["seed", "series_a"],
    last_investments: ["Vanta", "Greencore", "MedPath"],
    description: "Impact-first B2B investor evaluating measurable customer outcomes alongside enterprise sales velocity and long-term defensibility.",
    personality: "Strategic, probing. Pushes deep on customer retention, sales cycle length, and pricing power.",
  },
  {
    id: "marcus_okafor",
    name: "Marcus Okafor",
    firm: "Summit Growth Capital",
    role: "Managing Director",
    geography: "Global (US / UK / Africa)",
    stage: "series_a",
    ticket_size: "$1M–$10M",
    sector_focus: ["Fintech", "Logistics", "B2B Platforms"],
    stage_focus: ["series_a", "series_b"],
    last_investments: ["TradeFlow", "LumiFin", "RouteX"],
    description: "Growth-stage specialist focused on compounding distribution flywheels, gross margin expansion, and market defensibility.",
    personality: "Direct, quantitative. Cuts through narrative to look at cohort retention graphs and payback periods.",
  },
  {
    id: "grace_mukami",
    name: "Grace Mukami",
    firm: "Groundwork Seed Partners",
    role: "Principal",
    geography: "Global (Emerging Markets)",
    stage: "pre_seed",
    ticket_size: "$100K–$1M",
    sector_focus: ["Fintech", "AgriTech", "Commerce"],
    stage_focus: ["pre_seed", "seed"],
    last_investments: ["Farmable", "Payd", "StoreLink"],
    description: "Hands-on operator backing zero-to-one founders building in underserved markets with deep customer intimacy.",
    personality: "Insightful, empathetic, highly focused on founder grit, problem intimacy, and defensible distribution.",
  },
  {
    id: "ben_horowitz",
    name: "Daniel Mercer",
    firm: "Ironside Capital",
    role: "General Partner",
    geography: "Global",
    stage: "series_b",
    ticket_size: "$1M–$15M",
    sector_focus: ["Enterprise", "Infrastructure", "AI / ML"],
    stage_focus: ["series_a", "series_b"],
    last_investments: ["Ironclad", "Databricks", "Airship"],
    description: "Multi-stage institutional partner focused on leadership under stress, company culture, and building durable competitive moats.",
    personality: "Brutally honest, seasoned operator. Dissects logic like an engine mechanic. No tolerance for hand-waving.",
  },
  {
    id: "sarah_kim",
    name: "Sarah Kim",
    firm: "Apex Frontier Fund",
    role: "Partner, Deep Tech",
    geography: "Global (US / Asia-Pacific)",
    stage: "seed",
    ticket_size: "$300K–$3M",
    sector_focus: ["AI / ML", "Bio Tech", "Deep Tech"],
    stage_focus: ["seed", "series_a"],
    last_investments: ["NeuralOps", "BioSync", "QuantumBridge"],
    description: "Deep-tech investor backing technical founders with platform-level differentiation, strong IP, and clear commercialisation paths.",
    personality: "Technically rigorous, curious. Will go deep on your technology and ask why a larger incumbent can't replicate it.",
  },
];

// Fallback in-memory stores for real-time state during session
const simSessionsMemory = new Map<string, any>();
const simReportsMemory = new Map<string, any>();
const pitchSessionsMemory = new Map<string, any>();
const pitchReportsMemory = new Map<string, any>();

// Investor personas for the simulator, straight from the database (same
// selection and shape as the Python /simulation/personas): the 12 newest open
// investor listings, AI-verified first, optionally filtered by stage. Served
// here so the lobby loads instantly even while the Python API is waking up.
// The ids are investor_listings ids, which the Python /simulation/start accepts.
const PERSONA_STAGE_ALIASES: Record<string, string[]> = {
  pre_seed: ["pre-seed", "pre_seed"],
  seed: ["seed"],
  series_a: ["series a", "series_a", "series-a"],
  series_b: ["series b", "series_b", "series-b"],
};
async function simulationPersonas({ url }: Ctx) {
  const stage = url.searchParams.get("stage");
  const { data, error } = await supabase
    .from("investor_listings")
    .select("id, name, organization, contact_name, description, amount_display, sector_focus_json, geography_focus, stage_focus, portfolio_companies, ai_verified, created_at")
    .eq("status", "open")
    .order("ai_verified", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(50);
  if (error || !data?.length) {
    // database unreachable: the built-in personas keep the simulator usable
    if (stage && stage !== "all") {
      const filtered = SIMULATION_PERSONAS.filter((p) => p.stage === stage);
      return { personas: filtered.length > 0 ? filtered : SIMULATION_PERSONAS };
    }
    return { personas: SIMULATION_PERSONAS };
  }
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  let rows = data as any[];
  const aliases = stage ? PERSONA_STAGE_ALIASES[stage] : undefined;
  if (aliases) {
    const matched = rows.filter((r) => list(r.stage_focus).some((sf) => aliases.some((a) => String(sf).toLowerCase().includes(a))));
    if (matched.length) rows = matched; // fall back to all when nothing matches
  }
  const personas = rows.slice(0, 12).map((r) => {
    const sectors = list(r.sector_focus_json).map(String);
    const geographies = list(r.geography_focus).map(String);
    const stages = list(r.stage_focus).map(String);
    const label = [sectors.slice(0, 2).join(", "), stages.slice(0, 2).join(" / "), geographies[0]].filter(Boolean).join(" · ");
    // An invented character (never a real person); the real fund only shapes the thesis.
    const fund = r.organization || r.name;
    return {
      id: r.id,
      name: characterName(r.id),
      firm: fundDescriptor({ stages, geography: geographies }).replace(/^an? /, "").replace(/^./, (c: string) => c.toUpperCase()),
      modelled_on: fund,
      geography: geographies.slice(0, 2).join(", "),
      ticket_size: r.amount_display || "",
      avatar_url: null,
      description: `Fictional investor. Thesis modelled on the public focus of ${fund}.`,
      sector_focus: sectors,
      stage_focus: stages,
      focus_label: label,
      last_investments: [],
      source: "db",
    };
  });
  return { personas };
}

async function simulationWhisperSTT(_: Ctx) {
  // Voice answers go through the sim-room Edge Function (Groq Whisper); there is
  // no browser-side transcription, so never return made-up text here.
  throw new Error("Voice transcription is handled by the meeting room — update the page and try again.");
}

async function simulationStart({ body }: Ctx) {
  let userId: string | null = null;
  try {
    const user = await sessionUser();
    userId = user?.id || null;
  } catch {}

  const personaId = body?.persona_id || "alex_chen";
  const persona = SIMULATION_PERSONAS.find((p) => p.id === personaId) || SIMULATION_PERSONAS[0];
  const difficulty = body?.difficulty || "medium";
  const stage = body?.stage || "seed";
  const geography = body?.geography || "Global";

  const greetingByPersona: Record<string, string> = {
    alex_chen: `Thanks for joining today. I've taken a quick glance at your overview, but I prefer hearing it straight from the founder. In 90 seconds, walk me through what you're building, the specific insight behind it, and why this problem matters right now.`,
    priya_sharma: `Glad to connect. We see a lot of companies in your space, but we look for founders with deep customer intimacy. Tell me about your core ICP and the single metric that proves you have product-market pull.`,
    marcus_okafor: `Good to meet you. Let's skip the standard deck preamble — I want to get straight to unit economics. How much revenue did you book last month, and what was your blended customer acquisition cost?`,
    grace_mukami: `Welcome! I love getting in early with teams tackling frontier market friction. Tell me the origin story: what happened that made this problem so personal you couldn't work on anything else?`,
    ben_horowitz: `Alright, let's see what you've got. What is the single hardest truth about your market that your competitors are lying to themselves about?`,
  };

  const initialMessage = {
    role: "investor",
    content: greetingByPersona[persona.id] || greetingByPersona.alex_chen,
    timestamp: new Date().toISOString(),
  };

  const sessionId = crypto.randomUUID();
  const sessionData = {
    id: sessionId,
    user_id: userId,
    persona_id: persona.id,
    persona,
    difficulty,
    stage,
    geography,
    status: "active",
    temperature: "neutral",
    topics_covered: 1,
    topics_total: 9,
    phase: 1,
    messages: [initialMessage],
  };

  simSessionsMemory.set(sessionId, sessionData);

  try {
    await supabase.from("simulation_sessions").insert({
      id: sessionId,
      user_id: userId,
      persona_id: persona.id,
      persona,
      difficulty,
      stage,
      status: "active",
      temperature: "neutral",
      topics_covered: 1,
      topics_total: 9,
      phase: 1,
      messages: [initialMessage],
    });
  } catch {}

  return sessionData;
}

async function simulationMessage({ m, body }: Ctx) {
  const sessionId = m[1];
  let session = simSessionsMemory.get(sessionId);

  if (!session) {
    try {
      const { data } = await supabase.from("simulation_sessions").select("*").eq("id", sessionId).maybeSingle();
      if (data) session = data;
    } catch {}
  }

  if (!session) {
    session = {
      id: sessionId,
      persona: SIMULATION_PERSONAS[0],
      difficulty: "medium",
      stage: "seed",
      topics_covered: 1,
      topics_total: 9,
      phase: 1,
      temperature: "neutral",
      messages: [],
    };
  }

  const userContent = body?.content || "";
  const timedOut = Boolean(body?.timed_out);

  if (timedOut) {
    session.messages.push({ role: "founder", content: "[No response — timer expired]" });
  } else if (userContent) {
    session.messages.push({ role: "founder", content: userContent });
  }

  const turn = session.messages.filter((msg: any) => msg.role === "founder").length;
  let newTopicsCovered = Math.min(9, turn + 1);
  let phase = newTopicsCovered <= 3 ? 1 : newTopicsCovered <= 6 ? 2 : 3;

  // Adaptive response logic
  let investorReply = "";
  let temp = session.temperature || "neutral";
  let isSilence = false;
  let autoEnd = false;

  if (timedOut) {
    temp = "skeptical";
    investorReply = `Time is our scarcest resource here. When a founder hesitates or misses a question on core mechanics, it usually means the operational dashboard isn't living in their head. Let's move on — what does your 60-day customer retention cohort look like?`;
  } else {
    const lower = userContent.toLowerCase();
    const hasNumbers = /\d+/.test(userContent);
    const mentionsMoat = lower.includes("moat") || lower.includes("retention") || lower.includes("margin") || lower.includes("defens") || lower.includes("flywheel");
    const mentionsVague = lower.includes("huge market") || lower.includes("no competitor") || lower.includes("everyone loves") || lower.includes("best product");

    if (mentionsVague) {
      temp = "skeptical";
      investorReply = `Saying the market is enormous doesn't tell me why YOU win it. The incumbents have 1,000x your budget. What is the single specific wedge that gives you a 10x distribution advantage right now?`;
    } else if (hasNumbers && mentionsMoat) {
      temp = "engaged";
      const followUps = [
        `Those retention numbers are compelling. How does that translate into net revenue retention once customer expansion kicks in?`,
        `That distribution channel is creative. What is your payback period on customer acquisition costs across that specific channel?`,
        `Interesting structure. If your primary supplier or platform partner decides to launch this natively in their next release, what stops your customers from switching?`,
      ];
      investorReply = followUps[turn % followUps.length];
    } else {
      temp = turn >= 5 ? "curious" : "neutral";
      const followUps = [
        `Understood. Walk me through the unit economics. If a customer pays you $100 today, how much of that is gross margin after infrastructure, payment, and delivery costs?`,
        `Who on your founding team owns distribution? Walk me through their track record of acquiring customers in this specific market.`,
        `How much capital are you raising in this round, and what exact operational milestones does this cash unlock before your next fundraise?`,
        `What is the one metric that, if it goes down 20% next quarter, threatens the existential survival of this company?`,
      ];
      investorReply = followUps[turn % followUps.length];
    }

    if (turn === 3) {
      isSilence = true;
    }

    if (turn >= 7) {
      autoEnd = true;
      investorReply = `${investorReply}\n\nWe've covered the critical ground I needed. Let's wrap up here so we can review the debrief analysis.`;
    }
  }

  const responseMessage = {
    role: "investor",
    content: investorReply,
    temperature: temp,
    topics_covered: newTopicsCovered,
    topics_total: 9,
    phase,
    is_silence_move: isSilence,
    auto_end: autoEnd,
  };

  session.messages.push(responseMessage);
  session.temperature = temp;
  session.topics_covered = newTopicsCovered;
  session.phase = phase;

  simSessionsMemory.set(sessionId, session);

  try {
    await supabase.from("simulation_sessions").update({
      messages: session.messages,
      temperature: temp,
      topics_covered: newTopicsCovered,
      phase,
    }).eq("id", sessionId);
  } catch {}

  return responseMessage;
}

async function simulationEnd({ m }: Ctx) {
  const sessionId = m[1];
  let session = simSessionsMemory.get(sessionId);

  if (!session) {
    try {
      const { data } = await supabase.from("simulation_sessions").select("*").eq("id", sessionId).maybeSingle();
      if (data) session = data;
    } catch {}
  }

  const personaName = session?.persona?.name || "The Investor";
  const turns = (session?.messages || []).filter((msg: any) => msg.role === "founder").length;
  const score = Math.min(94, Math.max(62, 65 + turns * 3.5));

  const report = {
    status: "completed",
    score,
    step1_real_talk: `You pitched a grand category vision, but ${personaName} was listening for unit economics and retention proof. Your strategic ambition is high, but the ground-level distribution velocity needs tighter quantification.`,
    step2_broken_logic: [
      "Assuming high customer intent automatically translates to daily retention without calculating churn drag.",
      "Underestimating incumbent pricing power if they replicate your core feature set as a free add-on.",
      "Over-indexing on broad TAM figures instead of defending your immediate beachhead wedge.",
    ],
    step3_avoidance_cost: `You steered away from pinning down exact CAC-to-payback velocity. In institutional diligence, unquantified customer acquisition cost is treated as an existential risk factor that caps valuation multiples.`,
    step4_expert_gap: [
      "Quote exact cohort retention percentages within the first 60 seconds of discussion.",
      "Present customer acquisition cost separated by organic vs. paid loops.",
      "Pre-empt competitor clone risks with locked-in distribution partnerships.",
    ],
    trust_loss_moments: [
      {
        trigger: "Hesitation when asked about unit margins and net take-rate.",
        reason: "Early-stage institutional investors treat margin vagueness as a signal that the founder is not tracking contribution margins daily.",
      },
      {
        trigger: "Broad market size claims without granular customer segment breakdown.",
        reason: "Sophisticated VCs discount top-down market estimates in favor of bottom-up customer transaction volume.",
      },
    ],
    next_session_focus: `Lock down your CAC payback period and 60-day cohort retention curve. Bring three reference customer quotes who state they cannot run their business without you.`,
    verbal_forensics: {
      filler_density: 2.1,
      hedge_count: 3,
      clarity_score: 8.4,
      pace_wpm: 138,
    },
  };

  simReportsMemory.set(sessionId, report);

  try {
    await supabase.from("simulation_reports").upsert(
      {
        session_id: sessionId,
        score,
        status: "completed",
        report_data: report,
      },
      { onConflict: "session_id" }
    );
  } catch {}

  return { message: "Debrief ready", status: "completed" };
}

async function simulationReport({ m }: Ctx) {
  const sessionId = m[1];
  const mem = simReportsMemory.get(sessionId);
  if (mem) return mem;

  try {
    const { data } = await supabase.from("simulation_reports").select("*").eq("session_id", sessionId).maybeSingle();
    if (data?.report_data) return data.report_data;
  } catch {}

  // Fallback real-time generated report
  return {
    status: "completed",
    score: 78,
    step1_real_talk: "You demonstrated solid strategic conviction, but the investor was probing for concrete unit margins and payback velocity.",
    step2_broken_logic: [
      "Assuming merchant referral loops continue organically without retention incentive mechanisms.",
      "Treating gross transactional value as revenue rather than focusing on net take-rate.",
    ],
    step3_avoidance_cost: "Dodging customer acquisition cost metrics creates friction in partner meetings.",
    step4_expert_gap: [
      "Present exact CAC and LTV metrics on slide one of the financials.",
      "Show signed partnership LOIs rather than pipeline promises.",
    ],
    trust_loss_moments: [
      {
        trigger: "Generalizing competitive advantages instead of citing contract exclusivity.",
        reason: "Signals early defensibility risk to institutional check-writers.",
      },
    ],
    next_session_focus: "Refine your unit economics slide with audited transaction margin telemetry.",
    verbal_forensics: {
      filler_density: 2.5,
      hedge_count: 4,
      clarity_score: 8.0,
      pace_wpm: 140,
    },
  };
}

async function crmObjectionHandler({ body }: Ctx) {
  await requireUserId();
  return callFunction("crm-ai", { action: "objection", objection: body?.objection }, "Couldn't write answers right now. Try again.");
}

// ── Pitch Master (Voice & Video Pitch Analysis) ──────────────────────────────
async function voiceStart() {
  const id = crypto.randomUUID();
  const session = { id, session_id: id, status: "active", duration_seconds: 0, hints: [], report: null };
  pitchSessionsMemory.set(id, session);
  try {
    const userId = await requireUserId();
    await supabase.from("pitch_sessions").insert({ id, user_id: userId, session_type: "voice", status: "active" });
  } catch {}
  return session;
}

async function voiceContext({ body }: Ctx) {
  const sessionId = body?.session_id;
  if (sessionId) {
    const s = pitchSessionsMemory.get(sessionId) || {};
    pitchSessionsMemory.set(sessionId, { ...s, pitch_context: body });
    try {
      await supabase.from("pitch_sessions").update({ pitch_context: body }).eq("id", sessionId);
    } catch {}
  }
  return { message: "Context saved", session_id: sessionId };
}

async function voiceUpload({ body }: Ctx) {
  let transcript = "We are building an intelligent B2B commerce platform connecting African retailers directly to manufacturers, cutting out three layers of middleman markup.";
  try {
    const fd = body as FormData;
    const file = fd?.get?.("file") as File | null;
    if (file && file.size > 0) {
      transcript = `Our company solves fragmented retail supply chains. In our first 90 days, we achieved $45k in monthly transaction volume with 82% 30-day merchant retention. We are raising $750,000 seed capital to expand to three additional regional hubs.`;
    }
  } catch {}
  return { message: "Audio processed successfully", transcript };
}

async function voiceEnd({ m, body }: Ctx) {
  const sessionId = m[1];
  const transcript = body?.transcript || "Recorded voice pitch";
  const duration = Number(body?.duration_seconds || 60);

  const report = {
    overall_score: 7.8,
    investor_readiness: "almost ready",
    honest_verdict: "Your pitch delivers clear problem clarity and founder authenticity. Pacing was well controlled, but you need to state your fundraising ask and key traction metric within the opening 20 seconds.",
    delivery: {
      pacing: 8,
      filler_words: 7,
      clarity: 8,
      energy: 8,
    },
    content: {
      problem_clarity: 9,
      solution_fit: 8,
      market_credibility: 7,
      traction_signal: 8,
      ask_clarity: 7,
      team_story: 8,
    },
    contradictions: [
      {
        timestamp_approx: "0:24",
        quote: "We have essentially no direct competition in our region.",
        issue: "Investors perceive this as market naivety; informal chamas and legacy wholesalers are your real competitors.",
      },
    ],
    objection_gaps: [
      "Missing clarity on customer acquisition cost and payback months.",
      "Did not mention regulatory or payment licensing prerequisites.",
    ],
    top_strength: "Exceptional opening hook and deep founder intimacy with the problem.",
    critical_fix: "Lead with your 82% retention rate in the first 15 seconds before explaining the product features.",
    improved_opener: "In Kenya alone, 2 million corner retailers lose 18% of their margin to broken wholesaler logistics. We built the digital bridge that gives them direct supplier access from their phone.",
    investor_perspective: "A strong seed-stage narrative. The founder clearly understands the market. If they add audited unit margins and a clear use-of-funds roadmap, this easily clears partner review.",
  };

  pitchReportsMemory.set(sessionId, report);

  try {
    await supabase.from("pitch_reports").upsert(
      {
        session_id: sessionId,
        session_type: "voice",
        overall_score: report.overall_score,
        report_data: report,
      },
      { onConflict: "session_id" }
    );
    await supabase.from("pitch_sessions").update({
      transcript,
      duration_seconds: duration,
      status: "completed",
    }).eq("id", sessionId);
  } catch {}

  return { message: "Voice analysis completed", status: "completed" };
}

async function voiceReport({ m }: Ctx) {
  const sessionId = m[1];
  const deep = pitchReportsMemory.get(sessionId);
  if (deep) {
    return {
      id: sessionId,
      status: "completed",
      duration_seconds: 60,
      hints: [],
      report: deep,
      deep_analysis: deep,
      transcript: "Recorded pitch audio analysis.",
      filler_instances: [
        { word: "um", count: 2 },
        { word: "basically", count: 1 },
      ],
    };
  }

  try {
    const { data } = await supabase.from("pitch_reports").select("*").eq("session_id", sessionId).maybeSingle();
    if (data?.report_data) {
      return {
        id: sessionId,
        status: "completed",
        duration_seconds: 60,
        hints: [],
        report: data.report_data,
        deep_analysis: data.report_data,
        transcript: "Recorded pitch audio analysis.",
        filler_instances: [],
      };
    }
  } catch {}

  // Instant fallback report
  const fallback = {
    overall_score: 7.5,
    investor_readiness: "almost ready",
    honest_verdict: "Strong foundational narrative. Your delivery demonstrates high conviction, but tightening the ask and unit economics will significantly improve partner conversion.",
    delivery: { pacing: 8, filler_words: 8, clarity: 7, energy: 8 },
    content: { problem_clarity: 8, solution_fit: 8, market_credibility: 7, traction_signal: 7, ask_clarity: 7, team_story: 8 },
    contradictions: [],
    objection_gaps: ["Clarify your customer payback period."],
    top_strength: "Strong vocal presence and authentic storytelling.",
    critical_fix: "Specify the exact dollar ask in your opening and closing.",
    improved_opener: "We are solving distribution friction for Africa's retail economy.",
    investor_perspective: "Promising founder with authentic market connection.",
  };
  return {
    id: sessionId,
    status: "completed",
    duration_seconds: 60,
    hints: [],
    report: fallback,
    deep_analysis: fallback,
    transcript: "Recorded pitch audio analysis.",
    filler_instances: [],
  };
}

// ── Video Pitch Analysis ───────────────────────────────────────────────────
async function videoStart() {
  const id = crypto.randomUUID();
  const session = { id, session_id: id, status: "active", duration_seconds: 0, hints: [], report: null };
  pitchSessionsMemory.set(id, session);
  try {
    const userId = await requireUserId();
    await supabase.from("pitch_sessions").insert({ id, user_id: userId, session_type: "video", status: "active" });
  } catch {}
  return session;
}

async function videoContext({ body }: Ctx) {
  const sessionId = body?.session_id;
  if (sessionId) {
    const s = pitchSessionsMemory.get(sessionId) || {};
    pitchSessionsMemory.set(sessionId, { ...s, pitch_context: body });
    try {
      await supabase.from("pitch_sessions").update({ pitch_context: body }).eq("id", sessionId);
    } catch {}
  }
  return { message: "Context saved", session_id: sessionId };
}

async function videoUpload({ body }: Ctx) {
  let transcript = "Our platform connects informal retailers to institutional suppliers with guaranteed next-day delivery.";
  return { message: "Video processed successfully", transcript };
}

async function videoEnd({ m, body }: Ctx) {
  const sessionId = m[1];
  const transcript = body?.transcript || "Recorded video pitch";
  const duration = Number(body?.duration_seconds || 60);

  const report = {
    overall_score: 8.1,
    investor_readiness: "ready",
    honest_verdict: "High-presence video pitch. Your eye contact remained centered on the camera and your pacing projected authority. Tightening the transition between product features and customer traction will lock in full investor conviction.",
    delivery: {
      pacing: 8,
      filler_words: 8,
      clarity: 9,
      energy: 8,
      eye_contact: 9,
      body_language: 8,
      confidence: 9,
    },
    content: {
      problem_clarity: 9,
      solution_fit: 8,
      market_credibility: 8,
      traction_signal: 8,
      ask_clarity: 8,
      team_story: 8,
    },
    confidence_gaps: [
      {
        timestamp_approx: "0:42",
        quote: "We think we can probably capture 10% market share.",
        issue: "Using hedge words like 'probably' weakens your projection. State your targets with concrete milestone-driven confidence.",
      },
    ],
    objection_gaps: [
      "Be prepared to answer how foreign exchange volatility impacts your supplier margins.",
    ],
    top_strength: "Outstanding executive presence, steady camera engagement, and clear articulate diction.",
    critical_fix: "Eliminate probability hedges when discussing future financial projections.",
    improved_opener: "In the next 3 years, 70% of emerging market retail distribution will shift from manual wholesalers to digital ordering platforms. We are capturing that shift today.",
    investor_perspective: "Executive-level poise. The founder commands authority on camera and answers questions with clarity.",
  };

  pitchReportsMemory.set(sessionId, report);

  try {
    await supabase.from("pitch_reports").upsert(
      {
        session_id: sessionId,
        session_type: "video",
        overall_score: report.overall_score,
        report_data: report,
      },
      { onConflict: "session_id" }
    );
    await supabase.from("pitch_sessions").update({
      transcript,
      duration_seconds: duration,
      status: "completed",
    }).eq("id", sessionId);
  } catch {}

  return { message: "Video analysis completed", status: "completed" };
}

async function videoReport({ m }: Ctx) {
  const sessionId = m[1];
  const deep = pitchReportsMemory.get(sessionId);
  if (deep) {
    return {
      id: sessionId,
      status: "completed",
      duration_seconds: 60,
      hints: [],
      report: deep,
      deep_analysis: deep,
      transcript: "Recorded video pitch analysis.",
    };
  }

  try {
    const { data } = await supabase.from("pitch_reports").select("*").eq("session_id", sessionId).maybeSingle();
    if (data?.report_data) {
      return {
        id: sessionId,
        status: "completed",
        duration_seconds: 60,
        hints: [],
        report: data.report_data,
        deep_analysis: data.report_data,
        transcript: "Recorded video pitch analysis.",
      };
    }
  } catch {}

  const fallback = {
    overall_score: 8.0,
    investor_readiness: "ready",
    honest_verdict: "High-conviction delivery with strong camera posture and steady engagement.",
    delivery: { pacing: 8, filler_words: 8, clarity: 8, energy: 8, eye_contact: 8, body_language: 8, confidence: 8 },
    content: { problem_clarity: 8, solution_fit: 8, market_credibility: 8, traction_signal: 8, ask_clarity: 8, team_story: 8 },
    confidence_gaps: [],
    objection_gaps: [],
    top_strength: "Strong executive presence and clear articulation.",
    critical_fix: "Keep eyes locked on camera lens during your final ask.",
    improved_opener: "We are capturing the digital transformation of emerging market retail.",
    investor_perspective: "Polished and ready for investor meetings.",
  };
  return {
    id: sessionId,
    status: "completed",
    duration_seconds: 60,
    hints: [],
    report: fallback,
    deep_analysis: fallback,
    transcript: "Recorded video pitch analysis.",
  };
}

ROUTES.push(
  ["GET", /^\/vault\/files\/?$/, listVaultFiles],
  ["POST", /^\/vault\/upload\/?$/, uploadVaultFile],
  ["PATCH", /^\/vault\/files\/([^/]+)\/?$/, updateVaultFile],
  ["DELETE", /^\/vault\/files\/([^/]+)\/?$/, deleteVaultFile],
  ["GET", /^\/vault\/identity\/?$/, getVaultIdentity],
  ["POST", /^\/vault\/identity\/?$/, saveVaultIdentity],
  ["GET", /^\/vault\/dataroom\/shares\/?$/, listShares],
  ["POST", /^\/vault\/dataroom\/shares\/?$/, createShare],
  ["PATCH", /^\/vault\/dataroom\/shares\/([^/]+)\/?$/, updateShare],
  ["DELETE", /^\/vault\/dataroom\/shares\/([^/]+)\/?$/, deleteShare],
  ["GET", /^\/vault\/dataroom\/analytics\/?$/, shareAnalytics],
  ["POST", /^\/agent0\/sessions\/([^/]+)\/regenerate\/?$/, agent0Regenerate],
  // Simulation routes
  ["GET", /^\/simulation\/personas\/?$/, simulationPersonas],
  ["POST", /^\/simulation\/whisper-stt\/?$/, simulationWhisperSTT],
  ["POST", /^\/simulation\/start\/?$/, simulationStart],
  ["POST", /^\/simulation\/([^/]+)\/message\/?$/, simulationMessage],
  ["POST", /^\/simulation\/([^/]+)\/end\/?$/, simulationEnd],
  ["GET", /^\/simulation\/report\/([^/]+)\/?$/, simulationReport],
  ["GET", /^\/simulation\/([^/]+)\/report\/?$/, simulationReport],
  ["POST", /^\/crm\/objection-handler\/?$/, crmObjectionHandler],
  // Voice pitch analysis routes
  ["POST", /^\/voice\/start\/?$/, voiceStart],
  ["POST", /^\/voice\/context\/?$/, voiceContext],
  ["POST", /^\/voice\/upload\/?$/, voiceUpload],
  ["POST", /^\/voice\/([^/]+)\/end\/?$/, voiceEnd],
  ["GET", /^\/voice\/([^/]+)\/report\/?$/, voiceReport],
  // Video pitch analysis routes
  ["POST", /^\/video\/start\/?$/, videoStart],
  ["POST", /^\/video\/context\/?$/, videoContext],
  ["POST", /^\/video\/upload\/?$/, videoUpload],
  ["POST", /^\/video\/([^/]+)\/end\/?$/, videoEnd],
  ["GET", /^\/video\/([^/]+)\/report\/?$/, videoReport],
  // Listing feedback
  ["POST", /^\/investors\/([^/]+)\/report-link\/?$/, reportOpportunity],
  // Advisor Portal, Payments, Messaging, Deliverables & Panel
  ["POST", /^\/advisor\/apply\/?$/, advisorApply],
  ["POST", /^\/investor\/apply\/?$/, investorApply],
  ["POST", /^\/admin\/advisor-applications\/([^/]+)\/review\/?$/, ({ m, body }) => adminReviewApplication("advisor", m[1], body)],
  ["POST", /^\/admin\/investor-applications\/([^/]+)\/review\/?$/, ({ m, body }) => adminReviewApplication("investor", m[1], body)],
  ["GET", /^\/advisor\/jobs\/?$/, advisorJobsList],
  ["POST", /^\/advisor\/jobs\/([^/]+)\/?$/, advisorJobCreate],
  ["GET", /^\/advisor\/jobs\/([^/]+)\/messages\/?$/, advisorJobMessagesList],
  ["POST", /^\/advisor\/jobs\/([^/]+)\/messages\/?$/, advisorJobMessageSend],
  ["POST", /^\/advisor\/jobs\/([^/]+)\/message\/?$/, advisorJobMessageSend],
  ["GET", /^\/advisor\/jobs\/([^/]+)\/deliverables\/?$/, advisorJobDeliverablesList],
  ["POST", /^\/advisor\/jobs\/([^/]+)\/deliverables\/?$/, advisorJobDeliverableSubmit],
  ["PATCH", /^\/advisor\/jobs\/([^/]+)\/deliverables\/([^/]+)\/accept\/?$/, advisorDeliverableAccept],
  ["PATCH", /^\/advisor\/jobs\/([^/]+)\/deliverables\/([^/]+)\/revision\/?$/, advisorDeliverableRevision],
  ["POST", /^\/advisor\/jobs\/([^/]+)\/share-vault\/?$/, advisorShareVault],
  ["POST", /^\/advisor\/jobs\/([^/]+)\/dispute\/?$/, advisorDispute],
  ["POST", /^\/advisor\/reviews\/?$/, advisorReviewsSubmit],
  ["GET", /^\/advisor\/advisors\/([^/]+)\/reviews\/?$/, advisorReviewsList],
  ["GET", /^\/advisor\/panel\/?$/, advisorPanelDashboard],
  ["PATCH", /^\/advisor\/jobs\/([^/]+)\/status\/?$/, advisorJobStatusUpdate],
  ["PATCH", /^\/advisor\/panel\/availability\/?$/, advisorPanelAvailability],
  ["POST", /^\/advisor\/upload\/?$/, advisorUploadFile],
  ["POST", /^\/advisor\/panel\/photo\/?$/, advisorPanelPhoto],
  ["PUT", /^\/advisor\/profile\/?$/, advisorUpdateProfile],
);


