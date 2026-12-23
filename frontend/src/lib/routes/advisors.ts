// Cloud routes: advisors. Moved from cloud-routes.ts without changes; the route table stays there.
import { supabase } from "@/lib/supabase";
import { type Ctx, fail, requireUserId, callFunction } from "./shared";

// ── Advisor Directory, Workspace & Payment System ──────────────────────────────

export async function advisorDirectory() {
  let list: any[] = [];
  {
    const { data, error } = await supabase.from("advisor_profiles").select("*").or("availability_status.is.null,availability_status.neq.hidden").order("avg_rating", { ascending: false });
    fail(error);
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
        pricing: a.pricing ?? {},
        // Only a fee the advisor set; the payments function refuses anything else.
        review_price_usd: a.pricing?.standard_usd > 0 ? a.pricing.standard_usd : null,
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
  }

  // Only real advisors. No sample or AI "advisors" (the pitch-deck AI is Deck Doctor).
  return { advisors: list };
}

/** Up to three listed advisors for the strip under an AI report. No ratings are invented. */
export async function advisorRecommendations({ url }: Ctx) {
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
export async function applicationStatus(kind: "advisor" | "investor") {
  const userId = await requireUserId();
  const { data, error } = await supabase.from("role_applications").select("status, review_note")
    .eq("user_id", userId).eq("kind", kind).maybeSingle();
  if (error) throw { detail: error.message, status_code: 500 };
  return data ? { status: data.status, rejection_reason: data.review_note ?? null } : { status: "not_applied" };
}

export async function submitApplication(kind: "advisor" | "investor", body: any) {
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

export async function adminListApplications(kind: "advisor" | "investor") {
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

export async function adminReviewApplication(kind: "advisor" | "investor", id: string, body: any) {
  const decision = body?.decision === "approved" ? "approved" : body?.decision === "rejected" ? "rejected" : null;
  if (!decision) throw { detail: "decision must be 'approved' or 'rejected'", status_code: 400 };
  // One database step: status, role and advisor listing change together or not at all.
  const { error } = await (supabase.rpc as any)("admin_review_application", {
    _id: id, _kind: kind, _decision: decision, _note: body?.rejection_reason || null,
  });
  if (error) throw { detail: error.message, status_code: /Admins only/.test(error.message) ? 403 : 400 };
  return { ok: true, status: decision };
}

export async function advisorAppStatus() {
  return applicationStatus("advisor");
}

export async function advisorApply({ body }: Ctx) {
  return submitApplication("advisor", body);
}

export async function investorApply({ body }: Ctx) {
  return submitApplication("investor", body);
}

// ── Advisor jobs: founder ↔ advisor workspace (RLS: can_access_advisor_request) ──
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const FILE_PREFIX = "advisor-files:";


export async function myFounderIds(userId: string): Promise<string[]> {
  const { data } = await supabase.from("founder_profiles").select("id").eq("user_id", userId);
  return (data ?? []).map((f: any) => f.id);
}

/** Files shared in a job are private: swap the stored path for a link that works for an hour. */
export async function signJobFiles<T extends { file_url?: string | null }>(rows: T[]): Promise<T[]> {
  const paths = rows.map((r) => r.file_url).filter((u): u is string => !!u && u.startsWith(FILE_PREFIX)).map((u) => u.slice(FILE_PREFIX.length));
  if (!paths.length) return rows;
  const { data } = await supabase.storage.from("advisor-files").createSignedUrls(paths, 3600);
  const signed = new Map((data ?? []).map((d: any) => [d.path, d.signedUrl]));
  return rows.map((r) => r.file_url?.startsWith(FILE_PREFIX)
    ? { ...r, file_url: signed.get(r.file_url.slice(FILE_PREFIX.length)) ?? null }
    : r);
}

export async function advisorJobsList() {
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

export async function advisorJobCreate({ m, body }: Ctx) {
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

export async function advisorJobMessagesList({ m }: Ctx) {
  const jobId = m[1];
  if (!UUID_RE.test(jobId)) return [];
  const { data, error } = await supabase.from("advisor_messages").select("*").eq("request_id", jobId).order("created_at", { ascending: true });
  fail(error);
  void supabase.rpc("advisor_messages_mark_read", { _request: jobId });
  return signJobFiles(data ?? []);
}

export async function advisorJobMessageSend({ m, body }: Ctx) {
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
export async function advisorUploadFile({ body }: Ctx) {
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

export async function advisorJobDeliverablesList({ m }: Ctx) {
  const jobId = m[1];
  if (!UUID_RE.test(jobId)) return [];
  const { data, error } = await supabase.from("advisor_deliverables").select("*").eq("request_id", jobId).order("created_at", { ascending: false });
  fail(error);
  return signJobFiles(data ?? []);
}

export async function advisorJobDeliverableSubmit({ m, body }: Ctx) {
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

export async function advisorDeliverableAccept({ m }: Ctx) {
  const [, jobId, delivId] = m;
  const { error } = await supabase.from("advisor_deliverables").update({ status: "accepted" }).eq("id", delivId).eq("request_id", jobId);
  fail(error);
  await callFunction("advisor-panel", { action: "status", job_id: jobId, status: "completed" }, "Couldn't complete the job.");
  // Money held by VenturePrep is now owed to the advisor; an admin pays it out (Admin › Payouts).
  // advisor-panel marks money we hold as owed to the advisor.
  const { data: job } = await supabase.from("advisor_requests").select("payment_status").eq("id", jobId).maybeSingle();
  if (job?.payment_status === "released") return { ok: true, status: "accepted", message: "Accepted. VenturePrep will now pay the advisor." };
  return { ok: true, status: "accepted", message: "Accepted." };
}

export async function advisorDeliverableRevision({ m, body }: Ctx) {
  const [, jobId, delivId] = m;
  const notes = String(body?.notes ?? "").trim();
  if (!notes) throw { detail: "Say what you'd like changed.", status_code: 400 };
  const { error } = await supabase.from("advisor_deliverables").update({ status: "revision_requested", revision_notes: notes }).eq("id", delivId).eq("request_id", jobId);
  fail(error);
  await callFunction("advisor-panel", { action: "status", job_id: jobId, status: "revision_requested" }, "Couldn't send the request for changes.");
  return { ok: true, status: "revision_requested", notes };
}

export async function advisorShareVault({ m, body }: Ctx) {
  const ids = Array.isArray(body?.vault_file_ids) ? body.vault_file_ids : [];
  const { error } = await supabase.from("advisor_requests").update({ vault_file_ids: ids }).eq("id", m[1]);
  fail(error);
  return { ok: true };
}

export async function advisorDispute({ m, body }: Ctx) {
  await requireUserId();
  return callFunction("advisor-panel", { action: "dispute", job_id: m[1], reason: String(body?.reason ?? "") }, "Couldn't send that. Try again.");
}

export async function advisorReviewsSubmit({ body }: Ctx) {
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

export async function advisorReviewsList({ m }: Ctx) {
  if (!UUID_RE.test(m[1])) return [];
  const { data, error } = await supabase.from("advisor_reviews").select("id, advisor_id, rating, review_text, created_at")
    .eq("advisor_id", m[1]).eq("is_public", true).order("created_at", { ascending: false }).limit(50);
  fail(error);
  return data ?? [];
}

// ── The advisor's own panel (Edge Function advisor-panel) ─────────────────────
export async function advisorPanelDashboard() {
  await requireUserId();
  return callFunction("advisor-panel", { action: "panel" }, "Your advisor panel couldn't load. Try again in a moment.");
}

export async function advisorJobStatusUpdate({ m, url }: Ctx) {
  const status = url.searchParams.get("new_status") || "";
  return callFunction("advisor-panel", { action: "status", job_id: m[1], status }, "Couldn't update the job.");
}

export const ADVISOR_AVAILABILITY = ["available", "busy", "on_leave", "accepting_express_only"];

export async function advisorPanelAvailability({ url }: Ctx) {
  const userId = await requireUserId();
  const status = url.searchParams.get("availability_status") || "";
  if (!ADVISOR_AVAILABILITY.includes(status)) throw { detail: "Choose available, busy, on leave or express only.", status_code: 400 };
  const { data, error } = await supabase.from("advisor_profiles").update({ availability_status: status }).eq("user_id", userId).select("id");
  if (error) throw { detail: error.message, status_code: 400 };
  if (!data?.length) throw { detail: "You don't have an advisor profile yet.", status_code: 404 };
  return { ok: true, availability_status: status };
}

/** POST /advisor/panel/photo: public profile photo under the advisor's own folder. */
export async function advisorPanelPhoto({ body }: Ctx) {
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

export const ADVISOR_PROFILE_FIELDS = [
  "full_name", "bio", "expertise", "avatar_url", "linkedin_url", "portfolio_url", "calendar_link", "years_experience",
  "sector_focus", "stage_focus", "geography", "key_win", "advising_style", "notable_alumni", "min_founder_score",
  "packages", "vetting_sweet_spot", "vetting_experience", "vetting_milestone", "vetting_philosophy", "availability_status",
];

export async function advisorUpdateProfile({ body }: Ctx) {
  const userId = await requireUserId();
  const { data: current } = await supabase.from("advisor_profiles").select("id, extra_data, availability_status, pricing").eq("user_id", userId).maybeSingle();
  if (!current) throw { detail: "You don't have an advisor profile yet. Apply as an advisor first.", status_code: 404 };
  const patch: Record<string, unknown> = {};
  for (const k of ADVISOR_PROFILE_FIELDS) if (body?.[k] !== undefined) patch[k] = body[k];
  if (patch.availability_status !== undefined && !ADVISOR_AVAILABILITY.includes(String(patch.availability_status))) delete patch.availability_status;
  if (patch.availability_status === current.availability_status) delete patch.availability_status;
  for (const k of ["years_experience", "min_founder_score"]) if (patch[k] !== undefined) patch[k] = Number(patch[k]) || 0;
  if (body?.video_intro_url !== undefined) patch.extra_data = { ...(current.extra_data ?? {}), video_intro_url: body.video_intro_url || null };
  if (body?.standard_usd !== undefined) {
    const typed = String(body.standard_usd ?? "").trim();
    const fee = Math.round(Number(typed));
    if (typed && !(fee >= 1 && fee <= 5000)) throw { detail: "Your fee must be between US$1 and US$5,000.", status_code: 400 };
    patch.pricing = { ...((current.pricing as Record<string, unknown> | null) ?? {}), standard_usd: typed ? fee : null };
  }
  const { error } = await supabase.from("advisor_profiles").update(patch).eq("id", current.id);
  if (error) throw { detail: `Couldn't save your profile: ${error.message}`, status_code: 400 };
  return { ok: true, message: "Profile saved." };
}

export async function investorAppStatus() {
  // Covers current applications and the approvals carried over from the old project.
  const { data, error } = await supabase.rpc("my_investor_application_status");
  if (error) throw { detail: error.message, status_code: 500 };
  return data ?? { status: "not_applied" };
}

// ── Investor profile (firm + thesis) ─────────────────────────────────────────
export const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function shapeInvestorProfile(row: any) {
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
    thesis_stages: asList(row?.thesis_stages),
    thesis_instruments: asList(row?.thesis_instruments),
    thesis_impact: asList(row?.thesis_impact),
    thesis_keywords: asList(row?.thesis_keywords),
    invests_via_funds: !!row?.invests_via_funds,
  };
}

export async function getInvestorProfile() {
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

export async function saveInvestorProfile({ body }: Ctx) {
  const { data, error } = await supabase.rpc("update_my_investor_profile", { p: body ?? {} });
  if (error) throw { detail: error.message, status_code: error.code === "22023" ? 400 : error.code === "42501" ? 403 : 500 };
  return shapeInvestorProfile(data);
}
