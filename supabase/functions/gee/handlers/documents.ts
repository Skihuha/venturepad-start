// ── gee handlers: documents (split from handlers.ts; every query scoped to ctx.uid) ──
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
import { loadDocs, ownedOpportunity, parse } from "./shared.ts";
import { pageText } from "./opportunities.ts";
// ── Documents ───────────────────────────────────────────────────────────────
export async function analyseRequirements(ctx: Ctx) {
  const b = parse(S.RequirementsBody, ctx.body);
  if (b.opportunity_id) {
    const opp = await ownedOpportunity(ctx, b.opportunity_id);
    return { requirements: opp!.requirements?.documents ?? [], accepts_links: opp!.requirements?.accepts_links ?? null };
  }
  const p = cleanSnapshot(b.page as PageSnapshot);
  const text = pageText(p);
  return { requirements: requirementsFromText(text), attachments: attachmentMode(p.fields, text) };
}
export async function recommendDocs(ctx: Ctx) {
  const b = parse(S.RecommendBody, ctx.body);
  let reqs: Array<{ type: string; label: string; evidence: string | null; mandatory: boolean }>;
  let acceptsLinks: boolean | null = null;
  if (b.opportunity_id) {
    const opp = await ownedOpportunity(ctx, b.opportunity_id);
    reqs = opp!.requirements?.documents ?? [];
    acceptsLinks = opp!.requirements?.accepts_links ?? null;
  } else {
    reqs = b.requirements!.filter((r) => DOC_TYPES.some((d) => d.id === r.type)).map((r) => ({ type: r.type, label: r.label ?? DOC_TYPES.find((d) => d.id === r.type)!.label, evidence: r.evidence ?? null, mandatory: r.mandatory }));
  }
  const recs = recommend(reqs, await loadDocs(ctx), ctx.today);
  return {
    recommendations: recs,
    summary: { required: recs.length, available: recs.filter((r) => r.status === "available").length, missing: recs.filter((r) => r.status === "missing").length, needs_attention: recs.filter((r) => ["expired", "outdated", "unreadable"].includes(r.status)).length },
    data_room_link: acceptsLinks === true
      ? { suitable: true, note: "This application accepts links, so a VenturePrep Data Room link can carry these documents." }
      : { suitable: false, note: acceptsLinks === false ? "This application wants uploaded files, so a link can't replace them." : "The page doesn't say links are accepted. Upload the files unless the funder says a link is fine." },
    shared: false,
  };
}
export async function documentAvailability(ctx: Ctx) {
  const docs = await loadDocs(ctx);
  return { items: docs.map((d) => ({ ...classify(d), file_type: d.file_type, updated_at: d.updated_at, ocr_status: d.ocr_status })), total: docs.length };
}
