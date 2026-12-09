// Cloud routes: vault. Moved from cloud-routes.ts without changes; the route table stays there.
import { supabase } from "@/lib/supabase";
import { type Ctx, fail, requireUserId } from "./shared";

// ── Founder Vault ────────────────────────────────────────────────────────────
export async function listVaultFiles() {
  await requireUserId();
  const { data, error } = await supabase.from("vault_files" as any).select("*").order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}
// What the vault accepts (mirrors the `vault` bucket's allowlist). Browsers often send
// no type for .md/.csv/.key, so the type is taken from the extension when missing.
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
export const VAULT_MAX_BYTES = 100 * 1024 * 1024;
export async function uploadVaultFile({ body }: Ctx) {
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
export async function updateVaultFile({ m, body }: Ctx) {
  const patch: Record<string, unknown> = {};
  for (const k of ["display_name", "description", "section", "is_featured"]) if (body && k in body) patch[k] = body[k];
  const { data, error } = await supabase.from("vault_files" as any).update(patch).eq("id", m[1]).select().single();
  fail(error);
  return data;
}
export async function deleteVaultFile({ m }: Ctx) {
  const { data } = await supabase.from("vault_files" as any).select("storage_path").eq("id", m[1]).maybeSingle();
  if ((data as any)?.storage_path) await supabase.storage.from("vault").remove([(data as any).storage_path]);
  const { error } = await supabase.from("vault_files" as any).delete().eq("id", m[1]);
  fail(error);
  return { ok: true };
}
export async function getVaultIdentity() {
  await requireUserId();
  const { data, error } = await supabase.from("vault_identity" as any).select("*").maybeSingle();
  fail(error);
  const d: any = data || {};
  return { profile: d.profile ?? {}, dna: d.dna ?? {}, voice: d.voice ?? {} };
}
export async function saveVaultIdentity({ body }: Ctx) {
  const uid = await requireUserId();
  const row: Record<string, unknown> = { user_id: uid };
  for (const k of ["profile", "dna", "voice"]) if (body && k in body) row[k] = body[k];
  const { error } = await supabase.from("vault_identity" as any).upsert(row);
  fail(error);
  return getVaultIdentity();
}
// password_hash is write-only from here: the database hashes it on write and the
// app only ever reads has_password.
export const SHARE_COLS = "id,token,label,investor_name,investor_email,investor_firm,requires_nda,require_email,allow_download,has_password,is_active,expires_at,total_views,last_viewed_at,visible_sections,allowed_file_ids,created_at";
export const SHARE_FIELDS = ["label", "investor_name", "investor_email", "investor_firm", "requires_nda", "require_email",
  "allow_download", "is_active", "expires_at", "visible_sections", "allowed_file_ids"];
export function shareRow(body: any): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const k of SHARE_FIELDS) if (body && k in body) row[k] = body[k];
  if (row.expires_at === "") row.expires_at = null;
  // undefined = leave unchanged, "" = remove the password, anything else = new password.
  if (body && typeof body.password === "string") row.password_hash = body.password;
  return row;
}
export async function listShares() {
  await requireUserId();
  const { data, error } = await supabase.from("dataroom_shares" as any).select(SHARE_COLS).order("created_at", { ascending: false });
  fail(error);
  return data ?? [];
}
export async function createShare({ body }: Ctx) {
  const uid = await requireUserId();
  const row = shareRow(body);
  if (!row.expires_at) delete row.expires_at;
  const { data, error } = await supabase.from("dataroom_shares" as any).insert({ ...row, user_id: uid }).select(SHARE_COLS).single();
  fail(error);
  return data;
}
export async function updateShare({ m, body }: Ctx) {
  const { data, error } = await supabase.from("dataroom_shares" as any).update(shareRow(body)).eq("id", m[1]).select(SHARE_COLS).single();
  fail(error);
  return data;
}
export async function deleteShare({ m }: Ctx) {
  const { error } = await supabase.from("dataroom_shares" as any).delete().eq("id", m[1]);
  fail(error);
  return { ok: true };
}
export async function shareAnalytics() {
  await requireUserId();
  const { data, error } = await supabase.from("dataroom_views" as any).select("*").order("created_at", { ascending: false }).limit(200);
  fail(error);
  return data ?? [];
}
