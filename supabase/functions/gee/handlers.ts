// ── gee: route handlers ─────────────────────────────────────────────────────
// Every query is scoped to ctx.uid (the verified user). Ids from the browser are
// only ever used together with that scope, so another founder's id finds nothing.

import { ApiError, audit, type Ctx, dbFail, idempotent, notFound, paged, paging, Reply, type Row, usage, uuidParam } from "./http.ts";
import * as S from "./schemas.ts";
import { entitlementView } from "../_shared/gee/entitlement.ts";
import { checkLimits, fitToLimit, forceShape, questionKey, readsLikeAList, resolveLimits, shapeFromText, shapeProblems, shapeText } from "../_shared/gee/text.ts";
import { categorise, collectFacts, type Fact, factsForPrompt, factsHash, findConflicts, LABELS, questionType, retrieve } from "../_shared/gee/vault.ts";
import { assess, cleanSnapshot, confidenceOf, type Criterion, findAmounts, findDates, findDeadline, injectionSignals, opportunitySignals, type PageSnapshot, urlKey } from "../_shared/gee/opportunity.ts";
import { checkAnswer, numbersIn, supportFor, type Warning } from "../_shared/gee/consistency.ts";
import { attachmentMode, classify, recommend, requirementsFromText, type VaultDoc, DOC_TYPES } from "../_shared/gee/documents.ts";
import { type MemoryRow, rankMemory } from "../_shared/gee/memory.ts";
import { DOC_FACT_KEYS, type DocRead, docChunks, documentGaps, factFrom, pickDocsToRead, sourceNote, verifyExtracted } from "../_shared/gee/doc-read.ts";
import { extOf, fileText, FileTextError, LEGACY, UPLOAD_MAX_BYTES, UPLOAD_TYPES } from "../_shared/gee/file-text.ts";
import { unspace } from "../_shared/gee/text-clean.ts";
import { cleanOcr, IMAGE_EXT, jpegsInPdf, OCR_MAX_PAGES, readImage, renderService } from "../_shared/gee/ocr.ts";
import { excerptText, type KbPage, rankPages, unsupportedSentences } from "../_shared/gee/knowledge.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { AiError, AnswerSchema, answerMessages, DocFactsSchema, docFactsMessages, OpportunitySchema, opportunityMessages, PROMPT_VERSIONS, rewriteMessages, runJson, ShortenSchema, shortenMessages } from "../_shared/gee/ai-workflows.ts";

const SITE = () => (Deno.env.get("SITE_URL") ?? "https://ventureprepservices.com").replace(/\/+$/, "");

function parse<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ path: (string | number)[]; message: string }> } } }, body: unknown): T {
  const r = schema.safeParse(body ?? {});
  if (!r.success) {
    const issues = r.error.issues.slice(0, 5).map((i) => ({ field: i.path.join("."), problem: i.message }));
    throw new ApiError(400, "invalid_request", issues.map((i) => `${i.field || "body"}: ${i.problem}`).join("; "), { issues });
  }
  return r.data;
}

// ── Vault loading ───────────────────────────────────────────────────────────
async function loadFacts(ctx: Ctx): Promise<Fact[]> {
  const [id, prof, led] = await Promise.all([
    ctx.admin.from("vault_identity").select("profile,dna,updated_at").eq("user_id", ctx.uid).maybeSingle(),
    ctx.admin.from("founder_profiles").select("full_name,startup_name,website,country,sector,sub_vertical,stage,founder_type,business_model,target_customer_segment,traction_summary,impact_mission,monthly_revenue_range,funding_raised_range,target_raise_usd,operating_countries,created_at")
      .eq("user_id", ctx.uid).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ctx.admin.from("gee_facts").select("*").eq("user_id", ctx.uid).is("deleted_at", null).order("created_at").limit(500),
  ]);
  dbFail(ctx, "facts.identity", id.error);
  dbFail(ctx, "facts.profile", prof.error);
  dbFail(ctx, "facts.ledger", led.error);
  return collectFacts({ identity: id.data, profile: prof.data, ledger: led.data ?? [] });
}

/** An amount worth showing: has a non-zero figure and is more than a stray character or two. */
function sensibleAmount(a: string | null | undefined): string | null {
  const t = (a ?? "").trim();
  return t.length >= 3 && /[1-9]/.test(t) ? t : null;
}

async function loadDocs(ctx: Ctx): Promise<VaultDoc[]> {
  const { data, error } = await ctx.admin.from("vault_files")
    .select("id,filename,display_name,description,section,category,file_type,file_size,created_at,updated_at,render_status,ocr_status,version,page_count,kind,storage_path")
    .eq("user_id", ctx.uid).order("updated_at", { ascending: false }).limit(300);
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
const READ_RETRY_MS = 6 * 3600_000;

async function saveRead(ctx: Ctx, row: Row) {
  const { error } = await ctx.admin.from("gee_document_reads").upsert(row, { onConflict: "file_id,version" });
  if (error) console.warn(JSON.stringify({ rid: ctx.rid, where: "docreads.save", msg: error.message }));
}

async function readVaultDocs(ctx: Ctx, docs: VaultDoc[], max = 2, hasText?: Set<string>): Promise<DocRead[]> {
  if (!docs.length) return [];
  const { data: rows, error } = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts,read_at,prompt_version").eq("user_id", ctx.uid);
  dbFail(ctx, "docreads.list", error);
  const reads = new Map<string, Row>();
  for (const r of rows ?? []) {
    const d = docs.find((x) => x.id === r.file_id);
    if (d && Number(r.version) === Number(d.version ?? 1)) reads.set(r.file_id, r);
  }
  // a file read by an older version of the reader is read again (once) by the current one
  const stale = (r: Row) => r.status === "read" && r.prompt_version !== PROMPT_VERSIONS.docfacts;
  const done = new Set([...reads.values()].filter((r) => !stale(r) && (r.status !== "failed" || Date.now() - Date.parse(r.read_at) < READ_RETRY_MS)).map((r) => String(r.file_id)));
  const todo = pickDocsToRead(docs, done, max, hasText);
  if (todo.length && await allow(ctx.admin, daily("gee_docread", ctx.uid, 30))) {
    await Promise.all(todo.map(async ({ doc, kind }) => {
      const version = Number(doc.version ?? 1);
      const title = doc.display_name || doc.filename;
      const { data: pages, error: pe } = await ctx.admin.from("vault_file_pages").select("page_no,text").eq("file_id", doc.id).eq("version", version).order("page_no").limit(200);
      dbFail(ctx, "docreads.pages", pe);
      const readable = { id: doc.id, title, version, kind, pages: (pages ?? []).map((p: Row) => ({ page_no: Number(p.page_no), text: String(p.text ?? "") })) };
      const chunks = docChunks(readable);
      const base = { file_id: doc.id, version, user_id: ctx.uid, kind, pages: readable.pages.length, read_at: new Date().toISOString() };
      if (chunks.join("").replace(/--- Page \d+ ---/g, "").trim().length < 40) {
        await saveRead(ctx, { ...base, status: "empty", facts: 0 });
        reads.set(doc.id, { ...base, status: "empty", facts: 0 });
        return;
      }
      try {
        // every part of the file is read (three at a time), not just the first 24,000 characters
        const readPart = (text: string, part: number) => runJson(DocFactsSchema, docFactsMessages({ title, kind, text, keys: DOC_FACT_KEYS, part, parts: chunks.length }), PROMPT_VERSIONS.docfacts, { maxTokens: 4000, temperature: 0.1, timeoutMs: 45_000 });
        const runs: Array<Awaited<ReturnType<typeof readPart>>> = [];
        for (let i = 0; i < chunks.length; i += 3) {
          const got = await Promise.allSettled(chunks.slice(i, i + 3).map((c, j) => readPart(c, i + j + 1)));
          for (const g of got) if (g.status === "fulfilled") runs.push(g.value);
        }
        if (!runs.length) throw new Error("every part failed");
        const run = { ...runs[0], tokens_in_est: runs.reduce((n, r) => n + r.tokens_in_est, 0), tokens_out_est: runs.reduce((n, r) => n + r.tokens_out_est, 0), latency_ms: Math.max(...runs.map((r) => r.latency_ms)) };
        const { kept, dropped } = verifyExtracted(runs.flatMap((r) => r.data.facts), readable);
        // the new version replaces what Gee read from older versions of this file
        const { error: de } = await ctx.admin.from("gee_facts").update({ deleted_at: new Date().toISOString() })
          .eq("user_id", ctx.uid).eq("document_id", doc.id).eq("source", "document").is("deleted_at", null);
        dbFail(ctx, "docreads.retire", de);
        if (kept.length) {
          const { error: ie } = await ctx.admin.from("gee_facts").insert(kept.map((f) => ({
            user_id: ctx.uid, key: f.key, value_text: f.value, value_num: f.value_num, source: "document", verification: "ai_extracted",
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
const TEXT_KINDS = new Set(["pdf", "slides", "doc", "sheet", "text", "file"]);
const kindOf = (d: VaultDoc) => classify(d).types[0] ?? "document";

/** All the founder's page text (current versions), capped so one request stays small. */
async function loadPages(ctx: Ctx, docs: VaultDoc[]): Promise<KbPage[]> {
  if (!docs.length) return [];
  const byId = new Map(docs.map((d) => [d.id, d]));
  const { data, error } = await ctx.admin.from("vault_file_pages").select("file_id,version,page_no,text")
    .in("file_id", docs.map((d) => d.id)).order("page_no").limit(600);
  dbFail(ctx, "kb.pages", error);
  const out: KbPage[] = [];
  for (const p of data ?? []) {
    const d = byId.get(p.file_id);
    if (!d || Number(p.version) !== Number(d.version ?? 1)) continue;
    out.push({ file_id: d.id, title: d.display_name || d.filename, kind: kindOf(d), page_no: Number(p.page_no), text: unspace(String(p.text ?? "")) });
  }
  return out;
}

/**
 * Files the website couldn't prepare (a spreadsheet whose preview failed, Word and
 * PowerPoint files without the render service) have no page text: the server reads
 * the original from storage. A file with no text at all (a scan) is recorded as
 * "empty" so it isn't tried again for that version.
 */
async function indexVaultDocs(ctx: Ctx, docs: VaultDoc[], pages: KbPage[], reads: Map<string, Row>, max = 2): Promise<number> {
  const withText = new Set(pages.filter((p) => p.text.trim().length >= 20).map((p) => p.file_id));
  const todo = docs.filter((d) => !withText.has(d.id) && TEXT_KINDS.has(String(d.kind ?? "")) && UPLOAD_TYPES[extOf(d.filename)]
    && d.storage_path && Number(d.file_size ?? 0) <= UPLOAD_MAX_BYTES && d.render_status !== "processing" && !reads.has(d.id)).slice(0, max);
  let added = 0;
  for (const d of todo) {
    const version = Number(d.version ?? 1);
    const base = { file_id: d.id, version, user_id: ctx.uid, kind: kindOf(d), read_at: new Date().toISOString() };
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

// ── Scans: read with OCR in the background ──────────────────────────────────
function later(p: Promise<unknown>) {
  const safe = p.catch((e) => console.warn(JSON.stringify({ where: "gee.background", msg: String(e?.message ?? e).slice(0, 200) })));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(safe);
}
const OCR_STALE_MS = 20 * 60_000;

/**
 * Files with no text that may be scans (PDFs whose pages are empty, images) are read
 * with OCR once per version, in the background; returns the names being read now.
 */
function startOcr(ctx: Ctx, docs: VaultDoc[], hasText: Set<string>, max = 2): string[] {
  const svc = renderService();
  const visionOn = !!Deno.env.get("GROQ_API_KEY") || !!Deno.env.get("LOVABLE_API_KEY");
  if (!svc && !visionOn) return [];
  const running = docs.filter((d) => d.ocr_status === "running" && Date.now() - Date.parse(String(d.updated_at ?? 0)) < OCR_STALE_MS);
  const todo = docs.filter((d) => !hasText.has(d.id) && d.storage_path && d.render_status !== "processing"
    && (d.ocr_status ?? "none") !== "done" && (d.ocr_status !== "failed" || Date.now() - Date.parse(String(d.updated_at ?? 0)) > 86_400_000) && !running.includes(d)
    && (d.kind === "pdf" || (d.kind === "image" && !!IMAGE_EXT[extOf(d.filename)])) && Number(d.file_size ?? 0) <= UPLOAD_MAX_BYTES)
    .slice(0, Math.max(0, max - running.length));
  for (const d of todo) {
    later((async () => {
      const version = Number(d.version ?? 1);
      if (!(await allow(ctx.admin, daily("gee_ocr_files", ctx.uid, 12)))) return;
      await ctx.admin.from("vault_files").update({ ocr_status: "running" }).eq("id", d.id).eq("user_id", ctx.uid);
      let read = 0, model = "";
      const total = d.kind === "image" ? 1 : Math.min(OCR_MAX_PAGES, Math.max(1, Number(d.page_count ?? 0)));
      try {
        const texts = new Map<number, string>();
        if (svc && d.kind === "pdf") {
          const { data: src } = await ctx.admin.storage.from("vault").createSignedUrl(String(d.storage_path), 900);
          if (!src?.signedUrl) throw new Error("original missing");
          const res = await fetch(`${svc.url}/ocr`, { method: "POST", headers: { "content-type": "application/json", "x-render-secret": svc.secret },
            body: JSON.stringify({ source_url: src.signedUrl, filename: d.filename, pages: Array.from({ length: total }, (_, i) => i + 1) }), signal: AbortSignal.timeout(300_000) });
          if (!res.ok) throw new Error(`render service ${res.status}`);
          for (const p of ((await res.json()).pages ?? []) as Array<{ n: number; text: string }>) texts.set(Number(p.n), cleanOcr(String(p.text ?? "")));
          model = "tesseract";
        } else {
          // page images the website made, else the JPEGs inside the PDF, else the image itself
          let original: Uint8Array | null = null;
          const getOriginal = async () => {
            if (original) return original;
            const { data: blob, error } = await ctx.admin.storage.from("vault").download(String(d.storage_path));
            if (error || !blob) throw new Error(error?.message ?? "original missing");
            return (original = new Uint8Array(await blob.arrayBuffer()));
          };
          let jpegs: Uint8Array[] | null = null;
          for (let n = 1; n <= total; n++) {
            if (!(await allow(ctx.admin, daily("gee_ocr_pages", ctx.uid, 150)))) break;
            let img: { bytes: Uint8Array; mime: string } | null = null;
            if (d.kind === "image") img = { bytes: await getOriginal(), mime: IMAGE_EXT[extOf(d.filename)] };
            else {
              const { data: blob } = await ctx.admin.storage.from("vault").download(`${ctx.uid}/renders/${d.id}/v${version}/p${n}-lg`);
              if (blob && blob.size) img = { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type && blob.type.startsWith("image/") ? blob.type : "image/webp" };
              else {
                jpegs ??= jpegsInPdf(await getOriginal());
                if (jpegs.length >= total && jpegs[n - 1]) img = { bytes: jpegs[n - 1], mime: "image/jpeg" };
              }
            }
            if (!img) continue;
            const r = await readImage(img.bytes, img.mime);
            if (r.model) model = r.model;
            texts.set(n, r.text);
          }
        }
        const rows = [...texts.entries()].filter(([, t]) => t.length >= 20).map(([n, t]) => ({ file_id: d.id, version, page_no: n, text: t }));
        read = rows.length;
        if (rows.length) {
          const { error } = await ctx.admin.from("vault_file_pages").upsert(rows, { onConflict: "file_id,version,page_no" });
          if (error) throw new Error(error.message);
          // what Gee read before (nothing) is read again from the new text
          await ctx.admin.from("gee_document_reads").delete().eq("file_id", d.id).eq("version", version).eq("user_id", ctx.uid);
        }
        await ctx.admin.from("vault_files").update({ ocr_status: read ? "done" : "failed", low_text_pages: Math.max(0, total - read), ...(d.kind === "image" && read ? { page_count: 1 } : {}) }).eq("id", d.id).eq("user_id", ctx.uid);
        await usage(ctx, { operation: "document_ocr", units: 0, status: read ? "ok" : "failed", model: model || null });
        await audit(ctx, "document_ocr", "vault_file", d.id, { version, pages: total, read });
      } catch (e) {
        console.warn(JSON.stringify({ rid: ctx.rid, where: "kb.ocr", msg: String((e as Error)?.message ?? e).slice(0, 200) }));
        await ctx.admin.from("vault_files").update({ ocr_status: "failed" }).eq("id", d.id).eq("user_id", ctx.uid);
        await usage(ctx, { operation: "document_ocr", units: 0, status: "failed" });
      }
    })());
  }
  return [...running, ...todo].map((d) => d.display_name || d.filename);
}

async function readRows(ctx: Ctx, docs: VaultDoc[]): Promise<Map<string, Row>> {
  const { data, error } = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts,read_at").eq("user_id", ctx.uid);
  dbFail(ctx, "docreads.list", error);
  const m = new Map<string, Row>();
  for (const r of data ?? []) { const d = docs.find((x) => x.id === r.file_id); if (d && Number(r.version) === Number(d.version ?? 1)) m.set(r.file_id, r); }
  return m;
}

/** Everything Gee knows from the founder's files: indexes and reads what's new (capped), then the pages. */
async function knowledge(ctx: Ctx, docs: VaultDoc[], maxRead = 2) {
  const pages = await loadPages(ctx, docs);
  const before = await readRows(ctx, docs);
  await indexVaultDocs(ctx, docs, pages, before, maxRead);
  const hasText = new Set(pages.filter((p) => p.text.trim().length >= 20).map((p) => p.file_id));
  const reads = await readVaultDocs(ctx, docs, maxRead, hasText);
  const after = await readRows(ctx, docs);
  const reading = startOcr(ctx, docs, hasText);
  const scanned = docs.filter((d) => !hasText.has(d.id) && !reading.includes(d.display_name || d.filename) && d.kind !== "image"
    && (after.get(d.id)?.status === "empty" || (d.kind === "pdf" && d.render_status === "ready" && Number(d.page_count ?? 0) > 0)))
    .map((d) => d.display_name || d.filename);
  const all: DocRead[] = docs.filter((d) => after.has(d.id)).map((d) => {
    const r = after.get(d.id)!;
    return { file_id: d.id, title: d.display_name || d.filename, kind: String(r.kind ?? ""), pages: Number(r.pages ?? 0), facts: Number(r.facts ?? 0), status: String(r.status) };
  });
  return { pages, reads: reads.length ? mergeReads(all, reads) : all, scanned, hasText, reading };
}
const mergeReads = (all: DocRead[], fresh: DocRead[]) => all.map((a) => fresh.find((f) => f.file_id === a.file_id) ?? a);

/**
 * The sign-up profile and the founder's files describe different companies (e.g. a
 * placeholder name typed at sign-up): the files win for writing, and the founder is told.
 */
function profileClash(facts: Fact[]): { drop: Set<string>; note: string | null } {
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
function coverage(facts: Fact[], docs: VaultDoc[], read: DocRead[], scanned: string[] = [], pages: KbPage[] = [], reading: string[] = []) {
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
  return { facts: facts.length, from_documents: fromDocs, documents: docs.length, documents_read: read, thin, known, basis, gaps: documentGaps(facts, docs, scanned, pages.map((p) => p.text).join("\n").slice(0, 400_000), reading), message };
}

async function ownedApplication(ctx: Ctx, id: string | undefined): Promise<Row | null> {
  if (!id) return null;
  const { data, error } = await ctx.admin.from("gee_applications").select("*").eq("id", uuidParam(id, "That application")).eq("user_id", ctx.uid).is("deleted_at", null).maybeSingle();
  dbFail(ctx, "app.get", error);
  if (!data) throw notFound("That application");
  return data;
}
async function ownedOpportunity(ctx: Ctx, id: string | undefined): Promise<Row | null> {
  if (!id) return null;
  const { data, error } = await ctx.admin.from("gee_opportunities").select("*").eq("id", uuidParam(id, "That opportunity")).eq("user_id", ctx.uid).is("deleted_at", null).maybeSingle();
  dbFail(ctx, "opp.get", error);
  if (!data) throw notFound("That opportunity");
  return data;
}

/** One Gee use; refunded if the AI step fails. */
async function take(ctx: Ctx, feature: "gee_analyse" | "gee_answer"): Promise<string> {
  const { data, error } = await ctx.admin.rpc("gee_take", { _user: ctx.uid, _feature: feature });
  dbFail(ctx, "take", error);
  if (!data?.ok) throw new ApiError(402, "allowance_used", "You've used all the Gee answers in your package. Top up on VenturePrep to continue.");
  return data.pass_id;
}
async function refund(ctx: Ctx, feature: string, reason: string) {
  const { error } = await ctx.admin.rpc("sim_refund_credits", { _user: ctx.uid, _feature: feature, _cost: 0, _reason: reason });
  if (error) console.error(JSON.stringify({ rid: ctx.rid, where: "refund", msg: error.message }));
}
function aiFailure(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof AiError && e.status === 429) return new ApiError(503, "ai_busy", "Gee's writing service is busy. Try again in a minute; you weren't charged.");
  return new ApiError(503, "ai_unavailable", "Gee couldn't reach its writing service. Try again shortly; you weren't charged.");
}

// ── Auth & sessions ─────────────────────────────────────────────────────────
export async function registerSession(ctx: Ctx) {
  const b = parse(S.RegisterSession, ctx.body);
  if (!ctx.authSessionId) throw new ApiError(401, "bad_token", "Sign in again.");
  const { data: existing } = await ctx.admin.from("gee_sessions").select("*").eq("user_id", ctx.uid).eq("auth_session_id", ctx.authSessionId).maybeSingle();
  if (existing?.revoked_at) throw new ApiError(401, "session_revoked", "This sign-in was ended. Sign in again.");
  if (existing) return { session_id: existing.id, created_at: existing.created_at, device_label: existing.device_label };
  const { data, error } = await ctx.admin.from("gee_sessions").insert({ user_id: ctx.uid, auth_session_id: ctx.authSessionId, device_label: b.device_label, extension_version: b.extension_version ?? null })
    .select("id,created_at,device_label").single();
  dbFail(ctx, "session.insert", error);
  await audit(ctx, "session_start", "gee_session", data!.id, { device: b.device_label });
  return { session_id: data!.id, created_at: data!.created_at, device_label: data!.device_label };
}

async function profileName(ctx: Ctx): Promise<string | null> {
  const { data } = await ctx.admin.from("profiles").select("full_name").eq("id", ctx.uid).maybeSingle();
  return data?.full_name ?? null;
}
export async function me(ctx: Ctx) {
  return {
    user: { id: ctx.uid, email: ctx.email, name: await profileName(ctx) },
    session: ctx.session ? { id: ctx.session.id, device_label: ctx.session.device_label, created_at: ctx.session.created_at } : null,
    entitlement: entitlementView(ctx.db, ctx.state),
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

// ── Page ────────────────────────────────────────────────────────────────────
function pageText(p: PageSnapshot): string {
  const sec = p.sections.map((s) => `${s.heading}\n${s.text}`).join("\n\n");
  return (sec.length > p.main_text.length / 2 ? sec : p.main_text).slice(0, 40_000);
}
function extraction(p: PageSnapshot, today: string) {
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
    embedded_forms: p.iframes.filter((i) => !i.readable).map((i) => ({ origin: i.origin, readable: false, advice: "This form is inside a frame from another site. Open it in its own tab and Gee can read it there." })),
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

const NOT_QUESTION = /^(first|last|full|given|family|sur)?\s*name\b|\be-?mail\b|\bphone\b|\bpassword\b|\bsearch\b|\bnewsletter\b|\bcaptcha\b|\bsubscribe\b|\blog ?in\b|\busername\b/i;
function isQuestion(f: { label: string; tag?: string; type?: string }): boolean {
  if (!f.label || f.label.length < 3) return false;
  if (["hidden", "password", "search", "submit", "button", "image", "reset"].includes(f.type ?? "")) return false;
  if (NOT_QUESTION.test(f.label) && f.label.length < 40) return false;
  return f.tag === "textarea" || f.tag === "select" || f.tag === "contenteditable" || ["radio", "checkbox", "file", "url", "number", "date"].includes(f.type ?? "") || f.label.length >= 12;
}

// ── Opportunities ───────────────────────────────────────────────────────────
async function sha(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export function analyseOpportunity(ctx: Ctx) {
  return idempotent(ctx, "opportunities.analyse", async () => ({ status: 200, body: await analyseOpportunityRun(ctx) }));
}
async function analyseOpportunityRun(ctx: Ctx) {
  const b = parse(S.AnalyseBody, ctx.body);
  const p = cleanSnapshot(b.page as PageSnapshot);
  const key = urlKey(p.url);
  if (!key) throw new ApiError(400, "invalid_request", "Gee can only read web pages.");
  const text = pageText(p);
  const signals = opportunitySignals(p);
  const injection = injectionSignals(text);
  if (signals.score < 2 && p.fields.filter(isQuestion).length === 0) {
    return { status: "no_opportunity", message: "This page doesn't look like a funding opportunity or an application form.", signals };
  }
  const docs = await loadDocs(ctx);
  // a deck or plan Gee hasn't read yet is read first, so the check uses what it says
  const kb = await knowledge(ctx, docs);
  const docReads = kb.reads;
  const facts = await loadFacts(ctx);
  // the Vault's files count too: a document added since the last check changes the answer.
  // Facts Gee itself read from those files are left out, so Gee reading another file on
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
    return { status: "no_opportunity", message: "Gee read this page and found no funding opportunity on it. You weren't charged.", signals };
  }

  const dl = findDeadline(text, ctx.today);
  const deadline = dl.date ?? (r.deadline_text ? findDates(r.deadline_text)[0]?.date ?? null : null);
  const reqText = requirementsFromText(text);
  const reqAi = requirementsFromText(r.documents_mentioned.map((d) => `Required: ${d}.`).join("\n"));
  const requirements = [...reqText, ...reqAi.filter((a) => !reqText.some((t) => t.type === a.type))];
  const recs = recommend(requirements, docs, ctx.today);
  const att = attachmentMode(p.fields, text);
  const acceptsLinks = r.accepts_links ?? (att.links ? true : null);
  // a question on the form ("Location – Where is the company based?") isn't an eligibility rule
  const formQuestion = (c: { kind: string; text: string; values?: string[] | null }) => !(c.values ?? []).filter(Boolean).length
    && (/\?\s*$/.test(c.text) || /^(location|country|sector|industry|stage|company name|website|description)\b\s*[-–:]/i.test(c.text)) && ["other", "country", "sector", "stage"].includes(c.kind);
  const criteria: Criterion[] = r.criteria.filter((c) => !formQuestion(c)).map((c) => ({ kind: c.kind, text: c.text, values: c.values, min: c.min ?? null, max: c.max ?? null, hard: c.hard }));
  const fit = assess(criteria, r.priorities, facts, { required: recs.length, available: recs.filter((x) => x.status === "available").length }, ctx.today);
  const unknownN = fit.eligibility.unknown_criteria.length;
  // a score built on one or two facts must say so, not look certain
  const thin = facts.length < 4;
  const confidence = thin ? "low" : confidenceOf({ textLength: text.length, criteria: criteria.length, unknown: unknownN, conflicting: r.conflicting_statements.length, injection: injection.length + (r.page_instructions_ignored ? 1 : 0) });
  const vaultCoverage = coverage(facts, docs, docReads, kb.scanned, kb.pages, kb.reading);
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

async function memoryRows(ctx: Ctx): Promise<MemoryRow[]> {
  const { data, error } = await ctx.admin.from("gee_memory").select("id,question,answer,category,fact_keys,facts_hash,updated_at")
    .eq("user_id", ctx.uid).is("deleted_at", null).order("updated_at", { ascending: false }).limit(300);
  dbFail(ctx, "memory.rows", error);
  return (data ?? []) as MemoryRow[];
}

function limitText(l: { char_limit: number | null; word_limit: number | null }) {
  const parts = [l.char_limit ? `at most ${l.char_limit} characters including spaces` : "", l.word_limit ? `at most ${l.word_limit} words` : ""].filter(Boolean);
  return parts.length ? parts.join(" and ") : "no stated limit; keep it under 150 words";
}

export function generateAnswer(ctx: Ctx) {
  return idempotent(ctx, "applications.generate", async () => ({ status: 200, body: await generateRun(ctx) }));
}
async function generateRun(ctx: Ctx) {
  const b = parse(S.GenerateBody, ctx.body);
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
  const cover = coverage(allFacts, docs, kb.reads, kb.scanned, kb.pages, kb.reading);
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
      question: b.question, generated_answer: answer,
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
    if (!chosen.outdated && checkLimits(row.answer, limits).within_limit) {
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
  if (!topical.length && !excerpts.length && !closeMemory && !chosen) {
    return {
      status: "insufficient_information", question: b.question,
      message: "Your Vault doesn't have what this question asks for yet. Add it and Gee will write the answer from it.",
      missing_information: rt.missing.length ? rt.missing : cats.map((c) => ({ key: c, label: c.replace(/_/g, " ") })),
      ask_founder: rt.missing.map((m) => ({ key: m.key, prompt: `What is your ${m.label.toLowerCase()}?` })),
      basis: cover.basis, gaps,
      requires_founder_review: true,
    };
  }

  // 3. Write it.
  const passId = await take(ctx, "gee_answer");
  const reuse = chosen ?? (memory[0] && memory[0].similarity >= 0.6 && !memory[0].outdated ? memory[0] : undefined);
  const snippetText = excerptText(excerpts);
  excerptsUsed = excerpts;
  const oppText = opp ? [`${opp.name}${opp.organisation ? ` by ${opp.organisation}` : ""}`, opp.requirements?.summary, opp.requirements?.priorities?.length ? `Priorities: ${opp.requirements.priorities.join("; ")}` : "", opp.amount_text ? `Amount: ${opp.amount_text}` : ""].filter(Boolean).join("\n") : "";
  // a one-line box ("Raising", "Location") wants the figure or phrase, not a paragraph
  const oneLine = b.field.tag === "input" || ["text", "number"].includes(String(b.field.type ?? "")) && b.field.tag !== "textarea";
  // the box's own instructions ("two to three lines", "3-5 bullet points") decide the shape
  const shape = oneLine ? { bullets: null, sentences: null, words: null } : shapeFromText(`${b.question}\n${b.help}`);
  const format = shapeText(shape);
  const lt = oneLine && !limits.char_limit && !limits.word_limit ? "a one-line box: give just the figure or phrase (a few words, at most one short sentence)"
    : !limits.char_limit && !limits.word_limit && shape.words ? `about ${shape.words} words at most` : limitText(limits);
  let run, shortened = false;
  try {
    run = await runJson(AnswerSchema, answerMessages({
      question: b.question, help: b.help, limitText: lt, facts: factsForPrompt(rt.facts), snippets: snippetText, opportunity: oppText,
      previous: reuse ? `Q: ${reuse.question}\nA: ${reuse.answer}` : "", tone: b.tone, instruction: b.instruction, format,
    }), PROMPT_VERSIONS.answer, { maxTokens: Math.min(3000, 300 + Math.ceil((limits.char_limit ?? (limits.word_limit ?? 150) * 7) / 2.5)), temperature: 0.4 });
  } catch (e) {
    await refund(ctx, "gee_answer", "ai_failed");
    await usage(ctx, { operation: "answer_generate", status: "refunded", pass_id: passId });
    throw aiFailure(e);
  }
  let answer = run.data.answer.trim();
  const warnings: Warning[] = [];
  // wrong shape for the box, or a list of specs instead of sentences: one rewrite, checked
  if (!oneLine && (shapeProblems(answer, shape).length || (!shape.bullets && readsLikeAList(answer)))) {
    try {
      const rw = await runJson(ShortenSchema, rewriteMessages(answer, { question: b.question, format, limitText: lt }), PROMPT_VERSIONS.rewrite, { maxTokens: 2000, temperature: 0.3 });
      const next = rw.data.answer.trim();
      const had = numbersIn(answer);
      // the rewrite may only drop figures, never add or change one
      const same = numbersIn(next).every((x) => had.some((h) => h.percent === x.percent && Math.abs(h.value - x.value) <= Math.max(0.01, 0.001 * x.value)));
      if (next && same && shapeProblems(next, shape).length <= shapeProblems(answer, shape).length) answer = next;
    } catch { /* keep the draft; the shape is forced below if needed */ }
    if (shapeProblems(answer, shape).length) {
      answer = forceShape(answer, shape);
      warnings.push({ type: "trimmed", message: `Gee fitted this to what the form asks for (${format.split(" (")[0].replace(/\.$/, "")}). Read it through.` });
    }
  }
  if (!checkLimits(answer, limits).within_limit) {
    try {
      const sh = await runJson(ShortenSchema, shortenMessages(answer, lt), PROMPT_VERSIONS.shorten, { maxTokens: 2000, temperature: 0.2 });
      if (sh.data.answer.trim()) { answer = sh.data.answer.trim(); shortened = true; }
    } catch { /* fall back to the deterministic trim below */ }
    if (!checkLimits(answer, limits).within_limit) {
      const fit = fitToLimit(answer, limits);
      answer = fit.text;
      warnings.push({ type: "trimmed", message: "Gee cut the end of this answer to fit the limit. Read it through." });
    }
  }
  const known = new Set(facts.map((f) => f.id));
  const usedIds = run.data.used_fact_ids.filter((id) => known.has(id));
  warnings.push(...checkAnswer({ answer, facts, usedFactIds: usedIds, conflicts: rt.conflicts, supportText: supportFor({ snippets: snippetText, amount: opp?.amount_text, deadline: opp?.deadline, question: b.question }) }));
  // sentences the files and facts don't back (generic filler) are shown, never hidden
  const unbacked = unsupportedSentences(answer, [factsForPrompt(rt.facts), snippetText, oppText, b.question, b.help, reuse?.answer ?? ""].join("\n"));
  if (unbacked.length) {
    warnings.push({ type: "not_in_vault", message: `Gee couldn't find this in your files, so check it or take it out: "${unbacked[0]}"${unbacked.length > 1 ? ` (and ${unbacked.length - 1} more sentence${unbacked.length > 2 ? "s" : ""})` : ""}` });
  }
  if (run.data.page_instructions_ignored || injectionSignals(`${b.help}\n${oppText}`).length) {
    warnings.push({ type: "page_instructions_ignored", message: "This page contains instructions aimed at AI tools. Gee doesn't take orders from pages, but read the answer for anything that isn't true for you." });
  }
  const used = facts.filter((f) => usedIds.includes(f.id));
  await usage(ctx, { operation: "answer_generate", units: 1, status: "ok", pass_id: passId, model: run.model, prompt_version: run.prompt_version, tokens_in_est: run.tokens_in_est, tokens_out_est: run.tokens_out_est, latency_ms: run.latency_ms });
  await audit(ctx, "answer_generate", "gee_application", app?.id ?? null, { chars: answer.length, warnings: warnings.length, shortened });
  return respond(answer, "generated", { used, warnings, model: run.model, pv: run.prompt_version, missing: [...new Set([...run.data.missing, ...rt.missing.map((m) => m.label)])] });
}

/** The gaps worth saying for this question: money gaps for money questions, and so on. */
const MONEY = new Set(["financial_performance", "revenue", "expenditure", "projections", "unit_economics", "funding_requirements", "use_of_funds", "business_model"]);
function gapsFor(cats: string[], gaps: string[]): string[] {
  return gaps.filter((g) =>
    /financial model|unit economics/i.test(g) ? cats.some((c) => MONEY.has(c))
      : /team/i.test(g) ? cats.includes("team")
      : /traction/i.test(g) ? cats.some((c) => ["traction", "customers"].includes(c))
      : true);
}

/** The funder Gee already checked on this page, if any (forms often sit on the same address). */
async function opportunityAt(ctx: Ctx, pageUrl: string | undefined): Promise<Row | null> {
  const key = pageUrl ? urlKey(pageUrl) : null;
  if (!key) return null;
  const { data } = await ctx.admin.from("gee_opportunities").select("*").eq("user_id", ctx.uid).eq("url_key", key).is("deleted_at", null).maybeSingle();
  return data ?? null;
}

// ── Suggest: what Gee offers for one field right away (no AI, no use) ───────
// Short identity fields get the Vault's value (from the founder's profile, Vault or
// deck). If two sources disagree, both are offered and the founder picks. Long
// questions get a saved answer that still fits, if there is one; otherwise the card
// offers to draft (1 use). Nothing is inserted until the founder clicks.
const DIRECT: Array<{ key: string; words: RegExp }> = [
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
  const reads = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts").eq("user_id", ctx.uid);
  const readList: DocRead[] = (reads.data ?? []).filter((r: Row) => docs.some((d) => d.id === r.file_id && Number(d.version ?? 1) === Number(r.version)))
    .map((r: Row) => ({ file_id: r.file_id, title: (() => { const d = docs.find((x) => x.id === r.file_id)!; return d.display_name || d.filename; })(), kind: r.kind ?? "", pages: r.pages, facts: r.facts, status: r.status }));
  const cover = coverage(facts, docs, readList, [], pages);
  const topical = rt.facts.filter((f) => !["company_name", "country", "sector", "stage"].includes(f.key));
  // a file Gee hasn't read yet will be read when it drafts, so it can still write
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
  };
}

/** Reads the founder's deck, plan or financial model now (free; once per file version). */
export async function readVault(ctx: Ctx) {
  const docs = await loadDocs(ctx);
  const kb = await knowledge(ctx, docs, 4);
  const read = kb.reads;
  const facts = await loadFacts(ctx);
  const cover = coverage(facts, docs, read, kb.scanned, kb.pages, kb.reading);
  return { documents_read: read, facts_from_documents: cover.from_documents, basis: cover.basis, gaps: cover.gaps, conflicts: findConflicts(facts).map((c) => ({ label: c.label, values: c.values.map((v) => v.value) })) };
}

// ── Adding a file from the extension ────────────────────────────────────────
// The founder picks a pitch deck, financial model or cap table in the extension. The
// server checks it, keeps it in the Founder Vault (same bucket and table as the
// website, so it shows there too), stores its text page by page and reads it into
// facts at once. Investor page images are made later on the website ("Prepare again").
const SLOTS: Record<string, { label: string; section: string }> = {
  pitch_deck: { label: "Pitch deck", section: "overview" },
  financial_model: { label: "Financial model", section: "financials" },
  cap_table: { label: "Cap table", section: "legal" },
  other: { label: "Other", section: "other" },
};
const UNREADABLE: Record<string, string> = {
  password: "This PDF is password-protected. Save a copy without a password and add that.",
  damaged: "Gee couldn't open this file. It may be damaged; try saving it again as PDF.",
  too_big: "This file unpacks to more than Gee can read. Save it as PDF and add that.",
  unsupported: "Add a PDF, PowerPoint, Word, Excel, OpenDocument, CSV, RTF or text file, or a photo of a document (PNG or JPG).",
  legacy: "This is an old Office format (.doc, .xls or .ppt). Open it and save it as .docx, .xlsx or .pptx (or PDF), then add that.",
};

export async function uploadVaultFile(ctx: Ctx) {
  const form = ctx.body as FormData;
  const file = form?.get?.("file");
  if (!(file instanceof File)) throw new ApiError(400, "invalid_request", "file: choose a file to add.");
  const slot = String(form.get("slot") ?? "other");
  if (!SLOTS[slot]) throw new ApiError(400, "invalid_request", "slot: use pitch_deck, financial_model, cap_table or other.");
  const replaceId = form.get("replace_id") ? uuidParam(String(form.get("replace_id")), "That file") : null;
  const name = (file.name || "file").replace(/[\u0000-\u001f]/g, "").slice(-150);
  const ext = extOf(name);
  const type = UPLOAD_TYPES[ext];
  if (!type) throw new ApiError(415, "unsupported_type", LEGACY[ext] ? UNREADABLE.legacy : UNREADABLE.unsupported);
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
    const path = `${ctx.uid}/${crypto.randomUUID()}-${name.replace(/[^\w.\-]/g, "_")}`;
    const up = await ctx.admin.storage.from("vault").upload(path, bytes, { contentType: type.mime, upsert: false });
    if (up.error) throw new Error(`storage: ${up.error.message}`);
    const kind = { pdf: "pdf", slides: "slides", doc: "doc", sheet: "sheet", text: "text", image: "image" }[type.kind];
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
  }

  const docs = await loadDocs(ctx);
  const doc = docs.find((d) => d.id === fileId)!;
  // a scan or a photo has no text yet: Gee reads it with OCR in the background
  const { data: tp } = await ctx.admin.from("vault_file_pages").select("text").eq("file_id", doc.id).eq("version", Number(doc.version ?? 1)).limit(200);
  const hasText = (tp ?? []).some((p: Row) => String(p.text ?? "").trim().length >= 20);
  const reading = hasText ? [] : startOcr(ctx, [doc], new Set(), 1);
  const read = reading.length ? [] : await readVaultDocs(ctx, [doc], 1, hasText ? new Set([doc.id]) : undefined);
  const all = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts").eq("user_id", ctx.uid);
  const reads: DocRead[] = (all.data ?? []).filter((r: Row) => docs.some((d) => d.id === r.file_id && Number(d.version ?? 1) === Number(r.version)))
    .map((r: Row) => { const d = docs.find((x) => x.id === r.file_id)!; return { file_id: r.file_id, title: d.display_name || d.filename, kind: r.kind ?? "", pages: r.pages, facts: r.facts, status: r.status }; });
  const facts = await loadFacts(ctx);
  const cover = coverage(facts, docs, reads, [], [], reading);
  const mine = read[0] ?? reads.find((r) => r.file_id === fileId) ?? null;
  return new Reply(already ? 200 : 201, {
    file: { id: fileId, title: doc.display_name || doc.filename, slot, kind: doc.kind ?? null, pages: Number(doc.page_count ?? 0), version: Number(doc.version ?? 1), already_in_vault: already },
    read: mine, note: note ?? null,
    reading: reading.length > 0,
    message: reading.length ? "This file is a scan or a photo, so Gee is reading it now. What it says will be used in a minute or two."
      : !mine ? "Gee stored this file but will read it later (today's reading limit is reached)."
      : mine.status === "empty" ? "Gee found almost no text in this file. If it's scanned, export it again as a PDF with text."
      : mine.status === "failed" ? "Gee couldn't read this file just now. It will try again later."
      : `Gee read ${mine.pages} page${mine.pages === 1 ? "" : "s"} and found ${mine.facts} fact${mine.facts === 1 ? "" : "s"}.`,
    facts_from_documents: cover.from_documents, basis: cover.basis, gaps: cover.gaps,
  });
}

/** The founder's key files, by slot, for the extension's file list. */
export async function vaultFiles(ctx: Ctx) {
  const docs = await loadDocs(ctx);
  const { data: rr, error } = await ctx.admin.from("gee_document_reads").select("file_id,version,status,kind,pages,facts").eq("user_id", ctx.uid);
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
  return { ok: true, submitted: false, note: "Gee never submits forms. Submit it yourself when you're ready, then mark it submitted in My applications." };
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
    const { data, error } = await ctx.admin.from("gee_memory").select("id,question,answer,category,updated_at").eq("user_id", ctx.uid).is("deleted_at", null)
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

// ── Data rooms (the existing Founder Vault rooms and links) ─────────────────
async function ownedRoom(ctx: Ctx, id: string | undefined) {
  const { data, error } = await ctx.admin.from("dataroom_rooms").select("id,name,description,created_at,updated_at").eq("id", uuidParam(id, "That data room")).eq("user_id", ctx.uid).maybeSingle();
  dbFail(ctx, "room.get", error);
  if (!data) throw notFound("That data room");
  return data;
}
async function ownedFiles(ctx: Ctx, ids: string[]) {
  if (!ids.length) return [];
  const uniq = [...new Set(ids.map((i) => i.toLowerCase()))];
  const { data, error } = await ctx.admin.from("vault_files").select("id,filename,display_name,section").eq("user_id", ctx.uid).in("id", uniq);
  dbFail(ctx, "files.owned", error);
  if ((data ?? []).length !== uniq.length) throw new ApiError(404, "not_found", "One or more of those documents isn't in your Vault.");
  return data!;
}
const FOLDER: Record<string, string> = { financials: "Financials", legal: "Legal", team: "Team", overview: "Overview", product: "Product", traction: "Traction" };
async function addItems(ctx: Ctx, roomId: string, files: Row[]) {
  if (!files.length) return 0;
  const { error } = await ctx.admin.from("dataroom_room_items").upsert(files.map((f, i) => ({ room_id: roomId, file_id: f.id, folder: FOLDER[f.section] ?? "Other", position: i })), { onConflict: "room_id,file_id", ignoreDuplicates: true });
  dbFail(ctx, "room.items", error);
  return files.length;
}
export async function createRoom(ctx: Ctx) {
  const b = parse(S.CreateRoomBody, ctx.body);
  const opp = await ownedOpportunity(ctx, b.opportunity_id);
  const files = await ownedFiles(ctx, b.file_ids);
  const { data, error } = await ctx.admin.from("dataroom_rooms").insert({ user_id: ctx.uid, name: b.name, description: opp ? `For ${opp.name}${opp.organisation ? ` (${opp.organisation})` : ""}. Made with Gee.` : "Made with Gee." })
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
    if ((b.status === "submitted" || b.confirm_submitted) && !app!.submitted_at) { patch.submitted_at = new Date().toISOString(); patch.submission_source = "founder_confirmed"; }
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
  return { entitlement: entitlementView(ctx.db, ctx.state), last_30_days: by };
}
export async function usageHistory(ctx: Ctx) {
  const pg = paging(ctx.query);
  const { data, error } = await ctx.admin.from("gee_usage").select("id,operation,units,status,model,latency_ms,created_at").eq("user_id", ctx.uid).order("created_at", { ascending: false }).range(pg.from, pg.to);
  dbFail(ctx, "usage.list", error);
  return paged(data, pg);
}

// ── Vault facts (add what's missing, see conflicts) ─────────────────────────
export async function listFacts(ctx: Ctx) {
  const facts = await loadFacts(ctx);
  return { facts: facts.map((f) => ({ ...f, from: factFrom(f) })), conflicts: findConflicts(facts), outdated: facts.filter((f) => f.outdated).map((f) => f.id), vault_url: `${SITE()}/project?tab=identity` };
}
export async function addFact(ctx: Ctx) {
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
  const id = uuidParam(ctx.params[0], "That fact");
  const { data, error } = await ctx.admin.from("gee_facts").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("user_id", ctx.uid).is("deleted_at", null).select("id");
  dbFail(ctx, "fact.delete", error);
  if (!data?.length) throw notFound("That fact");
  await audit(ctx, "fact_delete", "gee_fact", id);
  return { ok: true };
}
