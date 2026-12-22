// ── deck-doctor: Deck Doctor on Supabase ─────────────────────────────────────
// Signed-in founders only. The browser reads the PDF (text per slide, thumbnails in
// the founder's vault folder) and sends the slides here.
//   review {title, file_name, stage, slides:[{n,text,words,portrait,thumb,blocks?,pw?,ph?}], parent_id?,
//           source_kind? ("pdf" | "pptx" | "gslides"), source_path? (the .pptx in the founder's vault folder)}
//     The .pptx (or the PDF's text blocks) is kept with the review for Deck Rewrite.
//     1. Format check (free): not a pitch deck → reasons, nothing charged.
//     2. Each slide reviewed as an investor would (batches in parallel): its job, a
//        verdict, pushbacks with "replace this → with this", line edits.
//     3. Structure map against the standard order for the stage (in code).
//     4. Deck level: top 5 changes, numbers that don't match, drafts of missing slides.
//   8 credits (4 for a new version of a reviewed deck); refunded if the AI fails.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { loadFounderContext } from "../_shared/founder-context.ts";
import { aiChain, chainFromEnv } from "../_shared/ai.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { withErrorCode } from "../_shared/respond.ts";
import {
  cleanCard, cleanDeck, compareVersions, sameDeck, deckHealth, deckPrompt, formatCheck, jobLabel, REQUIRED, SLIDE_SYSTEM, slidesPrompt,
  structureMap, unspace, wordCount, type DeckLevel, type Job, type PageFacts, type SlideCard, type Stage,
} from "../_shared/deck-core.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("deck-doctor");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }

const COST = 8;
const VERSION_COST = 4;
const CHECKS_PER_HOUR = 15;
const CHECKS_PER_DAY = 40;
const BATCH = 3;          // slides per AI call (dense slides make big prompts)
const PARALLEL = 2;       // AI calls at once — more trips Groq's per-minute token limit
// Each Groq model has its own rate limit, so a busy model falls through to the next.
const CHAIN = () => chainFromEnv("DECK_DOCTOR_CHAIN",
  ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-20b", "anthropic:claude-haiku-5-5"]);

/** Run tasks with at most `limit` in flight, keeping order. */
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
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to review your deck", code: "auth_required" }, 401);
  const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === "review") return json(await review(admin, user.id, body));
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.error("deck-doctor", e);
    return json({ error: "Something went wrong. Nothing was charged." }, 500);
  }
});

const STAGE_IDS: Stage[] = ["pre_seed", "seed", "series_a"];
const round = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? Math.round(x * 10) / 10 : 0; };

async function review(admin: SupabaseClient, uid: string, b: any) {
  const stage: Stage = STAGE_IDS.includes(b.stage) ? b.stage : "seed";
  const title = String(b.title ?? "").trim().slice(0, 160) || "My deck";
  const rawSlides: any[] = Array.isArray(b.slides) ? b.slides.slice(0, 80) : [];
  const slides = rawSlides.map((s, i) => {
    const text = unspace(String(s?.text ?? "").replace(/\s+/g, " ")).trim().slice(0, 4000);
    const thumb = typeof s?.thumb === "string" && s.thumb.startsWith(`${uid}/deck-reviews/`) ? s.thumb.slice(0, 300) : null;
    // the PDF's text blocks (position, size, lines), measured in the browser, for the rewrite sheet
    const blocks = (Array.isArray(s?.blocks) ? s.blocks : []).slice(0, 30).map((k: any) => ({
      x: round(k?.x), y: round(k?.y), w: round(k?.w), h: round(k?.h), size: round(k?.size), bold: !!k?.bold,
      lines: (Array.isArray(k?.lines) ? k.lines : []).slice(0, 20).map((l: unknown) => String(l ?? "").slice(0, 300)),
    })).filter((k: { w: number; lines: string[] }) => k.w > 0 && k.lines.length);
    return { n: i + 1, text, words: wordCount(text), portrait: !!s?.portrait, thumb, ...(blocks.length ? { blocks, pw: round(s?.pw), ph: round(s?.ph) } : {}) };
  });
  const kind = ["pdf", "pptx", "gslides"].includes(b.source_kind) ? b.source_kind : "pdf";
  const sourcePath = typeof b.source_path === "string" && b.source_path.startsWith(`${uid}/deck-reviews/`) && /\.pptx$/i.test(b.source_path) && !b.source_path.includes("..")
    ? b.source_path.slice(0, 300) : kind === "gslides" && typeof b.source_path === "string" && /^gslides:[\w-]{10,100}$/.test(b.source_path) ? b.source_path : null;
  const base = { user_id: uid, title, file_name: String(b.file_name ?? "").slice(0, 200) || null, stage, page_count: slides.length, slides,
    source_kind: kind === "pptx" && !sourcePath ? "pdf" : kind, source_path: sourcePath };

  // 1. Format check — free, rate-limited.
  if (!(await allow(admin, { key: `hour:deck_check:${uid}`, limit: CHECKS_PER_HOUR, windowS: 3600 }, daily("deck_check", uid, CHECKS_PER_DAY)))) {
    throw new HttpError(429, "That's a lot of decks for now — take a breather and try again later.", "rate_limited");
  }
  await admin.from("ai_free_usage").insert({ user_id: uid, kind: "deck_check" });
  const format = formatCheck(slides as PageFacts[]);
  if (!format.is_deck) {
    const { data } = await admin.from("deck_reviews").insert({ ...base, status: "not_a_deck", result: { format } }).select("id").single();
    return { id: data?.id ?? null, status: "not_a_deck", format, charged: 0 };
  }

  // A new version of a deck this founder already reviewed is cheaper.
  let parent: { id: string; version: number; result: any } | null = null;
  if (typeof b.parent_id === "string") {
    const { data } = await admin.from("deck_reviews").select("id, version, result").eq("id", b.parent_id).eq("user_id", uid).eq("status", "done").maybeSingle();
    parent = data;
  }
  // Re-uploaded without saying so: match the latest review of the same deck (by its
  // name, version suffixes ignored) so the founder still sees what got better.
  let autoMatched = false;
  if (!parent && !b.parent_id && b.fresh !== true) {
    const since = new Date(Date.now() - 180 * 86_400_000).toISOString();
    const { data: recent } = await admin.from("deck_reviews").select("id, version, result, title, file_name").eq("user_id", uid).eq("status", "done")
      .gte("created_at", since).order("created_at", { ascending: false }).limit(20);
    const hit = (recent ?? []).find((r) => sameDeck({ title: r.title, file_name: r.file_name }, { title: String(b.title ?? ""), file_name: String(b.file_name ?? "") }));
    if (hit) { parent = { id: hit.id, version: hit.version, result: hit.result }; autoMatched = true; }
  }
  const cost = parent ? VERSION_COST : COST;
  const { error: spendErr } = await admin.rpc("sim_spend_credits", { _user: uid, _feature: "deck_doctor", _cost: cost });
  if (spendErr) {
    if (/insufficient_credits/.test(spendErr.message)) throw new HttpError(402, "No deck reviews left. Get Day Access (KES 100) for 2 deck reviews on the Packages page.", "insufficient_credits");
    throw new HttpError(500, "Couldn't start — nothing was charged");
  }
  const refund = (reason: string) => admin.rpc("sim_refund_credits", { _user: uid, _feature: "deck_doctor", _cost: cost, _reason: reason });

  try {
    const ctx = await founderContext(admin, uid);
    const deckText = slides.map((s) => s.text).join(" \n ");

    // 2. Slide by slide.
    const batches: typeof slides[] = [];
    for (let i = 0; i < slides.length; i += BATCH) batches.push(slides.slice(i, i + BATCH));
    const results = await pool(batches, PARALLEL, (batch) => slideBatch(stage, ctx.company, batch));
    const failed = results.filter((r) => !r).length;
    if (failed > batches.length / 2) {
      await refund("AI unavailable");
      throw new HttpError(503, "The reviewer is busy right now. You weren't charged — try again in a minute.", "unavailable");
    }
    const byN = new Map<number, unknown>();
    for (const r of results) for (const item of r ?? []) if (item && typeof item === "object") byN.set(Number((item as any).n), item);
    const cards: SlideCard[] = slides.map((s) => {
      const c = cleanCard(byN.get(s.n), s.n, s.text, deckText);
      if (!byN.has(s.n)) return { ...c, verdict: "fix", doing: "not reviewed", missing: ["We couldn't review this slide this time."] };
      if (format.walls.includes(s.n) && !c.edits.some((e) => e.issue === "wordy")) c.missing.unshift(`Too many words (${s.words}). Keep one message and under ~40 words.`);
      return c;
    });

    // 3. Structure.
    const map = structureMap(cards.map((c) => ({ n: c.n, jobs: c.jobs })), stage);
    const missing = map.rows.filter((r) => r.status === "missing").map((r) => r.job);

    // Ask check: what the deck asks for vs the Vault and the latest deal.
    const askSlides = cards.filter((c) => c.jobs.includes("ask")).map((c) => slides[c.n - 1].text).join(" ").slice(0, 600);
    const ask = { deck_text: askSlides, vault_usd: ctx.vaultAsk, deal: ctx.deal };
    const askLine = [
      ctx.vaultAsk ? `In their Vault the founder says they are raising USD ${ctx.vaultAsk.toLocaleString("en-US")}.` : "",
      ctx.deal?.amount ? `Their latest deal in the Deal Room is ${ctx.deal.currency} ${ctx.deal.amount.toLocaleString("en-US")} (${ctx.deal.instrument}).` : "",
    ].filter(Boolean).join(" ");

    // 4. Deck level.
    let deck: DeckLevel = { verdict: "", top_changes: [], consistency: [], drafts: [] };
    try {
      const outline = cards.map((c) => `${c.n}. ${c.jobs.map(jobLabel).join(" + ")}: ${slides[c.n - 1].text.slice(0, 220)}`).join("\n");
      const { text } = await aiChain(CHAIN(), [
        { role: "system", content: SLIDE_SYSTEM },
        { role: "user", content: deckPrompt({ stage, company: ctx.company, outline, missing: missing.map(jobLabel), ask: askLine }) },
      ], { maxTokens: 2500, temperature: 0.4, json: true, timeoutMs: 60_000, maxWaitS: 10 });
      deck = cleanDeck(parseJson(text), deckText + " " + ctx.company, missing as Job[], slides.length);
    } catch (e) {
      console.error("deck-doctor deck-level", e);
    }
    if (!deck.top_changes.length) {
      deck.top_changes = cards.filter((c) => c.verdict !== "works").flatMap((c) => c.pushbacks.slice(0, 1).map((p): DeckLevel["top_changes"][number] => ({ slide: c.n, change: p.to ? `Replace “${p.from}” with “${p.to}”` : p.prepare || p.question, why: p.why })))
        .concat(missing.map((j) => ({ slide: null, change: `Add a ${jobLabel(j)} slide`, why: `Investors at ${stage.replace("_", "-")} expect it.` }))).slice(0, 5);
    }

    const health = deckHealth(cards, map.rows, stage);
    const compare = parent?.result?.cards ? compareVersions(parent.result.cards as SlideCard[], cards) : null;
    const result = {
      schema: 1, stage, format, cards, map, deck, ask, health, compare,
      required: REQUIRED[stage], previous_health: parent?.result?.health ?? null, matched_previous: autoMatched,
    };
    const { data, error } = await admin.from("deck_reviews").insert({
      ...base, result, health, status: "done", charged: cost, version: parent ? parent.version + 1 : 1, parent_id: parent?.id ?? null,
    }).select("id, version, created_at").single();
    if (error) throw new Error(error.message);
    return { id: data.id, version: data.version, created_at: data.created_at, status: "done", charged: cost, ...result };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    await refund("review failed");
    throw e;
  }
}

async function slideBatch(stage: Stage, company: string, batch: Array<{ n: number; text: string }>): Promise<unknown[] | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { text } = await aiChain(CHAIN(), [
        { role: "system", content: SLIDE_SYSTEM },
        { role: "user", content: slidesPrompt({ stage, company, slides: batch.map((s) => ({ n: s.n, text: s.text.slice(0, 1200) })) }) },
      ], { maxTokens: 900 * batch.length, temperature: 0.4, json: true, timeoutMs: 60_000, maxWaitS: 10 });
      const r = parseJson(text) as { slides?: unknown } | unknown[] | null;
      const list = Array.isArray(r) ? r : Array.isArray((r as any)?.slides) ? (r as any).slides : null;
      if (list) return list;
    } catch (e) {
      console.error("deck-doctor batch", e instanceof Error ? e.message : e);
      if (attempt === 0) await new Promise((r) => setTimeout(r, 4000)); // let the per-minute limit recover
    }
  }
  return null;
}

async function founderContext(admin: SupabaseClient, uid: string) {
  const [{ data: vault }, { data: deals }, shared] = await Promise.all([
    admin.from("vault_identity").select("profile, dna").eq("user_id", uid).maybeSingle(),
    admin.from("deal_files").select("terms, updated_at").eq("user_id", uid).order("updated_at", { ascending: false }).limit(1),
    // the shared founder context: Vault facts with sources (Gee's ledger included), so the
    // deck is checked against the same numbers every other agent uses
    loadFounderContext(admin, uid).catch(() => null),
  ]);
  const p = (vault?.profile ?? {}) as Record<string, unknown>;
  const company = ["startup_name", "company_name", "one_liner", "tagline", "problem", "solution", "sector", "country", "stage", "description"]
    .map((k) => (typeof p[k] === "string" && p[k] ? `${k.replace("_", " ")}: ${p[k]}` : "")).filter(Boolean).join("; ").slice(0, 600)
    + (shared?.facts.length ? `\nVault facts: ${shared.facts.filter((f) => !["company_name", "sector", "stage", "country"].includes(f.key)).slice(0, 12).map((f) => `${f.label}: ${f.value.slice(0, 160)}`).join("; ")}`.slice(0, 1400) : "");
  const askRaw = Number((vault?.dna as Record<string, unknown> | null)?.fundraising_ask_usd);
  const t = (deals?.[0]?.terms ?? {}) as Record<string, unknown>;
  const amount = Number(t.amount);
  return {
    company,
    vaultAsk: Number.isFinite(askRaw) && askRaw > 0 ? askRaw : null,
    deal: Number.isFinite(amount) && amount > 0 ? { amount, currency: String(t.currency ?? "USD"), instrument: String(t.instrument ?? "") } : null,
  };
}
