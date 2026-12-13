// ── Founder side of the vault: documents, rooms, links, activity, Q&A, updates ──
// Direct Supabase calls under row-level security (every table only returns the
// signed-in founder's own rows). AI and anything privileged goes through the
// `dataroom-intel` Edge Function.
import { dataroomUrl } from "@/lib/auth-redirect";
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import {
  kindFor, processVaultFile, redrawVaultPdf, RENDER_ENGINE, sha256Hex, deleteVaultObjects, voicePath, pageImagePath, sheetDataPath,
  type DocKind, type ProcessResult,
} from "@/lib/vault-processing";
import type { RoomStage } from "@/lib/dataroom-checklists";

// Supabase's generated types don't include these tables yet; keep the casts in one place.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (table: string) => supabase.from(table as any) as any;

export class VaultError extends Error {}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function check<T = any>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new VaultError(res.error.message);
  return res.data;
}
async function uid(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user?.id;
  if (!id) throw new VaultError("Please sign in");
  return id;
}

// ── Types ────────────────────────────────────────────────────────────────────
export interface VaultDoc {
  id: string; user_id: string; filename: string; storage_path: string; display_name: string | null;
  description: string | null; file_type: string; file_size: number; category: string; section: string;
  is_featured: boolean; created_at: string; updated_at: string; version: number; kind: DocKind;
  render_status: "none" | "processing" | "ready" | "failed" | "unsupported"; render_error: string | null;
  page_count: number; external_url: string | null; sheet_meta: Array<{ name: string; rows: number; cols: number }> | null;
  source: string; render_started_at?: string | null; low_text_pages?: number; ocr_status?: "none" | "running" | "done" | "failed";
  /** Which renderer drew the page images; null = before this was recorded. */
  render_engine?: string | null;
}
/** A render that has said "processing" for 10+ minutes was abandoned (tab closed, phone locked). */
export function isStale(d: Pick<VaultDoc, "render_status" | "render_started_at" | "updated_at">, now = Date.now()) {
  if (d.render_status !== "processing") return false;
  const at = new Date(d.render_started_at || d.updated_at).getTime();
  return now - at > 10 * 60_000;
}
export interface RoundCard {
  amount?: string; currency?: string; instrument?: string; valuation?: string; min_ticket?: string;
  committed?: string; close_date?: string; lead?: string; use_of_funds?: string;
}
export interface Room {
  id: string; name: string; stage: RoomStage; description: string | null;
  branding: {
    accent?: string; logo_path?: string; welcome?: string;
    /** Welcome video: a YouTube/Loom/Vimeo link, or a video in the vault. */
    video_url?: string; video_file_id?: string;
    /** Folder order the founder chose; unnamed folders follow the standard order. */
    folder_order?: string[];
  }; created_at: string; updated_at: string;
  round?: RoundCard; show_verified?: boolean;
}
export interface RoomItem { room_id: string; file_id: string; folder: string; position: number; checklist_key: string | null }
export interface Share {
  id: string; token: string; label: string | null; investor_name: string | null; investor_email: string | null;
  investor_firm: string | null; requires_nda: boolean; require_email: boolean; verify_email: boolean;
  allow_download: boolean; has_password: boolean; is_active: boolean; expires_at: string | null;
  total_views: number; last_viewed_at: string | null; visible_sections: string[]; allowed_file_ids: string[];
  file_id: string | null; room_id: string | null; allow_domains: string[]; block_domains: string[];
  crm_entry_id: string | null; crm_autopilot: boolean; enable_qa: boolean; enable_ai_qa: boolean;
  notify_founder: boolean; created_at: string;
  ai_review: boolean; parent_share_id: string | null; invited_by: string | null; followed_up_at: string | null;
  purpose: "investor" | "advisor"; allow_comments: boolean;
  /** Optional email box on the welcome screen (require_email / verify_email make it compulsory). */
  ask_email: boolean;
}
export interface ShareInput {
  label?: string; investor_name?: string; investor_email?: string; investor_firm?: string;
  requires_nda?: boolean; require_email?: boolean; verify_email?: boolean; allow_download?: boolean;
  password?: string; expires_at?: string | null; file_id?: string | null; room_id?: string | null;
  allow_domains?: string[]; block_domains?: string[]; crm_entry_id?: string | null; crm_autopilot?: boolean;
  enable_qa?: boolean; enable_ai_qa?: boolean; notify_founder?: boolean; is_active?: boolean;
  ai_review?: boolean; purpose?: "investor" | "advisor"; allow_comments?: boolean; followed_up_at?: string | null;
  ask_email?: boolean;
  /** Whole-vault links: sections. Room links: folder names. Empty = everything. */
  visible_sections?: string[];
}
export interface Question {
  id: string; share_id: string; viewer_name: string | null; viewer_email: string | null; file_id: string | null;
  page_no: number | null; body: string; answer: string | null; answer_source: string | null;
  citations: Array<{ file_id: string; page_no: number; title?: string }>; status: "open" | "answered" | "ai_answered" | "ai_draft" | "hidden";
  created_at: string; answered_at: string | null; kind?: "question" | "comment"; draft_answer?: string | null; revised_at?: string | null;
}
export interface Update {
  id: string; room_id: string | null; title: string; body: string; kpis: Array<{ label: string; value: string; change?: string }>;
  published_at: string | null; emailed_at: string | null; created_at: string;
}

// ── Documents ────────────────────────────────────────────────────────────────
export const VAULT_TYPES: Record<string, string> = {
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
export const VAULT_ACCEPT = Object.keys(VAULT_TYPES).map((e) => `.${e}`).join(",");
export const VAULT_MAX_BYTES = 100 * 1024 * 1024;

export function validateUpload(file: File): string {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const type = VAULT_TYPES[ext];
  if (!type) throw new VaultError("That file type isn't supported. Upload a PDF, slides, document, spreadsheet, image or MP4/WebM video.");
  if (file.size > VAULT_MAX_BYTES) throw new VaultError("Files can be up to 100 MB. For longer videos, add a YouTube or Loom link instead.");
  return type;
}

const safeName = (n: string) => n.replace(/[^\w.-]/g, "_").slice(-120);

export async function listDocs(): Promise<VaultDoc[]> {
  return check(await db("vault_files").select("*").order("created_at", { ascending: false })) ?? [];
}

/** Upload + prepare for investors. `onProgress` reports pages rendered. */
export async function uploadDoc(file: File, opts: { section?: string; display_name?: string } = {},
  onProgress?: (done: number, total: number) => void): Promise<{ doc: VaultDoc; result: ProcessResult }> {
  const user = await uid();
  const contentType = validateUpload(file);
  const sha = await sha256Hex(file).catch(() => null);
  if (sha) {
    const dup = check(await db("vault_files").select("id,display_name,filename,created_at").eq("sha256", sha).limit(1));
    if (dup?.length) {
      const d = dup[0];
      throw new VaultError(`You already uploaded this file ("${d.display_name || d.filename}", ${new Date(d.created_at).toLocaleDateString()}).`);
    }
  }
  const path = `${user}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const up = await supabase.storage.from("vault").upload(path, file, { contentType });
  if (up.error) throw new VaultError(up.error.message);
  const ins = await db("vault_files").insert({
    user_id: user, filename: file.name, storage_path: path, file_type: contentType, file_size: file.size,
    category: "general", section: opts.section || "other", display_name: opts.display_name || null,
    kind: kindFor(file.name), sha256: sha, version: 1,
  }).select().single();
  if (ins.error) {
    await supabase.storage.from("vault").remove([path]);
    throw new VaultError(ins.error.message);
  }
  const doc = ins.data as VaultDoc;
  const result = await prepare(file, { id: doc.id, user_id: user, filename: doc.filename, version: 1, kind: doc.kind }, onProgress);
  return { doc: { ...doc, render_status: result.status, render_error: result.message ?? null, page_count: result.pages }, result };
}

/** New version of an existing document. Links keep pointing at it and show the latest version. */
export async function replaceDoc(doc: VaultDoc, file: File, changeNote: string,
  onProgress?: (done: number, total: number) => void): Promise<{ doc: VaultDoc; result: ProcessResult }> {
  const user = await uid();
  const contentType = validateUpload(file);
  const path = `${user}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const up = await supabase.storage.from("vault").upload(path, file, { contentType });
  if (up.error) throw new VaultError(up.error.message);
  check(await db("vault_file_versions").upsert({
    file_id: doc.id, version: doc.version, storage_path: doc.storage_path, filename: doc.filename,
    file_type: doc.file_type, file_size: doc.file_size, page_count: doc.page_count, change_summary: changeNote || null,
  }));
  const next = doc.version + 1;
  const kind = kindFor(file.name);
  const upd = await db("vault_files").update({
    storage_path: path, filename: file.name, file_type: contentType, file_size: file.size, version: next, kind,
    sha256: await sha256Hex(file).catch(() => null), render_status: "none", page_count: 0,
  }).eq("id", doc.id).select().single();
  if (upd.error) throw new VaultError(upd.error.message);
  const result = await prepare(file, { id: doc.id, user_id: user, filename: file.name, version: next, kind }, onProgress);
  return { doc: { ...(upd.data as VaultDoc), render_status: result.status, render_error: result.message ?? null, page_count: result.pages }, result };
}

/** Re-run page rendering (e.g. after a failure) using the stored original. */
export async function reprocessDoc(doc: VaultDoc, onProgress?: (done: number, total: number) => void): Promise<ProcessResult> {
  if (await shouldUseServer(doc.kind)) return serverPrepare(doc.id, onProgress);
  const { data, error } = await supabase.storage.from("vault").download(doc.storage_path);
  if (error || !data) throw new VaultError("Couldn't fetch the original file.");
  const file = new File([data], doc.filename, { type: doc.file_type });
  return processVaultFile(file, { id: doc.id, user_id: doc.user_id, filename: doc.filename, version: doc.version, kind: doc.kind }, onProgress);
}

/** Ready PDFs whose page images were drawn by an older renderer (pdf.js 4 painted some gradients pink). */
export function needsRedraw(d: VaultDoc) {
  return d.kind === "pdf" && d.render_status === "ready" && d.page_count > 0
    && d.render_engine !== RENDER_ENGINE && d.render_engine !== "poppler-hd";
}
/** Redraw outdated PDFs one at a time in the background. They stay visible to investors meanwhile. */
export async function redrawOutdated(docs: VaultDoc[], onDone?: (id: string, ok: boolean) => void) {
  for (const d of docs.filter(needsRedraw)) {
    let ok = false;
    try {
      const { data } = await supabase.storage.from("vault").download(d.storage_path);
      if (data) {
        const file = new File([data], d.filename, { type: d.file_type });
        ok = await redrawVaultPdf(file, { id: d.id, user_id: d.user_id, filename: d.filename, version: d.version, kind: d.kind, page_count: d.page_count });
      }
    } catch (e) {
      console.warn("[vault] redraw failed", d.id, e); // tried again on the next visit
    }
    onDone?.(d.id, ok);
  }
}

// ── Where documents get prepared: this browser, or the render service ──────────
export interface VaultStatus { email_ready: boolean; render_service: boolean; ai_units_left: number; ai_units_per_hour: number; ai_cost: Record<string, number> }
let statusPromise: Promise<VaultStatus> | null = null;
export function vaultStatus(fresh = false): Promise<VaultStatus> {
  if (!statusPromise || fresh) {
    statusPromise = intel<VaultStatus>("status").catch(() => {
      statusPromise = null; // try again next time
      return { email_ready: false, render_service: false, ai_units_left: 0, ai_units_per_hour: 0, ai_cost: {} };
    });
  }
  return statusPromise;
}
/** Phones and data-saver connections hand rendering to the server when it's available. */
export function isConstrainedDevice() {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || !!conn?.saveData;
}
async function shouldUseServer(kind: DocKind): Promise<boolean> {
  if (kind !== "pdf" && kind !== "slides" && kind !== "doc") return false;
  if (kind === "pdf" && !isConstrainedDevice()) return false;
  return (await vaultStatus()).render_service;
}
/** Ask the render service to prepare a document, then wait for it (it keeps going if this tab closes). */
async function serverPrepare(fileId: string, onProgress?: (done: number, total: number) => void): Promise<ProcessResult> {
  await intel("server_render", { file_id: fileId });
  const started = Date.now();
  let lastNudge = 0;
  while (Date.now() - started < 15 * 60_000) {
    await new Promise((r) => setTimeout(r, 3000));
    const row = check(await db("vault_files").select("render_status,render_error,page_count,render_started_at,render_job").eq("id", fileId).single()) as {
      render_status: VaultDoc["render_status"]; render_error: string | null; page_count: number;
      render_started_at: string | null; render_job: { total?: number; next?: number } | null;
    };
    if (row.render_status === "ready") return { status: "ready", pages: row.page_count, message: row.render_error ?? undefined };
    if (row.render_status === "failed") return { status: "failed", pages: 0, message: row.render_error ?? undefined };
    const total = row.render_job?.total ?? 0;
    onProgress?.(total ? Math.max(0, (row.render_job?.next ?? 1) - 1) : 0, total);
    // Long decks render in chunks; if the worker went quiet, ask the server to carry on.
    const beat = row.render_started_at ? new Date(row.render_started_at).getTime() : 0;
    if (row.render_job && Date.now() - beat > 75_000 && Date.now() - lastNudge > 60_000) {
      lastNudge = Date.now();
      intel("resume_render", { file_id: fileId }).catch(() => {});
    }
  }
  return { status: "ready", pages: 0, message: "Still preparing on our server. It will finish even if you close this page." };
}
async function prepare(file: File, row: { id: string; user_id: string; filename: string; version: number; kind: DocKind },
  onProgress?: (done: number, total: number) => void): Promise<ProcessResult> {
  if (await shouldUseServer(row.kind)) return serverPrepare(row.id, onProgress);
  return processVaultFile(file, row, onProgress);
}

/** Google Slides/Docs/Sheets or a Drive PDF shared "anyone with the link": copied in, then prepared. */
export async function importGoogle(url: string, onProgress?: (done: number, total: number) => void): Promise<{ doc: VaultDoc; result: ProcessResult }> {
  const { doc } = await intel<{ doc: VaultDoc }>("import_url", { url });
  const result = await reprocessDoc(doc, onProgress);
  return { doc: { ...doc, render_status: result.status, render_error: result.message ?? null, page_count: result.pages }, result };
}
export async function readScannedPages(doc: VaultDoc) {
  return intel<{ started?: boolean; pages: number; message?: string }>("ocr", { file_id: doc.id });
}

const LINK_HOSTS = /(^|\.)(youtube\.com|youtu\.be|loom\.com|vimeo\.com|notion\.so|notion\.site|docs\.google\.com|drive\.google\.com|figma\.com|calendly\.com|airtable\.com|pitch\.com|canva\.com|dropbox\.com)$/i;
export async function addLink(url: string, title: string, section = "other"): Promise<VaultDoc> {
  const user = await uid();
  let u: URL;
  try { u = new URL(url.trim()); } catch { throw new VaultError("Enter a full link starting with https://"); }
  if (u.protocol !== "https:") throw new VaultError("Links must start with https://");
  const row = {
    user_id: user, filename: title.trim() || u.hostname, display_name: title.trim() || null, storage_path: "",
    file_type: "text/uri-list", file_size: 0, section, kind: "link", external_url: u.toString(),
    render_status: LINK_HOSTS.test(u.hostname) ? "ready" : "unsupported", source: "link",
  };
  return check(await db("vault_files").insert(row).select().single());
}

export async function docsByIds(ids: string[]): Promise<VaultDoc[]> {
  if (!ids.length) return [];
  return check(await db("vault_files").select("*").in("id", ids.slice(0, 50))) ?? [];
}
export async function updateDoc(id: string, patch: Partial<Pick<VaultDoc, "display_name" | "description" | "section" | "is_featured">>) {
  return check(await db("vault_files").update(patch).eq("id", id).select().single()) as VaultDoc;
}

export async function deleteDoc(doc: VaultDoc) {
  const versions = check(await db("vault_file_versions").select("storage_path").eq("file_id", doc.id)) ?? [];
  const paths = [doc.storage_path, ...versions.map((v: { storage_path: string }) => v.storage_path)].filter(Boolean);
  check(await db("vault_files").delete().eq("id", doc.id));
  await deleteVaultObjects(doc.user_id, doc.id, paths, doc.version).catch(() => {});
}

export interface PageRow { page_no: number; text: string; voice_path: string | null; voice_seconds: number | null; width: number | null; height: number | null }
export async function listPages(doc: VaultDoc): Promise<PageRow[]> {
  return check(await db("vault_file_pages").select("page_no,text,voice_path,voice_seconds,width,height")
    .eq("file_id", doc.id).eq("version", doc.version).order("page_no")) ?? [];
}
/** Founder's own preview of rendered pages (small images). */
export async function pageThumbs(doc: VaultDoc, pages: number[], size: "sm" | "lg" = "sm"): Promise<Record<number, string>> {
  if (!pages.length) return {};
  const paths = pages.map((p) => pageImagePath(doc.user_id, doc.id, doc.version, p, size));
  const { data } = await supabase.storage.from("vault").createSignedUrls(paths, 600);
  const out: Record<number, string> = {};
  (data ?? []).forEach((d, i) => { if (d.signedUrl) out[pages[i]] = d.signedUrl; });
  return out;
}
export async function sheetDataUrl(doc: VaultDoc): Promise<string | null> {
  const { data } = await supabase.storage.from("vault").createSignedUrl(sheetDataPath(doc.user_id, doc.id, doc.version), 600);
  return data?.signedUrl ?? null;
}
export async function originalUrl(doc: VaultDoc): Promise<string | null> {
  if (!doc.storage_path) return doc.external_url;
  const { data } = await supabase.storage.from("vault").createSignedUrl(doc.storage_path, 600);
  return data?.signedUrl ?? null;
}

// ── Voice-over per page ──────────────────────────────────────────────────────
export async function saveVoice(doc: VaultDoc, page: number, audio: Blob, seconds: number) {
  const path = voicePath(doc.user_id, doc.id, doc.version, page);
  const type = audio.type.split(";")[0] || "audio/webm";
  const up = await supabase.storage.from("vault").upload(path, audio, { contentType: type, upsert: true });
  if (up.error) throw new VaultError(up.error.message);
  check(await db("vault_file_pages").update({ voice_path: path, voice_seconds: Math.round(seconds) })
    .eq("file_id", doc.id).eq("version", doc.version).eq("page_no", page));
}
export async function removeVoice(doc: VaultDoc, page: number) {
  await supabase.storage.from("vault").remove([voicePath(doc.user_id, doc.id, doc.version, page)]);
  check(await db("vault_file_pages").update({ voice_path: null, voice_seconds: null })
    .eq("file_id", doc.id).eq("version", doc.version).eq("page_no", page));
}
export async function voiceUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from("vault").createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}

// ── Rooms ────────────────────────────────────────────────────────────────────
export async function listRooms(): Promise<Room[]> {
  return check(await db("dataroom_rooms").select("*").order("created_at", { ascending: false })) ?? [];
}
export async function createRoom(name: string, stage: RoomStage): Promise<Room> {
  return check(await db("dataroom_rooms").insert({ name: name.trim() || "Data room", stage }).select().single());
}
export async function updateRoom(id: string, patch: Partial<Pick<Room, "name" | "stage" | "description" | "branding" | "round" | "show_verified">>): Promise<Room> {
  return check(await db("dataroom_rooms").update(patch).eq("id", id).select().single());
}
export async function deleteRoom(id: string) { check(await db("dataroom_rooms").delete().eq("id", id)); }
export async function listRoomItems(roomId: string): Promise<RoomItem[]> {
  return check(await db("dataroom_room_items").select("*").eq("room_id", roomId).order("position")) ?? [];
}
export async function addRoomItem(roomId: string, fileId: string, folder: string, checklistKey: string | null = null, position = 0) {
  check(await db("dataroom_room_items").upsert({ room_id: roomId, file_id: fileId, folder, checklist_key: checklistKey, position }));
}
export async function updateRoomItem(roomId: string, fileId: string, patch: Partial<Pick<RoomItem, "folder" | "position" | "checklist_key">>) {
  check(await db("dataroom_room_items").update(patch).eq("room_id", roomId).eq("file_id", fileId));
}
export async function removeRoomItem(roomId: string, fileId: string) {
  check(await db("dataroom_room_items").delete().eq("room_id", roomId).eq("file_id", fileId));
}
export async function uploadBrandLogo(roomId: string, file: File): Promise<string> {
  const user = await uid();
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 2 * 1024 * 1024) throw new VaultError("Logo must be a PNG, JPG or WebP under 2 MB.");
  const path = `${user}/branding/${roomId}-${Date.now()}`;
  const up = await supabase.storage.from("vault").upload(path, file, { contentType: file.type, upsert: true });
  if (up.error) throw new VaultError(up.error.message);
  return path;
}

// ── Links ────────────────────────────────────────────────────────────────────
// password_hash is write-only from here: the database bcrypt-hashes it on write.
const SHARE_COLS = "id,token,label,investor_name,investor_email,investor_firm,requires_nda,require_email,verify_email,allow_download,has_password,is_active,expires_at,total_views,last_viewed_at,visible_sections,allowed_file_ids,file_id,room_id,allow_domains,block_domains,crm_entry_id,crm_autopilot,enable_qa,enable_ai_qa,notify_founder,created_at,ai_review,parent_share_id,invited_by,followed_up_at,purpose,allow_comments,ask_email";
const SHARE_FIELDS: (keyof ShareInput)[] = ["label", "investor_name", "investor_email", "investor_firm", "requires_nda",
  "require_email", "verify_email", "allow_download", "expires_at", "file_id", "room_id", "allow_domains", "block_domains",
  "crm_entry_id", "crm_autopilot", "enable_qa", "enable_ai_qa", "notify_founder", "is_active", "ai_review", "purpose",
  "allow_comments", "followed_up_at", "ask_email", "visible_sections"];
function shareRow(input: ShareInput): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const k of SHARE_FIELDS) if (k in input && input[k] !== undefined) row[k] = input[k];
  if (row.expires_at === "") row.expires_at = null;
  if (row.verify_email) row.require_email = true; // verifying implies asking
  // undefined = unchanged, "" = remove, anything else = new password
  if (typeof input.password === "string") row.password_hash = input.password;
  return row;
}
export async function listShares(): Promise<Share[]> {
  return check(await db("dataroom_shares").select(SHARE_COLS).order("created_at", { ascending: false })) ?? [];
}
export async function createShare(input: ShareInput): Promise<Share> {
  const user = await uid();
  const row = shareRow(input);
  if (!row.expires_at) delete row.expires_at;
  if (input.password === "") delete row.password_hash;
  return check(await db("dataroom_shares").insert({ ...row, user_id: user }).select(SHARE_COLS).single());
}
/** "I followed up" / "Call booked": records it on the link and moves the CRM stage (creating the CRM entry if needed). */
export async function recordFollowUp(shareId: string, outcome: "sent" | "call") {
  return check(await rpc("dataroom_record_followup", { p_share: shareId, p_outcome: outcome })) as
    { followed_up_at: string; crm_entry_id: string | null; stage_id: string | null; stage_changed: boolean };
}
export async function updateShare(id: string, input: ShareInput): Promise<Share> {
  return check(await db("dataroom_shares").update(shareRow(input)).eq("id", id).select(SHARE_COLS).single());
}
export async function deleteShare(id: string) { check(await db("dataroom_shares").delete().eq("id", id)); }
// "/?d=<token>", not "/dataroom/<token>": the host answers deep links with "Not Found" (lib/auth-redirect.ts).
export const shareUrl = (token: string) => dataroomUrl(token);
/** "View as investor": the founder's own preview of a link (nothing is recorded). */
export const previewUrl = (token: string) => `${dataroomUrl(token)}&preview=1`;

// ── Folder order (same rules as the server's orderFolders) ───────────────────
const FOLDER_RANKS: Array<[RegExp, number]> = [
  [/pitch|overview|deck|one[- ]?pager|summary/i, 0], [/traction|customer|metric|kpi|growth/i, 1],
  [/financ|model|revenue|money|budget/i, 2], [/team|founder|people|hiring/i, 3], [/product|tech|demo/i, 4],
  [/market|competit|industry/i, 5], [/legal|company|corporate|incorporation|cap ?table|contract|ip\b/i, 7], [/^other$/i, 8],
];
const folderRank = (n: string) => FOLDER_RANKS.find(([re]) => re.test(n))?.[1] ?? 6;
export function orderFolders(names: string[], own: string[] = []): string[] {
  const pos = (n: string) => { const i = own.indexOf(n); return i === -1 ? Infinity : i; };
  return [...new Set(names)].sort((a, b) => (pos(a) - pos(b)) || (folderRank(a) - folderRank(b)) || a.localeCompare(b));
}

// ── Activity ─────────────────────────────────────────────────────────────────
/** For one link: who reached the welcome screen, who went in, and which folders they opened. */
export interface FolderActivity { covers: number; entered: number; withEmail: number; folders: Array<{ name: string; visits: number }> }
export async function folderActivity(shareId: string): Promise<FolderActivity> {
  const rows = (check(await db("dataroom_views").select("event,visit_id,folder,viewer_email")
    .eq("share_id", shareId).in("event", ["cover_view", "room_open", "folder_open"]).order("created_at", { ascending: false }).limit(2000)) ?? []) as
    Array<{ event: string; visit_id: string | null; folder: string | null; viewer_email: string | null }>;
  const opens = rows.filter((r) => r.event === "room_open");
  const byFolder = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.event !== "folder_open" || !r.folder) continue;
    if (!byFolder.has(r.folder)) byFolder.set(r.folder, new Set());
    byFolder.get(r.folder)!.add(r.visit_id ?? "");
  }
  return {
    covers: rows.filter((r) => r.event === "cover_view").length,
    entered: opens.length,
    withEmail: opens.filter((r) => r.viewer_email).length,
    folders: [...byFolder].map(([name, v]) => ({ name, visits: v.size })),
  };
}
export interface ViewEvent {
  id: string; share_id: string; visit_id: string | null; file_id: string | null; viewer_name: string | null;
  viewer_email: string | null; event: string; duration_seconds: number | null; created_at: string;
}
export interface PageView { visit_id: string; share_id: string; file_id: string; version: number; page_no: number; ms: number; views: number; last_at: string }
export async function listEvents(shareIds?: string[], limit = 500): Promise<ViewEvent[]> {
  let q = db("dataroom_views").select("id,share_id,visit_id,file_id,viewer_name,viewer_email,event,duration_seconds,created_at")
    .order("created_at", { ascending: false }).limit(limit);
  if (shareIds?.length) q = q.in("share_id", shareIds);
  return check(await q) ?? [];
}
/** Counted in the database: one row per link, however many visits it has. */
export interface LinkStats {
  share_id: string; visits: number; visits_7d: number; total_seconds: number; last_activity: string | null;
  pages_seen: number; total_pages: number; downloads: number; questions: number; open_questions: number;
  viewers: number; team_links: number; team_visits: number; top_pages: Array<{ file_id: string; page_no: number; ms: number }>;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase.rpc as any)(fn, args);
export async function linkStats(): Promise<LinkStats[]> {
  return check(await rpc("dataroom_link_stats")) ?? [];
}
export interface PageAgg { file_id: string; version: number; page_no: number; ms: number; viewers: number }
export async function pageStatsFor(shareId: string): Promise<PageAgg[]> {
  return check(await rpc("dataroom_page_stats", { p_share: shareId })) ?? [];
}
export interface Visit {
  visit_id: string; started_at: string; viewer_name: string | null; viewer_email: string | null; seconds: number;
  files: number; downloads: number; voice: boolean; user_agent: string | null;
}
export async function visitsFor(shareId: string, limit = 100): Promise<Visit[]> {
  return check(await rpc("dataroom_visits", { p_share: shareId, p_limit: limit })) ?? [];
}
export async function listAgreements(shareId: string) {
  return check(await db("dataroom_agreements").select("viewer_name,viewer_email,accepted_at,ip_address")
    .eq("share_id", shareId).order("accepted_at", { ascending: false })) ?? [];
}

// ── Q&A ──────────────────────────────────────────────────────────────────────
export async function listQuestions(): Promise<Question[]> {
  return check(await db("dataroom_questions").select("*").order("created_at", { ascending: false }).limit(300)) ?? [];
}
export async function answerQuestion(q: Question, answer: string, saveToBank: boolean) {
  // Changing an answer the investor already saw is flagged to them as "updated by the founder".
  const shown = (q.status === "answered" || q.status === "ai_answered") && !!q.answer && q.answer.trim() !== answer.trim();
  check(await db("dataroom_questions").update({
    answer, answer_source: "founder", status: "answered", answered_at: new Date().toISOString(), draft_answer: null,
    ...(shown ? { revised_at: new Date().toISOString() } : {}),
  }).eq("id", q.id));
  if (saveToBank) await addToBank(q.body, answer);
}
/** Approve the AI's draft as written: the investor sees it labelled as an AI answer the founder approved. */
export async function approveDraft(q: Question) {
  if (!q.draft_answer) throw new VaultError("There's no draft to approve.");
  check(await db("dataroom_questions").update({
    answer: q.draft_answer, draft_answer: null, status: "ai_answered", answered_at: new Date().toISOString(),
  }).eq("id", q.id));
}
export async function setQuestionStatus(id: string, status: Question["status"]) {
  check(await db("dataroom_questions").update({ status }).eq("id", id));
}
export interface BankEntry { id: string; question: string; answer: string; updated_at: string }
export async function listBank(): Promise<BankEntry[]> {
  return check(await db("dataroom_answer_bank").select("id,question,answer,updated_at").order("updated_at", { ascending: false })) ?? [];
}
export async function addToBank(question: string, answer: string) {
  check(await db("dataroom_answer_bank").insert({ question: question.slice(0, 1000), answer: answer.slice(0, 4000) }));
}
export async function updateBank(id: string, patch: { question?: string; answer?: string }) {
  check(await db("dataroom_answer_bank").update(patch).eq("id", id));
}
export async function deleteBank(id: string) { check(await db("dataroom_answer_bank").delete().eq("id", id)); }

// ── Updates ──────────────────────────────────────────────────────────────────
export async function listUpdates(): Promise<Update[]> {
  return check(await db("dataroom_updates").select("*").order("created_at", { ascending: false })) ?? [];
}
export async function saveUpdate(u: Partial<Update> & { title: string }): Promise<Update> {
  const row = { room_id: u.room_id ?? null, title: u.title, body: u.body ?? "", kpis: u.kpis ?? [] };
  if (u.id) return check(await db("dataroom_updates").update(row).eq("id", u.id).select().single());
  return check(await db("dataroom_updates").insert(row).select().single());
}
export async function deleteUpdate(id: string) { check(await db("dataroom_updates").delete().eq("id", id)); }

// ── CRM (for linking a link to an investor) ──────────────────────────────────
export interface CrmEntry { id: string; name: string; organization: string; email: string | null; stage_id: string }
export async function listCrm(): Promise<CrmEntry[]> {
  return check(await db("crm_investor_entries").select("id,name,organization,email,stage_id").order("created_at", { ascending: false }).limit(500)) ?? [];
}

// ── Founder AI (dataroom-intel Edge Function) ────────────────────────────────
export interface Insight<T = Record<string, unknown>> { id: string; kind: string; subject_id: string; data: T; created_at: string }
export async function latestInsight<T>(kind: string, subjectId: string): Promise<Insight<T> | null> {
  const rows = check(await db("dataroom_insights").select("*").eq("kind", kind).eq("subject_id", subjectId)
    .order("created_at", { ascending: false }).limit(1)) ?? [];
  return rows[0] ?? null;
}
export async function intel<T>(action: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("dataroom-intel", { headers: functionRegionHeaders(), body: { action, ...args } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "";
    try { detail = ctx ? (await ctx.clone().json())?.error || "" : ""; } catch { /* not JSON */ }
    throw new VaultError(detail || "That didn't work. Try again in a moment.");
  }
  return data as T;
}

// ── Verified revenue ─────────────────────────────────────────────────────────
export interface Verification {
  id: string; provider: string; account_label: string | null; period_start: string; period_end: string;
  monthly: Array<{ month: string; currency: string; amount: number; count: number }>; verified_at: string;
}
export async function latestVerification(): Promise<Verification | null> {
  const rows = check(await db("dataroom_verifications").select("*").order("verified_at", { ascending: false }).limit(1)) ?? [];
  return rows[0] ?? null;
}
export async function verifyRevenue(secretKey: string, months = 6): Promise<Verification> {
  return (await intel<{ verification: Verification }>("verify_revenue", { secret_key: secretKey, months })).verification;
}
export async function deleteVerification(id: string) { check(await db("dataroom_verifications").delete().eq("id", id)); }

// ── Advisor review: send a room link into an advisor job's chat ──────────────
export interface AdvisorJob { id: string; service_type: string | null; status: string | null; advisor_id: string | null; advisor_name?: string | null }
export async function listAdvisorJobs(): Promise<AdvisorJob[]> {
  const user = await uid();
  const rows = check(await db("advisor_requests").select("id,service_type,status,advisor_id,founder_id,user_id")
    .or(`founder_id.eq.${user},user_id.eq.${user}`).order("created_at", { ascending: false }).limit(50)) ?? [];
  return (rows as Array<AdvisorJob & { status: string | null }>).filter((r) => !["cancelled", "completed", "declined", "rejected"].includes(String(r.status)));
}
export async function sendLinkToAdvisor(jobId: string, url: string, note: string) {
  const user = await uid();
  check(await db("advisor_messages").insert({
    request_id: jobId, sender_id: user, sender_role: "founder", message_type: "text",
    content: `${note ? `${note}\n\n` : ""}Please review my data room here: ${url}\nYou can leave comments on any page; I'll see them in my vault.`,
  }));
}

// ── Admin ────────────────────────────────────────────────────────────────────
export interface DataroomFunnel {
  days: number; founders: number; links: number; opened_7d: number; deep_read: number; asked: number; meetings: number;
  team_links: number; followed_up: number; ai_answers: number; ai_corrected: number; stuck_docs: number;
}
export async function dataroomFunnel(days = 30): Promise<DataroomFunnel> {
  return check(await rpc("dataroom_admin_funnel", { p_days: days }));
}
