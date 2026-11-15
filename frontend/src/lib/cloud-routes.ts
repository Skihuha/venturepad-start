// ── Lovable Cloud routes ─────────────────────────────────────────────────────
// Endpoints served directly from the Lovable Cloud database instead of the
// Python API. apiClient checks here first; unmatched paths fall through.
import { supabase } from "@/lib/supabase";

type Params = Record<string, string | number | undefined>;
type Ctx = { url: URL; m: RegExpMatchArray; body: any };
type Handler = (ctx: Ctx) => Promise<unknown>;

const fail = (error: { message: string } | null) => {
  if (error) throw { detail: error.message, status_code: 500 };
};

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user?.id;
  if (!id) throw { detail: "Please sign in", status_code: 401 };
  return id;
}

// ── Articles & events ────────────────────────────────────────────────────────
async function listArticles({ url }: Ctx) {
  const category = url.searchParams.get("category");
  const limit = Number(url.searchParams.get("limit") || 20);
  const offset = Number(url.searchParams.get("offset") || 0);
  let q = supabase.from("articles").select("*", { count: "exact" }).eq("is_active", true)
    .order("is_featured", { ascending: false }).order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (category && category !== "all") q = q.eq("category", category);
  const { data, error, count } = await q;
  fail(error);
  const articles = (data ?? []).map((a: any) => ({ ...a, liked_by_me: false }));
  return { articles, items: articles, total: count ?? articles.length };
}

async function listEvents() {
  const { data, error } = await supabase.from("networking_events").select("*")
    .eq("is_active", true).order("event_date", { ascending: true, nullsFirst: false });
  fail(error);
  return data ?? [];
}

// ── Investor directory ───────────────────────────────────────────────────────
function listingToDict(l: any) {
  return {
    ...l,
    organization: l.organization || l.name,
    description: l.description || "",
    amount_display: l.amount_display || "Undisclosed",
    website: l.website || l.application_url || "",
    application_url: l.application_url || "",
    eligibility_criteria: l.eligibility_criteria || "",
    contact_name: l.contact_name || "",
    contact_title: l.contact_title || "",
    contact_email: l.contact_email || "",
    linkedin_url: l.linkedin_url || "",
  };
}

async function fetchListings(category?: string | null) {
  let q = supabase.from("investor_listings").select("*").eq("status", "open")
    .order("ai_verified", { ascending: false }).order("created_at", { ascending: false });
  if (category && category !== "all") q = q.eq("category", category);
  const { data, error } = await q;
  fail(error);
  return (data ?? []).map(listingToDict);
}

async function allInvestors({ url }: Ctx) {
  const qs = url.searchParams.get("q")?.toLowerCase();
  let items = await fetchListings(url.searchParams.get("category"));
  if (qs) items = items.filter((i) => `${i.name} ${i.description}`.toLowerCase().includes(qs));
  return { items: items.map((i) => ({ ...i, overlap_pct: 0 })), source: "db", total: items.length, page: 1 };
}

async function opportunities({ url }: Ctx) {
  const category = url.searchParams.get("category");
  const country = url.searchParams.get("country")?.toLowerCase();
  const sector = url.searchParams.get("sector")?.toLowerCase();
  const rolling = url.searchParams.get("rolling");
  const today = new Date().toISOString().slice(0, 10);
  let items = await fetchListings();
  if (category === "grants" || category === "accelerators") items = items.filter((i) => i.category === category);
  else if (category === "investor-calls")
    items = items.filter((i) => ["vcs", "angels"].includes(i.category) && (i.is_rolling || (i.deadline && i.deadline >= today)));
  else if (category === "impact") items = items.filter((i) => i.is_impact);
  if (category !== "investor-calls") items = items.filter((i) => i.is_rolling || !i.deadline || i.deadline >= today);
  if (country) items = items.filter((i) => (i.geography_focus || []).some((g: string) => g.toLowerCase().includes(country)));
  if (sector) items = items.filter((i) => (i.sector_focus_json || []).some((s: string) => s.toLowerCase().includes(sector)));
  if (rolling === "true") items = items.filter((i) => i.is_rolling);
  else if (rolling === "false") items = items.filter((i) => !i.is_rolling);
  const rank = (i: any) => (i.deadline ? 0 : i.is_rolling ? 1 : 2);
  items.sort((a, b) => rank(a) - rank(b) || String(a.deadline ?? "").localeCompare(String(b.deadline ?? "")) || Number(b.ai_verified) - Number(a.ai_verified));
  return { items, total: items.length };
}

async function paginatedListings({ url }: Ctx) {
  const items = await fetchListings(url.searchParams.get("category"));
  return { items, total: items.length, page: 1, page_size: items.length };
}

async function getListing({ m }: Ctx) {
  const { data, error } = await supabase.from("investor_listings").select("*").eq("id", m[1]).maybeSingle();
  fail(error);
  if (!data) throw { detail: "Not found", status_code: 404 };
  return listingToDict(data);
}

async function recommendations() {
  return (await fetchListings()).slice(0, 10);
}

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
};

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
  };
}

async function crmList() {
  await requireUserId();
  const { data, error } = await supabase.from("crm_investors").select("*").order("created_at", { ascending: false });
  fail(error);
  return (data ?? []).map(serializeCRM);
}

async function crmCreate({ body }: Ctx) {
  const user_id = await requireUserId();
  const { data, error } = await supabase.from("crm_investors")
    .insert({ ...toRow(body), user_id, stage_id: body?.stageId || "lead" }).select().single();
  fail(error);
  return serializeCRM(data);
}

async function crmUpdate({ m, body }: Ctx) {
  await requireUserId();
  const { data, error } = await supabase.from("crm_investors").update(toRow(body)).eq("id", m[1]).select().single();
  fail(error);
  return serializeCRM(data);
}

async function crmDelete({ m }: Ctx) {
  await requireUserId();
  const { error } = await supabase.from("crm_investors").delete().eq("id", m[1]);
  fail(error);
  return { message: "Deleted" };
}

async function stagesList() {
  await requireUserId();
  const { data, error } = await supabase.from("crm_stages").select("*").order("order_index");
  fail(error);
  const custom = (data ?? []).map((s: any) => ({ id: s.stage_id, name: s.name, color: s.color, order_index: s.order_index }));
  const ids = new Set(custom.map((s) => s.id));
  return [...DEFAULT_STAGES.filter((s) => !ids.has(s.id)), ...custom].sort((a, b) => a.order_index - b.order_index);
}

async function stageCreate({ body }: Ctx) {
  const user_id = await requireUserId();
  const stage_id = String(body?.name || "stage").toLowerCase().replace(/\s+/g, "-");
  const row = { user_id, stage_id, name: body?.name, color: body?.color || "#94a3b8", order_index: 100 };
  const { error } = await supabase.from("crm_stages").upsert(row, { onConflict: "user_id,stage_id" });
  fail(error);
  return { id: stage_id, name: row.name, color: row.color, order_index: 100 };
}

async function stageDelete({ m }: Ctx) {
  await requireUserId();
  const { error } = await supabase.from("crm_stages").delete().eq("stage_id", decodeURIComponent(m[1]));
  fail(error);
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
  await requireUserId();
  const { data, error } = await supabase.from("founder_icp").select("*").maybeSingle();
  fail(error);
  return serializeICP(data);
}

async function icpSave({ body }: Ctx) {
  const user_id = await requireUserId();
  const row = {
    user_id, target_stages: body?.target_stages ?? [], target_sectors: body?.target_sectors ?? [],
    target_geographies: body?.target_geographies ?? [], min_check_size: body?.min_check_size ?? null,
    max_check_size: body?.max_check_size ?? null,
  };
  const { data, error } = await supabase.from("founder_icp").upsert(row).select().single();
  fail(error);
  return serializeICP(data);
}

// ── Route table ──────────────────────────────────────────────────────────────
const ROUTES: Array<[string, RegExp, Handler]> = [
  ["GET", /^\/articles\/?$/, listArticles],
  ["GET", /^\/networking-events\/?$/, listEvents],
  ["GET", /^\/investors\/all\/?$/, allInvestors],
  ["GET", /^\/investors\/opportunities\/?$/, opportunities],
  ["GET", /^\/investors\/listings\/?$/, paginatedListings],
  ["GET", /^\/investors\/listings\/([^/]+)\/?$/, getListing],
  ["GET", /^\/investors\/recommendations\/?$/, recommendations],
  ["GET", /^\/crm\/investors\/?$/, crmList],
  ["POST", /^\/crm\/investors\/?$/, crmCreate],
  ["PATCH", /^\/crm\/investors\/([^/]+)\/?$/, crmUpdate],
  ["DELETE", /^\/crm\/investors\/([^/]+)\/?$/, crmDelete],
  ["GET", /^\/crm\/stages\/?$/, stagesList],
  ["POST", /^\/crm\/stages\/?$/, stageCreate],
  ["DELETE", /^\/crm\/stages\/([^/]+)\/?$/, stageDelete],
  ["GET", /^\/crm\/icp\/?$/, icpGet],
  ["POST", /^\/crm\/icp\/?$/, icpSave],
  ["GET", /^\/auth\/me\/?$/, getMe],
  ["GET", /^\/credits\/balance\/?$/, creditsBalance],
  ["GET", /^\/credits\/packs\/?$/, async () => ({ packs: CREDIT_PACKS })],
  ["GET", /^\/notifications\/?$/, listNotifications],
  ["PUT", /^\/notifications\/read-all\/?$/, readAllNotifications],
  ["PUT", /^\/notifications\/([^/]+)\/read\/?$/, readNotification],
  ["GET", /^\/advisor\/directory\/?$/, advisorDirectory],
  ["GET", /^\/account\/settings\/?$/, getSettings],
  ["PUT", /^\/account\/settings\/?$/, saveSettings],
  ["PATCH", /^\/account\/settings\/?$/, saveSettings],
];

// ── Account settings ─────────────────────────────────────────────────────────
async function getSettings() {
  const id = await requireUserId();
  const { data: { user } } = await supabase.auth.getUser();
  let data: any = null;
  try {
    const res = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
    if (res.data) data = res.data;
  } catch {}
  if (!data) {
    try {
      const res = await supabase.from("users").select("*").eq("id", id).maybeSingle();
      if (res.data) data = res.data;
    } catch {}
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
  try {
    await supabase.from("profiles").upsert(patch as any);
  } catch {}
  return getSettings();
}

export function matchCloudRoute(method: string, path: string, params?: Params, body?: unknown): (() => Promise<unknown>) | null {
  const url = new URL(path, "http://x");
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
async function getMe() {
  const { data: { user }, error: uErr } = await supabase.auth.getUser();
  if (uErr || !user) throw { detail: "Please sign in", status_code: 401 };

  let dbUser: any = null;
  let profile: any = null;
  let role = user.user_metadata?.role || "founder";

  // 1. Try public.users table (canonical Supabase database user)
  try {
    const { data: uData } = await supabase.from("users").select("*").eq("id", user.id).maybeSingle();
    if (uData) {
      dbUser = uData;
      if (uData.role) role = uData.role;
    }
  } catch {}

  // 2. Try founder_profiles or profiles for metadata
  try {
    const { data: fData } = await supabase.from("founder_profiles").select("*").eq("user_id", user.id).maybeSingle();
    if (fData) {
      profile = fData;
    } else {
      const { data: pData } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (pData) profile = pData;
    }
  } catch {}

  // 3. Try user_roles table if present (e.g. in Lovable Cloud environments)
  try {
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
    if (roles && roles.length > 0) {
      const owned = roles.map((r: any) => r.role as string);
      const matched = ROLE_PRIORITY.find((r) => owned.includes(r));
      if (matched) role = matched;
    }
  } catch {}

  return {
    id: user.id,
    email: profile?.email || dbUser?.email || user.email || "",
    full_name: profile?.full_name || dbUser?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || "",
    role,
    avatar_url: profile?.avatar_url ?? null,
    created_at: user.created_at,
    founder_type: profile?.founder_type || user.user_metadata?.founder_type || "for_profit",
    sector: profile?.sector || user.user_metadata?.sector || "",
    stage: profile?.stage || user.user_metadata?.stage || "",
    country: profile?.country || user.user_metadata?.country || "",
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
    balance: rec?.balance ?? 50,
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

// ── Advisor directory ────────────────────────────────────────────────────────
async function advisorDirectory() {
  const { data, error } = await supabase.from("advisors").select("*").eq("is_active", true)
    .order("rating", { ascending: false });
  fail(error);
  const advisors = (data ?? []).map((a: any) => ({
    ...a,
    expertise_areas: a.expertise ?? [],
    avg_rating: a.rating,
    pricing: { standard_usd: a.review_price_usd },
    turnaround_days: a.id.startsWith("ai-") ? { standard: 0, fast: 0, express: 0 } : { standard: 7, fast: 3, express: 1 },
  }));
  return { advisors };
}

// ── Founder Vault ────────────────────────────────────────────────────────────
async function listVaultFiles() {
  await requireUserId();
  const { data, error } = await supabase.from("vault_files" as any).select("*").order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}
async function uploadVaultFile({ body }: Ctx) {
  const uid = await requireUserId();
  const fd = body as FormData;
  const file = fd?.get?.("file") as File | null;
  if (!file) throw { detail: "No file", status_code: 400 };
  const path = `${uid}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
  const up = await supabase.storage.from("vault").upload(path, file, { contentType: file.type });
  fail(up.error);
  const { data, error } = await supabase.from("vault_files" as any).insert({
    user_id: uid, filename: file.name, storage_path: path, file_type: file.type || "",
    file_size: file.size, category: String(fd.get("category") || "general"),
  }).select().single();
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
async function listShares() {
  await requireUserId();
  const { data, error } = await supabase.from("dataroom_shares" as any).select("*").order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}
async function createShare({ body }: Ctx) {
  const uid = await requireUserId();
  const b = { ...(body || {}) };
  if (!b.expires_at) delete b.expires_at;
  const { data, error } = await supabase.from("dataroom_shares" as any).insert({ ...b, user_id: uid }).select().single();
  fail(error);
  return data;
}
async function updateShare({ m, body }: Ctx) {
  const { data, error } = await supabase.from("dataroom_shares" as any).update(body || {}).eq("id", m[1]).select().single();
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
);
