// ── gee handlers: tracking (split from handlers.ts; every query scoped to ctx.uid) ──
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
import { ownedApplication, ownedOpportunity, parse } from "./shared.ts";

import { applicationHistory, getApplication } from "./vault.ts";
import { ownedFiles } from "./rooms.ts";
// ── Tracking ────────────────────────────────────────────────────────────────
export async function createTracking(ctx: Ctx) {
  const b = parse(S.CreateTrackingBody, ctx.body);
  const opp = await ownedOpportunity(ctx, b.opportunity_id);
  if (opp) {
    const { data: ex } = await ctx.admin.from("gee_applications").select("id").eq("user_id", ctx.uid).eq("opportunity_id", opp.id).is("deleted_at", null).maybeSingle();
    if (ex) throw new ApiError(409, "already_tracked", "You're already tracking this opportunity.", { application_id: ex.id });
  }
  const { data, error } = await ctx.admin.from("gee_applications").insert({
    user_id: ctx.uid, opportunity_id: opp?.id ?? null, name: b.name, organisation: b.organisation ?? opp?.organisation ?? null, url: b.url ?? opp?.url ?? null,
    deadline: b.deadline ?? opp?.deadline ?? null, status: b.status,
  }).select("*").single();
  dbFail(ctx, "tracking.insert", error);
  await audit(ctx, "tracking_create", "gee_application", data!.id, { status: b.status });
  return data;
}
export const listTracking = applicationHistory;
export const getTracking = getApplication;
export async function patchTracking(ctx: Ctx) {
  const app = await ownedApplication(ctx, ctx.params[0]);
  const b = parse(S.PatchTrackingBody, ctx.body);
  const patch: Row = { last_activity_at: new Date().toISOString() };
  if (b.status) {
    if (b.status === "submitted" && !b.confirm_submitted) {
      throw new ApiError(400, "confirmation_required", "Only you can confirm you've submitted. Send confirm_submitted: true.");
    }
    if (["successful", "unsuccessful"].includes(b.status) && !app!.submitted_at && !b.confirm_submitted) {
      throw new ApiError(400, "confirmation_required", "Confirm the application was submitted first (confirm_submitted: true).");
    }
    patch.status = b.status;
    if ((b.status === "submitted" || b.confirm_submitted) && !app!.submitted_at) { patch.submitted_at = new Date().toISOString(); patch.submission_source = "founder_confirmed"; await track(ctx, "gee_submitted"); }
  }
  if (b.deadline !== undefined) patch.deadline = b.deadline;
  if (b.notes !== undefined) patch.notes = b.notes;
  if (b.documents_selected) {
    await ownedFiles(ctx, b.documents_selected.map((d) => d.id));
    patch.documents_selected = b.documents_selected;
  }
  const { data, error } = await ctx.admin.from("gee_applications").update(patch).eq("id", app!.id).eq("user_id", ctx.uid).select("*").single();
  dbFail(ctx, "tracking.update", error);
  await audit(ctx, "tracking_update", "gee_application", app!.id, { status: b.status ?? null, from: app!.status });
  return data;
}
export async function deleteTracking(ctx: Ctx) {
  const app = await ownedApplication(ctx, ctx.params[0]);
  const { error } = await ctx.admin.from("gee_applications").update({ deleted_at: new Date().toISOString() }).eq("id", app!.id).eq("user_id", ctx.uid);
  dbFail(ctx, "tracking.delete", error);
  await audit(ctx, "tracking_delete", "gee_application", app!.id);
  return { ok: true };
}

// ── Usage ───────────────────────────────────────────────────────────────────
export async function usageSummary(ctx: Ctx) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await ctx.admin.from("gee_usage").select("operation,units,status").eq("user_id", ctx.uid).gte("created_at", since).limit(5000);
  dbFail(ctx, "usage.sum", error);
  const by: Record<string, { calls: number; units: number; refunded: number }> = {};
  for (const r of data ?? []) {
    const x = by[r.operation] ??= { calls: 0, units: 0, refunded: 0 };
    x.calls++; x.units += r.units; if (r.status === "refunded") x.refunded++;
  }
  // reuse is the headline: answers written once and used again, never charged
  const { data: ans, error: ae } = await ctx.admin.from("gee_answers").select("kind").eq("user_id", ctx.uid).gte("created_at", since).limit(5000);
  dbFail(ctx, "usage.answers", ae);
  const answers = { drafted: (ans ?? []).filter((a: Row) => a.kind !== "reused").length, reused: (ans ?? []).filter((a: Row) => a.kind === "reused").length };
  return { entitlement: entitlementView(ctx.db, ctx.state), last_30_days: by, answers };
}
export async function usageHistory(ctx: Ctx) {
  const pg = paging(ctx.query);
  const { data, error } = await ctx.admin.from("gee_usage").select("id,operation,units,status,model,latency_ms,created_at").eq("user_id", ctx.uid).order("created_at", { ascending: false }).range(pg.from, pg.to);
  dbFail(ctx, "usage.list", error);
  return paged(data, pg);
}
