// ── gee handlers: rooms (split from handlers.ts; every query scoped to ctx.uid) ──
// deno-lint-ignore-file no-unused-vars
import { ApiError, audit, clientVersion, track, versionInfo, type Ctx, dbFail, idempotent, notFound, paged, paging, Reply, type Row, usage, uuidParam } from "../http.ts";
import * as S from "../schemas.ts";
import { entitlementView } from "../../_shared/gee/entitlement.ts";
import { checkLimits, fitToLimit, questionKey, resolveLimits } from "../../_shared/gee/text.ts";
import { categorise, collectFacts, type Fact, factsForPrompt, factsHash, findConflicts, LABELS, questionType, retrieve } from "../../_shared/gee/vault.ts";
import { assess, cleanSnapshot, confidenceOf, type Criterion, findAmounts, findDates, findDeadline, injectionSignals, opportunitySignals, type PageSnapshot, urlKey } from "../../_shared/gee/opportunity.ts";
import { checkAnswer, supportFor, type Warning } from "../../_shared/gee/consistency.ts";
import { attachmentMode, classify, recommend, requirementsFromText, type VaultDoc, DOC_TYPES } from "../../_shared/gee/documents.ts";
import { type MemoryRow, rankMemory } from "../../_shared/gee/memory.ts";
import { DOC_FACT_KEYS, type DocRead, docText, documentGaps, factFrom, pickDocsToRead, sourceNote, verifyExtracted } from "../../_shared/gee/doc-read.ts";
import { extOf, fileText, FileTextError, UPLOAD_MAX_BYTES, UPLOAD_TYPES } from "../../_shared/gee/file-text.ts";
import { excerptText, type KbPage, rankPages, unsupportedSentences } from "../../_shared/gee/knowledge.ts";
import { allow, daily } from "../../_shared/rate-limit.ts";
import { logError } from "../../_shared/error-log.ts";
import { bareUrl, checkFunder, type FunderCheck, type FunderRow, hostOf, isFormHost } from "../../_shared/gee/funder.ts";
import { AiError, AnswerSchema, answerMessages, DocFactsSchema, docFactsMessages, OpportunitySchema, opportunityMessages, PROMPT_VERSIONS, runJson, ShortenSchema, shortenMessages } from "../../_shared/gee/ai-workflows.ts";
import { SITE, ownedOpportunity, parse } from "./shared.ts";

// ── Data rooms (the existing Founder Vault rooms and links) ─────────────────
export async function ownedRoom(ctx: Ctx, id: string | undefined) {
  const { data, error } = await ctx.admin.from("dataroom_rooms").select("id,name,description,created_at,updated_at").eq("id", uuidParam(id, "That data room")).eq("user_id", ctx.uid).maybeSingle();
  dbFail(ctx, "room.get", error);
  if (!data) throw notFound("That data room");
  return data;
}
export async function ownedFiles(ctx: Ctx, ids: string[]) {
  if (!ids.length) return [];
  const uniq = [...new Set(ids.map((i) => i.toLowerCase()))];
  const { data, error } = await ctx.admin.from("vault_files").select("id,filename,display_name,section").eq("user_id", ctx.uid).in("id", uniq);
  dbFail(ctx, "files.owned", error);
  if ((data ?? []).length !== uniq.length) throw new ApiError(404, "not_found", "One or more of those documents isn't in your Vault.");
  return data!;
}
export const FOLDER: Record<string, string> = { financials: "Financials", legal: "Legal", team: "Team", overview: "Overview", product: "Product", traction: "Traction" };
export async function addItems(ctx: Ctx, roomId: string, files: Row[]) {
  if (!files.length) return 0;
  const { error } = await ctx.admin.from("dataroom_room_items").upsert(files.map((f, i) => ({ room_id: roomId, file_id: f.id, folder: FOLDER[f.section] ?? "Other", position: i })), { onConflict: "room_id,file_id", ignoreDuplicates: true });
  dbFail(ctx, "room.items", error);
  return files.length;
}
export async function createRoom(ctx: Ctx) {
  const b = parse(S.CreateRoomBody, ctx.body);
  const opp = await ownedOpportunity(ctx, b.opportunity_id);
  const files = await ownedFiles(ctx, b.file_ids);
  const { data, error } = await ctx.admin.from("dataroom_rooms").insert({ user_id: ctx.uid, name: b.name, description: opp ? `For ${opp.name}${opp.organisation ? ` (${opp.organisation})` : ""}. Made with MyGee.` : "Made with MyGee." })
    .select("id,name,description,created_at").single();
  dbFail(ctx, "room.insert", error);
  const added = await addItems(ctx, data!.id, files);
  await audit(ctx, "room_create", "dataroom_room", data!.id, { files: added, opportunity: opp?.id ?? null });
  return { ...data, documents_added: added, manage_url: `${SITE()}/project?tab=rooms&room=${data!.id}` };
}
export async function listRooms(ctx: Ctx) {
  const pg = paging(ctx.query);
  const { data, error } = await ctx.admin.from("dataroom_rooms").select("id,name,description,created_at,updated_at").eq("user_id", ctx.uid).order("created_at", { ascending: false }).range(pg.from, pg.to);
  dbFail(ctx, "room.list", error);
  return paged(data, pg);
}
export async function getRoom(ctx: Ctx) {
  const room = await ownedRoom(ctx, ctx.params[0]);
  const [items, shares] = await Promise.all([
    ctx.admin.from("dataroom_room_items").select("file_id,folder,position,added_at").eq("room_id", room.id).order("position"),
    ctx.admin.from("dataroom_shares").select("id,token,label,investor_email,is_active,expires_at,allow_download,has_password,require_email,total_views,last_viewed_at,created_at")
      .eq("room_id", room.id).eq("user_id", ctx.uid).order("created_at", { ascending: false }),
  ]);
  dbFail(ctx, "room.items.get", items.error);
  dbFail(ctx, "room.shares.get", shares.error);
  const ids = (items.data ?? []).map((i) => i.file_id);
  const { data: files } = ids.length ? await ctx.admin.from("vault_files").select("id,filename,display_name").eq("user_id", ctx.uid).in("id", ids) : { data: [] };
  const title = new Map((files ?? []).map((f) => [f.id, f.display_name || f.filename]));
  const now = Date.now();
  return {
    ...room,
    documents: (items.data ?? []).map((i) => ({ ...i, title: title.get(i.file_id) ?? "(removed)" })),
    links: (shares.data ?? []).map(({ token, ...s }) => ({
      ...s, url: `${SITE()}/?d=${token}`,
      state: !s.is_active ? "revoked" : s.expires_at && Date.parse(s.expires_at) < now ? "expired" : "active",
    })),
    activity_url: `${SITE()}/project?tab=activity`,
  };
}
export async function addRoomDocs(ctx: Ctx) {
  const room = await ownedRoom(ctx, ctx.params[0]);
  const b = parse(S.AddDocsBody, ctx.body);
  const added = await addItems(ctx, room.id, await ownedFiles(ctx, b.file_ids));
  await ctx.admin.from("dataroom_rooms").update({ updated_at: new Date().toISOString() }).eq("id", room.id).eq("user_id", ctx.uid);
  await audit(ctx, "room_add_documents", "dataroom_room", room.id, { files: added });
  return { ok: true, documents_added: added };
}
export function shareRoom(ctx: Ctx) {
  return idempotent(ctx, `rooms.share.${ctx.params[0]}`, async () => {
    const room = await ownedRoom(ctx, ctx.params[0]);
    const b = parse(S.ShareBody, ctx.body);
    const { count } = await ctx.admin.from("dataroom_room_items").select("file_id", { count: "exact", head: true }).eq("room_id", room.id);
    if (!count) throw new ApiError(409, "room_empty", "Add at least one document to this room before sharing it.");
    const expires = new Date(Date.now() + b.expires_in_days * 86_400_000).toISOString();
    const { data, error } = await ctx.admin.from("dataroom_shares").insert({
      user_id: ctx.uid, room_id: room.id, label: b.label ?? room.name, investor_email: b.recipient_email ?? null, expires_at: expires,
      allow_download: b.allow_download, require_email: b.require_email || !!b.recipient_email, ...(b.password ? { password_hash: b.password } : {}),
    }).select("id,token,expires_at,allow_download,has_password,require_email").single();
    dbFail(ctx, "share.insert", error);
    await audit(ctx, "room_share", "dataroom_share", data!.id, { room: room.id, days: b.expires_in_days, download: b.allow_download, password: !!b.password });
    const { token, ...rest } = data!;
    return { status: 201, body: { ...rest, share_id: data!.id, url: `${SITE()}/?d=${token}`, note: "Anyone with this link (and the password, if set) can open the room until it expires or you turn it off. Copies someone already downloaded can't be taken back." } };
  });
}
export async function revokeRoom(ctx: Ctx) {
  const room = await ownedRoom(ctx, ctx.params[0]);
  const b = parse(S.RevokeBody, ctx.body);
  let q = ctx.admin.from("dataroom_shares").update({ is_active: false }).eq("room_id", room.id).eq("user_id", ctx.uid).eq("is_active", true);
  if (b.share_id) q = q.eq("id", b.share_id);
  const { data, error } = await q.select("id");
  dbFail(ctx, "share.revoke", error);
  if (b.share_id && !data?.length) {
    const { data: any } = await ctx.admin.from("dataroom_shares").select("id").eq("id", b.share_id).eq("room_id", room.id).eq("user_id", ctx.uid).maybeSingle();
    if (!any) throw notFound("That link");
  }
  await audit(ctx, "room_revoke", "dataroom_room", room.id, { links: data?.length ?? 0 });
  return { ok: true, links_turned_off: data?.length ?? 0, note: "The link stops working now. Copies someone already downloaded can't be taken back." };
}
