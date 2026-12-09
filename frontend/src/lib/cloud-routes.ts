// ── Lovable Cloud routes ─────────────────────────────────────────────────────
// Endpoints served directly from the Lovable Cloud database instead of the
// Python API. apiClient checks here first; unmatched paths fall through.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import { askVee, veeGuestAnswer } from "@/lib/vee";
import {
  marketIntelDeals, marketIntelCompanies, marketIntelCompanyById, marketIntelInsights, marketIntelMarketSignals, marketIntelRoleSignals, marketIntelRaisingLikeYou,
  marketIntelMap, investorDirectory, investorProfile, allInvestorsLegacy,
} from "@/lib/market-intel-cloud";
import { listOpportunities, reportOpportunity } from "@/lib/opportunities-cloud";
import { listArticles, getArticle, likeArticle, myArticles, createArticle, updateArticle, deleteArticle, createEvent, updateEvent, deleteEvent, trackPageVisit, listEvents } from "./routes/content";
import { accel, crmAi, crmInteractions, crmTemplatesList, crmTemplateCreate, crmExport, crmDebrief, crmList, crmCreate, crmUpdate, crmDelete, stagesList, stageCreate, stageDelete, icpGet, icpSave } from "./routes/crm";
import { advisorDirectory, advisorRecommendations, adminReviewApplication, advisorAppStatus, advisorApply, investorApply, advisorJobsList, advisorJobCreate, advisorJobMessagesList, advisorJobMessageSend, advisorUploadFile, advisorJobDeliverablesList, advisorJobDeliverableSubmit, advisorDeliverableAccept, advisorDeliverableRevision, advisorShareVault, advisorDispute, advisorReviewsSubmit, advisorReviewsList, advisorPanelDashboard, advisorJobStatusUpdate, advisorPanelAvailability, advisorPanelPhoto, advisorUpdateProfile, investorAppStatus, getInvestorProfile, saveInvestorProfile } from "./routes/advisors";
import { adminStats, adminAdvisorApplications, adminInvestorApplications, adminDeals, adminReviewDeal, adminAdvisorMarketplace, adminEngines, adminInvestorsList, adminCreateInvestor, adminUpdateInvestor, adminDeleteInvestor, adminSeedInvestors, adminStatsInvestors, adminScrapeJobs, adminListingQueue, adminApproveQueueItem, adminRejectQueueItem, adminTriggerInvestorsRefresh, adminTriggerInvestorScrape, adminTriggerInvestorDiscovery, adminTriggerInvestorEnrichment, adminImportInvestorsCsv, listTestimonials, createTestimonial, updateTestimonial, deleteTestimonial, adminCanonicalSummary, adminCanonicalInvestors, adminCanonicalInvestorDetail } from "./routes/admin";
import { listVaultFiles, uploadVaultFile, updateVaultFile, deleteVaultFile, getVaultIdentity, saveVaultIdentity, listShares, createShare, updateShare, deleteShare, shareAnalytics } from "./routes/vault";
import { simulationPersonas, simulationWhisperSTT, crmObjectionHandler } from "./routes/simulation";
import { type Ctx, type Handler, type Params, fail, sessionUser, requireUserId, getRecentProfile, setRecentProfile } from "./routes/shared";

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
  let data: any = getRecentProfile() && getRecentProfile()!.id === id && Date.now() - getRecentProfile()!.at < 10_000 ? getRecentProfile()!.row : null;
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
  setRecentProfile(null);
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
  if (profile) setRecentProfile({ id: user.id, at: Date.now(), row: profile });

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


// ── Dashboard: readiness, module progress, DNA history ─────────────────────
// Built from what each agent stores in Supabase: the latest Founder DNA report
// (agent0_reports.report_data.readiness_score), the latest finished Deck Doctor
// review (deck_reviews.health) and the latest finished simulation
// (simulation_sessions.overall_score). Weights: DNA 20, deck 40, simulator 40 (compute_readiness in SQL).
// A part not done yet counts 0; there are no free base points.
const READINESS_PARTS = [
  { key: "dna", label: "Founder DNA", max: 20, todo: "Take the Founder DNA test" },
  { key: "deck", label: "Deck Doctor", max: 40, todo: "Get your deck reviewed" },
  { key: "simulator", label: "Investor Simulator", max: 40, todo: "Finish a practice pitch" },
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
  await requireUserId();
  // Worked out and stored by the database (compute_readiness), never by the browser.
  const { data, error } = await (supabase.rpc as any)("my_readiness");
  fail(error);
  const r = (data ?? {}) as Record<string, number | null>;
  const num = (v: unknown) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const raw: Record<string, number | null> = { dna: num(r.dna), deck: num(r.deck), simulator: num(r.simulator) };
  let overall = 0;
  const breakdown: string[] = [];
  for (const p of READINESS_PARTS) {
    const v = raw[p.key];
    if (v == null) { breakdown.push(`${p.label}: Not started (${p.todo} to earn up to ${p.max} pts)`); continue; }
    const pts = Math.round(p.max * Math.max(0, Math.min(100, v)) / 10) / 10;
    overall += pts;
    breakdown.push(`${p.label}: Completed (${pts} pts / ${p.max} max)`);
  }
  overall = num(r.overall) ?? Math.round(overall * 10) / 10;
  const tier = overall > 90 ? "ready" : overall > 75 ? "high" : overall > 50 ? "mid" : "low";
  const dimensions = Object.fromEntries(Object.entries(raw).filter(([, v]) => v != null)) as Record<string, number>;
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
  // Simulation routes
  ["GET", /^\/simulation\/personas\/?$/, simulationPersonas],
  ["POST", /^\/simulation\/whisper-stt\/?$/, simulationWhisperSTT],
  ["POST", /^\/crm\/objection-handler\/?$/, crmObjectionHandler],
  // Voice pitch analysis routes
  // Video pitch analysis routes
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


