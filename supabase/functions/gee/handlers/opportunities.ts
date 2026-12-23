// ── gee handlers: opportunities (split from handlers.ts; every query scoped to ctx.uid) ──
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
import { aiFailure, coverage, knowledge, loadDocs, loadFacts, ownedOpportunity, parse, refund, sensibleAmount, take } from "./shared.ts";

// ── Page ────────────────────────────────────────────────────────────────────
export function pageText(p: PageSnapshot): string {
  const sec = p.sections.map((s) => `${s.heading}\n${s.text}`).join("\n\n");
  return (sec.length > p.main_text.length / 2 ? sec : p.main_text).slice(0, 40_000);
}
export function extraction(p: PageSnapshot, today: string) {
  const text = pageText(p);
  const signals = opportunitySignals(p);
  const questions = p.fields.filter((f) => isQuestion(f));
  return {
    url: p.url, title: p.title,
    opportunity_signals: signals,
    deadline: findDeadline(text, today),
    amounts: findAmounts(text),
    document_requirements: requirementsFromText(text),
    attachments: attachmentMode(p.fields, text),
    form: { fields: p.fields.length, questions: questions.length, file_uploads: p.fields.filter((f) => f.type === "file" || f.accepts_file).length },
    embedded_forms: p.iframes.filter((i) => !i.readable).map((i) => ({ origin: i.origin, readable: false, advice: "This form is inside a frame from another site. Open it in its own tab and MyGee can read it there." })),
    page_instructions: injectionSignals(text),
  };
}
export function pageExtract(ctx: Ctx) {
  const p = cleanSnapshot(parse(S.PageBody, ctx.body).page as PageSnapshot);
  return extraction(p, ctx.today);
}
export function pageAnalyse(ctx: Ctx) {
  const p = cleanSnapshot(parse(S.PageBody, ctx.body).page as PageSnapshot);
  const x = extraction(p, ctx.today);
  const isOpp = x.opportunity_signals.score >= 3;
  const isForm = x.form.questions >= 1;
  return { kind: isOpp && isForm ? "opportunity_with_form" : isOpp ? "opportunity" : isForm ? "application_form" : "none", ...x };
}

export const NOT_QUESTION = /^(first|last|full|given|family|sur)?\s*name\b|\be-?mail\b|\bphone\b|\bpassword\b|\bsearch\b|\bnewsletter\b|\bcaptcha\b|\bsubscribe\b|\blog ?in\b|\busername\b/i;
export function isQuestion(f: { label: string; tag?: string; type?: string }): boolean {
  if (!f.label || f.label.length < 3) return false;
  if (["hidden", "password", "search", "submit", "button", "image", "reset"].includes(f.type ?? "")) return false;
  if (NOT_QUESTION.test(f.label) && f.label.length < 40) return false;
  return f.tag === "textarea" || f.tag === "select" || f.tag === "contenteditable" || ["radio", "checkbox", "file", "url", "number", "date"].includes(f.type ?? "") || f.label.length >= 12;
}

// ── Opportunities ───────────────────────────────────────────────────────────
export async function sha(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export function analyseOpportunity(ctx: Ctx) {
  return idempotent(ctx, "opportunities.analyse", async () => ({ status: 200, body: await analyseOpportunityRun(ctx) }));
}
export async function analyseOpportunityRun(ctx: Ctx) {
  const b = parse(S.AnalyseBody, ctx.body);
  const p = cleanSnapshot(b.page as PageSnapshot);
  const key = urlKey(p.url);
  if (!key) throw new ApiError(400, "invalid_request", "MyGee can only read web pages.");
  const text = pageText(p);
  const signals = opportunitySignals(p);
  const injection = injectionSignals(text);
  if (signals.score < 2 && p.fields.filter(isQuestion).length === 0) {
    return { status: "no_opportunity", message: "This page doesn't look like a funding opportunity or an application form.", signals };
  }
  const docs = await loadDocs(ctx);
  // a deck or plan MyGee hasn't read yet is read first, so the check uses what it says
  const kb = await knowledge(ctx, docs);
  const docReads = kb.reads;
  const facts = await loadFacts(ctx);
  // the Vault's files count too: a document added since the last check changes the answer.
  // Facts MyGee itself read from those files are left out, so MyGee reading another file on
  // the next visit doesn't make the same check cost again.
  const fHash = await sha(`${await factsHash(facts.filter((f) => f.source !== "document"))}|${docs.map((d) => `${d.id}:${d.updated_at}:${d.render_status ?? ""}`).join(",")}`);
  const pageHash = await sha(text);

  // Same page, same Vault, analysed in the last day: reuse it, no charge.
  const { data: prev } = await ctx.admin.from("gee_opportunities").select("id,requirements").eq("user_id", ctx.uid).eq("url_key", key).is("deleted_at", null).maybeSingle();
  if (prev && !b.force && prev.requirements?.page_hash === pageHash) {
    const { data: last } = await ctx.admin.from("gee_assessments").select("result,created_at").eq("opportunity_id", prev.id).eq("user_id", ctx.uid)
      .eq("facts_hash", fHash).gt("created_at", new Date(Date.now() - 86_400_000).toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (last) return { ...last.result, cached: true };
  }

  const passId = await take(ctx, "gee_analyse");
  let read;
  try {
    read = await runJson(OpportunitySchema, opportunityMessages({ title: p.title, url: p.url, text }), PROMPT_VERSIONS.opportunity, { maxTokens: 1800 });
  } catch (e) {
    await refund(ctx, "gee_analyse", "ai_failed");
    await usage(ctx, { operation: "opportunity_analyse", status: "refunded", pass_id: passId });
    throw aiFailure(e);
  }
  const r = read.data;
  if (!r.is_funding_opportunity && signals.score < 4) {
    await refund(ctx, "gee_analyse", "not_an_opportunity");
    await usage(ctx, { operation: "opportunity_analyse", status: "refunded", pass_id: passId, model: read.model, prompt_version: read.prompt_version, tokens_in_est: read.tokens_in_est, tokens_out_est: read.tokens_out_est, latency_ms: read.latency_ms });
    return { status: "no_opportunity", message: "MyGee read this page and found no funding opportunity on it. You weren't charged.", signals };
  }

  const dl = findDeadline(text, ctx.today);
  const deadline = dl.date ?? (r.deadline_text ? findDates(r.deadline_text)[0]?.date ?? null : null);
  const reqText = requirementsFromText(text);
  const reqAi = requirementsFromText(r.documents_mentioned.map((d) => `Required: ${d}.`).join("\n"));
  const requirements = [...reqText, ...reqAi.filter((a) => !reqText.some((t) => t.type === a.type))];
  const recs = recommend(requirements, docs, ctx.today);
  const att = attachmentMode(p.fields, text);
  const acceptsLinks = r.accepts_links ?? (att.links ? true : null);
  const criteria: Criterion[] = r.criteria.map((c) => ({ kind: c.kind, text: c.text, values: c.values, min: c.min ?? null, max: c.max ?? null, hard: c.hard }));
  const fit = assess(criteria, r.priorities, facts, { required: recs.length, available: recs.filter((x) => x.status === "available").length }, ctx.today);
  const unknownN = fit.eligibility.unknown_criteria.length;
  // a score built on one or two facts must say so, not look certain
  const thin = facts.length < 4;
  const confidence = thin ? "low" : confidenceOf({ textLength: text.length, criteria: criteria.length, unknown: unknownN, conflicting: r.conflicting_statements.length, injection: injection.length + (r.page_instructions_ignored ? 1 : 0) });
  const vaultCoverage = coverage(facts, docs, docReads, kb.scanned);
  if (thin) fit.fit_assessment.recommendations = [vaultCoverage.message!, ...fit.fit_assessment.recommendations];
  else if (vaultCoverage.gaps.length) fit.fit_assessment.recommendations = [...fit.fit_assessment.recommendations, ...vaultCoverage.gaps];
  const missingInfo = [...new Set(fit.eligibility.unknown_criteria.flatMap((u) => u.kind === "other" ? [] : [u.reason]))];

  const name = (r.name || p.title || "Funding opportunity").slice(0, 300);
  const reqJson = { page_hash: pageHash, criteria, priorities: r.priorities, documents: requirements, accepts_links: acceptsLinks, summary: r.summary, funding_type: r.funding_type, amount: sensibleAmount(r.amount) ?? sensibleAmount(findAmounts(text)[0]) ?? null };
  const { data: opp, error: oe } = await ctx.admin.from("gee_opportunities").upsert({
    user_id: ctx.uid, url: p.url, url_key: key, name, organisation: r.organisation, deadline, amount_text: reqJson.amount, requirements: reqJson, deleted_at: null,
  }, { onConflict: "user_id,url_key" }).select("id").single();
  dbFail(ctx, "opp.upsert", oe);

  // the application record follows the opportunity; a status the founder set is kept
  const { data: app0 } = await ctx.admin.from("gee_applications").select("id,status").eq("user_id", ctx.uid).eq("opportunity_id", opp!.id).is("deleted_at", null).maybeSingle();
  const autoStatus = fit.eligibility.status === "eligible" ? "eligible" : fit.eligibility.status === "not_eligible" ? "not_eligible" : "considering";
  let applicationId = app0?.id as string | undefined;
  if (!app0) {
    const { data: a, error: ae } = await ctx.admin.from("gee_applications").insert({
      user_id: ctx.uid, opportunity_id: opp!.id, name, organisation: r.organisation, url: p.url, deadline, status: autoStatus,
      eligibility: fit.eligibility.status, fit_score: fit.fit_assessment.score, missing_requirements: recs.filter((x) => x.status !== "available").map((x) => x.label),
    }).select("id").single();
    dbFail(ctx, "app.insert", ae);
    applicationId = a!.id;
  } else {
    const keep = !["discovered", "analysing", "eligible", "not_eligible", "considering"].includes(app0.status);
    await ctx.admin.from("gee_applications").update({
      deadline, eligibility: fit.eligibility.status, fit_score: fit.fit_assessment.score, last_activity_at: new Date().toISOString(),
      missing_requirements: recs.filter((x) => x.status !== "available").map((x) => x.label), ...(keep ? {} : { status: autoStatus }),
    }).eq("id", app0.id).eq("user_id", ctx.uid);
  }

  const result = {
    status: "analysed",
    opportunity_id: opp!.id, application_id: applicationId,
    name, organisation: r.organisation, summary: r.summary, funding_type: r.funding_type, amount: reqJson.amount,
    deadline, deadline_passed: deadline ? deadline < ctx.today : false, deadline_evidence: dl.evidence,
    eligibility: fit.eligibility,
    fit_assessment: fit.fit_assessment,
    priorities: r.priorities,
    missing_information: missingInfo,
    required_documents: recs,
    attachments: { ...att, accepts_links: acceptsLinks, data_room_link_suitable: acceptsLinks === true },
    conflicting_statements: r.conflicting_statements,
    vault_conflicts: findConflicts(facts),
    page_instructions_ignored: injection.length > 0 || r.page_instructions_ignored,
    sources: [{ type: "page", url: p.url, read_at: new Date().toISOString() }, ...facts.filter((f) => fit.eligibility.matched_criteria.concat(fit.eligibility.unmatched_criteria).some((c) => c.fact_ids.includes(f.id)))
      .map((f) => ({ type: "vault", fact_id: f.id, label: f.label, origin: f.origin, verification: f.verification, from: factFrom(f) }))],
    confidence,
    vault_coverage: vaultCoverage,
    model: read.model, prompt_version: read.prompt_version,
  };
  const { error: se } = await ctx.admin.from("gee_assessments").insert({
    user_id: ctx.uid, opportunity_id: opp!.id, result, eligibility: fit.eligibility.status, fit_score: fit.fit_assessment.score, confidence,
    model: read.model, prompt_version: read.prompt_version, facts_hash: fHash,
  });
  dbFail(ctx, "assessment.insert", se);
  await usage(ctx, { operation: "opportunity_analyse", units: 1, status: "ok", pass_id: passId, model: read.model, prompt_version: read.prompt_version, tokens_in_est: read.tokens_in_est, tokens_out_est: read.tokens_out_est, latency_ms: read.latency_ms });
  await audit(ctx, "opportunity_analyse", "gee_opportunity", opp!.id, { eligibility: fit.eligibility.status, score: fit.fit_assessment.score, injection: injection.length });
  await track(ctx, "gee_analysed", { eligibility: fit.eligibility.status });
  return result;
}

export async function listOpportunities(ctx: Ctx) {
  const pg = paging(ctx.query);
  const { data, error } = await ctx.admin.from("gee_opportunities").select("id,name,organisation,url,deadline,amount_text,updated_at")
    .eq("user_id", ctx.uid).is("deleted_at", null).order("updated_at", { ascending: false }).range(pg.from, pg.to);
  dbFail(ctx, "opp.list", error);
  return paged(data, pg);
}
export async function getOpportunity(ctx: Ctx) {
  const opp = await ownedOpportunity(ctx, ctx.params[0]);
  const { data: a } = await ctx.admin.from("gee_assessments").select("result,created_at").eq("opportunity_id", opp!.id).eq("user_id", ctx.uid).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const { requirements, ...rest } = opp!;
  return { ...rest, criteria: requirements?.criteria ?? [], priorities: requirements?.priorities ?? [], documents: requirements?.documents ?? [], accepts_links: requirements?.accepts_links ?? null, latest_assessment: a?.result ?? null, assessed_at: a?.created_at ?? null };
}
