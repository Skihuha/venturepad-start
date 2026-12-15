// ── gee handlers: memory (split from handlers.ts; every query scoped to ctx.uid) ──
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
import { loadFacts, ownedApplication, parse } from "./shared.ts";
import { memoryRows } from "./applications.ts";
// ── Memory ──────────────────────────────────────────────────────────────────
export async function saveMemory(ctx: Ctx) {
  const b = parse(S.SaveMemoryBody, ctx.body);
  const app = await ownedApplication(ctx, b.application_id);
  const facts = await loadFacts(ctx);
  let keys: string[];
  if (b.answer_id) {
    const { data, error } = await ctx.admin.from("gee_answers").select("vault_sources").eq("id", b.answer_id).eq("user_id", ctx.uid).maybeSingle();
    dbFail(ctx, "memory.answer", error);
    if (!data) throw notFound("That answer");
    keys = [...new Set<string>((data.vault_sources ?? []).map((s: Row) => String(s.key)))];
  } else keys = [];
  if (!keys.length) keys = retrieve(b.question, facts).facts.map((f) => f.key);
  const cats = categorise(b.question);
  const { data, error } = await ctx.admin.from("gee_memory").insert({
    user_id: ctx.uid, application_id: app?.id ?? null, question: b.question, answer: b.answer, category: cats[0], fact_keys: keys, facts_hash: await factsHash(facts, keys),
  }).select("id,question,answer,category,created_at").single();
  dbFail(ctx, "memory.insert", error);
  const warnings = checkAnswer({ answer: b.answer, facts, usedFactIds: [], conflicts: findConflicts(facts), supportText: supportFor({ question: b.question }) });
  await audit(ctx, "memory_save", "gee_memory", data!.id, { chars: b.answer.length });
  return { ...data, verification_warnings: warnings };
}
export async function searchMemory(ctx: Ctx) {
  const q = (ctx.query.get("q") ?? "").trim().slice(0, 300);
  const pg = paging(ctx.query);
  if (!q) {
    const { data, error } = await ctx.admin.from("gee_memory").select("id,question,answer,category,updated_at").in("user_id", [...new Set([ctx.uid, ctx.vaultUid])]).is("deleted_at", null)
      .order("updated_at", { ascending: false }).range(pg.from, pg.to);
    dbFail(ctx, "memory.list", error);
    return paged(data, pg);
  }
  const facts = await loadFacts(ctx);
  const matches = await rankMemory(q, categorise(q), await memoryRows(ctx), (keys) => factsHash(facts, keys), 0.15);
  return { items: matches, page: 1, limit: matches.length, has_more: false };
}
export async function updateMemory(ctx: Ctx) {
  const id = uuidParam(ctx.params[0], "That saved answer");
  const b = parse(S.UpdateMemoryBody, ctx.body);
  const facts = await loadFacts(ctx);
  const { data: cur } = await ctx.admin.from("gee_memory").select("fact_keys,question").eq("id", id).eq("user_id", ctx.uid).is("deleted_at", null).maybeSingle();
  if (!cur) throw notFound("That saved answer");
  const patch: Row = { facts_hash: await factsHash(facts, cur.fact_keys) }; // re-approving refreshes what it was checked against
  if (b.answer) patch.answer = b.answer;
  if (b.question) { patch.question = b.question; patch.category = categorise(b.question)[0]; }
  const { data, error } = await ctx.admin.from("gee_memory").update(patch).eq("id", id).eq("user_id", ctx.uid).select("id,question,answer,category,updated_at").single();
  dbFail(ctx, "memory.update", error);
  await audit(ctx, "memory_update", "gee_memory", id);
  return data;
}
export async function deleteMemory(ctx: Ctx) {
  const id = uuidParam(ctx.params[0], "That saved answer");
  const { data, error } = await ctx.admin.from("gee_memory").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("user_id", ctx.uid).is("deleted_at", null).select("id");
  dbFail(ctx, "memory.delete", error);
  if (!data?.length) throw notFound("That saved answer");
  await audit(ctx, "memory_delete", "gee_memory", id);
  return { ok: true };
}
