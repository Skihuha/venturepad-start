// ── gee handlers: auth (split from handlers.ts; every query scoped to ctx.uid) ──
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
import { SITE, parse } from "./shared.ts";
// ── Auth & sessions ─────────────────────────────────────────────────────────
export async function registerSession(ctx: Ctx) {
  const b = parse(S.RegisterSession, ctx.body);
  if (!ctx.authSessionId) throw new ApiError(401, "bad_token", "Sign in again.");
  const { data: existing } = await ctx.admin.from("gee_sessions").select("*").eq("user_id", ctx.uid).eq("auth_session_id", ctx.authSessionId).maybeSingle();
  if (existing?.revoked_at) throw new ApiError(401, "session_revoked", "This sign-in was ended. Sign in again.");
  if (existing) return { session_id: existing.id, created_at: existing.created_at, device_label: existing.device_label };
  const { data, error } = await ctx.admin.from("gee_sessions").insert({ user_id: ctx.uid, auth_session_id: ctx.authSessionId, device_label: b.device_label, extension_version: b.extension_version ?? null })
    .select("id,created_at,device_label").single();
  if (error?.code === "23505") {
    // Registered at the same moment by another request from this sign-in (the panel and
    // the service worker both start up): return the row that won.
    const { data: won } = await ctx.admin.from("gee_sessions").select("*").eq("user_id", ctx.uid).eq("auth_session_id", ctx.authSessionId).maybeSingle();
    if (won && !won.revoked_at) return { session_id: won.id, created_at: won.created_at, device_label: won.device_label };
  }
  dbFail(ctx, "session.insert", error);
  await audit(ctx, "session_start", "gee_session", data!.id, { device: b.device_label });
  await track(ctx, "gee_signed_in", { version: b.extension_version ?? "", device: b.device_label });
  return { session_id: data!.id, created_at: data!.created_at, device_label: data!.device_label };
}

// ── What the extension reports: errors and a few product events ─────────────
export async function clientError(ctx: Ctx) {
  const b = parse(S.ClientErrorBody, ctx.body);
  if (!(await allow(ctx.admin, { key: `hour:gee-client-error:${ctx.uid}`, limit: 30, windowS: 3600 }))) return { ok: true, recorded: false };
  // codes, ids and a short message only; the extension never sends page text here
  await logError("gee-extension", `${b.where}: ${b.code}${b.message ? ` (${b.message.slice(0, 200)})` : ""}`,
    { version: clientVersion(ctx.req.headers.get("x-client-info")), request_id: b.request_id ?? null, route: b.route ?? null, rid: ctx.rid }, ctx.uid);
  return { ok: true, recorded: true };
}
export async function clientEvent(ctx: Ctx) {
  const b = parse(S.ClientEventBody, ctx.body);
  if (!(await allow(ctx.admin, { key: `hour:gee-client-event:${ctx.uid}`, limit: 120, windowS: 3600 }))) return { ok: true, recorded: false };
  await track(ctx, b.name, { ...b.props, version: clientVersion(ctx.req.headers.get("x-client-info")) ?? "" });
  return { ok: true, recorded: true };
}

export async function profileName(ctx: Ctx): Promise<string | null> {
  const { data } = await ctx.admin.from("profiles").select("full_name").eq("id", ctx.uid).maybeSingle();
  return data?.full_name ?? null;
}
export async function me(ctx: Ctx) {
  return {
    extension: versionInfo(),
    user: { id: ctx.uid, email: ctx.email, name: await profileName(ctx) },
    session: ctx.session ? { id: ctx.session.id, device_label: ctx.session.device_label, created_at: ctx.session.created_at } : null,
    entitlement: entitlementView(ctx.db, ctx.state),
    team: ctx.team ? { role: "member", owner_name: ctx.team.owner_name } : null,
  };
}
export const status = (ctx: Ctx) => ({ authenticated: true, account_state: ctx.state, entitlement: entitlementView(ctx.db, ctx.state) });

export async function logout(ctx: Ctx) {
  const { error } = await ctx.admin.from("gee_sessions").update({ revoked_at: new Date().toISOString(), revoked_reason: "logout" }).eq("id", ctx.session!.id).eq("user_id", ctx.uid).is("revoked_at", null);
  dbFail(ctx, "logout", error);
  // also ends the Supabase sign-in, so its refresh token stops working
  const { error: so } = await ctx.admin.auth.admin.signOut(ctx.jwt, "local");
  if (so) console.warn(JSON.stringify({ rid: ctx.rid, where: "logout.signOut", msg: so.message }));
  await audit(ctx, "session_logout", "gee_session", ctx.session!.id);
  return { ok: true };
}
export async function listSessions(ctx: Ctx) {
  const { data, error } = await ctx.admin.from("gee_sessions").select("id,device_label,extension_version,created_at,last_seen_at,revoked_at,revoked_reason")
    .eq("user_id", ctx.uid).order("created_at", { ascending: false }).limit(50);
  dbFail(ctx, "sessions.list", error);
  return { items: (data ?? []).map((s) => ({ ...s, current: s.id === ctx.session?.id })) };
}
export async function revokeSession(ctx: Ctx) {
  const id = uuidParam(ctx.params[0], "That sign-in");
  const { data, error } = await ctx.admin.from("gee_sessions").update({ revoked_at: new Date().toISOString(), revoked_reason: "revoked" })
    .eq("id", id).eq("user_id", ctx.uid).is("revoked_at", null).select("id");
  dbFail(ctx, "sessions.revoke", error);
  if (!data?.length) throw notFound("That sign-in");
  await audit(ctx, "session_revoke", "gee_session", id);
  return { ok: true };
}

// ── Subscription ────────────────────────────────────────────────────────────
export const entitlements = (ctx: Ctx) => entitlementView(ctx.db, ctx.state);
export const portal = (_ctx: Ctx) => ({ url: `${SITE()}/credits`, kind: "packages_page", note: "Packages are bought on VenturePrep (M-Pesa or card)." });
