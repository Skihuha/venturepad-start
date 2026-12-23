// ── gee handlers: applications (split from handlers.ts; every query scoped to ctx.uid) ──
// deno-lint-ignore-file no-unused-vars
import { ApiError, audit, clientVersion, track, versionInfo, type Ctx, dbFail, idempotent, notFound, paged, paging, Reply, type Row, usage, uuidParam } from "../http.ts";
import * as S from "../schemas.ts";
import { entitlementView } from "../../_shared/gee/entitlement.ts";
import { checkLimits, detectFormLanguage, fitToLimit, type FormLanguage, LANGUAGE_NAMES, questionKey, resolveLimits } from "../../_shared/gee/text.ts";
import { categorise, collectFacts, type Fact, factsForPrompt, factsHash, findConflicts, LABELS, questionType, retrieve } from "../../_shared/gee/vault.ts";
import { assess, cleanSnapshot, confidenceOf, type Criterion, findAmounts, findDates, findDeadline, injectionSignals, opportunitySignals, type PageSnapshot, urlKey } from "../../_shared/gee/opportunity.ts";
import { checkAnswer, supportFor, type Warning } from "../../_shared/gee/consistency.ts";
import { attachmentMode, classify, recommend, requirementsFromText, type VaultDoc, DOC_TYPES } from "../../_shared/gee/documents.ts";
import { type MemoryRow, rankMemory } from "../../_shared/gee/memory.ts";
import { DOC_FACT_KEYS, type DocRead, docText, documentGaps, factFrom, pickDocsToRead, sourceNote, verifyExtracted } from "../../_shared/gee/doc-read.ts";
import { extOf, fileText, FileTextError, UPLOAD_MAX_BYTES, UPLOAD_TYPES } from "../../_shared/gee/file-text.ts";
import { excerptText, type KbPage, rankPages, revisionIsSafe, unsupportedSentences } from "../../_shared/gee/knowledge.ts";
import { allow, daily } from "../../_shared/rate-limit.ts";
import { logError } from "../../_shared/error-log.ts";
import { bareUrl, checkFunder, type FunderCheck, type FunderRow, hostOf, isFormHost } from "../../_shared/gee/funder.ts";
import { AiError, answerCritiqueMessages, AnswerOptionsSchema, answerOptionsMessages, CritiqueSchema, wishesText, AnswerSchema, answerMessages, OPTION_STYLES, DocFactsSchema, docFactsMessages, OpportunitySchema, opportunityMessages, PROMPT_VERSIONS, runJson, ShortenSchema, shortenMessages } from "../../_shared/gee/ai-workflows.ts";
import { aiFailure, chargeDraft, coverage, knowledge, loadDocs, loadFacts, loadPages, ownedApplication, ownedOpportunity, parse, profileClash, refund, releaseDraft, take } from "./shared.ts";

import { isQuestion } from "./opportunities.ts";
// ── Applications ────────────────────────────────────────────────────────────
export async function detect(ctx: Ctx) {
  const b = parse(S.DetectBody, ctx.body);
  const p = cleanSnapshot(b.page as PageSnapshot);
  const app = await ownedApplication(ctx, b.application_id);
  const facts = await loadFacts(ctx);
  const memory = await memoryRows(ctx);
  const qs = [];
  for (const f of p.fields.filter(isQuestion)) {
    const text = `${f.label}${f.help ? `\n${f.help}` : ""}`;
    const limits = resolveLimits(f.maxlength ?? null, text);
    const cats = categorise(f.label);
    const rt = retrieve(f.label, facts, cats);
    const type = questionType(f.label, { tag: f.tag, type: f.type, options: f.options });
    const mem = await rankMemory(f.label, cats, memory, (keys) => factsHash(facts, keys));
    qs.push({
      field_id: f.field_id, question: f.label, help: f.help || null, type, required: !!f.required,
      limits: { character_limit: limits.char_limit, word_limit: limits.word_limit, maxlength: f.maxlength ?? null, source: limits.source },
      categories: cats.map((c) => ({ id: c, label: (LABELS[c] ?? c) })),
      vault_ready: rt.missing.length === 0, missing: rt.missing, conflicts: rt.conflicts.map((c) => c.label),
      can_write: !["file", "email", "contact"].includes(type),
      memory_matches: mem.slice(0, 2).map((m) => ({ id: m.id, similarity: m.similarity, outdated: m.outdated })),
    });
  }
  if (app) {
    const rows = qs.filter((q) => q.can_write).map((q) => ({ user_id: ctx.uid, application_id: app.id, question: q.question.slice(0, 2000), question_key: questionKey(q.question) || q.field_id,
      category: q.categories[0]?.id ?? "company_identity", char_limit: q.limits.character_limit, word_limit: q.limits.word_limit, required: q.required }));
    if (rows.length) {
      const { error } = await ctx.admin.from("gee_questions").upsert(rows, { onConflict: "application_id,question_key", ignoreDuplicates: true });
      dbFail(ctx, "questions.upsert", error);
    }
  }
  return { questions: qs, total: qs.length, embedded_forms: p.iframes.filter((i) => !i.readable).map((i) => i.origin) };
}

export async function memoryRows(ctx: Ctx): Promise<MemoryRow[]> {
  const { data, error } = await ctx.admin.from("gee_memory").select("id,question,answer,category,fact_keys,facts_hash,updated_at")
    .in("user_id", [...new Set([ctx.uid, ctx.vaultUid])]).is("deleted_at", null).order("updated_at", { ascending: false }).limit(300);
  dbFail(ctx, "memory.rows", error);
  return (data ?? []) as MemoryRow[];
}

export function limitText(l: { char_limit: number | null; word_limit: number | null }) {
  const parts = [l.char_limit ? `at most ${l.char_limit} characters including spaces` : "", l.word_limit ? `at most ${l.word_limit} words` : ""].filter(Boolean);
  return parts.length ? parts.join(" and ") : "no stated limit; keep it under 150 words";
}

export function generateAnswer(ctx: Ctx) {
  return idempotent(ctx, "applications.generate", async () => ({ status: 200, body: await generateRun(ctx) }));
}
export async function generateRun(ctx: Ctx) {
  const b = parse(S.GenerateBody, ctx.body);
  const language: FormLanguage = b.language === "auto" ? detectFormLanguage(`${b.question}\n${b.help}`) : b.language;
  const app = await ownedApplication(ctx, b.application_id);
  const opp = await ownedOpportunity(ctx, b.opportunity_id ?? app?.opportunity_id ?? undefined) ?? await opportunityAt(ctx, b.page_url);
  const fromText = resolveLimits(b.field.maxlength ?? null, `${b.question}\n${b.help}`);
  const limits = {
    char_limit: b.field.char_limit ?? fromText.char_limit, word_limit: b.field.word_limit ?? fromText.word_limit, maxlength: b.field.maxlength ?? null,
  };
  const docs = await loadDocs(ctx);
  const kb = await knowledge(ctx, docs);
  const allFacts = await loadFacts(ctx);
  const cats = categorise(`${b.question} ${b.help.slice(0, 300)}`);
  const cover = coverage(allFacts, docs, kb.reads, kb.scanned);
  const clash = profileClash(allFacts);
  // the profile describes another company: write from the files only
  const facts = clash.drop.size ? allFacts.filter((f) => !clash.drop.has(f.id)) : allFacts;
  const gaps = [...(clash.note ? [clash.note] : []), ...gapsFor(cats, cover.gaps)];
  const rt = retrieve(`${b.question} ${b.help.slice(0, 300)}`, facts, cats);
  const memory = await rankMemory(b.question, cats, await memoryRows(ctx), (keys) => factsHash(facts, keys));
  let excerptsUsed: Array<{ title: string; page_no: number }> = [];

  const respond = async (answer: string, kind: "generated" | "reused", extra: { used: Fact[]; warnings: Warning[]; model: string | null; pv: string | null; missing: string[]; memoryId?: string }) => {
    const lc = checkLimits(answer, limits);
    let questionId: string | null = null;
    if (app) {
      const qk = questionKey(b.question) || b.question.slice(0, 100);
      const { data: q } = await ctx.admin.from("gee_questions").upsert({ user_id: ctx.uid, application_id: app.id, question: b.question, question_key: qk, category: cats[0], char_limit: limits.char_limit, word_limit: limits.word_limit },
        { onConflict: "application_id,question_key" }).select("id").single();
      questionId = q?.id ?? null;
      await ctx.admin.from("gee_applications").update({ last_activity_at: new Date().toISOString(), ...(["discovered", "analysing", "eligible", "considering"].includes(app.status) ? { status: "in_progress" } : {}) }).eq("id", app.id).eq("user_id", ctx.uid);
    }
    const sources = extra.used.map((f) => ({ fact_id: f.id, key: f.key, label: f.label, value: f.value.slice(0, 200), origin: f.origin, verification: f.verification, updated_at: f.updated_at, outdated: f.outdated, from: factFrom(f) }));
    const { data: row, error } = await ctx.admin.from("gee_answers").insert({
      user_id: ctx.uid, application_id: app?.id ?? null, question_id: questionId, kind, answer, char_count: lc.character_count, word_count: lc.word_count,
      vault_sources: sources, warnings: extra.warnings, model: extra.model, prompt_version: extra.pv,
    }).select("id").single();
    dbFail(ctx, "answer.insert", error);
    return {
      status: "ready", answer_id: row!.id, kind, reused_memory_id: extra.memoryId ?? null,
      question: b.question, generated_answer: answer, language,
      character_limit: limits.char_limit, word_limit: limits.word_limit, maxlength: limits.maxlength,
      character_count: lc.character_count, character_count_utf16: lc.character_count_utf16, word_count: lc.word_count, within_limit: lc.within_limit,
      counting_rule: "Characters include spaces, punctuation and line breaks.",
      vault_sources: sources, missing_information: extra.missing, verification_warnings: extra.warnings,
      memory_suggestions: memory.filter((m) => m.id !== extra.memoryId).slice(0, 2).map((m) => ({ id: m.id, question: m.question, similarity: m.similarity, outdated: m.outdated })),
      basis: cover.basis, gaps, pages_used: excerptsUsed.map((e) => `${e.title}, page ${e.page_no}`),
      requires_founder_review: true,
    };
  };

  // 1. An approved answer that still fits and whose facts haven't changed: reuse it, no AI, no charge.
  let chosen: { id: string; question: string; answer: string; outdated: boolean } | undefined;
  if (b.reuse_memory_id) {
    const row = (await memoryRows(ctx)).find((x) => x.id === b.reuse_memory_id);
    if (!row) throw notFound("That saved answer");
    chosen = { ...row, outdated: (await factsHash(facts, row.fact_keys)) !== row.facts_hash };
    // reused word for word only when it fits, its facts are unchanged and it is in the form's language
    if (!chosen.outdated && checkLimits(row.answer, limits).within_limit && detectFormLanguage(row.answer) === language) {
      const warnings = checkAnswer({ answer: row.answer, facts, usedFactIds: [], conflicts: rt.conflicts, supportText: supportFor({ amount: opp?.amount_text, deadline: opp?.deadline, question: b.question }) });
      await audit(ctx, "answer_reuse", "gee_memory", row.id);
      return respond(row.answer, "reused", { used: [], warnings, model: null, pv: null, missing: [], memoryId: row.id });
    }
    // otherwise the model adapts it to the new limit or the changed facts (below)
  }

  // 2. Nothing in the Vault for this question: ask the founder instead of writing filler.
  const excerpts = rankPages(b.question, b.help, kb.pages);
  const topical = rt.facts.filter((f) => !["company_name", "country", "sector", "stage"].includes(f.key));
  const closeMemory = memory.some((m) => m.similarity >= 0.6 && !m.outdated);
  if (!topical.length && !excerpts.length && !closeMemory && !chosen && !b.spoken) {
    return {
      status: "insufficient_information", question: b.question,
      message: "Your Vault doesn't have what this question asks for yet. Add it and MyGee will write the answer from it.",
      missing_information: rt.missing.length ? rt.missing : cats.map((c) => ({ key: c, label: c.replace(/_/g, " ") })),
      ask_founder: rt.missing.map((m) => ({ key: m.key, prompt: `What is your ${m.label.toLowerCase()}?` })),
      basis: cover.basis, gaps,
      requires_founder_review: true,
    };
  }

  /** The reviewer pass. Never shown; if it fails, the drafts stand as written. */
  async function critique(drafts: Array<{ style: "short" | "proof" | "story"; answer: string; used_fact_ids: string[] }>, brief: Parameters<typeof answerCritiqueMessages>[0]["brief"], maxTokens: number) {
    try {
      const c = await runJson(CritiqueSchema, answerCritiqueMessages({ ...promptIn!, brief, drafts }), PROMPT_VERSIONS.critique, { maxTokens, temperature: 0.2 });
      const scores = c.data.options.map((o) => o.score);
      await usage(ctx, { operation: "answer_critique", units: 0, status: "ok", model: c.model, prompt_version: c.prompt_version, tokens_in_est: c.tokens_in_est, tokens_out_est: c.tokens_out_est, latency_ms: c.latency_ms });
      await audit(ctx, "answer_critique", "gee_application", app?.id ?? null, {
        score: scores.length ? Math.round(10 * scores.reduce((a, x) => a + x, 0) / scores.length) / 10 : null,
        problems: c.data.options.reduce((a, o) => a + o.problems.length, 0),
      });
      return c;
    } catch (e) {
      await usage(ctx, { operation: "answer_critique", units: 0, status: "failed" });
      logError("gee", `critique failed: ${e instanceof Error ? e.message.slice(0, 200) : "unknown"}`, null, ctx.uid).catch(() => {});
      return null;
    }
  }

  /** Short, With proof, Story: one AI call, each checked like a single answer and saved. */
  async function writeOptions() {
    const ch = charge!;
    let run;
    const maxTokens = Math.min(6000, 900 + 3 * Math.ceil((limits.char_limit ?? (limits.word_limit ?? 150) * 7) / 2.5));
    try {
      run = await runJson(AnswerOptionsSchema, answerOptionsMessages(promptIn!), PROMPT_VERSIONS.options, { maxTokens, temperature: 0.5 });
    } catch (e) {
      await releaseDraft(ctx, ch);
      await usage(ctx, { operation: "answer_options", status: "refunded", pass_id: ch.passId });
      throw aiFailure(e);
    }
    const known = new Set(facts.map((f) => f.id));
    const seen = new Set<string>();
    const drafts = run.data.options.filter((o) => o.answer.trim() && !seen.has(o.style) && seen.add(o.style));
    // 2nd pass, private to MyGee: a hard reviewer reads the drafts against the plan and fixes them.
    // A revision is kept only when it adds no sentence the founder's files don't back.
    const review = await critique(drafts, run.data.brief, maxTokens);
    const picked = drafts.map((o) => {
      const c = review?.data.options.find((x) => x.style === o.style);
      const revised = c?.answer.trim();
      if (!c || !revised) return o;
      if (!revisionIsSafe(o.answer, revised, supportText!)) return o;
      return { ...o, answer: revised, used_fact_ids: c.used_fact_ids.length ? c.used_fact_ids : o.used_fact_ids };
    });
    const out = await Promise.all(picked.map(async (o) => {
      let answer = o.answer.trim();
      const warnings: Warning[] = [];
      if (!checkLimits(answer, limits).within_limit) {
        try {
          const sh = await runJson(ShortenSchema, shortenMessages(answer, lt), PROMPT_VERSIONS.shorten, { maxTokens: 2000, temperature: 0.2 });
          if (sh.data.answer.trim()) answer = sh.data.answer.trim();
        } catch { /* deterministic trim below */ }
        if (!checkLimits(answer, limits).within_limit) {
          answer = fitToLimit(answer, limits).text;
          warnings.push({ type: "trimmed", message: "MyGee cut the end of this answer to fit the limit. Read it through." });
        }
      }
      const usedIds = o.used_fact_ids.filter((id) => known.has(id));
      warnings.push(...checkAnswer({ answer, facts, usedFactIds: usedIds, conflicts: rt.conflicts, supportText: supportFor({ snippets: snippetText, amount: opp?.amount_text, deadline: opp?.deadline, question: b.question }) }));
      const unbacked = unsupportedSentences(answer, supportText!);
      if (unbacked.length) warnings.push({ type: "not_in_vault", message: `MyGee couldn't find this in your files, so check it or take it out: "${unbacked[0]}"${unbacked.length > 1 ? ` (and ${unbacked.length - 1} more sentence${unbacked.length > 2 ? "s" : ""})` : ""}` });
      if (run.data.page_instructions_ignored) warnings.push({ type: "page_instructions_ignored", message: "This page contains instructions aimed at automated tools. MyGee doesn't take orders from pages, but read the answer for anything that isn't true for you." });
      const used = facts.filter((f) => usedIds.includes(f.id));
      const full = await respond(answer, "generated", { used, warnings, model: run.model, pv: run.prompt_version, missing: [...new Set([...o.missing, ...rt.missing.map((m) => m.label)])] });
      return { style: o.style, label: OPTION_STYLES.find((x) => x.style === o.style)!.label, full };
    }));
    await usage(ctx, { operation: "answer_options", units: ch.charged ? 1 : 0, status: "ok", pass_id: ch.passId, model: run.model, prompt_version: run.prompt_version, tokens_in_est: run.tokens_in_est, tokens_out_est: run.tokens_out_est, latency_ms: run.latency_ms });
    await audit(ctx, "answer_options", "gee_application", app?.id ?? null, { options: out.length, ahead: b.ahead });
    await track(ctx, "gee_drafted", { options: out.length, ahead: b.ahead });
    const first = out[0].full;
    return {
      ...first, charged: ch.charged,
      options: out.map((o) => ({
        style: o.style, label: o.label, answer_id: o.full.answer_id, answer: o.full.generated_answer,
        character_count: o.full.character_count, word_count: o.full.word_count, within_limit: o.full.within_limit,
        warnings: o.full.verification_warnings, missing_information: o.full.missing_information,
      })),
    };
  }

  // 3. Write it. One use per application: the first draft on this form takes it.
  const charge = await chargeDraft(ctx, b.page_url);
  const passId = charge.passId;
  const reuse = chosen ?? (memory[0] && memory[0].similarity >= 0.6 && !memory[0].outdated ? memory[0] : undefined);
  const snippetText = excerptText(excerpts);
  excerptsUsed = excerpts;
  const oppText = opp ? [`${opp.name}${opp.organisation ? ` by ${opp.organisation}` : ""}`, opp.requirements?.summary, opp.requirements?.priorities?.length ? `Priorities: ${opp.requirements.priorities.join("; ")}` : "", opp.amount_text ? `Amount: ${opp.amount_text}` : ""].filter(Boolean).join("\n") : "";
  // a one-line box ("Raising", "Location") wants the figure or phrase, not a paragraph
  const oneLine = b.field.tag === "input" || ["text", "number"].includes(String(b.field.type ?? "")) && b.field.tag !== "textarea";
  const lt = oneLine && !limits.char_limit && !limits.word_limit ? "a one-line box: give just the figure or phrase (a few words, at most one short sentence)" : limitText(limits);
  const { data: wishRow } = await ctx.admin.from("gee_answer_wishes").select("reasons,wishes").eq("user_id", ctx.uid).maybeSingle();
  const wishes = wishRow ? wishesText(wishRow.reasons ?? [], wishRow.wishes) : "";
  const promptIn = {
    wishes: wishes || undefined,
    question: b.question, help: b.help, limitText: lt, facts: factsForPrompt(rt.facts), snippets: snippetText, opportunity: oppText,
    previous: reuse ? `Q: ${reuse.question}\nA: ${reuse.answer}` : "", tone: b.tone, instruction: b.instruction, language: LANGUAGE_NAMES[language], spoken: b.spoken || undefined,
  };
  const supportText = [factsForPrompt(rt.facts), snippetText, oppText, b.question, b.help, reuse?.answer ?? "", b.spoken ?? ""].join("\n");
  if (b.options && !oneLine) {
    return await writeOptions();
  }
  let run, shortened = false;
  try {
    run = await runJson(AnswerSchema, answerMessages(promptIn), PROMPT_VERSIONS.answer, { maxTokens: Math.min(3000, 300 + Math.ceil((limits.char_limit ?? (limits.word_limit ?? 150) * 7) / 2.5)), temperature: 0.4 });
  } catch (e) {
    await releaseDraft(ctx, charge);
    await usage(ctx, { operation: "answer_generate", status: "refunded", pass_id: passId });
    throw aiFailure(e);
  }
  let answer = run.data.answer.trim();
  const warnings: Warning[] = [];
  if (!checkLimits(answer, limits).within_limit) {
    try {
      const sh = await runJson(ShortenSchema, shortenMessages(answer, lt), PROMPT_VERSIONS.shorten, { maxTokens: 2000, temperature: 0.2 });
      if (sh.data.answer.trim()) { answer = sh.data.answer.trim(); shortened = true; }
    } catch { /* fall back to the deterministic trim below */ }
    if (!checkLimits(answer, limits).within_limit) {
      const fit = fitToLimit(answer, limits);
      answer = fit.text;
      warnings.push({ type: "trimmed", message: "MyGee cut the end of this answer to fit the limit. Read it through." });
    }
  }
  const known = new Set(facts.map((f) => f.id));
  const usedIds = run.data.used_fact_ids.filter((id) => known.has(id));
  warnings.push(...checkAnswer({ answer, facts, usedFactIds: usedIds, conflicts: rt.conflicts, supportText: supportFor({ snippets: snippetText, amount: opp?.amount_text, deadline: opp?.deadline, question: b.question }) }));
  // sentences the files and facts don't back (generic filler) are shown, never hidden
  const unbacked = unsupportedSentences(answer, [factsForPrompt(rt.facts), snippetText, oppText, b.question, b.help, reuse?.answer ?? "", b.spoken ?? ""].join("\n"));
  if (unbacked.length) {
    warnings.push({ type: "not_in_vault", message: `MyGee couldn't find this in your files, so check it or take it out: "${unbacked[0]}"${unbacked.length > 1 ? ` (and ${unbacked.length - 1} more sentence${unbacked.length > 2 ? "s" : ""})` : ""}` });
  }
  if (run.data.page_instructions_ignored || injectionSignals(`${b.question}\n${b.help}\n${oppText}`).length) {
    warnings.push({ type: "page_instructions_ignored", message: "This page contains instructions aimed at automated tools. MyGee doesn't take orders from pages, but read the answer for anything that isn't true for you." });
  }
  const used = facts.filter((f) => usedIds.includes(f.id));
  await usage(ctx, { operation: "answer_generate", units: charge.charged ? 1 : 0, status: "ok", pass_id: passId, model: run.model, prompt_version: run.prompt_version, tokens_in_est: run.tokens_in_est, tokens_out_est: run.tokens_out_est, latency_ms: run.latency_ms });
  await audit(ctx, "answer_generate", "gee_application", app?.id ?? null, { chars: answer.length, warnings: warnings.length, shortened });
  await track(ctx, "gee_drafted", { warnings: warnings.length });
  return { ...(await respond(answer, "generated", { used, warnings, model: run.model, pv: run.prompt_version, missing: [...new Set([...run.data.missing, ...rt.missing.map((m) => m.label)])] })), charged: charge.charged };
}

/** The gaps worth saying for this question: money gaps for money questions, and so on. */
export const MONEY = new Set(["financial_performance", "revenue", "expenditure", "projections", "unit_economics", "funding_requirements", "use_of_funds", "business_model"]);
export function gapsFor(cats: string[], gaps: string[]): string[] {
  return gaps.filter((g) =>
    /financial model|unit economics/i.test(g) ? cats.some((c) => MONEY.has(c))
      : /team/i.test(g) ? cats.includes("team")
      : /traction/i.test(g) ? cats.some((c) => ["traction", "customers"].includes(c))
      : true);
}

/** The funder MyGee already checked on this page, if any (forms often sit on the same address). */
export async function opportunityAt(ctx: Ctx, pageUrl: string | undefined): Promise<Row | null> {
  const key = pageUrl ? urlKey(pageUrl) : null;
  if (!key) return null;
  const { data } = await ctx.admin.from("gee_opportunities").select("*").eq("user_id", ctx.uid).eq("url_key", key).is("deleted_at", null).maybeSingle();
  return data ?? null;
}

// ── Funder check: is the site the text goes to a funder VenturePrep knows? ──
export async function funderFor(ctx: Ctx, pageUrl: string | undefined, topUrl: string | undefined): Promise<FunderCheck | null> {
  const host = hostOf(pageUrl);
  if (!pageUrl || !host) return null;
  const top = hostOf(topUrl);
  // hosts that identify a funder: the page's own (unless it's a form builder) and the page around an embedded form
  const hosts = [...new Set([isFormHost(host) ? null : host, top && !isFormHost(top) ? top : null].filter(Boolean) as string[])];
  const rows: FunderRow[] = [];
  const like = (h: string) => `%${h.replace(/[%_,()]/g, "")}%`;
  const exact = bareUrl(pageUrl);
  const [byForm, ...byHost] = await Promise.all([
    exact && isFormHost(host) ? ctx.admin.from("opportunities").select("title,organization,source_url,application_url").ilike("application_url", like(exact)).limit(5) : Promise.resolve({ data: [] as Row[] }),
    ...hosts.flatMap((h) => [
      ctx.admin.from("opportunities").select("title,organization,source_url,application_url").or(`source_url.ilike.${like(h)},application_url.ilike.${like(h)}`).limit(5),
      ctx.admin.from("investors").select("name,website").ilike("website", like(h)).limit(5),
    ]),
  ]);
  for (const r of [...(byForm.data ?? []), ...byHost.flatMap((x) => (x.data ?? []) as Row[])] as Row[]) {
    if ("website" in r) rows.push({ kind: "investor", name: r.name, urls: [r.website] });
    else rows.push({ kind: "opportunity", name: r.organization ? `${r.organization}: ${r.title}` : r.title, urls: [r.source_url, r.application_url] });
  }
  const { data: mine } = await ctx.admin.from("gee_opportunities").select("name,organisation,url").eq("user_id", ctx.uid).is("deleted_at", null).order("updated_at", { ascending: false }).limit(200);
  for (const r of mine ?? []) rows.push({ kind: "analysed", name: r.organisation || r.name, urls: [r.url] });
  return checkFunder(pageUrl, topUrl ?? null, rows);
}

export async function pageFunder(ctx: Ctx) {
  const b = parse(S.FunderBody, ctx.body);
  return { funder: await funderFor(ctx, b.page_url, b.top_url) };
}

// ── Suggest: what MyGee offers for one field right away (no AI, no use) ───────
// Short identity fields get the Vault's value (from the founder's profile, Vault or
// deck). If two sources disagree, both are offered and the founder picks. Long
// questions get a saved answer that still fits, if there is one; otherwise the card
// offers to draft (1 use). Nothing is inserted until the founder clicks.
export const DIRECT: Array<{ key: string; words: RegExp }> = [
  { key: "company_name", words: /\b(company|startup|business|organi[sz]ation|venture|brand)('s)? name\b|\bname of (your|the) (company|startup|business|organi[sz]ation|venture)\b|^(company|startup|business)$/ },
  { key: "website", words: /\bwebsite\b|\bweb ?site url\b|\bcompany (url|link)\b/ },
  { key: "founder_name", words: /^(your )?(full )?name$|\bfounder('s)? (full )?name\b|\bname of (the )?founder\b|\bcontact (person|name)\b/ },
  { key: "country", words: /\bcountry\b(?!.*\b(expand|plan|target))|^location\b|\bwhere is (the|your) (company|startup|business) based\b/ },
  { key: "sector", words: /\bsector\b|\bindustry\b|\bvertical\b/ },
  { key: "stage", words: /\bstage\b/ },
  { key: "funding_raised", words: /\braised to date\b|\bhow much (money )?have you raised\b|\b(total )?funding raised\b/ },
  { key: "funding_ask_usd", words: /\bhow much (are you|do you|funding)\b.*\b(rais|seek|need|request)|\bamount (you are )?(raising|seeking|requested)\b|\bfunding (ask|amount|required)\b/ },
  { key: "customers_count", words: /\bhow many (paying )?(customers|users|clients)\b|\bnumber of (paying )?(customers|users|clients)\b/ },
  { key: "employees", words: /\bhow many (employees|staff|people)\b|\bnumber of (employees|staff)\b|\bteam size\b/ },
];

export async function suggest(ctx: Ctx) {
  const b = parse(S.SuggestBody, ctx.body);
  // the label is often one word ("Raising"); the help under it says what's asked
  const q = `${b.question} ${(b.help ?? "").slice(0, 300)}`.toLowerCase().replace(/[*:?]+/g, " ").replace(/\s+/g, " ").trim();
  const type = questionType(b.question, { tag: b.field.tag, type: b.field.type, options: b.field.options });
  const facts = await loadFacts(ctx);
  const docs = await loadDocs(ctx);
  const cats = categorise(q);
  const rt = retrieve(q, facts, cats);
  const pages = await loadPages(ctx, docs);
  const excerpts = rankPages(b.question, b.help ?? "", pages, { maxPages: 3, maxChars: 3000 });
  const short = b.field.tag !== "textarea" && !["long_text"].includes(type) || b.question.length < 40 && b.field.tag !== "textarea";
  let direct: { key: string; label: string; values: Array<{ value: string; from: string; fact_id: string }> } | null = null;
  const hit = short ? DIRECT.find((d) => d.words.test(q)) : undefined;
  if (hit) {
    const list = facts.filter((f) => f.key === hit.key);
    const seen = new Map<string, { value: string; from: string; fact_id: string }>();
    for (const f of list) {
      const k = f.value.toLowerCase().replace(/[\s_-]+/g, "");
      if (!seen.has(k)) seen.set(k, { value: f.value.slice(0, 400), from: factFrom(f), fact_id: f.id });
    }
    // a name said longer in one place ("ThatcherX" and "ThatcherX roofing deck") is one name: keep the short one
    let values = [...seen.values()];
    if (["company_name", "website", "founder_name"].includes(hit.key)) {
      const n = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      values = values.filter((v) => !values.some((o) => o !== v && n(o.value).length < n(v.value).length && n(v.value).includes(n(o.value))));
    }
    if (values.length) direct = { key: hit.key, label: LABELS[hit.key] ?? hit.key, values: values.slice(0, 3) };
  }
  const memory = await rankMemory(b.question, cats, await memoryRows(ctx), (keys) => factsHash(facts, keys));
  const best = memory.find((m) => !m.outdated && m.similarity >= 0.6);
  const reads = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts").eq("user_id", ctx.vaultUid);
  const readList: DocRead[] = (reads.data ?? []).filter((r: Row) => docs.some((d) => d.id === r.file_id && Number(d.version ?? 1) === Number(r.version)))
    .map((r: Row) => ({ file_id: r.file_id, title: (() => { const d = docs.find((x) => x.id === r.file_id)!; return d.display_name || d.filename; })(), kind: r.kind ?? "", pages: r.pages, facts: r.facts, status: r.status }));
  const cover = coverage(facts, docs, readList);
  const topical = rt.facts.filter((f) => !["company_name", "country", "sector", "stage"].includes(f.key));
  // a file MyGee hasn't read yet will be read when it drafts, so it can still write
  const unread = pickDocsToRead(docs, new Set(readList.filter((r) => r.status !== "failed").map((r) => r.file_id)), 3).length > 0;
  return {
    question: b.question, type,
    direct,
    saved: best ? { id: best.id, question: best.question, answer: best.answer, similarity: best.similarity } : null,
    can_draft: !["file", "email", "contact"].includes(type) && (topical.length > 0 || unread || !!best || excerpts.length > 0),
    pages: excerpts.map((e) => `${e.title}, page ${e.page_no}`),
    missing: rt.missing.map((m) => m.label),
    conflicts: rt.conflicts.map((c) => ({ label: c.label, values: c.values.map((v) => v.value) })),
    basis: cover.basis, gaps: gapsFor(cats, cover.gaps), unread_files: unread,
    funder: await funderFor(ctx, b.page_url, b.top_url),
  };
}

/** Reads the founder's deck, plan or financial model now (free; once per file version). */
export async function readVault(ctx: Ctx) {
  const docs = await loadDocs(ctx);
  const kb = await knowledge(ctx, docs, 4);
  const read = kb.reads;
  const facts = await loadFacts(ctx);
  const cover = coverage(facts, docs, read, kb.scanned);
  return { documents_read: read, facts_from_documents: cover.from_documents, basis: cover.basis, gaps: cover.gaps, conflicts: findConflicts(facts).map((c) => ({ label: c.label, values: c.values.map((v) => v.value) })) };
}
