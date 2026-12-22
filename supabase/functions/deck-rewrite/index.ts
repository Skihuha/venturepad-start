// ── deck-rewrite: Deck Doctor rewrites the founder's own deck ────────────────
// Signed-in founders only. Works from a finished Deck Doctor review:
//   start  {review_id, options:{slides?, notes, reorder, add_missing}, model? (Google Slides)}
//          One "deck" from the package (given back if it fails). Reads the founder's
//          .pptx (or the PDF's text blocks, or a Google Slides model sent by the app),
//          plans the thread and the numbers (one AI call), rewrites slide by slide (two at
//          a time) with the review's findings, and keeps only paragraphs that pass every
//          check in deck-rewrite-core (fit, numbers, names, markers). Failures get one retry.
//   check  {id}  The visual check (render service, when configured): the founder's deck and
//          the fully-accepted rewrite are drawn by LibreOffice; any change outside the text
//          boxes means a change spilled out of its box, and that change is withdrawn.
//          Also stores before/after pictures of each slide.
//   decide {id, decisions:[{id, status, text?}]}  The founder's accept / reject / edit.
//   apply  {id, decisions?, reorder?, new_slides?: job[]}  Free. Writes the accepted words
//          into the founder's own file (.pptx out), or returns the edits for Google Slides.
//          Refused while any accepted line still says "[your number]".
//   remove {id}  Deletes the rewrite and its files.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { contextForPrompt, loadFounderContext } from "../_shared/founder-context.ts";
import { aiChain, chainFromEnv } from "../_shared/ai.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { withErrorCode } from "../_shared/respond.ts";
import { logError } from "../_shared/error-log.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
import type { DeckLevel, SlideCard, Stage } from "../_shared/deck-core.ts";
import { type DeckModel, type Para, PptxError, readDeck, writeDeck } from "../_shared/pptx-model.ts";
import { unzipPptx, zipPptx } from "../_shared/pptx-zip.ts";
import {
  allowedText, type Change, changesFromAnswer, type CheckCtx, decide, type Decision, designNotes, findingsFor, jobOf, notesChange,
  parseSlideAnswers, pdfSlide, type PdfBlock, planNewSlides, planPrompt, type PlanOut, REWRITE_SYSTEM, rewritableBoxes,
  type Rejection, slidePrompt, type Source, suggestOrder,
} from "../_shared/deck-rewrite-core.ts";

setAiAgent("deck-rewrite");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string, public code?: string, public extra?: Record<string, unknown>) { super(message); } }

const PER_HOUR = 6;
const PER_DAY = 15;
const BATCH = 2;          // slides per AI call
const PARALLEL = 2;
const MAX_SLIDES = 40;
// Writing within limits needs a model that follows instructions closely: Claude first
// when its key is set, then the Deck Doctor models.
const CHAIN = () => chainFromEnv("DECK_REWRITE_CHAIN",
  ["anthropic:claude-sonnet-5-5", "groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "anthropic:claude-haiku-5-5"]);

async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to rewrite your deck", code: "auth_required" }, 401);
  const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  try {
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "start": return json(await start(admin, user.id, body));
      case "check": return json(await check(admin, user.id, String(body.id ?? "")));
      case "decide": return json(await saveDecisions(admin, user.id, String(body.id ?? ""), body.decisions));
      case "apply": return json(await apply(admin, user.id, body));
      case "remove": return json(await remove(admin, user.id, String(body.id ?? "")));
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code, ...(e.extra ?? {}) }, e.status);
    if (e instanceof PptxError) return json({ error: e.message, code: "bad_file" }, 422);
    console.error("deck-rewrite", e);
    await logError("deck-rewrite", e instanceof Error ? e.message : String(e), null, user.id);
    return json({ error: "Something went wrong. Nothing was charged." }, 500);
  }
});

// ── Loading the deck ─────────────────────────────────────────────────────────
interface Loaded { kind: "pptx" | "pdf" | "gslides"; model: DeckModel; raw?: Record<string, Uint8Array>; files?: Record<string, string> }

async function download(admin: SupabaseClient, path: string): Promise<Uint8Array> {
  const { data, error } = await admin.storage.from("vault").download(path);
  if (error || !data) throw new HttpError(404, "We couldn't find your deck file. Upload it again.", "not_found");
  return new Uint8Array(await data.arrayBuffer());
}

async function loadDeck(admin: SupabaseClient, uid: string, review: any, sentModel: unknown): Promise<Loaded> {
  if (review.source_kind === "pptx") {
    const path = String(review.source_path ?? "");
    if (!path.startsWith(`${uid}/`)) throw new HttpError(409, "This review has no PowerPoint file. Upload the .pptx to get a rewritten file.", "no_source");
    const { raw, files } = unzipPptx(await download(admin, path));
    return { kind: "pptx", model: readDeck(files), raw, files };
  }
  if (review.source_kind === "gslides") return { kind: "gslides", model: cleanSentModel(sentModel) };
  // PDF: the text blocks pdf.js found when the founder uploaded it
  const slides = (Array.isArray(review.slides) ? review.slides : []).map((s: any, i: number) => {
    const blocks: PdfBlock[] = (Array.isArray(s?.blocks) ? s.blocks : []).slice(0, 30).map((b: any) => ({
      x: Number(b.x) || 0, y: Number(b.y) || 0, w: Number(b.w) || 0, h: Number(b.h) || 0, size: Number(b.size) || 12, bold: !!b.bold,
      lines: (Array.isArray(b.lines) ? b.lines : []).map((l: unknown) => String(l ?? "").slice(0, 300)).slice(0, 20),
    })).filter((b: PdfBlock) => b.w > 0 && b.lines.length);
    return pdfSlide(i + 1, blocks, Number(s?.pw) || 960, Number(s?.ph) || 540);
  });
  if (!slides.some((s: any) => s.boxes.length)) throw new HttpError(409, "Upload this deck again so Deck Doctor can measure its text boxes, then rewrite.", "no_blocks");
  return { kind: "pdf", model: { slideW: 960 * 12700, slideH: 540 * 12700, slides, fonts: { major: null, minor: null }, hasNotesMaster: false, notesMasterPath: null, unknownFonts: [] } };
}

/** A Google Slides model built in the browser (from the Slides API): checked for shape and size. */
function cleanSentModel(m: any): DeckModel {
  if (!m || !Array.isArray(m.slides)) throw new HttpError(400, "Open the Google Slides deck again.", "bad_model");
  const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const slides = m.slides.slice(0, MAX_SLIDES).map((s: any, i: number) => {
    const boxes = (Array.isArray(s.boxes) ? s.boxes : []).slice(0, 40).map((b: any) => ({
      id: `s${i + 1}:${String(b.id ?? "").replace(/^s\d+:/, "").slice(0, 80)}`, slide: i + 1, name: String(b.name ?? "").slice(0, 80),
      role: ["title", "subtitle", "headline", "body", "text", "cell"].includes(b.role) ? b.role : "text",
      x: num(b.x), y: num(b.y), w: num(b.w), h: num(b.h), wrap: b.wrap !== false, autofit: "none",
      paras: (Array.isArray(b.paras) ? b.paras : []).slice(0, 30).map((p: any, k: number) => ({
        i: k, text: String(p.text ?? "").slice(0, 2000), plain: String(p.plain ?? p.text ?? "").slice(0, 2000), styles: Math.min(9, Math.max(1, num(p.styles, 1))),
        bolds: Array.isArray(p.bolds) ? p.bolds.slice(0, 9).map(Boolean) : [false], level: num(p.level), sizePt: Math.min(200, Math.max(4, num(p.sizePt, 14))),
        font: typeof p.font === "string" ? p.font.slice(0, 60) : null, bold: !!p.bold, width: Math.max(0, num(p.width)),
        ...(p.locked ? { locked: "field" } : {}),
      })),
      ...(b.locked ? { locked: "empty" } : {}),
    }));
    return { n: i + 1, path: "", hidden: false, notesPath: null, notes: "", boxes, pictures: 0, pictureArea: 0, charts: 0, tables: 0, diagrams: 0,
      textInImage: false, cloneable: false, text: boxes.flatMap((b: any) => b.paras.map((p: any) => p.plain)).join(" \n ") };
  });
  return { slideW: num(m.slideW, 9144000), slideH: num(m.slideH, 5143500), slides, fonts: { major: null, minor: null }, hasNotesMaster: false, notesMasterPath: null, unknownFonts: [] };
}

// ── start ────────────────────────────────────────────────────────────────────
async function start(admin: SupabaseClient, uid: string, b: any) {
  if (!(await allow(admin, { key: `hour:deck_rewrite:${uid}`, limit: PER_HOUR, windowS: 3600 }, daily("deck_rewrite", uid, PER_DAY)))) {
    throw new HttpError(429, "That's a lot of rewrites for now. Try again later.", "rate_limited");
  }
  const { data: review } = await admin.from("deck_reviews").select("id, title, stage, status, result, slides, source_kind, source_path")
    .eq("id", String(b.review_id ?? "")).eq("user_id", uid).maybeSingle();
  if (!review || review.status !== "done") throw new HttpError(404, "Run Deck Doctor on this deck first.", "no_review");
  const loaded = await loadDeck(admin, uid, review, b.model);
  const o = b.options ?? {};
  const options = {
    slides: Array.isArray(o.slides) ? o.slides.map(Number).filter((n: number) => Number.isInteger(n) && n > 0).slice(0, MAX_SLIDES) : null,
    notes: o.notes !== false && loaded.kind === "pptx",
    reorder: !!o.reorder && loaded.kind === "pptx",
    add_missing: !!o.add_missing && loaded.kind === "pptx",
  };

  const { error: spendErr } = await admin.rpc("sim_spend_credits", { _user: uid, _feature: "deck_rewrite", _cost: 1 });
  if (spendErr) {
    if (/insufficient_credits/.test(spendErr.message)) throw new HttpError(402, "A rewrite uses one deck from a package. Get one on the Packages page.", "insufficient_credits");
    throw new HttpError(500, "Couldn't start. Nothing was charged.");
  }
  const refund = (reason: string) => admin.rpc("sim_refund_credits", { _user: uid, _feature: "deck_rewrite", _cost: 1, _reason: reason });
  const { data: row, error: insErr } = await admin.from("deck_rewrites").insert({
    user_id: uid, review_id: review.id, title: review.title, source_kind: loaded.kind, source_path: loaded.kind === "pptx" ? review.source_path : null,
    status: "working", options, charged: 1,
  }).select("id").single();
  if (insErr || !row) { await refund("could not start"); throw new HttpError(500, "Couldn't start. Nothing was charged."); }

  try {
    const result = await rewrite(admin, uid, review, loaded, options);
    if (!result.changes.length && !result.extras.new_slides.length && !result.extras.order) {
      await refund("nothing to change");
      await admin.from("deck_rewrites").update({ status: "ready", ...result, charged: 0, updated_at: new Date().toISOString() }).eq("id", row.id);
      return { id: row.id, status: "ready", charged: 0, ...result };
    }
    await admin.from("deck_rewrites").update({ status: "ready", ...result, updated_at: new Date().toISOString() }).eq("id", row.id);
    return { id: row.id, status: "ready", charged: 1, ...result };
  } catch (e) {
    await refund("rewrite failed");
    await admin.from("deck_rewrites").update({ status: "failed", charged: 0, error: e instanceof Error ? e.message.slice(0, 300) : "failed", updated_at: new Date().toISOString() }).eq("id", row.id);
    if (e instanceof HttpError) throw e;
    throw new HttpError(503, "The writer is busy right now. You weren't charged. Try again in a minute.", "unavailable");
  }
}

async function rewrite(admin: SupabaseClient, uid: string, review: any, loaded: Loaded, options: { slides: number[] | null; notes: boolean; reorder: boolean; add_missing: boolean }) {
  const model = loaded.model;
  const cards: SlideCard[] = Array.isArray(review.result?.cards) ? review.result.cards : [];
  const deck: DeckLevel = review.result?.deck ?? { verdict: "", top_changes: [], consistency: [], drafts: [] };
  const stage: Stage = review.stage ?? "seed";
  const fc = await loadFounderContext(admin, uid).catch(() => null);
  const facts: Source[] = (fc?.facts ?? []).filter((f) => !f.outdated).slice(0, 40).map((f) => ({ label: f.label, value: f.value.slice(0, 200), note: f.note }));
  const company = [fc?.profile?.company, fc?.profile?.sector, fc?.profile?.country, fc?.profile?.stage].filter(Boolean).join(", ");
  const ctx: CheckCtx = { allowed: allowedText(model, [], facts, company), facts };
  const cardOf = (n: number) => cards.find((c) => c.n === n);

  // 1. The plan: thread, numbers to use everywhere, a claim per slide
  let plan: PlanOut | null = null;
  try {
    const outline = model.slides.map((s) => `${s.n}. ${jobOf(cardOf(s.n))}${s.hidden ? " (hidden)" : ""}: ${s.text.replace(/\s+/g, " ").slice(0, 260)}`).join("\n");
    const { text } = await aiChain(CHAIN(), [
      { role: "system", content: REWRITE_SYSTEM },
      { role: "user", content: planPrompt({
        stage, context: fc ? contextForPrompt(fc, { maxChars: 2500, include: ["facts", "dna", "sim"] }) : "", verdict: deck.verdict,
        topChanges: deck.top_changes.map((t) => `${t.slide ? `slide ${t.slide}: ` : ""}${t.change} (${t.why})`),
        consistency: deck.consistency.map((c) => `${c.what} (slides ${c.slides.join(", ")}) → ${c.fix}`), outline,
      }) },
    ], { maxTokens: 1800, temperature: 0.3, json: true, timeoutMs: 60_000, maxWaitS: 10, user: uid });
    plan = cleanPlan(parseJson(text), ctx.allowed, model.slides.length);
  } catch (e) {
    console.error("deck-rewrite plan", e instanceof Error ? e.message : e);
  }

  // 2. Slide by slide
  const chosen = model.slides.filter((s) => !s.hidden && (!options.slides || options.slides.includes(s.n)) && rewritableBoxes(s).length).slice(0, MAX_SLIDES);
  const batches: typeof chosen[] = [];
  for (let i = 0; i < chosen.length; i += BATCH) batches.push(chosen.slice(i, i + BATCH));
  let failedCalls = 0;
  const skipped: Array<{ slide: number; box: string; para: number; reason: string }> = [];
  const perBatch = await pool(batches, PARALLEL, async (batch) => {
    const items = batch.map((slide) => ({ slide, boxes: rewritableBoxes(slide), findings: findingsFor(slide, cardOf(slide.n)), job: jobOf(cardOf(slide.n)) }));
    const ask = async (retry?: Rejection[], only?: typeof items) => {
      const { text } = await aiChain(CHAIN(), [
        { role: "system", content: REWRITE_SYSTEM },
        { role: "user", content: slidePrompt({ plan, slides: only ?? items, notes: options.notes && !retry, retry }) },
      ], { maxTokens: 1400 * batch.length, temperature: 0.35, json: true, timeoutMs: 75_000, maxWaitS: 10, user: uid });
      return parseSlideAnswers(parseJson(text));
    };
    let answers;
    try { answers = await ask(); } catch (e) { failedCalls++; console.error("deck-rewrite batch", e instanceof Error ? e.message : e); return []; }
    const out: Change[] = [];
    for (const it of items) {
      const ans = answers.find((a) => a.n === it.slide.n);
      if (!ans) continue;
      let { changes, rejected } = changesFromAnswer(it.slide, ans, it.findings, ctx);
      // one retry for the paragraphs that broke a limit
      const fixable = rejected.filter((r) => r.para >= 0 && r.reason !== "locked");
      if (fixable.length) {
        try {
          const again = (await ask(fixable, [it])).find((a) => a.n === it.slide.n);
          if (again) {
            // keep only the retried paragraphs from the second answer
            const want = new Set(fixable.map((r) => `${r.box}/${r.para}`));
            const second = changesFromAnswer(it.slide, again, it.findings, ctx);
            changes = [...changes, ...second.changes.filter((c) => want.has(c.id) && !changes.some((x) => x.id === c.id))];
            rejected = second.rejected.filter((r) => want.has(`${r.box}/${r.para}`));
          }
        } catch { /* keep the first answer's good paragraphs */ }
      }
      for (const r of rejected) skipped.push({ slide: it.slide.n, box: r.box, para: r.para, reason: r.reason });
      out.push(...changes);
      if (options.notes && ans.notes.length) { const n = notesChange(it.slide, ans.notes, ctx); if (n) out.push(n); }
    }
    return out;
  });
  if (batches.length && failedCalls > batches.length / 2) throw new HttpError(503, "The writer is busy right now. You weren't charged. Try again in a minute.", "unavailable");
  const changes = perBatch.flat();

  // 3. Opt-in extras
  const order = options.reorder && cards.length ? suggestOrder(cards) : null;
  const newSlides = options.add_missing && loaded.kind === "pptx" ? planNewSlides(model, cards, deck.drafts ?? [], ctx) : [];
  // each changed paragraph's box, so the app can check a founder's own edit as they type
  const geometry: Record<string, unknown> = {};
  for (const c of changes) {
    if (c.kind === "notes") continue;
    const box = model.slides.find((x) => x.n === c.slide)?.boxes.find((x) => x.id === c.box);
    const p = box?.paras[c.para] as (Para & { max_lines?: number }) | undefined;
    if (box && p) geometry[c.id] = { width: p.width, font: p.font, sizePt: p.sizePt, bold: p.bold, bolds: p.bolds, styles: p.styles, wrap: box.wrap, role: box.role, text: p.text, plain: p.plain, max_lines: p.max_lines ?? null };
  }
  return {
    plan,
    changes,
    extras: {
      order, new_slides: newSlides, design_notes: designNotes(model), skipped: skipped.slice(0, 200), geometry,
      unknown_fonts: model.unknownFonts, text_in_image: model.slides.filter((s) => s.textInImage).map((s) => s.n),
      slides: model.slides.map((s) => ({ n: s.n, hidden: s.hidden, job: jobOf(cardOf(s.n)) })),
    },
  };
}

function cleanPlan(raw: unknown, allowed: string, count: number): PlanOut | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (v: unknown, m: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, m) : "");
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Array<Record<string, unknown>>;
  const digits = (t: string) => t.replace(/[^\d]/g, "");
  const allowedDigits = allowed.replace(/[^\d]+/g, " ");
  const plan: PlanOut = {
    story: s(r.story, 300),
    // a number the deck and Vault don't hold is not a plan number
    numbers: arr(r.numbers).slice(0, 12).map((x) => ({ metric: s(x.metric, 80), value: s(x.value, 80), source: s(x.source, 80) }))
      .filter((x) => x.metric && x.value && (!digits(x.value) || allowedDigits.includes(digits(x.value).slice(0, 6)))),
    slides: arr(r.slides).map((x) => ({ n: Number(x.n), claim: s(x.claim, 200), focus: s(x.focus, 240) })).filter((x) => Number.isInteger(x.n) && x.n >= 1 && x.n <= count),
  };
  return plan.story || plan.slides.length ? plan : null;
}

async function own(admin: SupabaseClient, uid: string, id: string) {
  const { data } = await admin.from("deck_rewrites").select("*").eq("id", id).eq("user_id", uid).maybeSingle();
  if (!data) throw new HttpError(404, "We couldn't find that rewrite.", "not_found");
  return data;
}

// ── check: the visual check on the render service ───────────────────────────
async function check(admin: SupabaseClient, uid: string, id: string) {
  const rw = await own(admin, uid, id);
  if (rw.source_kind !== "pptx" || rw.status !== "ready") return { id, render: rw.render ?? null };
  if (rw.render?.done) return { id, render: rw.render };
  const svc = { url: (Deno.env.get("RENDER_SERVICE_URL") ?? "").replace(/\/+$/, ""), secret: Deno.env.get("RENDER_SERVICE_SECRET") ?? "" };
  if (!svc.url || !svc.secret) {
    const render = { done: true, available: false };
    await admin.from("deck_rewrites").update({ render }).eq("id", id);
    return { id, render };
  }
  const { raw, files } = unzipPptx(await download(admin, rw.source_path));
  const model = readDeck(files);
  const changes: Change[] = rw.changes ?? [];
  // the rewrite with every proposed change accepted ([your number] included: it's only drawn)
  const edits = changes.filter((c) => c.kind !== "notes").map((c) => ({ box: c.box, para: c.para, text: c.after }));
  const out = writeDeck(files, model, { edits });
  const folder = `${uid}/deck-rewrites/${id}`;
  const checkPath = `${folder}/check.pptx`;
  await admin.storage.from("vault").upload(checkPath, zipPptx(raw, out.files), { upsert: true, contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  const [{ data: before }, { data: after }] = await Promise.all([
    admin.storage.from("vault").createSignedUrl(rw.source_path, 900), admin.storage.from("vault").createSignedUrl(checkPath, 900)]);
  const changedBoxes = new Set(changes.map((c) => c.box));
  // LibreOffice leaves hidden slides out of the PDF: page = position among the shown slides
  const pageOf = new Map(model.slides.filter((s) => !s.hidden).map((s, i) => [s.n, i + 1]));
  const slides = model.slides.filter((s) => pageOf.has(s.n)).map((s) => ({
    n: s.n, page: pageOf.get(s.n)!,
    boxes: s.boxes.map((b) => ({ id: b.id, x: b.x / model.slideW, y: b.y / model.slideH, w: b.w / model.slideW, h: b.h / model.slideH, changed: changedBoxes.has(b.id) })),
  })).filter((s) => s.boxes.some((b) => b.changed));
  const uploads: Record<string, { before: string; after: string }> = {};
  await Promise.all(slides.map(async (s) => {
    const [a, b] = await Promise.all([
      admin.storage.from("vault").createSignedUploadUrl(`${folder}/before-${s.n}.webp`, { upsert: true }),
      admin.storage.from("vault").createSignedUploadUrl(`${folder}/after-${s.n}.webp`, { upsert: true })]);
    if (a.data?.signedUrl && b.data?.signedUrl) uploads[String(s.n)] = { before: a.data.signedUrl, after: b.data.signedUrl };
  }));
  let result: any;
  try {
    const res = await fetch(`${svc.url}/deck-compare`, {
      method: "POST", headers: { "content-type": "application/json", "x-render-secret": svc.secret },
      body: JSON.stringify({ before_url: before?.signedUrl, after_url: after?.signedUrl, slides, uploads }),
      signal: AbortSignal.timeout(140_000),
    });
    if (!res.ok) throw new Error(`render ${res.status}`);
    result = await res.json();
  } catch (e) {
    await logError("deck-rewrite", `render check failed: ${e instanceof Error ? e.message : e}`, { id }, uid);
    return { id, render: { done: false, available: true, error: "busy" } };
  } finally {
    await admin.storage.from("vault").remove([checkPath]);
  }
  // withdraw changes whose text spilled out of their box
  const spilled = new Set<string>((result.slides ?? []).flatMap((s: any) => Array.isArray(s.overflow) ? s.overflow.map(String) : []));
  const kept = changes.filter((c) => !spilled.has(c.box) || c.kind === "notes");
  const withdrawn = changes.filter((c) => spilled.has(c.box) && c.kind !== "notes").map((c) => ({ slide: c.slide, box: c.box, para: c.para, reason: "overflow_rendered" }));
  const render = {
    done: true, available: true,
    slides: (result.slides ?? []).map((s: any) => ({
      n: Number(s.n), outside: Number(s.outside) || 0, overflow: Array.isArray(s.overflow) ? s.overflow.map(String) : [],
      before: uploads[String(s.n)] ? `${folder}/before-${s.n}.webp` : null, after: uploads[String(s.n)] ? `${folder}/after-${s.n}.webp` : null,
    })),
    withdrawn: withdrawn.length,
  };
  await admin.from("deck_rewrites").update({
    render, changes: kept, extras: { ...(rw.extras ?? {}), skipped: [...(rw.extras?.skipped ?? []), ...withdrawn] }, updated_at: new Date().toISOString(),
  }).eq("id", id);
  return { id, render, changes: kept };
}

// ── decide / apply / remove ─────────────────────────────────────────────────
function cleanDecisions(raw: unknown, changes: Change[]): Decision[] {
  const ids = new Set(changes.map((c) => c.id));
  return (Array.isArray(raw) ? raw : []).slice(0, 500).map((d: any) => ({
    id: String(d?.id ?? ""), status: ["accepted", "rejected", "edited"].includes(d?.status) ? d.status : "accepted",
    ...(d?.status === "edited" && typeof d?.text === "string" ? { text: d.text.replace(/\r/g, "").slice(0, 2000) } : {}),
  })).filter((d) => ids.has(d.id));
}

async function saveDecisions(admin: SupabaseClient, uid: string, id: string, raw: unknown) {
  const rw = await own(admin, uid, id);
  const ds = cleanDecisions(raw, rw.changes ?? []);
  const decisions = { ...(rw.decisions ?? {}), ...Object.fromEntries(ds.map((d) => [d.id, d])) };
  await admin.from("deck_rewrites").update({ decisions, updated_at: new Date().toISOString() }).eq("id", id);
  return { id, decisions };
}

async function apply(admin: SupabaseClient, uid: string, b: any) {
  const id = String(b.id ?? "");
  let rw = await own(admin, uid, id);
  if (rw.status !== "ready") throw new HttpError(409, "This rewrite isn't ready.", "not_ready");
  if (b.decisions) { await saveDecisions(admin, uid, id, b.decisions); rw = await own(admin, uid, id); }
  const changes: Change[] = rw.changes ?? [];
  const decisions = Object.values(rw.decisions ?? {}) as Decision[];
  if (rw.source_kind !== "pptx") {
    // PDF sheet and Google Slides: the app writes them; give it the checked edits
    const model = rw.source_kind === "gslides" ? cleanSentModel(b.model) : null;
    const d = decide(changes, decisions, model ?? emptyModel());
    if (d.unresolved.length) throw new HttpError(409, "Fill in or reject the lines that still say [your number].", "unresolved", { unresolved: d.unresolved });
    return { id, kind: rw.source_kind, edits: d.edits, overflow: d.overflow };
  }
  const { raw, files } = unzipPptx(await download(admin, rw.source_path));
  const model = readDeck(files);
  const d = decide(changes, decisions, model);
  if (d.unresolved.length) throw new HttpError(409, "Fill in or reject the lines that still say [your number].", "unresolved", { unresolved: d.unresolved });
  const wantJobs = new Set<string>(Array.isArray(b.new_slides) ? b.new_slides.map(String) : []);
  const newSlides = ((rw.extras?.new_slides ?? []) as any[]).filter((s) => wantJobs.has(s.job))
    .filter((s) => !(s.preview ?? []).some((t: string) => t.includes("[your number]")))
    .map((s) => ({ from: s.from, after: s.after, texts: s.texts }));
  const order = b.reorder && Array.isArray(rw.extras?.order) ? rw.extras.order : undefined;
  const out = writeDeck(files, model, { edits: d.edits, notes: d.notes, notesHeading: "Deck Doctor talk track:", order, newSlides });
  const bytes = zipPptx(raw, out.files);
  const safe = String(rw.title || "deck").replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 80) || "deck";
  const path = `${uid}/deck-rewrites/${id}/${safe} - rewritten.pptx`;
  const { error } = await admin.storage.from("vault").upload(path, bytes, { upsert: true, contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  if (error) throw new HttpError(500, "Couldn't save the rewritten deck. Try again.");
  await admin.from("deck_rewrites").update({ output_path: path, updated_at: new Date().toISOString() }).eq("id", id);
  const { data: signed } = await admin.storage.from("vault").createSignedUrl(path, 3600, { download: `${safe} - rewritten.pptx` });
  return { id, kind: "pptx", output_path: path, url: signed?.signedUrl ?? null, applied: out.applied, added: out.added, skipped: out.skipped, overflow: d.overflow };
}

function emptyModel(): DeckModel {
  return { slideW: 0, slideH: 0, slides: [], fonts: { major: null, minor: null }, hasNotesMaster: false, notesMasterPath: null, unknownFonts: [] };
}

async function remove(admin: SupabaseClient, uid: string, id: string) {
  await own(admin, uid, id);
  const folder = `${uid}/deck-rewrites/${id}`;
  const { data: list } = await admin.storage.from("vault").list(folder, { limit: 200 });
  if (list?.length) await admin.storage.from("vault").remove(list.map((f) => `${folder}/${f.name}`));
  await admin.from("deck_rewrites").delete().eq("id", id).eq("user_id", uid);
  return { ok: true };
}

