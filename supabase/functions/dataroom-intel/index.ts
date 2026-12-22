// ── dataroom-intel: the founder's AI tools for their vault ───────────────────
// Signed-in founders only (checks the session itself). JSON in/out, POST. Actions:
//   decks          {}                    → Deck Master decks this founder can import
//   import_deck    {deck_id}             → copy an analysed deck into the vault (browser renders pages after)
//   personas       {}                    → investors to "shadow read" with: CRM investors + archetypes
//   preflight      {file_id}             → "would you send this?": score, weakest pages, fixes
//   audit          {room_id | file_ids}  → claims across documents + contradictions (deck vs model vs accounts)
//   shadow         {file_id | room_id, investor_listing_id? | archetype?}
//                                        → predicted page-by-page read by that investor
//   practice       {share_id}            → objections to rehearse, from how this investor actually read
//   changes        {file_id}             → what changed between the last two versions
//   push_changes   {file_id, note?}      → email that summary to everyone who opened the old version
//   publish_update {update_id, email?}   → publish an investor update to a room (+ email its viewers)
//   identity       {file_id}             → fill the empty Startup Identity fields from a document
//   status         {}                    → what's switched on: verified email sender, render service, AI budget left
//   import_url     {url}                 → copy a Google Slides/Docs/Sheets or Drive PDF (shared by link) into the vault
//   server_render  {file_id}             → pages + text prepared by the render service (PowerPoint/Word, phones),
//                                          in chunks that hand off to a fresh invocation
//   resume_render  {file_id}             → pick up a server render whose worker went quiet
//   ocr            {file_id}             → read the text of scanned pages (render service, Tesseract)
//   verify_revenue {secret_key, months?} → monthly Paystack totals saved as a "verified revenue" snapshot;
//                                          the key is used once and never stored
// Scheduled (Bearer CRON_SECRET): resume_renders (every 5 min), purge_old_renders (nightly),
// resume_render {file_id, handoff: true} (a render handing its remaining pages to a new run).
// Every AI result is saved in dataroom_insights so the founder can revisit it.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { aiChain, chainFromEnv, AiError } from "../_shared/ai.ts";
import { baseHtml, button, dataroomLink, escapeHtml, siteUrl } from "../_shared/email.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { ARCHETYPES, extractJson, keepRefs, sentenceDiff, EMAIL_RE, googleExport } from "../_shared/dataroom-core.ts";
import { safeFetch } from "../_shared/safe-fetch.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { serveWithCors } from "../_shared/cors.ts";
import { fence, UNTRUSTED_GUARD } from "../_shared/untrusted.ts";
import { ownVaultPath } from "../_shared/vault-path.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("dataroom-intel");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }

// AI budget per founder per hour, in units: heavy reads cost more than light ones, so one
// serious pre-raise session (pre-flight, audit, a few shadow reads, practice) fits.
const AI_UNITS_PER_HOUR = 40;
const AI_COST: Record<string, number> = { preflight: 2, audit: 4, shadow: 4, practice: 1, changes: 1, identity: 1 };
// Claude is the fallback when Groq is busy or down (skipped unless ANTHROPIC_API_KEY is set).
const CHAIN = () => chainFromEnv("DATAROOM_INTEL_CHAIN",
  ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "anthropic:claude-haiku-5-5", "groq:openai/gpt-oss-20b"]);
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
type Body = Record<string, unknown>;
type Doc = { id: string; filename: string; display_name: string | null; kind: string; version: number; page_count: number;
  source: string; source_ref: string | null; user_id: string; updated_at: string };
const DOC_COLS = "id,filename,display_name,kind,version,page_count,source,source_ref,user_id,updated_at";
const title = (d: Doc) => d.display_name || d.filename;

// ── Shared ───────────────────────────────────────────────────────────────────
async function founder(admin: SupabaseClient, uid: string) {
  const { data } = await admin.from("founder_profiles").select("id,startup_name,stage,sector,country").eq("user_id", uid).limit(1).maybeSingle();
  return data as { id: string; startup_name: string | null; stage: string | null; sector: string | null; country: string | null } | null;
}
async function ownedDocs(admin: SupabaseClient, uid: string, ids: string[]): Promise<Doc[]> {
  if (!ids.length) return [];
  const { data, error } = await admin.from("vault_files").select(DOC_COLS).in("id", ids).eq("user_id", uid);
  if (error) throw error;
  return (data ?? []) as unknown as Doc[];
}
async function roomDocs(admin: SupabaseClient, uid: string, roomId: string): Promise<Doc[]> {
  const { data: room } = await admin.from("dataroom_rooms").select("id").eq("id", roomId).eq("user_id", uid).maybeSingle();
  if (!room) throw new HttpError(404, "Data room not found.");
  const { data: items } = await admin.from("dataroom_room_items").select("file_id,position").eq("room_id", roomId).order("position");
  return ownedDocs(admin, uid, (items ?? []).map((i) => i.file_id as string));
}
async function docsFor(admin: SupabaseClient, uid: string, b: Body): Promise<{ docs: Doc[]; subjectType: string; subjectId: string }> {
  if (isUuid(b.room_id)) return { docs: await roomDocs(admin, uid, b.room_id), subjectType: "room", subjectId: b.room_id };
  if (isUuid(b.file_id)) {
    const docs = await ownedDocs(admin, uid, [b.file_id]);
    if (!docs.length) throw new HttpError(404, "Document not found.");
    return { docs, subjectType: "file", subjectId: b.file_id };
  }
  if (Array.isArray(b.file_ids)) {
    const ids = b.file_ids.filter(isUuid).slice(0, 30);
    const docs = await ownedDocs(admin, uid, ids);
    if (!docs.length) throw new HttpError(404, "Pick at least one document.");
    return { docs, subjectType: "file", subjectId: docs[0].id };
  }
  throw new HttpError(400, "Pick a document or a data room.");
}

/** Page text of the current version of each document, trimmed to a character budget. */
async function pageText(admin: SupabaseClient, docs: Doc[], budget: number, perPage = 1500) {
  const blocks: string[] = [];
  const refs = new Set<string>();
  const index: Array<{ file_id: string; page_no: number; title: string; text: string }> = [];
  let used = 0;
  for (const d of docs) {
    const { data } = await admin.from("vault_file_pages").select("page_no,text").eq("file_id", d.id).eq("version", d.version).order("page_no").limit(200);
    for (const p of data ?? []) {
      const t = String(p.text || "").slice(0, perPage);
      if (!t.trim()) continue;
      if (used + t.length > budget) break;
      used += t.length;
      refs.add(`${d.id}:${p.page_no}`);
      index.push({ file_id: d.id, page_no: p.page_no as number, title: title(d), text: t });
      blocks.push(`[file_id=${d.id} page_no=${p.page_no}] (${title(d)}, page ${p.page_no})\n${t}`);
    }
  }
  return { text: blocks.join("\n\n"), refs, index };
}

async function unitsUsed(admin: SupabaseClient, uid: string) {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { data } = await admin.from("dataroom_insights").select("kind").eq("user_id", uid).gte("created_at", since).limit(500);
  return (data ?? []).reduce((n, r) => n + (AI_COST[r.kind as string] ?? 1), 0);
}
async function rateLimit(admin: SupabaseClient, uid: string, kind: string) {
  if ((await unitsUsed(admin, uid)) + (AI_COST[kind] ?? 1) > AI_UNITS_PER_HOUR) {
    throw new HttpError(429, "You've used this hour's AI checks. Lighter checks (practice questions, changes) may still fit; heavier ones free up within the hour.");
  }
}
async function ai<T>(system: string, user: string, maxTokens = 1800): Promise<T> {
  const res = await aiChain(CHAIN(), [{ role: "system", content: `${system}\n${UNTRUSTED_GUARD}` }, { role: "user", content: fence("documents", user) }],
    { json: true, maxTokens, temperature: 0.2, timeoutMs: 45_000 });
  const parsed = extractJson<T>(res.text);
  if (!parsed) throw new HttpError(502, "The AI reply couldn't be read. Try again.");
  return parsed;
}
async function save(admin: SupabaseClient, uid: string, kind: string, subjectType: string, subjectId: string, data: unknown) {
  const { data: row, error } = await admin.from("dataroom_insights")
    .insert({ user_id: uid, kind, subject_type: subjectType, subject_id: subjectId, data }).select("*").single();
  if (error) throw error;
  return row;
}

// ── Deck Master ──────────────────────────────────────────────────────────────
async function decks(admin: SupabaseClient, uid: string) {
  const f = await founder(admin, uid);
  if (!f) return json({ decks: [] });
  const { data } = await admin.from("deck_uploads").select("id,original_filename,slide_count,status,created_at")
    .eq("founder_id", f.id).order("created_at", { ascending: false }).limit(20);
  const ids = (data ?? []).map((d) => d.id);
  const { data: an } = ids.length
    ? await admin.from("deck_analyses").select("deck_id,overall_score,created_at").in("deck_id", ids).order("created_at", { ascending: false })
    : { data: [] };
  const score = new Map<string, number>();
  for (const a of an ?? []) if (!score.has(a.deck_id)) score.set(a.deck_id, a.overall_score);
  const { data: imported } = await admin.from("vault_files").select("source_ref").eq("user_id", uid).eq("source", "deck_master");
  const done = new Set((imported ?? []).map((r) => r.source_ref));
  return json({ decks: (data ?? []).map((d) => ({ ...d, score: score.get(d.id) ?? null, imported: done.has(d.id) })) });
}

async function importDeck(admin: SupabaseClient, uid: string, b: Body) {
  if (!isUuid(b.deck_id)) throw new HttpError(400, "Pick a deck.");
  const f = await founder(admin, uid);
  const { data: deck } = await admin.from("deck_uploads").select("id,founder_id,original_filename").eq("id", b.deck_id).maybeSingle();
  if (!deck || !f || deck.founder_id !== f.id) throw new HttpError(404, "Deck not found.");
  const { data: blob, error } = await admin.storage.from("ventureprep-uploads").download(`decks/${deck.id}.pdf`);
  if (error || !blob) throw new HttpError(404, "We couldn't find the original PDF of that deck. Upload it again instead.");
  const name = (deck.original_filename || "Pitch deck.pdf").replace(/\.(pptx?|key)$/i, ".pdf");
  const path = `${uid}/${crypto.randomUUID()}-${name.replace(/[^\w.-]/g, "_").slice(-100)}`;
  const up = await admin.storage.from("vault").upload(path, blob, { contentType: "application/pdf" });
  if (up.error) throw up.error;
  const { data: row, error: e2 } = await admin.from("vault_files").insert({
    user_id: uid, filename: name, display_name: name.replace(/\.pdf$/i, ""), storage_path: path, file_type: "application/pdf",
    file_size: blob.size, section: "overview", kind: "pdf", source: "deck_master", source_ref: deck.id, version: 1,
  }).select("*").single();
  if (e2) { await admin.storage.from("vault").remove([path]); throw e2; }
  return json({ doc: row });
}

async function personas(admin: SupabaseClient, uid: string) {
  const f = await founder(admin, uid);
  const crm = f ? (await admin.from("crm_investor_entries").select("id,name,organization,investor_listing_id")
    .eq("founder_id", f.id).not("investor_listing_id", "is", null).limit(100)).data ?? [] : [];
  return json({
    archetypes: Object.entries(ARCHETYPES).map(([id, a]) => ({ id, name: a.name, bio: a.bio })),
    investors: crm.map((c) => ({ id: c.investor_listing_id, name: c.name, firm: c.organization })),
  });
}

// ── Pre-flight ───────────────────────────────────────────────────────────────
async function preflight(admin: SupabaseClient, uid: string, b: Body) {
  const { docs } = await docsFor(admin, uid, { file_id: b.file_id });
  const d = docs[0];
  const f = await founder(admin, uid);
  // Prefer the founder's own Deck Master analysis of this deck: it's already been through the full review.
  let analysis: { overall_score: number; analysis_data: Record<string, unknown>; slides_data: unknown } | null = null;
  if (d.source === "deck_master" && d.source_ref && f) {
    const { data } = await admin.from("deck_analyses").select("overall_score,analysis_data,slides_data")
      .eq("deck_id", d.source_ref).eq("founder_id", f.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    analysis = data;
  }
  if (analysis) {
    const summary = (analysis.analysis_data?.deck_summary ?? {}) as Record<string, unknown>;
    const slides = Array.isArray(analysis.slides_data) ? analysis.slides_data as Array<Record<string, unknown>> : [];
    const rank = (v: unknown) => (v === "fail" ? 0 : v === "concern" ? 1 : 2);
    const weakest = slides.map((s, i): Record<string, unknown> => ({ ...s, page_no: i + 1 })).filter((s) => rank(s.verdict) < 2)
      .sort((a, b2) => rank(a.verdict) - rank(b2.verdict)).slice(0, 3).map((s) => ({
        page_no: s.page_no, title: String(s.slide_title ?? `Slide ${s.page_no}`), problem: String(s.reaction ?? ""),
        fix: String((Array.isArray(s.fixes) ? (s.fixes as Array<{ description?: string; resolved?: boolean }>).find((x) => !x.resolved)?.description : "") ?? ""),
        verdict: s.verdict,
      }));
    const data = {
      source: "deck_master", score: analysis.overall_score ?? summary.overall_score ?? null,
      verdict: String(summary.investor_verdict ?? ""), recommendation: String(summary.recommendation ?? ""),
      strengths: summary.key_strengths ?? [], gaps: summary.critical_gaps ?? [], weakest, missing: [],
    };
    return json(await save(admin, uid, "preflight", "file", d.id, data));
  }
  await rateLimit(admin, uid, "preflight");
  const { text, refs } = await pageText(admin, docs, 24_000, 1200);
  if (!text) throw new HttpError(409, "This document has no readable text yet. Wait for it to finish preparing, or upload a PDF.");
  const r = await ai<{ score?: number; verdict?: string; strengths?: string[]; weakest?: unknown[]; missing?: string[] }>(
    `You are a demanding early-stage investor reviewing ${f?.startup_name || "a startup"}'s ${f?.stage || ""} pitch deck (${f?.sector || ""}, ${f?.country || "Africa"}).
Judge it the way a partner would in a 3-minute first read. Be specific and blunt; no generic advice.
Reply JSON: {"score": 0-100, "verdict": one sentence, "strengths": [max 3], "weakest": [{"file_id","page_no","title","problem","fix"}] (max 3, worst first), "missing": [slides/evidence an investor will look for and not find, max 4]}`,
    text);
  const data = {
    source: "ai", score: Math.max(0, Math.min(100, Math.round(Number(r.score) || 0))), verdict: String(r.verdict ?? ""),
    recommendation: "", strengths: (r.strengths ?? []).slice(0, 3), gaps: [],
    weakest: keepRefs<{ file_id: string; page_no: number; title: string; problem: string; fix: string }>(r.weakest, refs).slice(0, 3),
    missing: (r.missing ?? []).slice(0, 4),
  };
  return json(await save(admin, uid, "preflight", "file", d.id, data));
}

// ── Consistency audit ────────────────────────────────────────────────────────
async function audit(admin: SupabaseClient, uid: string, b: Body) {
  await rateLimit(admin, uid, "audit");
  const { docs, subjectType, subjectId } = await docsFor(admin, uid, b);
  const { text: pages, refs } = await pageText(admin, docs, 30_000, 1400);
  if (!pages) throw new HttpError(409, "None of these documents has readable text yet.");
  // The round card is checked like a page: "raising $1.5M" in the deck vs "$2M" on the card is a conflict.
  let text = pages;
  if (subjectType === "room") {
    const { data: room } = await admin.from("dataroom_rooms").select("round").eq("id", subjectId).maybeSingle();
    const round = Object.entries((room?.round ?? {}) as Record<string, unknown>).filter(([, v]) => typeof v === "string" && v);
    if (round.length) {
      text = `[file_id=round page_no=1] (Round card)\n${round.map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join("\n")}\n\n${pages}`;
      refs.add("round:1");
    }
  }
  const r = await ai<{ claims?: unknown[]; conflicts?: Array<Record<string, unknown>>; unsupported?: unknown[] }>(
    `You check a startup's investor documents for numbers that contradict each other, before an investor finds them.
1. Extract the key quantitative claims: revenue/MRR/ARR/GMV, customers/users, growth rates, burn, runway, cash, amount raising, valuation, headcount, CAC, LTV, margins, retention, market size.
2. A conflict = the same metric for the same period stated with different values in different places (beyond rounding), or numbers that can't both be true (e.g. runway vs burn vs cash). Different periods are NOT conflicts; say which period each value is for.
3. Unsupported = a striking claim in the pitch with no backing anywhere else in these documents.
Use only what's written. Every statement must cite its file_id and page_no exactly as given.
Reply JSON: {"claims":[{"metric","value","period","file_id","page_no"}], "conflicts":[{"metric","severity":"high"|"medium"|"low","explanation","statements":[{"value","period","file_id","page_no"}]}], "unsupported":[{"claim","file_id","page_no","suggestion"}]}`,
    text, 2500);
  const conflicts = (r.conflicts ?? []).map((c) => ({
    metric: String(c.metric ?? ""), severity: ["high", "medium", "low"].includes(String(c.severity)) ? c.severity : "medium",
    explanation: String(c.explanation ?? ""), statements: keepRefs(c.statements, refs),
  })).filter((c) => c.statements.length >= 2);
  const data = {
    documents: [...docs.map((d) => ({ id: d.id, title: title(d) })), ...(refs.has("round:1") ? [{ id: "round", title: "Round card" }] : [])],
    claims: keepRefs(r.claims, refs).slice(0, 60), conflicts, unsupported: keepRefs(r.unsupported, refs).slice(0, 10),
  };
  return json(await save(admin, uid, "audit", subjectType, subjectId, data));
}

// ── Shadow investor ──────────────────────────────────────────────────────────
async function shadow(admin: SupabaseClient, uid: string, b: Body) {
  await rateLimit(admin, uid, "shadow");
  const { docs, subjectType, subjectId } = await docsFor(admin, uid, b);
  let persona: { name: string; firm: string; bio: string };
  if (isUuid(b.investor_listing_id)) {
    const { data: r } = await admin.from("investor_listings").select("name,organization,contact_name,description,hot_button,scar_tissue,stage_focus,geography_focus")
      .eq("id", b.investor_listing_id).maybeSingle();
    if (!r) throw new HttpError(404, "That investor isn't available.");
    const list = (v: unknown) => (Array.isArray(v) ? v.map(String).join(", ") : "");
    persona = { name: r.contact_name || r.name, firm: r.organization || r.name,
      bio: [r.description, r.hot_button && `Cares most about: ${r.hot_button}`, r.scar_tissue && `Has been burned by: ${r.scar_tissue}`,
        list(r.stage_focus) && `Stages: ${list(r.stage_focus)}`, list(r.geography_focus) && `Geography: ${list(r.geography_focus)}`].filter(Boolean).join(". ") };
  } else {
    persona = ARCHETYPES[String(b.archetype)] ?? ARCHETYPES.pan_african_seed;
  }
  const f = await founder(admin, uid);
  const { text, refs } = await pageText(admin, docs, 26_000, 800);
  if (!text) throw new HttpError(409, "No readable pages yet. Wait for the document to finish preparing.");
  const r = await ai<{ pages?: unknown[]; overall?: Record<string, unknown> }>(
    `You are ${persona.name} (${persona.firm}). ${persona.bio}
You've just been sent ${f?.startup_name || "a startup"}'s materials. Read them page by page the way you really would: quickly, skeptically, deciding whether to keep reading.
For each page: how interested you are (0-10), your honest one-line reaction, the question it raises, and any red flag. If you would stop reading at some page, say where and why.
Reply JSON: {"pages":[{"file_id","page_no","interest":0-10,"reaction","question","red_flag"}], "overall":{"verdict":"take_meeting"|"maybe"|"pass","likelihood":0-100,"stop_at":{"file_id","page_no"}|null,"biggest_concern","top_questions":[max 5],"what_would_change_my_mind"}}`,
    text, 3000);
  const o = r.overall ?? {};
  const stop = o.stop_at && typeof o.stop_at === "object" && refs.has(`${(o.stop_at as Record<string, unknown>).file_id}:${Number((o.stop_at as Record<string, unknown>).page_no)}`) ? o.stop_at : null;
  const data = {
    persona: { name: persona.name, firm: persona.firm },
    pages: keepRefs<Record<string, unknown>>(r.pages, refs).map((p) => ({ ...p, interest: Math.max(0, Math.min(10, Number(p.interest) || 0)) })),
    overall: {
      verdict: ["take_meeting", "maybe", "pass"].includes(String(o.verdict)) ? o.verdict : "maybe",
      likelihood: Math.max(0, Math.min(100, Math.round(Number(o.likelihood) || 0))), stop_at: stop,
      biggest_concern: String(o.biggest_concern ?? ""), top_questions: Array.isArray(o.top_questions) ? o.top_questions.slice(0, 5).map(String) : [],
      what_would_change_my_mind: String(o.what_would_change_my_mind ?? ""),
    },
  };
  return json(await save(admin, uid, "shadow", subjectType, subjectId, data));
}

// ── Practice from real behaviour ─────────────────────────────────────────────
async function practice(admin: SupabaseClient, uid: string, b: Body) {
  await rateLimit(admin, uid, "practice");
  if (!isUuid(b.share_id)) throw new HttpError(400, "Pick a link.");
  const { data: share } = await admin.from("dataroom_shares").select("id,label,investor_name,investor_firm,file_id,room_id")
    .eq("id", b.share_id).eq("user_id", uid).maybeSingle();
  if (!share) throw new HttpError(404, "Link not found.");
  const { data: pv } = await admin.from("dataroom_page_views").select("file_id,version,page_no,ms").eq("share_id", share.id).limit(5000);
  const { data: qs } = await admin.from("dataroom_questions").select("body").eq("share_id", share.id).limit(30);
  if (!pv?.length && !qs?.length) throw new HttpError(409, "This investor hasn't read anything yet, so there's no behaviour to learn from.");
  const agg = new Map<string, { file_id: string; version: number; page_no: number; ms: number }>();
  for (const r of pv ?? []) {
    const k = `${r.file_id}:${r.version}:${r.page_no}`;
    const cur = agg.get(k) ?? { file_id: r.file_id, version: r.version, page_no: r.page_no, ms: 0 };
    cur.ms += Number(r.ms) || 0;
    agg.set(k, cur);
  }
  const top = [...agg.values()].sort((a, b2) => b2.ms - a.ms).slice(0, 6);
  const docs = await ownedDocs(admin, uid, [...new Set(top.map((t) => t.file_id))]);
  const byId = new Map(docs.map((d) => [d.id, d]));
  const evidence: string[] = [];
  const refs = new Set<string>();
  for (const t of top) {
    const d = byId.get(t.file_id);
    if (!d) continue;
    const { data: p } = await admin.from("vault_file_pages").select("text").eq("file_id", t.file_id).eq("version", t.version).eq("page_no", t.page_no).maybeSingle();
    refs.add(`${t.file_id}:${t.page_no}`);
    evidence.push(`[file_id=${t.file_id} page_no=${t.page_no}] ${title(d)} page ${t.page_no}: spent ${Math.round(t.ms / 1000)}s\n${String(p?.text ?? "").slice(0, 900)}`);
  }
  const who = [share.investor_name, share.investor_firm].filter(Boolean).join(" at ") || share.label || "this investor";
  const r = await ai<{ items?: Array<Record<string, unknown>> }>(
    `You coach a founder before their next conversation with ${who}. Below is how that investor ACTUALLY engaged with the founder's materials: the pages they lingered on (with time spent) and the questions they asked.
Predict the 5-7 hardest questions or objections they'll raise next, grounded in that behaviour. For each, say what behaviour points to it and how to answer (specific, with what evidence to bring).
Reply JSON: {"items":[{"question","why","how_to_answer","file_id","page_no"}]} (file_id/page_no = the page that triggered it, or null).`,
    `PAGES THEY LINGERED ON:\n${evidence.join("\n\n") || "(none)"}\n\nQUESTIONS THEY ASKED:\n${(qs ?? []).map((q) => `- ${q.body}`).join("\n") || "(none)"}`, 2000);
  const items = (r.items ?? []).slice(0, 7).map((i) => ({
    question: String(i.question ?? ""), why: String(i.why ?? ""), how_to_answer: String(i.how_to_answer ?? ""),
    file_id: refs.has(`${i.file_id}:${Number(i.page_no)}`) ? i.file_id : null,
    page_no: refs.has(`${i.file_id}:${Number(i.page_no)}`) ? Number(i.page_no) : null,
  })).filter((i) => i.question);
  return json(await save(admin, uid, "practice", "share", share.id, { investor: who, items }));
}

// ── Versions: what changed + tell people ─────────────────────────────────────
async function changes(admin: SupabaseClient, uid: string, b: Body) {
  await rateLimit(admin, uid, "changes");
  const { docs } = await docsFor(admin, uid, { file_id: b.file_id });
  const d = docs[0];
  if (d.version < 2) throw new HttpError(409, "Upload a new version first; there's nothing to compare yet.");
  const load = async (v: number) => ((await admin.from("vault_file_pages").select("text").eq("file_id", d.id).eq("version", v).order("page_no")).data ?? [])
    .map((p) => p.text).join("\n");
  const [oldT, newT] = await Promise.all([load(d.version - 1), load(d.version)]);
  const { data: prev } = await admin.from("vault_file_versions").select("change_summary,page_count").eq("file_id", d.id).eq("version", d.version - 1).maybeSingle();
  const diff = sentenceDiff(oldT, newT);
  let data: Record<string, unknown>;
  if (!diff.added.length && !diff.removed.length) {
    data = { from_version: d.version - 1, to_version: d.version, headline: prev?.change_summary || "Updated version",
      bullets: prev?.change_summary ? [prev.change_summary] : [], investor_relevant: !!prev?.change_summary };
  } else {
    const r = await ai<{ headline?: string; bullets?: string[]; investor_relevant?: boolean }>(
      `Summarise what changed between two versions of a startup's investor document, for investors who read the old one.
Lead with what matters to an investor (numbers, traction, team, terms). Max 5 short bullets. Use only the text given.
Reply JSON: {"headline": one line, "bullets": [...], "investor_relevant": boolean}`,
      `DOCUMENT: ${title(d)}\nFOUNDER'S NOTE: ${prev?.change_summary || "(none)"}\n\nADDED:\n${diff.added.join("\n")}\n\nREMOVED:\n${diff.removed.join("\n")}`, 800);
    data = { from_version: d.version - 1, to_version: d.version, headline: String(r.headline ?? "Updated"),
      bullets: (r.bullets ?? []).slice(0, 5).map(String), investor_relevant: r.investor_relevant !== false };
  }
  return json(await save(admin, uid, "changes", "file", d.id, data));
}

/** Viewers who gave an email on links that show this document (deck links, rooms holding it, whole-vault links). */
async function viewersOf(admin: SupabaseClient, uid: string, opts: { fileId?: string; roomId?: string }) {
  let shares: Array<{ id: string; token: string; is_active: boolean }> = [];
  if (opts.roomId) {
    shares = (await admin.from("dataroom_shares").select("id,token,is_active").eq("user_id", uid).eq("room_id", opts.roomId)).data ?? [];
  } else if (opts.fileId) {
    const { data: rooms } = await admin.from("dataroom_room_items").select("room_id").eq("file_id", opts.fileId);
    const roomIds = (rooms ?? []).map((r) => r.room_id);
    const all = (await admin.from("dataroom_shares").select("id,token,is_active,file_id,room_id").eq("user_id", uid)).data ?? [];
    shares = all.filter((s) => s.file_id === opts.fileId || (s.room_id && roomIds.includes(s.room_id)) || (!s.file_id && !s.room_id));
  }
  shares = shares.filter((s) => s.is_active);
  if (!shares.length) return [];
  const { data: views } = await admin.from("dataroom_views").select("share_id,viewer_email,viewer_name")
    .in("share_id", shares.map((s) => s.id)).eq("event", "room_open").not("viewer_email", "is", null).limit(2000);
  const token = new Map(shares.map((s) => [s.id, s.token]));
  const out = new Map<string, { email: string; name: string | null; token: string }>();
  for (const v of views ?? []) {
    const email = String(v.viewer_email).toLowerCase();
    if (EMAIL_RE.test(email) && !out.has(email)) out.set(email, { email, name: v.viewer_name, token: token.get(v.share_id)! });
  }
  return [...out.values()].slice(0, 100);
}

async function sendAll(admin: SupabaseClient, uid: string, list: Array<{ email: string; name: string | null; token: string }>, make: (r: { name: string | null; url: string }) => { subject: string; html: string; text: string }) {
  let sent = 0;
  for (const r of list) {
    const res = await sendLogged(admin, { to: r.email, sentBy: uid, template: "dataroom_update", category: "essential", email: make({ name: r.name, url: dataroomLink(r.token) }) });
    if (res.status === "sent") sent++;
  }
  return sent;
}

async function pushChanges(admin: SupabaseClient, uid: string, b: Body) {
  const { docs } = await docsFor(admin, uid, { file_id: b.file_id });
  const d = docs[0];
  const { data: ins } = await admin.from("dataroom_insights").select("id,data,created_at").eq("user_id", uid).eq("kind", "changes")
    .eq("subject_id", d.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const summary = ins?.data as { to_version?: number; headline?: string; bullets?: string[]; pushed_at?: string } | undefined;
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 600) : "";
  if (!note && (!summary || summary.to_version !== d.version)) throw new HttpError(409, "Summarise the changes first, or write a short note.");
  if (summary?.pushed_at && Date.now() - new Date(summary.pushed_at).getTime() < 12 * 3600_000) {
    throw new HttpError(429, "You already sent an update about this document in the last 12 hours.");
  }
  const f = await founder(admin, uid);
  const list = await viewersOf(admin, uid, { fileId: d.id });
  if (!list.length) return json({ sent: 0, recipients: 0, message: "Nobody who left an email has opened this document yet." });
  const bullets = note ? [note] : summary?.bullets ?? [];
  const startup = f?.startup_name || "The founder";
  const sent = await sendAll(admin, uid, list, ({ name, url }) => ({
    subject: `${startup} updated ${title(d)}`,
    html: baseHtml(`<p style="font-family:Arial,sans-serif;font-size:15px;color:#333;">Hi${name ? ` ${escapeHtml(name.split(" ")[0])}` : ""},</p>
      <p style="font-family:Arial,sans-serif;font-size:15px;color:#333;">${escapeHtml(startup)} has updated <b>${escapeHtml(title(d))}</b> since you last looked${summary?.headline && !note ? `: ${escapeHtml(summary.headline)}` : "."}</p>
      ${bullets.length ? `<ul style="font-family:Arial,sans-serif;font-size:15px;color:#333;line-height:1.6;">${bullets.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : ""}
      <p style="margin-top:24px;">${button(url, "Open the latest version")}</p>`),
    text: `${startup} updated ${title(d)}.\n${bullets.map((x) => `- ${x}`).join("\n")}\n\n${url}`,
  }));
  if (ins) await admin.from("dataroom_insights").update({ data: { ...summary, pushed_at: new Date().toISOString(), pushed_count: sent } }).eq("id", ins.id);
  return json({ sent, recipients: list.length });
}

async function publishUpdate(admin: SupabaseClient, uid: string, b: Body) {
  if (!isUuid(b.update_id)) throw new HttpError(400, "Pick an update.");
  const { data: u } = await admin.from("dataroom_updates").select("*").eq("id", b.update_id).eq("user_id", uid).maybeSingle();
  if (!u) throw new HttpError(404, "Update not found.");
  if (!u.room_id) throw new HttpError(409, "Attach the update to a data room first.");
  const patch: Record<string, unknown> = {};
  if (!u.published_at) patch.published_at = new Date().toISOString();
  let sent = 0, recipients = 0;
  if (b.email === true) {
    if (u.emailed_at) throw new HttpError(409, "This update has already been emailed.");
    const f = await founder(admin, uid);
    const list = await viewersOf(admin, uid, { roomId: u.room_id });
    recipients = list.length;
    const kpis = (Array.isArray(u.kpis) ? u.kpis : []) as Array<{ label: string; value: string; change?: string }>;
    const startup = f?.startup_name || "A founder you follow";
    sent = await sendAll(admin, uid, list, ({ name, url }) => ({
      subject: `${startup}: ${u.title}`,
      html: baseHtml(`<p style="font-family:Arial,sans-serif;font-size:15px;color:#333;">Hi${name ? ` ${escapeHtml(name.split(" ")[0])}` : ""},</p>
        <h2 style="font-family:Arial,sans-serif;font-size:20px;margin:8px 0 12px;">${escapeHtml(u.title)}</h2>
        ${kpis.length ? `<table cellpadding="8" style="font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse;">${kpis.map((k) => `<tr><td style="color:#666;">${escapeHtml(k.label)}</td><td style="font-weight:700;">${escapeHtml(k.value)}</td><td style="color:#2e7d32;">${escapeHtml(k.change ?? "")}</td></tr>`).join("")}</table>` : ""}
        <p style="font-family:Arial,sans-serif;font-size:15px;color:#333;line-height:1.6;white-space:pre-line;">${escapeHtml(String(u.body).slice(0, 1500))}${String(u.body).length > 1500 ? "…" : ""}</p>
        <p style="margin-top:24px;">${button(url, "Read the full update")}</p>`),
      text: `${u.title}\n\n${kpis.map((k) => `${k.label}: ${k.value} ${k.change ?? ""}`).join("\n")}\n\n${u.body}\n\n${url}`,
    }));
    patch.emailed_at = new Date().toISOString();
  }
  if (Object.keys(patch).length) await admin.from("dataroom_updates").update(patch).eq("id", u.id);
  return json({ published: true, sent, recipients });
}

// ── Startup identity from a document ─────────────────────────────────────────
const DNA_FIELDS: Record<string, string> = {
  problem: "the problem, in 1-2 sentences", solution: "the solution, in 1-2 sentences", target_market: "who the customers are and the market size claimed",
  business_model: "how the company makes money", traction: "the key traction numbers", team: "founders and key team, with relevant background",
  revenue_monthly: "monthly revenue in USD as a number, or null", fundraising_ask_usd: "amount being raised in USD as a number, or null",
  use_of_funds: "what the money will be spent on", geography: "countries the company operates in",
};
async function identity(admin: SupabaseClient, uid: string, b: Body) {
  await rateLimit(admin, uid, "identity");
  const { docs } = await docsFor(admin, uid, { file_id: b.file_id });
  const { text } = await pageText(admin, docs, 24_000, 1500);
  if (!text) throw new HttpError(409, "This document has no readable text yet. PDFs and spreadsheets work best.");
  const r = await ai<Record<string, unknown>>(
    `Extract facts about this startup from its own documents. Use only what is written; use null when something isn't stated. Never guess.
Reply JSON with exactly these keys: ${JSON.stringify(DNA_FIELDS)}`, text, 1200);
  const { data: row } = await admin.from("vault_identity").select("dna").eq("user_id", uid).maybeSingle();
  const dna = { ...((row?.dna ?? {}) as Record<string, unknown>) };
  const filled: string[] = [];
  for (const k of Object.keys(DNA_FIELDS)) {
    const v = r[k];
    const empty = dna[k] === undefined || dna[k] === null || dna[k] === "";
    if (!empty || v === null || v === undefined || v === "") continue;
    if (k === "revenue_monthly" || k === "fundraising_ask_usd") {
      const n = Number(String(v).replace(/[^0-9.]/g, ""));
      if (!Number.isFinite(n) || n <= 0) continue;
      dna[k] = Math.round(n);
    } else dna[k] = String(v).slice(0, 1200);
    filled.push(k.replace(/_/g, " "));
  }
  if (filled.length) {
    const { error } = await admin.from("vault_identity").upsert({ user_id: uid, dna, updated_at: new Date().toISOString() });
    if (error) throw error;
  }
  await save(admin, uid, "identity", "file", docs[0].id, { filled });
  return json({ filled });
}


// ── What's switched on ───────────────────────────────────────────────────────
const renderService = () => {
  const url = (Deno.env.get("RENDER_SERVICE_URL") ?? "").replace(/\/+$/, "");
  const secret = Deno.env.get("RENDER_SERVICE_SECRET") ?? "";
  return url && secret ? { url, secret } : null;
};
async function status(admin: SupabaseClient, uid: string) {
  const used = await unitsUsed(admin, uid);
  return json({
    email_ready: !!Deno.env.get("EMAIL_FROM"),
    render_service: !!renderService(),
    ai_units_left: Math.max(0, AI_UNITS_PER_HOUR - used),
    ai_units_per_hour: AI_UNITS_PER_HOUR,
    ai_cost: AI_COST,
  });
}

/** Keep working after replying (rendering takes longer than a request should). */
function later(p: Promise<unknown>) {
  const safe = p.catch((e) => console.error("[dataroom-intel] background:", e?.message ?? e));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(safe);
  return safe;
}

// ── Google Slides / Docs / Sheets and Drive files, shared "anyone with the link" ──
async function importUrl(admin: SupabaseClient, uid: string, b: Body) {
  const g = googleExport(typeof b.url === "string" ? b.url.trim() : "");
  if (!g) throw new HttpError(400, "Paste a Google Slides, Docs, Sheets or Drive link.");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 45_000);
  let res: Response;
  // safeFetch re-checks the address on every redirect hop (the export URL is always a
  // Google host, but Google can redirect to googleusercontent.com — each hop is checked).
  try { res = await safeFetch(g.url, { signal: ctrl.signal }); }
  catch { throw new HttpError(504, "Google took too long to send the file. Try again."); }
  finally { clearTimeout(t); }
  const type = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!res.ok || type.includes("text/html")) {
    throw new HttpError(403, "We couldn't open that file. In Google, click Share → General access → \"Anyone with the link\" (Viewer), then try again.");
  }
  const size = Number(res.headers.get("content-length") ?? 0);
  if (size > 50 * 1024 * 1024) throw new HttpError(413, "That file is over 50 MB.");
  // Google often leaves the size out: count while reading and stop at the limit.
  const parts: Uint8Array[] = [];
  let got = 0;
  for await (const chunk of res.body ?? []) {
    got += chunk.byteLength;
    if (got > 50 * 1024 * 1024) throw new HttpError(413, "That file is over 50 MB.");
    parts.push(chunk);
  }
  const blob = new Blob(parts as BlobPart[], { type });
  const isPdf = g.ext === "pdf";
  if (isPdf && !type.includes("pdf")) throw new HttpError(415, "That Drive file isn't a PDF. Upload it directly instead.");
  const disposition = res.headers.get("content-disposition") ?? "";
  const named = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1];
  let base = (named ? decodeURIComponent(named) : "").replace(/\.[a-z0-9]+$/i, "") || g.fallbackName;
  base = base.replace(/[^\w .()-]/g, "_").slice(0, 90);
  const filename = `${base}.${g.ext}`;
  const contentType = isPdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const path = `${uid}/${crypto.randomUUID()}-${filename.replace(/[^\w.-]/g, "_").slice(-100)}`;
  const up = await admin.storage.from("vault").upload(path, blob, { contentType });
  if (up.error) throw up.error;
  const { data: row, error } = await admin.from("vault_files").insert({
    user_id: uid, filename, storage_path: path, file_type: contentType, file_size: blob.size, category: "general",
    section: typeof b.section === "string" ? b.section.slice(0, 40) : g.section, kind: isPdf ? "pdf" : "sheet", version: 1,
    source: "google", source_ref: g.source,
  }).select("*").single();
  if (error) { await admin.storage.from("vault").remove([path]); throw error; }
  return json({ doc: row });
}

// ── Render service: PowerPoint/Word → pages, phone uploads, scanned-page text ──
// The service (services/render) converts with LibreOffice, rasterises with Poppler and
// reads scanned pages with Tesseract. It never gets database or storage keys: it reads
// the original through a short-lived signed URL and writes page images to signed upload URLs.
async function renderCall(path: string, body: unknown, timeoutMs = 140_000) {
  const svc = renderService();
  if (!svc) throw new HttpError(503, "The document render service isn't switched on yet.");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${svc.url}${path}`, {
      method: "POST", signal: ctrl.signal,
      headers: { "content-type": "application/json", "x-render-secret": svc.secret },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(String(j?.detail ?? j?.error ?? `render service ${res.status}`));
    return j;
  } finally { clearTimeout(t); }
}

type RenderDoc = Doc & { storage_path: string };
async function renderableDoc(admin: SupabaseClient, uid: string, fileId: unknown): Promise<RenderDoc> {
  if (!isUuid(fileId)) throw new HttpError(400, "Pick a document.");
  const { data } = await admin.from("vault_files").select(`${DOC_COLS},storage_path`).eq("id", fileId).eq("user_id", uid).maybeSingle();
  if (!data) throw new HttpError(404, "Document not found.");
  const d = data as unknown as RenderDoc;
  if (!ownVaultPath(uid, d.storage_path)) throw new HttpError(404, "Document not found.");
  if (!["pdf", "slides", "doc"].includes(d.kind)) throw new HttpError(415, "Only PDF, PowerPoint and Word files are prepared this way.");
  return d;
}

const MAX_PAGES = 150;
// Long decks are rendered in chunks. Each invocation works for at most RENDER_BUDGET_MS, then
// hands the rest to a fresh invocation (or the 5-minute resume job, or the founder's open
// vault page), so no single run hits the Edge Function time limit.
const RENDER_CHUNK = 12;
const RENDER_BUDGET_MS = 95_000;
type RenderJob = { job_id: string; total: number; next: number; source_pages: number; ocr_any: boolean; low: number };

async function serverRender(admin: SupabaseClient, uid: string, b: Body) {
  const d = await renderableDoc(admin, uid, b.file_id);
  if (!renderService()) throw new HttpError(503, "The document render service isn't switched on yet.");
  const job: RenderJob = { job_id: "", total: 0, next: 1, source_pages: 0, ocr_any: false, low: 0 };
  await admin.from("vault_files").update({
    render_status: "processing", render_error: null, render_started_at: new Date().toISOString(), render_job: job,
  }).eq("id", d.id);
  later(continueRender(admin, d.id, true));
  return json({ started: true });
}

/** The founder's vault page calls this while it polls, in case a worker went quiet. */
async function resumeRender(admin: SupabaseClient, uid: string, b: Body) {
  if (!isUuid(b.file_id)) throw new HttpError(400, "Pick a document.");
  const { data } = await admin.from("vault_files").select("id").eq("id", b.file_id).eq("user_id", uid).maybeSingle();
  if (!data) throw new HttpError(404, "Document not found.");
  later(continueRender(admin, data.id as string, false));
  return json({ ok: true });
}

/** Hand the rest of a render to a new invocation (needs CRON_SECRET; otherwise the resume job or the open page picks it up). */
async function handOff(fileId: string) {
  const secret = Deno.env.get("CRON_SECRET") ?? Deno.env.get("LOVABLE_CRON_SECRET");
  if (!secret) return;
  try {
    await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/dataroom-intel`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ action: "resume_render", file_id: fileId, handoff: true }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) { console.error("[dataroom-intel] hand-off:", (e as Error).message); }
}

async function continueRender(admin: SupabaseClient, fileId: string, force: boolean) {
  const t0 = Date.now();
  const { data: claimed } = await admin.rpc("vault_claim_render", { p_file: fileId, p_force: force });
  if (!claimed) return; // another worker is on it, or it's finished
  const { data } = await admin.from("vault_files").select(`${DOC_COLS},storage_path,render_job`).eq("id", fileId).maybeSingle();
  if (!data?.render_job) return;
  const d = data as unknown as RenderDoc;
  if (!ownVaultPath(d.user_id, d.storage_path)) return;
  const job = { ...(data.render_job as RenderJob) };
  const uid = d.user_id;
  const save = (extra: Record<string, unknown> = {}) =>
    admin.from("vault_files").update({ render_job: job, render_started_at: new Date().toISOString(), ...extra }).eq("id", d.id);
  try {
    let expiredRetries = 0;
    while (job.next <= job.total || !job.job_id) {
      if (Date.now() - t0 > RENDER_BUDGET_MS) {
        // Make the lease immediately claimable by the next worker, then hand off.
        await admin.from("vault_files").update({ render_job: job, render_started_at: new Date(Date.now() - 120_000).toISOString() }).eq("id", d.id);
        await handOff(d.id);
        return;
      }
      if (!job.job_id) {
        // Convert if needed and count pages; the service keeps the PDF for 15 minutes under job_id.
        const { data: src } = await admin.storage.from("vault").createSignedUrl(d.storage_path, 900);
        if (!src?.signedUrl) throw new Error("original missing");
        const prep = await renderCall("/prepare", { source_url: src.signedUrl, filename: d.filename });
        job.job_id = String(prep.job_id);
        job.source_pages = Number(prep.pages) || 0;
        job.total = Math.min(job.source_pages, MAX_PAGES);
        if (!job.total) throw new Error("no pages");
        await save();
        continue;
      }
      const from = job.next, to = Math.min(job.total, from + RENDER_CHUNK - 1);
      const prefix = `${uid}/renders/${d.id}/v${d.version}`;
      const uploads: Record<string, { lg: string; sm: string }> = {};
      for (let n = from; n <= to; n++) {
        const [lg, sm] = await Promise.all(["lg", "sm"].map((size) =>
          admin.storage.from("vault").createSignedUploadUrl(`${prefix}/p${n}-${size}`, { upsert: true })));
        if (!lg.data?.signedUrl || !sm.data?.signedUrl) throw new Error("couldn't sign uploads");
        uploads[n] = { lg: lg.data.signedUrl, sm: sm.data.signedUrl };
      }
      let out;
      try {
        out = await renderCall("/render", { job_id: job.job_id, uploads, ocr: true, keep: to < job.total }, 140_000);
      } catch (e) {
        // The service forgot the job (restart or 15-minute expiry): prepare again and carry on.
        if (/expired|prepare again/i.test((e as Error).message) && expiredRetries++ < 2) { job.job_id = ""; continue; }
        throw e;
      }
      const pages = (out.pages ?? []) as Array<{ n: number; width: number; height: number; text: string; ocr?: boolean }>;
      if (pages.length !== to - from + 1) throw new Error(`rendered ${pages.length}/${to - from + 1} pages`);
      const rows = pages.map((p) => ({ file_id: d.id, version: d.version, page_no: p.n, width: p.width, height: p.height, text: String(p.text ?? "").slice(0, 20000) }));
      const { error } = await admin.from("vault_file_pages").upsert(rows);
      if (error) throw error;
      job.low += rows.filter((r) => r.text.trim().length < 20).length;
      job.ocr_any = job.ocr_any || pages.some((p) => p.ocr);
      job.next = to + 1;
      // Show progress: the page count grows as chunks land.
      await save({ page_count: to });
    }
    await admin.from("vault_files").update({
      render_status: "ready", render_engine: "poppler-hd", page_count: job.total, low_text_pages: job.low, render_job: null,
      ocr_status: job.ocr_any ? "done" : "none",
      render_error: job.source_pages > MAX_PAGES ? `Only the first ${MAX_PAGES} pages are shown to investors.` : null,
    }).eq("id", d.id);
  } catch (e) {
    console.error("[dataroom-intel] render:", (e as Error).message);
    await admin.from("vault_files").update({
      render_status: "failed", render_job: null,
      render_error: d.kind === "pdf" ? "We couldn't prepare this file on our server. Try \"Prepare again\" on a computer." : "We couldn't convert this file. Export it to PDF and upload that instead.",
    }).eq("id", d.id);
  }
}

// ── Scheduled jobs (CRON_SECRET) ─────────────────────────────────────────────
/** Every 5 minutes: pick up server renders whose worker went quiet. */
async function resumeRenders(admin: SupabaseClient) {
  const quiet = new Date(Date.now() - 60_000).toISOString();
  const { data } = await admin.from("vault_files").select("id").eq("render_status", "processing")
    .not("render_job", "is", null).lt("render_started_at", quiet).limit(5);
  for (const r of data ?? []) later(continueRender(admin, r.id as string, false));
  return json({ resumed: (data ?? []).length });
}

/** Nightly: delete page images and voice notes of versions replaced more than 90 days ago.
 *  Page text and reading analytics stay. */
async function purgeOldRenders(admin: SupabaseClient) {
  const { data, error } = await admin.rpc("vault_stale_render_versions", { p_limit: 50 });
  if (error) throw error;
  let objects = 0;
  const rows = (data ?? []) as Array<{ user_id: string; file_id: string; version: number }>;
  for (const v of rows) {
    const paths: string[] = [];
    for (const prefix of [`${v.user_id}/renders/${v.file_id}/v${v.version}`, `${v.user_id}/voice/${v.file_id}/v${v.version}`]) {
      for (let offset = 0; ; offset += 1000) {
        const { data: list } = await admin.storage.from("vault").list(prefix, { limit: 1000, offset });
        for (const o of list ?? []) paths.push(`${prefix}/${o.name}`);
        if (!list || list.length < 1000) break;
      }
    }
    for (let i = 0; i < paths.length; i += 100) {
      const { error: rmErr } = await admin.storage.from("vault").remove(paths.slice(i, i + 100));
      if (rmErr) throw rmErr;
    }
    objects += paths.length;
    await admin.from("vault_file_pages").update({ voice_path: null, voice_seconds: null })
      .eq("file_id", v.file_id).eq("version", v.version).not("voice_path", "is", null);
    await admin.from("vault_file_versions").update({ renders_purged_at: new Date().toISOString() })
      .eq("file_id", v.file_id).eq("version", v.version);
  }
  return json({ versions: rows.length, objects });
}

async function ocr(admin: SupabaseClient, uid: string, b: Body) {
  const d = await renderableDoc(admin, uid, b.file_id);
  if (!renderService()) throw new HttpError(503, "Text recognition isn't switched on yet.");
  const { data: rows } = await admin.from("vault_file_pages").select("page_no,text").eq("file_id", d.id).eq("version", d.version).order("page_no");
  const pages = (rows ?? []).filter((r) => String(r.text ?? "").trim().length < 20).map((r) => r.page_no as number).slice(0, MAX_PAGES);
  if (!pages.length) return json({ pages: 0, message: "Every page already has readable text." });
  await admin.from("vault_files").update({ ocr_status: "running" }).eq("id", d.id);
  later((async () => {
    try {
      const { data: src } = await admin.storage.from("vault").createSignedUrl(d.storage_path, 900);
      if (!src?.signedUrl) throw new Error("original missing");
      const out = await renderCall("/ocr", { source_url: src.signedUrl, filename: d.filename, pages }, 300_000);
      let read = 0;
      for (const p of (out.pages ?? []) as Array<{ n: number; text: string }>) {
        const text = String(p.text ?? "").replace(/\s+/g, " ").trim().slice(0, 20000);
        if (!text) continue;
        read++;
        await admin.from("vault_file_pages").update({ text }).eq("file_id", d.id).eq("version", d.version).eq("page_no", p.n);
      }
      await admin.from("vault_files").update({ ocr_status: "done", low_text_pages: Math.max(0, pages.length - read) }).eq("id", d.id);
    } catch (e) {
      console.error("[dataroom-intel] ocr:", (e as Error).message);
      await admin.from("vault_files").update({ ocr_status: "failed" }).eq("id", d.id);
    }
  })());
  return json({ started: true, pages: pages.length });
}

// ── Verified revenue (Paystack) ──────────────────────────────────────────────
// The founder pastes a live secret key; we read monthly totals once and store only the
// totals. Investors see "verified via Paystack" with the months, never the key or customers.
async function verifyRevenue(admin: SupabaseClient, uid: string, b: Body) {
  const key = typeof b.secret_key === "string" ? b.secret_key.trim() : "";
  if (!/^sk_live_[A-Za-z0-9]{20,}$/.test(key)) {
    throw new HttpError(400, key.startsWith("sk_test_") ? "That's a test key: test payments aren't real revenue. Use your live secret key." : "Paste your Paystack live secret key (it starts with sk_live_).");
  }
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await admin.from("dataroom_verifications").select("id", { count: "exact", head: true }).eq("user_id", uid).gte("verified_at", since);
  if ((count ?? 0) >= 5) throw new HttpError(429, "You've verified several times today. Try again tomorrow.");
  const months = Math.min(12, Math.max(3, Math.floor(Number(b.months) || 6)));
  const now = new Date();
  const monthly: Array<{ month: string; currency: string; amount: number; count: number }> = [];
  for (let i = months; i >= 1; i--) { // completed months only: a half month looks like a drop
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 1) - 1);
    const q = new URLSearchParams({ from: start.toISOString(), to: end.toISOString() });
    const res = await fetch(`https://api.paystack.co/transaction/totals?${q}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) })
      .catch(() => { throw new HttpError(504, "Paystack didn't answer. Try again in a minute."); });
    if (res.status === 401) throw new HttpError(401, "Paystack didn't accept that key. Copy the live secret key from Settings → API Keys.");
    if (!res.ok) throw new HttpError(502, "Paystack didn't answer. Try again in a minute.");
    const j = await res.json();
    const month = start.toISOString().slice(0, 7);
    const byCur = (j?.data?.total_volume_by_currency ?? []) as Array<{ currency: string; amount: number }>;
    const txCount = Number(j?.data?.total_transactions ?? 0) || 0;
    if (!byCur.length) monthly.push({ month, currency: "NGN", amount: 0, count: txCount });
    for (const c of byCur) monthly.push({ month, currency: String(c.currency).slice(0, 3), amount: Math.round(Number(c.amount) || 0) / 100, count: txCount });
  }
  const f = await founder(admin, uid);
  const { data: row, error } = await admin.from("dataroom_verifications").insert({
    user_id: uid, provider: "paystack", account_label: f?.startup_name ?? null,
    period_start: monthly[0]?.month ? `${monthly[0].month}-01` : now.toISOString().slice(0, 10),
    period_end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).toISOString().slice(0, 10), monthly,
  }).select("*").single();
  if (error) throw error;
  return json({ verification: row });
}

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const body = (await req.json().catch(() => ({}))) as Body;
  // Scheduled jobs and render hand-offs authenticate with CRON_SECRET, not a user session.
  if (body.action === "resume_renders" || body.action === "purge_old_renders" || (body.action === "resume_render" && body.handoff === true)) {
    const denied = authenticateScheduledRequest(req);
    if (denied) return denied;
    const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
    try {
      if (body.action === "resume_renders") return await resumeRenders(admin);
      if (body.action === "purge_old_renders") return await purgeOldRenders(admin);
      if (!isUuid(body.file_id)) return json({ error: "file_id" }, 400);
      later(continueRender(admin, body.file_id as string, true));
      return json({ ok: true });
    } catch (e) {
      console.error("[dataroom-intel] job:", e);
      return json({ error: (e as Error).message }, 500);
    }
  }
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in first" }, 401);
  const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again" }, 401);
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  try {
    switch (body.action) {
      case "decks": return await decks(admin, user.id);
      case "import_deck": return await importDeck(admin, user.id, body);
      case "personas": return await personas(admin, user.id);
      case "preflight": return await preflight(admin, user.id, body);
      case "audit": return await audit(admin, user.id, body);
      case "shadow": return await shadow(admin, user.id, body);
      case "practice": return await practice(admin, user.id, body);
      case "changes": return await changes(admin, user.id, body);
      case "push_changes": return await pushChanges(admin, user.id, body);
      case "publish_update": return await publishUpdate(admin, user.id, body);
      case "identity": return await identity(admin, user.id, body);
      case "status": return await status(admin, user.id);
      case "import_url": return await importUrl(admin, user.id, body);
      case "server_render": return await serverRender(admin, user.id, body);
      case "resume_render": return await resumeRender(admin, user.id, body);
      case "ocr": return await ocr(admin, user.id, body);
      case "verify_revenue": return await verifyRevenue(admin, user.id, body);
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    if (e instanceof AiError) {
      console.error("[dataroom-intel] AI:", e.message);
      return json({ error: e.status === 429 ? "The AI is busy right now. Try again in a minute." : "The AI couldn't finish this. Try again in a moment." }, e.status === 429 ? 429 : 503);
    }
    console.error("[dataroom-intel]", e);
    return json({ error: "Something went wrong. Try again in a moment." }, 500);
  }
});
