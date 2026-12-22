// ── gee handlers: vault (split from handlers.ts; every query scoped to ctx.uid) ──
// deno-lint-ignore-file no-unused-vars
import { ApiError, audit, clientVersion, track, versionInfo, type Ctx, dbFail, idempotent, notFound, paged, paging, Reply, type Row, usage, uuidParam } from "../http.ts";
import * as S from "../schemas.ts";
import { feedbackRound } from "../../_shared/gee/feedback.ts";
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
import { coverage, loadDocs, loadFacts, ownedApplication, parse, readVaultDocs } from "./shared.ts";


// ── Adding a file from the extension ────────────────────────────────────────
// The founder picks a pitch deck, financial model or cap table in the extension. The
// server checks it, keeps it in the Founder Vault (same bucket and table as the
// website, so it shows there too), stores its text page by page and reads it into
// facts at once. Investor page images are made later on the website ("Prepare again").
export const SLOTS: Record<string, { label: string; section: string }> = {
  pitch_deck: { label: "Pitch deck", section: "overview" },
  financial_model: { label: "Financial model", section: "financials" },
  cap_table: { label: "Cap table", section: "legal" },
  other: { label: "Other", section: "other" },
};
export const UNREADABLE: Record<string, string> = {
  password: "This PDF is password-protected. Save a copy without a password and add that.",
  damaged: "Gee couldn't open this file. It may be damaged; try saving it again as PDF.",
  too_big: "This file unpacks to more than Gee can read. Save it as PDF and add that.",
  unsupported: "Add a PDF, PowerPoint (.pptx), Word (.docx), Excel (.xlsx), CSV or text file.",
};

export async function uploadVaultFile(ctx: Ctx) {
  if (ctx.team) throw new ApiError(403, "team_member_read_only", `You write from ${ctx.team.owner_name ?? "your team"}'s Founder Vault. Ask them to add or change files and facts.`);
  const form = ctx.body as FormData;
  const file = form?.get?.("file");
  if (!(file instanceof File)) throw new ApiError(400, "invalid_request", "file: choose a file to add.");
  const slot = String(form.get("slot") ?? "other");
  if (!SLOTS[slot]) throw new ApiError(400, "invalid_request", "slot: use pitch_deck, financial_model, cap_table or other.");
  const replaceId = form.get("replace_id") ? uuidParam(String(form.get("replace_id")), "That file") : null;
  const name = (file.name || "file").replace(/[\u0000-\u001f]/g, "").slice(-150);
  const ext = extOf(name);
  const type = UPLOAD_TYPES[ext];
  if (!type) throw new ApiError(415, "unsupported_type", UNREADABLE.unsupported);
  if (!file.size) throw new ApiError(400, "empty_file", "This file is empty.");
  if (file.size > UPLOAD_MAX_BYTES) throw new ApiError(413, "too_large", "Files can be up to 20 MB here. Add bigger files on the VenturePrep website.");
  if (!(await allow(ctx.admin, daily("gee_upload", ctx.uid, 20)))) throw new ApiError(429, "rate_limited", "You've added 20 files today. Add more tomorrow, or on the VenturePrep website.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

  // the same file again: nothing to store, just make sure it has been read
  const { data: dup, error: de } = await ctx.admin.from("vault_files").select("id").eq("user_id", ctx.uid).eq("sha256", sha).limit(1);
  dbFail(ctx, "upload.dup", de);
  let fileId: string | null = dup?.[0]?.id ?? null;
  const already = !!fileId;
  let note: string | undefined;
  if (!fileId) {
    let text;
    try { text = await fileText(bytes, name); } catch (e) {
      if (e instanceof FileTextError) throw new ApiError(422, "unreadable_file", UNREADABLE[e.message] ?? UNREADABLE.damaged);
      throw e;
    }
    note = text.note;
    const old = replaceId ? await ctx.admin.from("vault_files").select("id,version,storage_path,filename,file_type,file_size,page_count").eq("id", replaceId).eq("user_id", ctx.uid).maybeSingle() : null;
    if (old?.error) dbFail(ctx, "upload.old", old.error);
    if (replaceId && !old?.data) throw notFound("That file");
    const path = `${ctx.uid}/${crypto.randomUUID()}-${name.replace(/[^\w.\-]/g, "_").replace(/\.{2,}/g, ".")}`;
    const up = await ctx.admin.storage.from("vault").upload(path, bytes, { contentType: type.mime, upsert: false });
    if (up.error) throw new Error(`storage: ${up.error.message}`);
    const kind = { pdf: "pdf", slides: "slides", doc: "doc", sheet: "sheet", text: "text" }[type.kind];
    const meta = { storage_path: path, filename: name, file_type: type.mime, file_size: file.size, kind, sha256: sha, render_status: "none", page_count: text.pages.length };
    let version = 1;
    if (old?.data) {
      const o = old.data;
      const { error: ve } = await ctx.admin.from("vault_file_versions").upsert({ file_id: o.id, version: o.version, storage_path: o.storage_path, filename: o.filename,
        file_type: o.file_type, file_size: o.file_size, page_count: o.page_count, change_summary: "New version added from Gee" });
      dbFail(ctx, "upload.version", ve);
      version = Number(o.version) + 1;
      const { error: ue } = await ctx.admin.from("vault_files").update({ ...meta, version, updated_at: new Date().toISOString() }).eq("id", o.id).eq("user_id", ctx.uid);
      if (ue) { await ctx.admin.storage.from("vault").remove([path]); dbFail(ctx, "upload.update", ue); }
      fileId = o.id;
    } else {
      const { data: ins, error: ie } = await ctx.admin.from("vault_files").insert({ ...meta, user_id: ctx.uid, category: "general", section: SLOTS[slot].section,
        description: slot === "other" ? null : SLOTS[slot].label, version }).select("id").single();
      if (ie) { await ctx.admin.storage.from("vault").remove([path]); dbFail(ctx, "upload.insert", ie); }
      fileId = ins!.id;
    }
    if (text.pages.length) {
      const { error: pe } = await ctx.admin.from("vault_file_pages").upsert(text.pages.map((p) => ({ file_id: fileId, version, page_no: p.page_no, text: p.text })), { onConflict: "file_id,version,page_no" });
      dbFail(ctx, "upload.pages", pe);
    }
    await audit(ctx, "vault_upload", "vault_file", fileId, { slot, kind, version, pages: text.pages.length, bytes: file.size });
    await track(ctx, "gee_uploaded", { slot });
  }

  const docs = await loadDocs(ctx);
  const doc = docs.find((d) => d.id === fileId)!;
  const read = await readVaultDocs(ctx, [doc], 1, Number(doc.page_count ?? 0) > 0 ? new Set([doc.id]) : undefined);
  const all = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts").eq("user_id", ctx.vaultUid);
  const reads: DocRead[] = (all.data ?? []).filter((r: Row) => docs.some((d) => d.id === r.file_id && Number(d.version ?? 1) === Number(r.version)))
    .map((r: Row) => { const d = docs.find((x) => x.id === r.file_id)!; return { file_id: r.file_id, title: d.display_name || d.filename, kind: r.kind ?? "", pages: r.pages, facts: r.facts, status: r.status }; });
  const facts = await loadFacts(ctx);
  const cover = coverage(facts, docs, reads);
  const mine = read[0] ?? reads.find((r) => r.file_id === fileId) ?? null;
  return new Reply(already ? 200 : 201, {
    file: { id: fileId, title: doc.display_name || doc.filename, slot, kind: doc.kind ?? null, pages: Number(doc.page_count ?? 0), version: Number(doc.version ?? 1), already_in_vault: already },
    read: mine, note: note ?? null,
    message: !mine ? "Gee stored this file but will read it later (today's reading limit is reached)."
      : mine.status === "empty" ? "Gee found almost no text in this file. If it's scanned, export it again as a PDF with text."
      : mine.status === "failed" ? "Gee couldn't read this file just now. It will try again later."
      : `Gee read ${mine.pages} page${mine.pages === 1 ? "" : "s"} and found ${mine.facts} fact${mine.facts === 1 ? "" : "s"}.`,
    facts_from_documents: cover.from_documents, basis: cover.basis, gaps: cover.gaps,
  });
}

/** The founder's key files, by slot, for the extension's file list. */
export async function vaultFiles(ctx: Ctx) {
  const docs = await loadDocs(ctx);
  const { data: rr, error } = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts").eq("user_id", ctx.vaultUid);
  dbFail(ctx, "files.reads", error);
  const readOf = (d: VaultDoc) => (rr ?? []).find((r: Row) => r.file_id === d.id && Number(r.version) === Number(d.version ?? 1)) ?? null;
  const types = (d: VaultDoc) => classify(d).types;
  const pick = (t: string) => docs.find((d) => types(d).includes(t)) ?? null;
  const view = (d: VaultDoc | null) => {
    if (!d) return null;
    const r = readOf(d);
    return { id: d.id, title: d.display_name || d.filename, pages: Number(d.page_count ?? 0), version: Number(d.version ?? 1), updated_at: d.updated_at ?? d.created_at ?? null,
      read: r ? { status: String(r.status), facts: Number(r.facts ?? 0) } : null };
  };
  const reads: DocRead[] = docs.filter((d) => readOf(d)).map((d) => { const r = readOf(d)!; return { file_id: d.id, title: d.display_name || d.filename, kind: String(r.kind ?? ""), pages: Number(r.pages ?? 0), facts: Number(r.facts ?? 0), status: String(r.status) }; });
  const facts = await loadFacts(ctx);
  const cover = coverage(facts, docs, reads);
  return {
    slots: {
      pitch_deck: view(pick("pitch_deck") ?? pick("business_plan")),
      financial_model: view(pick("financial_model") ?? pick("management_accounts") ?? pick("audited_financials")),
      cap_table: view(pick("cap_table") ?? pick("cr12")),
    },
    other_files: docs.length, facts_from_documents: cover.from_documents, basis: cover.basis, gaps: cover.gaps,
    max_bytes: UPLOAD_MAX_BYTES, types: Object.keys(UPLOAD_TYPES),
  };
}

export async function validateAnswer(ctx: Ctx) {
  const b = parse(S.ValidateBody, ctx.body);
  const fromText = resolveLimits(b.field.maxlength ?? null, `${b.question}\n${b.help}`);
  const limits = { char_limit: b.field.char_limit ?? fromText.char_limit, word_limit: b.field.word_limit ?? fromText.word_limit, maxlength: b.field.maxlength ?? null };
  const lc = checkLimits(b.answer, limits);
  const facts = await loadFacts(ctx);
  const warnings = checkAnswer({ answer: b.answer, facts, usedFactIds: [], conflicts: findConflicts(facts), supportText: supportFor({ question: b.question }) });
  if (!lc.within_limit) warnings.unshift({ type: "over_limit", message: `Over the limit by ${lc.over_by.characters ? `${lc.over_by.characters} characters` : ""}${lc.over_by.characters && lc.over_by.words ? " and " : ""}${lc.over_by.words ? `${lc.over_by.words} words` : ""}.` });
  return { ...lc, maxlength: limits.maxlength, counting_rule: "Characters include spaces, punctuation and line breaks.", verification_warnings: warnings };
}

export async function insertLog(ctx: Ctx) {
  const b = parse(S.InsertLogBody, ctx.body);
  const app = await ownedApplication(ctx, b.application_id);
  if (b.answer_id) {
    const { data, error } = await ctx.admin.from("gee_answers").update({ inserted_at: new Date().toISOString(), inserted_matched: b.matched })
      .eq("id", b.answer_id).eq("user_id", ctx.uid).select("id");
    dbFail(ctx, "answer.inserted", error);
    if (!data?.length) throw notFound("That answer");
  }
  if (app) await ctx.admin.from("gee_applications").update({ last_activity_at: new Date().toISOString(), ...(["discovered", "analysing", "eligible", "considering"].includes(app.status) ? { status: "in_progress" } : {}) }).eq("id", app.id).eq("user_id", ctx.uid);
  await audit(ctx, "answer_inserted", "gee_answer", b.answer_id ?? null, { matched: b.matched, chars: b.answer_text.length, field: b.field_id ?? null });
  await track(ctx, "gee_inserted", { matched: b.matched });
  // after the 5th, 25th and 75th inserted answer, the extension asks how Gee's answers are
  let round = 0;
  if (b.answer_id) {
    const [{ count: inserted }, { count: replies }] = await Promise.all([
      ctx.admin.from("gee_answers").select("id", { count: "exact", head: true }).eq("user_id", ctx.uid).not("inserted_at", "is", null),
      ctx.admin.from("gee_answer_feedback").select("id", { count: "exact", head: true }).eq("user_id", ctx.uid),
    ]);
    round = feedbackRound(inserted ?? 0, replies ?? 0);
  }
  return { ok: true, submitted: false, ask_feedback: round > 0, feedback_round: round, note: "Gee never submits forms. Submit it yourself when you're ready, then mark it submitted in My applications." };
}

export async function applicationHistory(ctx: Ctx) {
  const pg = paging(ctx.query);
  let q = ctx.admin.from("gee_applications").select("id,name,organisation,url,deadline,status,eligibility,fit_score,submitted_at,last_activity_at,created_at")
    .eq("user_id", ctx.uid).is("deleted_at", null);
  const st = ctx.query.get("status");
  if (st) {
    if (!(S.STATUSES as readonly string[]).includes(st)) throw new ApiError(400, "invalid_request", "Unknown status filter.");
    q = q.eq("status", st);
  }
  const { data, error } = await q.order("last_activity_at", { ascending: false }).range(pg.from, pg.to);
  dbFail(ctx, "app.list", error);
  return paged(data, pg);
}
export async function getApplication(ctx: Ctx) {
  const app = await ownedApplication(ctx, ctx.params[0]);
  const [qs, ans] = await Promise.all([
    ctx.admin.from("gee_questions").select("id,question,category,char_limit,word_limit,required,created_at").eq("application_id", app!.id).eq("user_id", ctx.uid).order("created_at").limit(200),
    ctx.admin.from("gee_answers").select("id,question_id,kind,answer,char_count,word_count,warnings,inserted_at,inserted_matched,created_at").eq("application_id", app!.id).eq("user_id", ctx.uid).order("created_at", { ascending: false }).limit(200),
  ]);
  dbFail(ctx, "app.questions", qs.error);
  dbFail(ctx, "app.answers", ans.error);
  const { data: mem } = await ctx.admin.from("gee_memory").select("id,question,answer,updated_at").eq("application_id", app!.id).eq("user_id", ctx.uid).is("deleted_at", null).limit(100);
  return { ...app, questions: qs.data, answers: ans.data, approved_answers: mem ?? [] };
}
