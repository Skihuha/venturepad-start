// ── deal-radar: who invested in African startups, read from the news every day ─
// Scheduled (CRON_SECRET) or an admin:
//   run {limit}       → new funding articles from African tech news feeds (first page of each)
//   backfill {limit}  → articles of rounds already in `deals`, read again with extractor v2
//                       (roles, instrument, original currency, the words behind each fact),
//                       rounds with an unknown role first (deal_v2_reread_next)
//   companies {limit} → funded companies with thin profiles: the newest article and the company's
//                       own homepage are read, and the facts a profile needs are kept only with the
//                       words they came from (_shared/company-enrich.ts, company_enrich_apply)
//   types {limit}     → investors still typed "unknown" or with no head office country: the model
//                       types them and names the country from name, site and the articles' words;
//                       only sure answers are kept (_shared/investor-type.ts); recent leads first
//   fx                → exchange rates (fx_rates): today's, missing days back to March 2024,
//                       and one year of ECB rates back to 2015 per run; then rounds reported
//                       in other currencies get their dollar value (_shared/fx.ts). No AI.
//   sme {limit}       → the SME Support Centre funding-news list: every row kept
//                       (sme_funding_news), every site it cites noted (news_sources), and
//                       the articles not yet read, newest first. An article that's gone
//                       is read from the SME entry instead, and the deal keeps only its year.
//   feeds {limit}     → news sites without a known feed: look for one; busy sites with a
//                       working feed join the daily run (_shared/news-sources.ts)
//   history {limit}   → news sites' archives back to 2015 (history_sites): list a little more
//                       of each site, one year at a time, then read the next articles, years
//                       in turn (_shared/news-history.ts). A gone article (here or on the SME
//                       list) is read from its Internet Archive copy, which is then cited.
// The daily run reads every active feed in news_sources (FEEDS below if that can't be read).
// Each article: read once (deal_radar_seen), facts pulled by AI and kept only if the
// article really says them (cleanDeal), then written by deal_radar_ingest (SQL):
// company, deal, every investor with its role, people at the investors with their
// title and quote (investor_team), and new-fund news (fund_news).
// Manners: identifies itself, one request at a time, public pages only, no logins.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { injectionSignals } from "../_shared/untrusted.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { aiChain, chainFromEnv } from "../_shared/ai.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { isAdminSession } from "../_shared/admin-check.ts";
import { allow } from "../_shared/rate-limit.ts";
import { CURRENCY_API_FIRST, currencyApiUrls, daysBetween, frankfurterUrl, type FxRow, parseCurrencyApi, parseFrankfurter } from "../_shared/fx.ts";
import { nairobiDay } from "../_shared/tz.ts";
import { logError } from "../_shared/error-log.ts";
import { htmlText } from "../_shared/investor-match.ts";
import { cleanScopes, scopePrompt, type ScopeRow } from "../_shared/deal-scope.ts";
import { agreeCountries, cleanTypes, countryPrompt, typePrompt, type TypeRow } from "../_shared/investor-type.ts";
import { cleanCompany, companyPrompt, guessDomains, homeIsCompany, pickWebsite, siteDescription, withSiteFacts, type CompanyAnswer, type EnrichRow, type Source } from "../_shared/company-enrich.ts";
import { cleanDeal, dealPrompt, FUNDING_RE, isAfricaText, parseRss, retryDue, RETRY_TRIES, type FeedItem } from "../_shared/investor-edge.ts";
import { fetchTable } from "../_shared/sme-centre.ts";
import { cleanCohort, cohortPrompt, isCohortHeadline } from "../_shared/cohorts.ts";
import {
  feedCandidates, feedCheckDue, isFeed, shouldActivate, SME_NEWS_PAGE, smeDate, smeNews, smeSummary, type SmeNews,
} from "../_shared/news-sources.ts";
import {
  archiveCandidates, archiveUrl, type Candidate, cdxUrl, type Cursor, nextArchive, nextWp, parseCdx, parseWpPosts, sitemapCandidates, sitemapLocs, wantedMap, wpCandidates, wpPostsUrl,
} from "../_shared/news-history.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { serveWithCors } from "../_shared/cors.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
import { safeFetch } from "../_shared/safe-fetch.ts";
setAiAgent("deal-radar");
const UA = "VenturePrepDealRadar/1.0 (+https://ventureprepservices.com; startup-funding research)";
const CHAIN = () => chainFromEnv("DEAL_RADAR_CHAIN", ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b", "groq:qwen/qwen3.8-27b"]);
// One deadline per run, feeds and articles included (Edge Functions stop at 150 s).
const BUDGET_MS = 105_000;   // + one AI call (≤ 38 s) after the last fetch
const OUT_OF_TIME = "out of time";
let deadline = Date.now() + BUDGET_MS;

// The feeds before news_sources existed: used only if that table can't be read
// (africa: false = global source, needs an Africa mention).
const FEEDS: { url: string; source: string; africa: boolean }[] = [
  { url: "https://techcabal.com/tag/funding/feed/", source: "techcabal.com", africa: true },
  { url: "https://www.launchbaseafrica.com/feed/", source: "launchbaseafrica.com", africa: true },
  { url: "https://weetracker.com/feed/", source: "weetracker.com", africa: true },
  { url: "https://thecondia.com/feed/", source: "thecondia.com", africa: true },
  { url: "https://benjamindada.com/feed/", source: "benjamindada.com", africa: true },
  { url: "https://disrupt-africa.com/feed/", source: "disrupt-africa.com", africa: true },
  { url: "https://techbuild.africa/feed/", source: "techbuild.africa", africa: true },
  { url: "https://www.itnewsafrica.com/feed/", source: "itnewsafrica.com", africa: true },
  { url: "https://techpoint.africa/feed/", source: "techpoint.africa", africa: true },
  { url: "https://nairametrics.com/feed/", source: "nairametrics.com", africa: false },
  { url: "https://news.crunchbase.com/feed/", source: "news.crunchbase.com", africa: false },
];

// Admin › News sources calls this from the browser ("Run now"); the scheduler calls it directly.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Some news sites are slow (weetracker.com often takes 15–40 s, and its host sometimes drops a
// request: Cloudflare 52x). Wait up to 30 s, and try once more after a failure that isn't the
// site saying no (4xx).
async function fetchOnce(url: string, accept: string, wait: number): Promise<{ text: string | null; why: string }> {
  const ms = Math.min(wait, deadline - Date.now());
  if (ms < 3_000) return { text: null, why: OUT_OF_TIME };
  try {
    const res = await safeFetch(url, { headers: { "User-Agent": UA, Accept: accept }, signal: AbortSignal.timeout(ms) });
    if (!res.ok) { await res.body?.cancel(); return { text: null, why: `HTTP ${res.status}` }; }
    return { text: (await res.text()).slice(0, 1_500_000), why: "" };
  } catch (e) {
    return { text: null, why: (e as Error)?.name === "TimeoutError" ? `no answer in ${ms / 1000}s` : String((e as Error)?.message ?? e).slice(0, 120) };
  }
}
async function get(url: string, accept: string, ms = 30_000): Promise<{ text: string | null; why: string }> {
  const first = await fetchOnce(url, accept, ms);
  if (first.text !== null || /^HTTP 4/.test(first.why) || first.why === OUT_OF_TIME) return first;
  if (deadline - Date.now() < 15_000) return first;
  await new Promise((r) => setTimeout(r, 2_000));
  const again = await fetchOnce(url, accept, ms);
  return again.text !== null || again.why === OUT_OF_TIME ? again : { text: null, why: `${first.why}; then ${again.why}` };
}

/** Of these URLs, the ones already read (or given up on); unreadable ones come back when a retry is due. */
const SEEN_BATCH = 25;

async function alreadySeen(admin: SupabaseClient, urls: string[]): Promise<{ done: Set<string>; tries: Map<string, number> }> {
  const done = new Set<string>(), tries = new Map<string, number>();
  // Small batches: the URLs go in the request's address, and 200 long article
  // URLs made it too long, so nothing was found and every run re-read the same articles.
  for (let i = 0; i < urls.length; i += SEEN_BATCH) {
    const { data, error } = await admin.from("deal_radar_seen").select("url, outcome, tries, tried_at").in("url", urls.slice(i, i + SEEN_BATCH));
    if (error) throw new Error(`reading what was already read: ${error.message}`);
    for (const r of (data ?? []) as { url: string; outcome: string; tries: number | null; tried_at: string | null }[]) {
      tries.set(r.url, r.tries ?? 1);
      if (!retryDue(r)) done.add(r.url);
    }
  }
  return { done, tries };
}

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  // The scheduler's secret, or a signed-in admin.
  if (authenticateScheduledRequest(req) !== null) {
    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user || !(await isAdminSession(admin, user.id, authHeader))) return json({ error: "Not allowed" }, 403);
  }
  const body = await req.json().catch(() => ({}));
  const limit = Math.min(Math.max(Number(body.limit) || 20, 1), 40);
  if (body.action === "fx") {
    deadline = Date.now() + BUDGET_MS;
    try { return json(await fxRun(admin)); } catch (e) {
      await logError("deal-radar", "fx failed", String(e));
      return json({ error: "Exchange rates failed" }, 500);
    }
  }
  // At most 6 runs an hour of each kind, whoever starts them (each run makes up to `limit` AI
  // calls). Kinds count apart, so the frequent scope and types runs never starve news reading.
  const kind = ["feeds", "scope", "queue", "history", "sme", "backfill", "types", "companies"].includes(body.action) ? body.action : "run";
  if (!(await allow(admin, { key: `deal-radar:${kind}`, limit: 6, windowS: 3600 }))) return json({ error: "Too many runs this hour" }, 429);
  deadline = Date.now() + BUDGET_MS;
  try {
    if (body.action === "feeds") return json(await checkFeeds(admin, Math.min(limit, 30)));
    if (body.action === "scope") return json(await scopeRun(admin, Math.min(limit, 25)));
    if (body.action === "types") return json(await typesRun(admin, Math.min(limit, 25)));
    if (body.action === "companies") return json(await companiesRun(admin, Math.min(limit, 12)));
    if (body.action === "queue") {
      const q = await queueItems(admin, Math.min(limit, 15));
      const r = await readAll(admin, q);
      await markQueue(admin, q.map((x) => x.link));
      return json({ ...r, queued: q.length });
    }
    if (body.action === "history") {
      const h = await historyItems(admin, limit);
      return json({ ...(await readAll(admin, h.items)), listed: h.listed });
    }
    if (body.action === "sme") {
      const sme = await smeItems(admin, limit);
      return json({ ...(await readAll(admin, sme.items)), sme_rows: sme.rows, sources_updated: sme.sources });
    }
    const items = body.action === "backfill" ? await backfillItems(admin, limit) : await newItems(admin, limit);
    return json(await readAll(admin, items));
  } catch (e) {
    await logError("deal-radar", "run failed", String(e));
    return json({ error: "Deal radar failed" }, 500);
  }
});

/** sme: the SME entry behind this article (read instead of the article if the article is gone).
 *  year: an archive article's year (its Internet Archive copy is looked up near it). */
type Item = FeedItem & { source: string; sme?: SmeNews; year?: number; cohort?: boolean };
type Feed = { url: string; source: string; africa: boolean };

/** Active feeds from news_sources; the built-in list if the table can't be read or has none. */
async function activeFeeds(admin: SupabaseClient): Promise<{ feeds: Feed[]; fromTable: boolean }> {
  const { data, error } = await admin.from("news_sources").select("domain, feed_url, africa").eq("active", true).not("feed_url", "is", null);
  const rows = (data ?? []) as { domain: string; feed_url: string; africa: boolean }[];
  if (error || !rows.length) return { feeds: FEEDS, fromTable: false };
  return { feeds: rows.map((r) => ({ url: r.feed_url, source: r.domain, africa: r.africa })), fromTable: true };
}

/** New funding headlines from the feeds that we haven't read yet, newest first. */
async function newItems(admin: SupabaseClient, limit: number): Promise<Item[]> {
  const found: Item[] = [];
  const { feeds: list, fromTable } = await activeFeeds(admin);
  // One request per site, all sites at once (a slow feed doesn't hold up the others).
  const feeds = await Promise.all(list.map(async (f) => ({ f, ...(await get(f.url, "application/rss+xml, application/xml, text/xml, */*", 25_000)) })));
  const now = new Date().toISOString();
  const marks: Promise<unknown>[] = [];
  for (const { f, text: xml, why } of feeds) {
    let funding = 0;
    if (xml) {
      for (const it of parseRss(xml)) {
        // Programme cohorts (accelerators, competitions, grants) are read with their own prompt.
        const cohort = isCohortHeadline(it.title, f.africa);
        if (!FUNDING_RE.test(it.title) && !cohort) continue;
        if (!f.africa && !isAfricaText(it.title)) continue;
        funding++;
        found.push({ ...it, source: f.source, cohort });
      }
    } else console.warn("deal-radar feed", f.source, why);
    // What each site gave today, for Admin › News sources.
    if (fromTable) {
      marks.push(Promise.resolve(admin.from("news_sources").update(xml ? { last_read_at: now, last_error: null, funding_items: funding } : { last_error: why.slice(0, 200) })
        .eq("domain", f.source)));
    }
  }
  await Promise.all(marks);
  const { done: seen } = await alreadySeen(admin, [...new Set(found.map((x) => x.link))]);
  const fresh = found.filter((x, i) => !seen.has(x.link) && found.findIndex((y) => y.link === x.link) === i);
  return fresh.sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? ""))).slice(0, limit);
}

/** Deal articles already on record that the radar hasn't read for people and co-investors. */
/** Articles of rounds read before extractor v2, each once; a gone one is read from the Archive. */
async function backfillItems(admin: SupabaseClient, limit: number): Promise<Item[]> {
  const { data, error } = await admin.rpc("deal_v2_reread_next", { _limit: limit });
  if (error) throw new Error(`re-read list: ${error.message}`);
  return ((data ?? []) as { url: string; site: string; published_on: string | null }[]).map((r) => ({
    title: "", link: r.url, date: r.published_on, source: r.site,
    year: r.published_on ? Number(r.published_on.slice(0, 4)) : undefined,
  }));
}

// ── Exchange rates ───────────────────────────────────────────────────────────
async function fxSave(admin: SupabaseClient, rows: FxRow[]): Promise<number> {
  let n = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("fx_rates").upsert(rows.slice(i, i + 500), { onConflict: "day,currency" });
    if (error) throw new Error(`fx save: ${error.message}`);
    n += Math.min(500, rows.length - i);
  }
  return n;
}
async function currencyApiDay(day: string): Promise<FxRow[]> {
  for (const url of currencyApiUrls(day)) {
    const { text } = await get(url, "application/json", 20_000);
    const rows = text ? parseCurrencyApi(text) : [];
    if (rows.length) return rows;
  }
  return [];
}
async function fxRun(admin: SupabaseClient) {
  let saved = 0, days = 0;
  saved += await fxSave(admin, await currencyApiDay("latest"));
  // Missing days since the currency-api began, oldest gaps first, 15 a run.
  const { data: have } = await admin.from("fx_rates").select("day").eq("source", "currency-api").eq("currency", "KES")
    .gte("day", CURRENCY_API_FIRST).limit(5000);
  const got = new Set(((have ?? []) as { day: string }[]).map((r) => r.day));
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  for (const day of daysBetween(CURRENCY_API_FIRST, yesterday, 5000).filter((d) => !got.has(d)).slice(0, 15)) {
    if (deadline - Date.now() < 15_000) break;
    const rows = await currencyApiDay(day);
    if (rows.length) { saved += await fxSave(admin, rows); days++; }
  }
  // One year of ECB history per run, from 2015.
  let ecbYear: number | null = null;
  for (let y = 2015; y <= 2024 && ecbYear === null; y++) {
    const { count } = await admin.from("fx_rates").select("day", { count: "exact", head: true })
      .eq("source", "ecb").gte("day", `${y}-01-01`).lte("day", `${y}-12-31`);
    if (!count) ecbYear = y;
  }
  if (ecbYear !== null && deadline - Date.now() > 15_000) {
    const { text } = await get(frankfurterUrl(ecbYear), "application/json", 30_000);
    if (text) saved += await fxSave(admin, parseFrankfurter(text));
  }
  const { data: filled, error } = await admin.rpc("deals_fill_usd");
  if (error) throw new Error(`fill usd: ${error.message}`);
  return { saved, days, ecb_year: ecbYear, rounds_converted: filled ?? 0 };
}

async function readAll(admin: SupabaseClient, items: Item[]) {
  const started = Date.now();
  let deals = 0, funds = 0, cohorts = 0, people = 0, none = 0, unreadable = 0, fromFeed = 0, fromSmeEntry = 0, fromArchive = 0, aiDown = false;
  const { tries } = await alreadySeen(admin, items.map((x) => x.link));
  for (const it of items) {
    if (deadline - Date.now() < 20_000) break;   // the rest are read next run
    const { text: html, why } = await get(it.link, "text/html");
    if (why === OUT_OF_TIME) break;
    let text = html ? htmlText(html) : "";
    // The page didn't load: the feed's own copy of the article is the next best source.
    if (text.length < 200 && (it.text ?? "").length >= 200) { text = it.text!; fromFeed++; }
    // An SME-listed article that is gone (the site says no, or this was the last try):
    // read the SME entry instead. The deal then keeps only the entry's year.
    const lastTry = (tries.get(it.link) ?? 0) + 1 >= RETRY_TRIES || /^HTTP 4/.test(why);
    // An old article that is gone: its Internet Archive copy, cited as the source.
    let cite = it.link;
    // History articles are picked once (history_next skips anything read), so they get it on the first miss.
    if (text.length < 200 && ((lastTry && it.sme) || it.year)) {
      const copy = archiveUrl(it.link, it.year ?? it.sme?.year ?? null);
      const a = await get(copy, "text/html", 25_000);
      const t = a.text ? htmlText(a.text) : "";
      if (t.length >= 200) { text = t; cite = copy; fromArchive++; }
    }
    const fromSme = text.length < 200 && !!it.sme && lastTry;
    if (fromSme) { text = smeSummary(it.sme!); fromSmeEntry++; }
    if (text.length < 200) {
      unreadable++;
      const n = (tries.get(it.link) ?? 0) + 1;
      await admin.from("deal_radar_seen").upsert({
        url: it.link, source: it.source, outcome: "unreadable", tries: n, tried_at: new Date().toISOString(),
        detail: (why || (html ? "page has almost no text" : "no page")).slice(0, 200),
      });
      continue;
    }
    const title = it.title || (html?.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
    // An article that gives orders to AI tools is held, not read: what it names would go
    // into investor records every founder sees. Admins find it in deal_radar_seen (outcome "flagged").
    const orders = injectionSignals(`${title}\n${text}`);
    if (orders.length) {
      none++;
      await admin.from("deal_radar_seen").upsert({ url: it.link, source: it.source, outcome: "flagged", tried_at: new Date().toISOString(), detail: `held: instructions aimed at AI ("${orders[0].slice(0, 80)}")` });
      await logError("deal-radar", "article held: instructions aimed at AI", { url: it.link, signal: orders[0] });
      continue;
    }
    if (it.cohort) {
      const r = await readCohort(admin, it, title, text, cite);
      if (r === "ai_down") { aiDown = true; break; }
      if (r) cohorts++; else none++;
      continue;
    }
    let raw: unknown;
    try {
      const p = dealPrompt(title, text);
      const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }],
        { maxTokens: 1400, temperature: 0, json: true, timeoutMs: 30_000, maxWaitS: 8 });
      raw = parseJson(out.text);
    } catch (e) {
      // The AI is down or over its daily budget: stop, and read these next time.
      aiDown = true;
      await logError("deal-radar", "AI unavailable", String(e));
      break;
    }
    const d = cleanDeal(raw, `${title}\n${text}`, it.sme ? null : it.date);
    // SME-listed deals: the article's own date when it gives one, else the entry's year.
    let precision: "day" | "year" = "day";
    if (d && it.sme && (fromSme || !d.date) && smeDate(it.sme.year)) { d.date = smeDate(it.sme.year); precision = "year"; }
    // An archive article with no date of its own: the year it was listed under.
    if (d && !d.date && it.year) { d.date = `${it.year}-01-01`; precision = "year"; }
    // A round isn't announced after the article that reports it (a date with no year,
    // "15 September", was once read as the wrong year): the article's own date wins.
    if (d && d.date && it.date && /^\d{4}-\d{2}-\d{2}$/.test(it.date) && d.date > it.date) { d.date = it.date; precision = "day"; }
    if (!d) {
      none++;
      await admin.from("deal_radar_seen").upsert({ url: it.link, source: it.source, outcome: "none", tried_at: new Date().toISOString(), detail: fromSme ? "read from the funding-news list entry" : null });
      continue;
    }
    // The article's own site is the source people see, even when its text came from the list entry.
    const source = it.source;
    const { data, error } = await admin.rpc("deal_radar_ingest", { _url: cite, _source: source, _p: { ...d, date_precision: precision, extractor: "v2" } });
    if (error) {
      await logError("deal-radar", "ingest failed", { url: it.link, error: error.message });
      continue;   // not marked seen: tried again next run
    }
    const r = (data ?? {}) as { deal_id?: string | null; people?: number };
    if (d.kind === "deal") deals++; else funds++;
    people += r.people ?? 0;
    await admin.from("deal_radar_seen").upsert({ url: it.link, source, outcome: d.kind, deal_id: r.deal_id ?? null, people: r.people ?? 0, tried_at: new Date().toISOString(),
      detail: fromSme ? `article unreachable (${why || "no text"}): read from the funding-news list entry`.slice(0, 200)
        : cite !== it.link ? `article unreachable (${why || "no text"}): read from the Internet Archive copy` .slice(0, 200) : null });
  }
  return { articles: items.length, deals, funds, cohorts, people, none, unreadable, from_feed: fromFeed, from_sme_entry: fromSmeEntry, from_archive: fromArchive, ai_down: aiDown, seconds: Math.round((Date.now() - started) / 1000) };
}

/** A programme article: the startups it names, kept apart from rounds. null = nothing kept. */
async function readCohort(admin: SupabaseClient, it: Item, title: string, text: string, cite: string): Promise<number | null | "ai_down"> {
  let raw: unknown;
  try {
    const p = cohortPrompt(title, text);
    const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }],
      { maxTokens: 2500, temperature: 0, json: true, timeoutMs: 40_000, maxWaitS: 8 });
    raw = parseJson(out.text);
  } catch (e) {
    await logError("deal-radar", "AI unavailable", String(e));
    return "ai_down";
  }
  const c = cleanCohort(raw, `${title}\n${text}`, it.date && /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? it.date : null);
  if (!c) {
    await admin.from("deal_radar_seen").upsert({ url: it.link, source: it.source, outcome: "none", tried_at: new Date().toISOString(), detail: "programme headline: no startups named" });
    return null;
  }
  const { data, error } = await admin.rpc("cohort_ingest", { _url: cite, _source: it.source, _p: c });
  if (error) {
    await logError("deal-radar", "cohort ingest failed", { url: it.link, error: error.message });
    return null;   // not marked seen: tried again next run
  }
  const n = Number((data as { companies?: number } | null)?.companies ?? 0);
  await admin.from("deal_radar_seen").upsert({ url: it.link, source: it.source, outcome: "cohort", tried_at: new Date().toISOString(),
    detail: `${c.programme}: ${n} startups`.slice(0, 200) });
  return n;
}

// ── SME Support Centre funding-news list ─────────────────────────────────────
/** Keeps every row, updates the sites it cites, and returns the articles not read yet (newest first). */
async function smeItems(admin: SupabaseClient, limit: number): Promise<{ items: Item[]; rows: number; sources: number }> {
  const table = await fetchTable(SME_NEWS_PAGE);
  const thisYear = new Date().getUTCFullYear();
  const rows = table.map((r) => smeNews(r, thisYear)).filter((n): n is SmeNews => !!n);
  if (!rows.length) throw new Error("SME funding-news list is empty");
  const now = new Date().toISOString();
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("sme_funding_news").upsert(rows.slice(i, i + 500).map((n) => ({ ...n, last_seen: now })), { onConflict: "sme_id" });
    if (error) throw new Error(`saving SME rows: ${error.message}`);
  }
  const { data: changed } = await admin.rpc("news_sources_from_sme");
  // Newest first; each article once (two rows can cite the same article).
  const ordered = [...rows].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || b.sme_id - a.sme_id)
    .filter((n, i, all) => all.findIndex((m) => m.url === n.url) === i);
  const items: Item[] = [];
  for (let i = 0; i < ordered.length && items.length < limit; i += 200) {
    const batch = ordered.slice(i, i + 200);
    const { done } = await alreadySeen(admin, batch.map((n) => n.url));
    for (const n of batch) {
      if (done.has(n.url)) continue;
      items.push({ title: "", link: n.url, date: null, source: n.domain, sme: n });
      if (items.length >= limit) break;
    }
  }
  return { items, rows: rows.length, sources: Number(changed ?? 0) };
}

// ── History: news sites' archives back to 2015 ──────────────────────────────
type HistorySite = { domain: string; africa: boolean; method: string | null; cursor: Cursor | null; found: number; listed_pages: number };
const LIST_UNTIL_MS = 45_000;   // listing stops with this much of the run left; the rest is for reading

/** A WordPress API page: the posts, and how many pages the year has (X-WP-TotalPages). */
async function wpPage(url: string): Promise<{ posts: ReturnType<typeof parseWpPosts>; total: number | null; why: string }> {
  const ms = Math.min(30_000, deadline - Date.now());
  if (ms < 3_000) return { posts: null, total: null, why: OUT_OF_TIME };
  try {
    const res = await safeFetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(ms) });
    const body = (await res.text()).slice(0, 3_000_000);
    // Past the last page WordPress answers 400 rest_post_invalid_page_number: the year is done.
    if (res.status === 400 && /invalid_page_number/.test(body)) return { posts: [], total: 0, why: "" };
    if (!res.ok) return { posts: null, total: null, why: `HTTP ${res.status}` };
    const total = Number(res.headers.get("x-wp-totalpages"));
    return { posts: parseWpPosts(body), total: Number.isFinite(total) && total >= 0 && res.headers.has("x-wp-totalpages") ? total : null, why: "" };
  } catch (e) {
    return { posts: null, total: null, why: (e as Error)?.name === "TimeoutError" ? "no answer" : String((e as Error)?.message ?? e).slice(0, 120) };
  }
}

/** First visit: the WordPress posts API if the site has one, else its sitemaps. */
async function startSite(site: HistorySite): Promise<{ cursor: Cursor; error: string | null }> {
  const probe = await wpPage(wpPostsUrl(site.domain, 2015, 1));
  if (probe.posts) return { cursor: { method: "wp", year: 2015, page: 1 }, error: null };
  for (const path of ["/sitemap_index.xml", "/sitemap.xml", "/wp-sitemap.xml", "/post-sitemap.xml"]) {
    const { text } = await get(`https://${site.domain}${path}`, "application/xml, text/xml, */*", 20_000);
    if (!text) continue;
    const { index, locs } = sitemapLocs(text);
    if (!locs.length) continue;
    return { cursor: { method: "sitemap", maps: index ? locs.filter(wantedMap) : [`https://${site.domain}${path}`], i: 0 }, error: null };
  }
  // The site refuses us or has neither: list it from the Internet Archive's captures.
  return { cursor: { method: "archive", year: 2015, month: 1 }, error: `no posts API (${probe.why || "not a list"}) and no sitemap: listing from the Internet Archive` };
}

/** One step of listing a site: one API page or one sitemap. */
async function listStep(site: HistorySite): Promise<{ cursor: Cursor | null; found: Candidate[]; error: string | null }> {
  const c = site.cursor!;
  if (c.method === "wp") {
    const r = await wpPage(wpPostsUrl(site.domain, c.year, c.page));
    if (!r.posts) return { cursor: c, found: [], error: `posts API ${c.year} p${c.page}: ${r.why || "not a list"}` };
    return { cursor: nextWp(c, r.posts.length > 0, r.total), found: wpCandidates(r.posts, c.year, site.africa), error: null };
  }
  if (c.method === "sitemap") {
    if (c.i >= c.maps.length) return { cursor: null, found: [], error: null };
    const { text, why } = await get(c.maps[c.i], "application/xml, text/xml, */*", 25_000);
    if (!text) return { cursor: { ...c, i: c.i + 1 }, found: [], error: `${c.maps[c.i]}: ${why}` };
    const { index, locs } = sitemapLocs(text);
    // A sitemap inside a sitemap: list its children after the current ones.
    if (index) return { cursor: { method: "sitemap", maps: [...c.maps, ...locs.filter(wantedMap).filter((u) => !c.maps.includes(u))], i: c.i + 1 }, found: [], error: null };
    const next: Cursor = { ...c, i: c.i + 1 };
    return { cursor: next.i >= c.maps.length ? null : next, found: sitemapCandidates(locs, site.africa), error: null };
  }
  if (c.method === "archive") {
    const { text, why } = await get(cdxUrl(site.domain, c.year, c.month), "application/json", 30_000);
    const rows = text === null ? null : parseCdx(text);
    // The Archive is busy or slow now and then: keep the month and try it next run.
    if (!rows) return { cursor: c, found: [], error: `archive ${c.year}-${c.month}: ${why || "not a list"}` };
    return { cursor: nextArchive(c), found: archiveCandidates(rows, site.domain, site.africa), error: null };
  }
  return { cursor: null, found: [], error: null };
}

/** How many articles the history run may read now: it uses the day's spare AI calls only
 *  (HISTORY_AI_DAILY, default 1800, inside the background budget of 2000), so founders' tools always have room. */
async function historyAllowance(admin: SupabaseClient, limit: number): Promise<number> {
  const ceiling = Number(Deno.env.get("HISTORY_AI_DAILY") ?? "1800") || 1800;
  const { count, error } = await admin.from("ai_calls").select("id", { count: "exact", head: true })
    .gte("created_at", `${nairobiDay()}T00:00:00+03:00`);
  if (error) return Math.min(limit, 10);
  return Math.max(0, Math.min(limit, ceiling - (count ?? 0)));
}

/** List a little more of every unfinished site (in turn), then hand back the next articles to read. */
async function historyItems(admin: SupabaseClient, limit: number): Promise<{ items: Item[]; listed: number }> {
  const { data, error } = await admin.from("history_sites").select("domain, africa, method, cursor, found, listed_pages")
    .eq("active", true).is("finished_at", null).order("last_run_at", { ascending: true, nullsFirst: true }).limit(50);
  if (error) throw new Error(`history sites: ${error.message}`);
  let listed = 0;
  for (const site of (data ?? []) as HistorySite[]) {
    if (deadline - Date.now() < LIST_UNTIL_MS) break;
    let err: string | null = null, found = 0, pages = 0;
    if (!site.cursor) {
      const s = await startSite(site);
      site.cursor = s.cursor; site.method = s.cursor.method; err = s.error;
    }
    // A few steps per site per run, so every site moves forward.
    for (let step = 0; step < 3 && site.cursor && site.cursor.method !== "none" && deadline - Date.now() >= LIST_UNTIL_MS; step++) {
      const r = await listStep(site);
      pages++;
      if (r.error) { err = r.error; if (r.cursor === site.cursor) break; }
      if (r.found.length) {
        const rows = r.found.map((x) => ({ ...x, domain: site.domain }));
        const { data: added, error: e } = await admin.from("history_articles").upsert(rows, { onConflict: "url", ignoreDuplicates: true }).select("url");
        if (e) { err = `saving: ${e.message}`; break; }
        found += added?.length ?? 0;
      }
      site.cursor = r.cursor;
    }
    listed += found;
    // A sitemap that gave no dated articles at all (addresses without the year): try the Archive.
    if (!site.cursor && site.method === "sitemap" && site.found + found === 0) {
      site.cursor = { method: "archive", year: 2015, month: 1 }; site.method = "archive";
    }
    const finished = !site.cursor || site.cursor.method === "none";
    await admin.from("history_sites").update({
      method: site.method, cursor: site.cursor, found: site.found + found, listed_pages: site.listed_pages + pages,
      last_run_at: new Date().toISOString(), last_error: err?.slice(0, 300) ?? null,
      ...(finished ? { finished_at: new Date().toISOString() } : {}),
    }).eq("domain", site.domain);
  }
  const allowed = await historyAllowance(admin, limit);
  if (!allowed) return { items: [], listed };
  const { data: next, error: e2 } = await admin.rpc("history_next", { _limit: allowed });
  if (e2) throw new Error(`history next: ${e2.message}`);
  const items = ((next ?? []) as { url: string; domain: string; year: number; title: string | null; published_on: string | null }[])
    .map((r) => ({ title: r.title ?? "", link: r.url, date: r.published_on, source: r.domain, year: r.year, cohort: !!r.title && isCohortHeadline(r.title, true) }));
  return { items, listed };
}

// ── Looking for news sites' feeds ────────────────────────────────────────────
async function checkFeeds(admin: SupabaseClient, limit: number) {
  const { data } = await admin.from("news_sources").select("domain, kind, feed_status, feed_checked_at, sme_articles, last_year")
    .in("kind", ["news", "unsorted"]).is("feed_url", null).in("feed_status", ["unchecked", "failed", "none"])
    .order("sme_articles", { ascending: false }).limit(500);
  const due = ((data ?? []) as { domain: string; kind: string; feed_status: string; feed_checked_at: string | null; sme_articles: number; last_year: number | null }[])
    .filter((s) => feedCheckDue(s)).slice(0, limit);
  let found = 0, none = 0, failed = 0, activated = 0;
  // Six sites at a time; each site's addresses one after another (polite, and stops at the first feed).
  for (let i = 0; i < due.length; i += 6) {
    if (deadline - Date.now() < 20_000) break;
    await Promise.all(due.slice(i, i + 6).map(async (s) => {
      let feed: string | null = null, answered = false;
      for (const url of feedCandidates(s.domain)) {
        const r = await fetchOnce(url, "application/rss+xml, application/xml, text/xml, */*", 12_000);
        if (r.why === OUT_OF_TIME) return;
        if (r.text !== null || /^HTTP 4/.test(r.why)) answered = true;
        if (isFeed(r.text)) { feed = url; break; }
      }
      const on = !!feed && shouldActivate(s);
      if (feed) found++; else if (answered) none++; else failed++;
      if (on) activated++;
      await admin.from("news_sources").update({
        feed_url: feed, feed_status: feed ? "ok" : answered ? "none" : "failed", feed_checked_at: new Date().toISOString(),
        ...(on ? { active: true } : {}),
      }).eq("domain", s.domain);
    }));
  }
  return { checked: found + none + failed, found, none, failed, activated, waiting: Math.max(0, due.length - (found + none + failed)) };
}

// ── Scope: is each stored round a startup round, an exit, or not ours to count? ──
/** One model call for up to `limit` unchecked rounds (biggest first); answers stored by SQL. */
async function scopeRun(admin: SupabaseClient, limit: number) {
  const { data, error } = await admin.rpc("deal_scope_next", { _n: limit });
  if (error) throw new Error(`scope list: ${error.message}`);
  const rows = (data ?? []) as ScopeRow[];
  if (!rows.length) return { checked: 0, left: 0 };
  let raw: unknown;
  try {
    const p = scopePrompt(rows);
    const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }],
      { maxTokens: 2000, temperature: 0, json: true, timeoutMs: 40_000, maxWaitS: 8 });
    raw = parseJson(out.text);
  } catch (e) {
    await logError("deal-radar", "scope: AI unavailable", String(e));
    return { checked: 0, ai_down: true };
  }
  const answers = cleanScopes(raw, rows);
  const { data: applied, error: e2 } = await admin.rpc("deal_scope_apply", { _rows: answers });
  if (e2) throw new Error(`scope apply: ${e2.message}`);
  return { asked: rows.length, answered: answers.length, ...(applied as Record<string, unknown>) };
}

// ── Investor types: unknown investors typed by the model (sure answers only) ──
async function typesRun(admin: SupabaseClient, limit: number) {
  const { data, error } = await admin.rpc("investor_type_next", { _n: limit });
  if (error) throw new Error(`types list: ${error.message}`);
  const rows = (data ?? []) as TypeRow[];
  if (!rows.length) return { typed: 0, left: 0 };
  let raw: unknown;
  try {
    const p = typePrompt(rows);
    const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }],
      { maxTokens: 3000, temperature: 0, json: true, timeoutMs: 40_000, maxWaitS: 8 });
    raw = parseJson(out.text);
  } catch (e) {
    await logError("deal-radar", "types: AI unavailable", String(e));
    return { typed: 0, ai_down: true };
  }
  let answers = cleanTypes(raw, rows);
  const countriesSure = answers.filter((x) => x.country_sure).length;
  // Countries need a second opinion that never saw the articles (they name the startup's country).
  const toCheck = rows.filter((r) => answers.some((x) => x.id === r.id && x.country_sure));
  if (toCheck.length) {
    let second: unknown = null;
    try {
      const p = countryPrompt(toCheck);
      const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }],
        { maxTokens: 1500, temperature: 0, json: true, timeoutMs: 40_000, maxWaitS: 8 });
      second = parseJson(out.text);
    } catch (e) {
      await logError("deal-radar", "types: country check unavailable", String(e));
    }
    answers = agreeCountries(answers, second);
  }
  const countriesKept = answers.filter((x) => x.country_sure).length;
  const { data: applied, error: e2 } = await admin.rpc("investor_type_apply", { _rows: answers, _ids: rows.map((r) => r.id) });
  if (e2) throw new Error(`types apply: ${e2.message}`);
  // countries_sure: first call's sure countries; countries_kept: those the second opinion confirmed.
  return { asked: rows.length, answered: answers.length, countries_sure: countriesSure, countries_kept: countriesKept, ...(applied as Record<string, unknown>) };
}

// ── Company profiles: the newest article and the homepage, facts kept with their words ──
const regionName = (cc: string) => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(cc.toUpperCase()) ?? cc; } catch { return cc; } };
async function companiesRun(admin: SupabaseClient, limit: number) {
  const { data, error } = await admin.rpc("company_enrich_next", { _n: limit });
  if (error) throw new Error(`companies list: ${error.message}`);
  const rows = (data ?? []) as EnrichRow[];
  if (!rows.length) return { read: 0, left: 0 };
  const answers: CompanyAnswer[] = [], asked: string[] = [];
  let sites = 0, guessed = 0, noText = 0, aiDown = false;
  for (const row of rows) {
    if (deadline - Date.now() < 25_000) break;   // the rest are read next run
    asked.push(row.id);
    const sources: Source[] = [];
    let website = row.website;
    for (const url of row.urls ?? []) {
      const { text: html, why } = await get(url, "text/html", 20_000);
      if (why === OUT_OF_TIME) break;
      const text = html ? htmlText(html) : "";
      if (text.length < 200 || injectionSignals(text).length) continue;
      sources.push({ label: "article", url, text });
      website ??= pickWebsite(row.name, html!, url);
      break;
    }
    // No link in the article: try the likely domains, kept only when the homepage is clearly the company.
    let guessedHtml: string | null = null;
    let siteDesc: string | null = null, siteUrl: string | null = null;
    if (!website && sources.length) {
      const place = row.hq_country ? [regionName(row.hq_country)] : [];
      for (const home of guessDomains(row.name, row.hq_country)) {
        if (deadline - Date.now() < 40_000) break;
        const { text: html } = await get(home, "text/html", 8_000);
        if (html && homeIsCompany(row.name, html, place)) { website = home; guessedHtml = html; guessed++; break; }
      }
    }
    if (website && deadline - Date.now() > 30_000) {
      const home = website.startsWith("http") ? website : `https://${website}`;
      const { text: html } = guessedHtml ? { text: guessedHtml } : await get(home, "text/html", 15_000);
      const meta = html ? siteDescription(html) ?? "" : "";
      const text = html ? `${meta} ${htmlText(html)}`.trim() : "";
      if (text.length >= 120 && !injectionSignals(text).length) {
        sources.push({ label: "website", url: home, text }); sites++;
        if (meta) { siteDesc = meta; siteUrl = home; }
      }
    }
    if (!sources.length) { noText++; continue; }
    try {
      const p = companyPrompt({ ...row, website }, sources);
      const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }],
        { maxTokens: 1500, temperature: 0, json: true, timeoutMs: 30_000, maxWaitS: 8 });
      // row.website is what was on file; website is what we found and checked by name.
      answers.push(withSiteFacts(cleanCompany(parseJson(out.text), { ...row, website }, sources), row, website, siteDesc, siteUrl));
    } catch (e) {
      await logError("deal-radar", "companies: AI unavailable", String(e));
      aiDown = true;
      asked.pop();   // not counted as a try
      break;
    }
  }
  if (!asked.length) return { read: 0, ai_down: aiDown };
  const { data: applied, error: e2 } = await admin.rpc("company_enrich_apply", { _rows: answers, _ids: asked });
  if (e2) throw new Error(`companies apply: ${e2.message}`);
  return { asked: asked.length, answered: answers.length, sites_read: sites, sites_guessed: guessed, no_text: noText, ai_down: aiDown, ...(applied as Record<string, unknown>) };
}

// ── Articles queued by a person or by a recall-test miss ─────────────────────
async function queueItems(admin: SupabaseClient, limit: number): Promise<Item[]> {
  const { data, error } = await admin.from("deal_read_queue").select("url, source").is("read_at", null)
    .order("added_at", { ascending: true }).limit(limit);
  if (error) throw new Error(`read queue: ${error.message}`);
  return ((data ?? []) as { url: string; source: string | null }[]).map((r) => ({
    title: "", link: r.url, date: null, source: r.source || (() => { try { return new URL(r.url).hostname.replace(/^www\./, ""); } catch { return "link"; } })(),
  }));
}

/** What reading each queued article gave (from deal_radar_seen), so the recall list can show it. */
async function markQueue(admin: SupabaseClient, urls: string[]) {
  if (!urls.length) return;
  const { data } = await admin.from("deal_radar_seen").select("url, outcome, tried_at").in("url", urls);
  const seen = new Map(((data ?? []) as { url: string; outcome: string }[]).map((r) => [r.url, r.outcome]));
  const now = new Date().toISOString();
  await Promise.all(urls.filter((u) => seen.has(u)).map((u) =>
    admin.from("deal_read_queue").update({ read_at: now, outcome: seen.get(u) }).eq("url", u)));
}
