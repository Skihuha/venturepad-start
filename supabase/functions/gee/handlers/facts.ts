// ── gee handlers: facts (split from handlers.ts; every query scoped to ctx.uid) ──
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
import { SITE, loadFacts, parse } from "./shared.ts";
import { ownedFiles } from "./rooms.ts";
// ── Vault facts (add what's missing, see conflicts) ─────────────────────────
export async function listFacts(ctx: Ctx) {
  const facts = await loadFacts(ctx);
  return { facts: facts.map((f) => ({ ...f, from: factFrom(f) })), conflicts: findConflicts(facts), outdated: facts.filter((f) => f.outdated).map((f) => f.id), vault_url: `${SITE()}/project?tab=identity` };
}
export async function addFact(ctx: Ctx) {
  if (ctx.team) throw new ApiError(403, "team_member_read_only", `You write from ${ctx.team.owner_name ?? "your team"}'s Founder Vault. Ask them to add or change files and facts.`);
  const b = parse(S.FactBody, ctx.body);
  if (b.document_id) await ownedFiles(ctx, [b.document_id]);
  const num = /revenue|expenditure|count|employees|_usd$/.test(b.key) ? Number(String(b.value).replace(/[^\d.-]/g, "")) : NaN;
  const { data, error } = await ctx.admin.from("gee_facts").insert({
    user_id: ctx.uid, key: b.key, value_text: b.value, value_num: Number.isFinite(num) && /\d/.test(b.value) ? num : null, as_of: b.as_of ?? null,
    source: "founder", verification: "unverified", document_id: b.document_id ?? null,
  }).select("id,key,value_text,as_of,source,verification,created_at").single();
  dbFail(ctx, "fact.insert", error);
  await audit(ctx, "fact_add", "gee_fact", data!.id, { key: b.key });
  const facts = await loadFacts(ctx);
  return { ...data, conflicts: findConflicts(facts).filter((c) => c.key === b.key) };
}
export async function deleteFact(ctx: Ctx) {
  if (ctx.team) throw new ApiError(403, "team_member_read_only", `You write from ${ctx.team.owner_name ?? "your team"}'s Founder Vault. Ask them to add or change files and facts.`);
  const id = uuidParam(ctx.params[0], "That fact");
  const { data, error } = await ctx.admin.from("gee_facts").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("user_id", ctx.uid).is("deleted_at", null).select("id");
  dbFail(ctx, "fact.delete", error);
  if (!data?.length) throw notFound("That fact");
  await audit(ctx, "fact_delete", "gee_fact", id);
  return { ok: true };
}
