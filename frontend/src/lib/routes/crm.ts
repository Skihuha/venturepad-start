// Cloud routes: crm. Moved from cloud-routes.ts without changes; the route table stays there.
import { supabase } from "@/lib/supabase";
import { type Ctx, fail, sessionUser, requireUserId, callFunction } from "./shared";

// ── Investor tracker (CRM) ───────────────────────────────────────────────────
export const DEFAULT_STAGES = [
  { id: "lead", name: "Lead", color: "#94a3b8", order_index: 0 },
  { id: "outreach", name: "Outreach Sent", color: "#38bdf8", order_index: 1 },
  { id: "first-call", name: "First Call", color: "#818cf8", order_index: 2 },
  { id: "due-diligence", name: "Due Diligence", color: "#7ED957", order_index: 3 },
  { id: "term-sheet", name: "Term Sheet", color: "#f472b6", order_index: 4 },
  { id: "closed", name: "Closed / Won", color: "#10b981", order_index: 5 },
];

export const CRM_FIELDS: Record<string, string> = {
  name: "name", organization: "organization", stageId: "stage_id", lastContact: "last_contact",
  notes: "notes", amount: "amount", email: "email", website: "website", primaryContact: "primary_contact",
  scouts: "scouts", portfolioBenchmarks: "portfolio_benchmarks", investor_listing_id: "investor_listing_id",
  relevanceScore: "relevance_score", matchRationale: "match_rationale", verificationStatus: "verification_status",
  nextFollowUp: "next_follow_up",
};
/** The old crm_investors table has no follow-up column. */
export const legacyRow = ({ next_follow_up: _drop, ...rest }: Record<string, unknown>) => rest;

export function toRow(body: any) {
  const row: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(CRM_FIELDS)) if (body?.[k] !== undefined) row[col] = body[k];
  return row;
}

export function serializeCRM(r: any) {
  return {
    id: r.id, name: r.name, organization: r.organization, stageId: r.stage_id, lastContact: r.last_contact,
    notes: r.notes, amount: r.amount, email: r.email, website: r.website, primaryContact: r.primary_contact,
    scouts: r.scouts ?? [], portfolioBenchmarks: r.portfolio_benchmarks ?? [], createdAt: r.created_at,
    investor_listing_id: r.investor_listing_id, relevanceScore: r.relevance_score,
    matchRationale: r.match_rationale, verificationStatus: r.verification_status,
    nextFollowUp: r.next_follow_up ?? undefined,
  };
}

export async function getFounderId(): Promise<string> {
  const userId = await requireUserId();
  try {
    const { data } = await supabase.from("founder_profiles").select("id").eq("user_id", userId).maybeSingle();
    if (data?.id) return data.id;
  } catch {}

  try {
    // Name, sector, stage, country and founder type are copied from profiles by
    // the database (sync_profile_facts); nothing is guessed here.
    const user = await sessionUser();
    const meta = user?.user_metadata || {};
    const { data: created } = await supabase.from("founder_profiles").insert({
      user_id: userId,
      startup_name: meta.startup_name || null,
    }).select("id").maybeSingle();
    if (created?.id) return created.id;
  } catch {}

  return userId;
}

// ── Accelerator portal (Edge Function accelerator) ──────────────────────────
export const accel = async (body: Record<string, unknown>) => {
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
export const crmAi = async (body: Record<string, unknown>, fallback = "The writing help is unavailable right now. Try again shortly.") => {
  await requireUserId();
  return callFunction("crm-ai", body, fallback);
};

export async function crmInteractions({ m }: Ctx) {
  const { data, error } = await supabase.from("crm_investor_interactions").select("*").eq("entry_id", m[1])
    .order("interaction_date", { ascending: false }).limit(100);
  fail(error);
  return (data ?? []).map((i: any) => ({
    id: i.id, interactionType: i.interaction_type, interactionDate: i.interaction_date?.slice(0, 10) ?? null,
    notes: i.notes, nextFollowUp: i.next_follow_up?.slice(0, 10) ?? null, createdAt: i.created_at,
  }));
}

export async function crmTemplatesList() {
  const { data, error } = await supabase.from("crm_outreach_templates").select("*").order("created_at", { ascending: false }).limit(100);
  fail(error);
  return (data ?? []).map((t: any) => ({ id: t.id, name: t.name, channel: t.channel, subject: t.subject, body: t.body, variables: t.variables, createdAt: t.created_at }));
}

export async function crmTemplateCreate({ body }: Ctx) {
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

export const csvCell = (v: unknown) => {
  const t = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export async function crmExport() {
  const rows = (await crmList()) as any[];
  const head = ["Investor Name", "Organization/Fund", "Stage", "Last Contact", "Target Amount", "Email", "Website", "Notes", "Relevance Score", "Verification Status"];
  const lines = rows.map((r) => [r.name, r.organization, r.stageId, r.lastContact, r.amount, r.email, r.website, r.notes, r.relevanceScore, r.verificationStatus].map(csvCell).join(","));
  return [head.join(","), ...lines].join("\r\n");
}

export async function crmDebrief({ m, body }: Ctx) {
  const res: any = await crmAi({ action: "debrief", investor_id: m[1], notes: body?.notes, call_date: body?.call_date, suggested_stage_id: body?.suggested_stage_id });
  const { investor_row, ...rest } = res;
  return { ...rest, investor: serializeCRM(investor_row) };
}

export async function crmList() {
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

export async function crmCreate({ body }: Ctx) {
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

export async function crmUpdate({ m, body }: Ctx) {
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

export async function crmDelete({ m }: Ctx) {
  await requireUserId();
  try {
    const { error } = await supabase.from("crm_investor_entries").delete().eq("id", m[1]);
    if (!error) return { message: "Deleted" };
  } catch {}
  const { error } = await supabase.from("crm_investors").delete().eq("id", m[1]);
  fail(error);
  return { message: "Deleted" };
}

export async function stagesList() {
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

export async function stageCreate({ body }: Ctx) {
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

export async function stageDelete({ m }: Ctx) {
  const founderId = await getFounderId();
  const stageId = decodeURIComponent(m[1]);
  try {
    await supabase.from("crm_custom_stages").delete().eq("founder_id", founderId).eq("stage_id", stageId);
  } catch {
    await supabase.from("crm_stages").delete().eq("stage_id", stageId);
  }
  return { message: "Removed" };
}

export function serializeICP(r: any) {
  return {
    targetStages: r?.target_stages ?? ["Seed"], targetSectors: r?.target_sectors ?? [],
    targetGeographies: r?.target_geographies ?? ["Global"],
    minCheckSize: r?.min_check_size ?? 50000, maxCheckSize: r?.max_check_size ?? 500000,
  };
}

export async function icpGet() {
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

export async function icpSave({ body }: Ctx) {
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
