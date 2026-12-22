// ── gee handlers: shared (split from handlers.ts; every query scoped to ctx.uid, Vault
//    reads to ctx.vaultUid: the founder's own, or the team owner's for a team member) ──
// deno-lint-ignore-file no-unused-vars
import { ownVaultPath } from "../../_shared/vault-path.ts";
import { ApiError, audit, clientVersion, track, versionInfo, type Ctx, dbFail, idempotent, notFound, paged, paging, Reply, type Row, usage, uuidParam } from "../http.ts";
import { appKeyOf } from "../../_shared/gee/app-key.ts";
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

export const SITE = () => (Deno.env.get("SITE_URL") ?? "https://ventureprepservices.com").replace(/\/+$/, "");

export function parse<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ path: (string | number)[]; message: string }> } } }, body: unknown): T {
  const r = schema.safeParse(body ?? {});
  if (!r.success) {
    const issues = r.error.issues.slice(0, 5).map((i) => ({ field: i.path.join("."), problem: i.message }));
    throw new ApiError(400, "invalid_request", issues.map((i) => `${i.field || "body"}: ${i.problem}`).join("; "), { issues });
  }
  return r.data;
}

// ── Vault loading ───────────────────────────────────────────────────────────
export async function loadFacts(ctx: Ctx): Promise<Fact[]> {
  const [id, prof, led] = await Promise.all([
    ctx.admin.from("vault_identity").select("profile,dna,updated_at").eq("user_id", ctx.vaultUid).maybeSingle(),
    ctx.admin.from("founder_profiles").select("full_name,startup_name,website,country,sector,sub_vertical,stage,founder_type,business_model,target_customer_segment,traction_summary,impact_mission,monthly_revenue_range,funding_raised_range,target_raise_usd,operating_countries,created_at")
      .eq("user_id", ctx.vaultUid).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ctx.admin.from("gee_facts").select("*").eq("user_id", ctx.vaultUid).is("deleted_at", null).order("created_at").limit(500),
  ]);
  dbFail(ctx, "facts.identity", id.error);
  dbFail(ctx, "facts.profile", prof.error);
  dbFail(ctx, "facts.ledger", led.error);
  return collectFacts({ identity: id.data, profile: prof.data, ledger: led.data ?? [] });
}

/** An amount worth showing: has a non-zero figure and is more than a stray character or two. */
export function sensibleAmount(a: string | null | undefined): string | null {
  const t = (a ?? "").trim();
  return t.length >= 3 && /[1-9]/.test(t) ? t : null;
}

export async function loadDocs(ctx: Ctx): Promise<VaultDoc[]> {
  const { data, error } = await ctx.admin.from("vault_files")
    .select("id,filename,display_name,description,section,category,file_type,file_size,created_at,updated_at,render_status,ocr_status,version,page_count,kind,storage_path")
    .eq("user_id", ctx.vaultUid).order("updated_at", { ascending: false }).limit(300);
  dbFail(ctx, "docs.files", error);
  const files = (data ?? []) as VaultDoc[];
  if (!files.length) return [];
  const { data: pages, error: pe } = await ctx.admin.from("vault_file_pages").select("file_id,version,text").in("file_id", files.map((f) => f.id)).eq("page_no", 1);
  dbFail(ctx, "docs.pages", pe);
  const first = new Map<string, { version: number; text: string }>();
  for (const p of pages ?? []) {
    const cur = first.get(p.file_id);
    if (!cur || p.version > cur.version) first.set(p.file_id, { version: p.version, text: p.text });
  }
  return files.map((f) => ({ ...f, first_page_text: first.get(f.id)?.text ?? null }));
}

// ── Reading the founder's own files ─────────────────────────────────────────
// A deck (or plan, or financial model) is read in full once per version; what it
// states goes into the fact ledger with file, page and quote. Reading is free for
// the founder (it isn't an answer) but capped per day, and a failure never blocks
// the check or answer that asked for it.
export const READ_RETRY_MS = 6 * 3600_000;

export async function saveRead(ctx: Ctx, row: Row) {
  const { error } = await ctx.admin.from("gee_document_reads").upsert(row, { onConflict: "file_id,version" });
  if (error) console.warn(JSON.stringify({ rid: ctx.rid, where: "docreads.save", msg: error.message }));
}

export async function readVaultDocs(ctx: Ctx, docs: VaultDoc[], max = 2, hasText?: Set<string>): Promise<DocRead[]> {
  if (!docs.length) return [];
  const { data: rows, error } = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts,read_at").eq("user_id", ctx.vaultUid);
  dbFail(ctx, "docreads.list", error);
  const reads = new Map<string, Row>();
  for (const r of rows ?? []) {
    const d = docs.find((x) => x.id === r.file_id);
    if (d && Number(r.version) === Number(d.version ?? 1)) reads.set(r.file_id, r);
  }
  const done = new Set([...reads.values()].filter((r) => r.status !== "failed" || Date.now() - Date.parse(r.read_at) < READ_RETRY_MS).map((r) => String(r.file_id)));
  const todo = pickDocsToRead(docs, done, max, hasText);
  if (todo.length && await allow(ctx.admin, daily("gee_docread", ctx.uid, 30))) {
    await Promise.all(todo.map(async ({ doc, kind }) => {
      const version = Number(doc.version ?? 1);
      const title = doc.display_name || doc.filename;
      const { data: pages, error: pe } = await ctx.admin.from("vault_file_pages").select("page_no,text").eq("file_id", doc.id).eq("version", version).order("page_no").limit(80);
      dbFail(ctx, "docreads.pages", pe);
      const readable = { id: doc.id, title, version, kind, pages: (pages ?? []).map((p: Row) => ({ page_no: Number(p.page_no), text: String(p.text ?? "") })) };
      const text = docText(readable);
      const base = { file_id: doc.id, version, user_id: ctx.vaultUid, kind, pages: readable.pages.length, read_at: new Date().toISOString() };
      if (text.replace(/--- Page \d+ ---/g, "").trim().length < 40) {
        await saveRead(ctx, { ...base, status: "empty", facts: 0 });
        reads.set(doc.id, { ...base, status: "empty", facts: 0 });
        return;
      }
      try {
        const run = await runJson(DocFactsSchema, docFactsMessages({ title, kind, text, keys: DOC_FACT_KEYS }), PROMPT_VERSIONS.docfacts, { maxTokens: 3000, temperature: 0.1, timeoutMs: 30_000 });
        const { kept, dropped } = verifyExtracted(run.data.facts, readable);
        // the new version replaces what Gee read from older versions of this file
        const { error: de } = await ctx.admin.from("gee_facts").update({ deleted_at: new Date().toISOString() })
          .eq("user_id", ctx.vaultUid).eq("document_id", doc.id).eq("source", "document").is("deleted_at", null);
        dbFail(ctx, "docreads.retire", de);
        if (kept.length) {
          const { error: ie } = await ctx.admin.from("gee_facts").insert(kept.map((f) => ({
            user_id: ctx.vaultUid, key: f.key, value_text: f.value, value_num: f.value_num, source: "document", verification: "ai_extracted",
            document_id: doc.id, note: sourceNote(title, f.page, f.quote),
          })));
          dbFail(ctx, "docreads.insert", ie);
        }
        const row = { ...base, status: "read", facts: kept.length, dropped, model: run.model, prompt_version: run.prompt_version };
        await saveRead(ctx, row);
        reads.set(doc.id, row);
        await usage(ctx, { operation: "document_read", units: 0, status: "ok", model: run.model, prompt_version: run.prompt_version, tokens_in_est: run.tokens_in_est, tokens_out_est: run.tokens_out_est, latency_ms: run.latency_ms });
        await audit(ctx, "document_read", "vault_file", doc.id, { version, kept: kept.length, dropped });
      } catch (e) {
        console.warn(JSON.stringify({ rid: ctx.rid, where: "docreads.ai", msg: String((e as Error)?.message ?? e).slice(0, 200) }));
        await saveRead(ctx, { ...base, status: "failed", facts: 0 });
        reads.set(doc.id, { ...base, status: "failed", facts: 0 });
        await usage(ctx, { operation: "document_read", units: 0, status: "failed" });
      }
    }));
  }
  return docs.filter((d) => reads.has(d.id)).map((d) => {
    const r = reads.get(d.id)!;
    return { file_id: d.id, title: d.display_name || d.filename, kind: String(r.kind ?? ""), pages: Number(r.pages ?? 0), facts: Number(r.facts ?? 0), status: String(r.status) };
  });
}

// ── The knowledge base: every Vault file's text, page by page ───────────────
export const TEXT_KINDS = new Set(["pdf", "slides", "doc", "sheet", "text"]);
export const kindOf = (d: VaultDoc) => classify(d).types[0] ?? "document";

/** All the founder's page text (current versions), capped so one request stays small. */
export async function loadPages(ctx: Ctx, docs: VaultDoc[]): Promise<KbPage[]> {
  if (!docs.length) return [];
  const byId = new Map(docs.map((d) => [d.id, d]));
  const { data, error } = await ctx.admin.from("vault_file_pages").select("file_id,version,page_no,text")
    .in("file_id", docs.map((d) => d.id)).order("page_no").limit(600);
  dbFail(ctx, "kb.pages", error);
  const out: KbPage[] = [];
  for (const p of data ?? []) {
    const d = byId.get(p.file_id);
    if (!d || Number(p.version) !== Number(d.version ?? 1)) continue;
    out.push({ file_id: d.id, title: d.display_name || d.filename, kind: kindOf(d), page_no: Number(p.page_no), text: String(p.text ?? "") });
  }
  return out;
}

/**
 * Files the website couldn't prepare (a spreadsheet whose preview failed, Word and
 * PowerPoint files without the render service) have no page text: the server reads
 * the original from storage. A file with no text at all (a scan) is recorded as
 * "empty" so it isn't tried again for that version.
 */
export async function indexVaultDocs(ctx: Ctx, docs: VaultDoc[], pages: KbPage[], reads: Map<string, Row>, max = 2): Promise<number> {
  const withText = new Set(pages.filter((p) => p.text.trim().length >= 20).map((p) => p.file_id));
  const todo = docs.filter((d) => !withText.has(d.id) && TEXT_KINDS.has(String(d.kind ?? "")) && UPLOAD_TYPES[extOf(d.filename)]
    && ownVaultPath(ctx.vaultUid, d.storage_path) && Number(d.file_size ?? 0) <= UPLOAD_MAX_BYTES && d.render_status !== "processing" && !reads.has(d.id)).slice(0, max);
  let added = 0;
  for (const d of todo) {
    const version = Number(d.version ?? 1);
    const base = { file_id: d.id, version, user_id: ctx.vaultUid, kind: kindOf(d), read_at: new Date().toISOString() };
    try {
      const { data: blob, error } = await ctx.admin.storage.from("vault").download(String(d.storage_path));
      if (error || !blob) throw new Error(error?.message ?? "no file");
      const text = await fileText(new Uint8Array(await blob.arrayBuffer()), d.filename);
      const real = text.pages.filter((p) => p.text.trim().length >= 20);
      if (!real.length) {
        const row = { ...base, status: "empty", pages: text.pages.length, facts: 0 };
        await saveRead(ctx, row); reads.set(d.id, row);
        continue;
      }
      const { error: pe } = await ctx.admin.from("vault_file_pages").upsert(text.pages.map((p) => ({ file_id: d.id, version, page_no: p.page_no, text: p.text })), { onConflict: "file_id,version,page_no" });
      dbFail(ctx, "kb.index", pe);
      for (const p of text.pages) pages.push({ file_id: d.id, title: d.display_name || d.filename, kind: base.kind, page_no: p.page_no, text: p.text });
      added++;
    } catch (e) {
      console.warn(JSON.stringify({ rid: ctx.rid, where: "kb.index", msg: String((e as Error)?.message ?? e).slice(0, 200) }));
      const row = { ...base, status: e instanceof FileTextError ? "empty" : "failed", pages: 0, facts: 0 };
      await saveRead(ctx, row); reads.set(d.id, row);
    }
  }
  return added;
}

export async function readRows(ctx: Ctx, docs: VaultDoc[]): Promise<Map<string, Row>> {
  const { data, error } = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts,read_at").eq("user_id", ctx.vaultUid);
  dbFail(ctx, "docreads.list", error);
  const m = new Map<string, Row>();
  for (const r of data ?? []) { const d = docs.find((x) => x.id === r.file_id); if (d && Number(r.version) === Number(d.version ?? 1)) m.set(r.file_id, r); }
  return m;
}

/** Everything Gee knows from the founder's files: indexes and reads what's new (capped), then the pages. */
export async function knowledge(ctx: Ctx, docs: VaultDoc[], maxRead = 2) {
  const pages = await loadPages(ctx, docs);
  const before = await readRows(ctx, docs);
  await indexVaultDocs(ctx, docs, pages, before, maxRead);
  const hasText = new Set(pages.filter((p) => p.text.trim().length >= 20).map((p) => p.file_id));
  const reads = await readVaultDocs(ctx, docs, maxRead, hasText);
  const after = await readRows(ctx, docs);
  const scanned = docs.filter((d) => !hasText.has(d.id) && (after.get(d.id)?.status === "empty" || (d.kind === "pdf" && d.render_status === "ready" && Number(d.page_count ?? 0) > 0)))
    .map((d) => d.display_name || d.filename);
  const all: DocRead[] = docs.filter((d) => after.has(d.id)).map((d) => {
    const r = after.get(d.id)!;
    return { file_id: d.id, title: d.display_name || d.filename, kind: String(r.kind ?? ""), pages: Number(r.pages ?? 0), facts: Number(r.facts ?? 0), status: String(r.status) };
  });
  return { pages, reads: reads.length ? mergeReads(all, reads) : all, scanned, hasText };
}
export const mergeReads = (all: DocRead[], fresh: DocRead[]) => all.map((a) => fresh.find((f) => f.file_id === a.file_id) ?? a);

/**
 * The sign-up profile and the founder's files describe different companies (e.g. a
 * placeholder name typed at sign-up): the files win for writing, and the founder is told.
 */
export function profileClash(facts: Fact[]): { drop: Set<string>; note: string | null } {
  const norm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const docName = facts.find((f) => f.key === "company_name" && f.source === "document");
  const profName = facts.find((f) => f.key === "company_name" && f.origin === "founder_profile");
  if (!docName || !profName) return { drop: new Set(), note: null };
  const a = norm(docName.value), b = norm(profName.value);
  if (!a || !b || a.includes(b) || b.includes(a)) return { drop: new Set(), note: null };
  const prof = facts.filter((f) => f.origin === "founder_profile");
  const sector = prof.find((f) => f.key === "sector")?.value;
  return {
    drop: new Set(prof.map((f) => f.id)),
    note: `Your VenturePrep profile says "${profName.value}"${sector ? ` (${sector})` : ""}, but your files are about ${docName.value}. Gee wrote from your files. Update your profile on VenturePrep so they agree.`,
  };
}

/** What Gee is working from: the files it read, and what they don't cover. */
export function coverage(facts: Fact[], docs: VaultDoc[], read: DocRead[], scanned: string[] = []) {
  const fromDocs = facts.filter((f) => f.source === "document").length;
  const typed = facts.length - fromDocs;
  const thin = facts.length < 4;
  const known = [...new Set(facts.map((f) => f.label))];
  const deck = read.find((r) => r.status === "read" && r.kind === "pitch_deck");
  const basis = read.filter((r) => r.status === "read").length
    ? `Gee read ${read.filter((r) => r.status === "read").map((r) => `"${r.title}" (${r.pages} page${r.pages === 1 ? "" : "s"})`).reduce((acc, t, i, all) => acc + (i === 0 ? "" : i === all.length - 1 ? " and " : ", ") + t, "")}${deck && typed < 4 ? " and is using it as the baseline" : ""}.`
    : null;
  const message = thin
    ? `Gee knows very little about your startup${known.length ? ` (only: ${known.slice(0, 4).join(", ").toLowerCase()})` : ""}, so this rests on ${facts.length === 1 ? "one fact" : `${facts.length} facts`}. Add your pitch deck to your Founder Vault or take Founder DNA, then check again.`
    : null;
  return { facts: facts.length, from_documents: fromDocs, documents: docs.length, documents_read: read, thin, known, basis, gaps: documentGaps(facts, docs, scanned), message };
}

export async function ownedApplication(ctx: Ctx, id: string | undefined): Promise<Row | null> {
  if (!id) return null;
  const { data, error } = await ctx.admin.from("gee_applications").select("*").eq("id", uuidParam(id, "That application")).eq("user_id", ctx.uid).is("deleted_at", null).maybeSingle();
  dbFail(ctx, "app.get", error);
  if (!data) throw notFound("That application");
  return data;
}
export async function ownedOpportunity(ctx: Ctx, id: string | undefined): Promise<Row | null> {
  if (!id) return null;
  const { data, error } = await ctx.admin.from("gee_opportunities").select("*").eq("id", uuidParam(id, "That opportunity")).eq("user_id", ctx.uid).is("deleted_at", null).maybeSingle();
  dbFail(ctx, "opp.get", error);
  if (!data) throw notFound("That opportunity");
  return data;
}

/** One Gee use; refunded if the AI step fails. */
export async function take(ctx: Ctx, feature: "gee_analyse" | "gee_answer"): Promise<string> {
  const { data, error } = await ctx.admin.rpc("gee_take", { _user: ctx.uid, _feature: feature });
  dbFail(ctx, "take", error);
  if (!data?.ok) throw new ApiError(402, "allowance_used", NO_USES);
  return data.pass_id;
}
const NO_USES = "You have no Gee uses left. One use covers a whole application. More come with a VenturePrep package.";

/** A draft on an application: the first one in 30 days takes one use, the rest are free
 *  (gee_application_use). A draft with no page to tie it to takes a use as before. */
export interface DraftCharge { passId: string | null; key: string | null; charged: boolean }
export async function chargeDraft(ctx: Ctx, pageUrl: string | null | undefined): Promise<DraftCharge> {
  const key = appKeyOf(pageUrl);
  if (!key) return { passId: await take(ctx, "gee_answer"), key: null, charged: true };
  const { data, error } = await ctx.admin.rpc("gee_application_use", { _user: ctx.uid, _key: key });
  dbFail(ctx, "application.use", error);
  if (!data?.ok) {
    if (data?.reason === "application_cap") throw new ApiError(429, "application_cap", "That's a lot of drafts for one application. Edit the ones you have, or come back to it next month.");
    throw new ApiError(402, "allowance_used", NO_USES);
  }
  return { passId: data.pass_id ?? null, key, charged: !!data.charged };
}
/** The AI failed: give back the draft (and the use, when this draft took it). */
export async function releaseDraft(ctx: Ctx, c: DraftCharge) {
  if (!c.key) return refund(ctx, "gee_answer", "ai_failed");
  const { error } = await ctx.admin.rpc("gee_application_release", { _user: ctx.uid, _key: c.key, _charged: c.charged });
  if (error) console.error(JSON.stringify({ rid: ctx.rid, where: "release", msg: error.message }));
}
export async function refund(ctx: Ctx, feature: string, reason: string) {
  const { error } = await ctx.admin.rpc("gee_refund", { _user: ctx.uid, _feature: feature, _reason: reason });
  if (error) console.error(JSON.stringify({ rid: ctx.rid, where: "refund", msg: error.message }));
}
export function aiFailure(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof AiError && e.status === 429) return new ApiError(503, "ai_busy", "Gee's writing service is busy. Try again in a minute; you weren't charged.");
  return new ApiError(503, "ai_unavailable", "Gee couldn't reach its writing service. Try again shortly; you weren't charged.");
}
