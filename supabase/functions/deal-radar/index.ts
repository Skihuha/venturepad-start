// ── deal-radar: who invested in African startups, read from the news every day ─
// Scheduled (CRON_SECRET) or an admin:
//   run {limit}       → new funding articles from African tech news feeds (first page of each)
//   backfill {limit}  → older deal articles already in `deals`, read again for every
//                       investor, who led, and the investor staff quoted in them
// Each article: read once (deal_radar_seen), facts pulled by AI and kept only if the
// article really says them (cleanDeal), then written by deal_radar_ingest (SQL):
// company, deal, every investor with its role, people at the investors with their
// title and quote (investor_team), and new-fund news (fund_news).
// Manners: identifies itself, one request at a time, public pages only, no logins.
import { injectionSignals } from "../_shared/untrusted.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { aiChain, chainFromEnv } from "../_shared/ai.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { isAdminSession } from "../_shared/admin-check.ts";
import { allow } from "../_shared/rate-limit.ts";
import { logError } from "../_shared/error-log.ts";
import { htmlText } from "../_shared/investor-match.ts";
import { cleanDeal, dealPrompt, FUNDING_RE, isAfricaText, parseRss, retryDue, type FeedItem } from "../_shared/investor-edge.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("deal-radar");
const UA = "VenturePrepDealRadar/1.0 (+https://ventureprepservices.com; startup-funding research)";
const CHAIN = () => chainFromEnv("DEAL_RADAR_CHAIN", ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b", "groq:qwen/qwen3.8-27b"]);
// One deadline per run, feeds and articles included (Edge Functions stop at 150 s).
const BUDGET_MS = 105_000;   // + one AI call (≤ 38 s) after the last fetch
const OUT_OF_TIME = "out of time";
let deadline = Date.now() + BUDGET_MS;

// Same free public feeds the deal feed has used (africa: false = global source, needs an Africa mention).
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

const json = (body: unknown, status = 200) => new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { "Content-Type": "application/json" } });

// Some news sites are slow (weetracker.com often takes 15–40 s, and its host sometimes drops a
// request: Cloudflare 52x). Wait up to 30 s, and try once more after a failure that isn't the
// site saying no (4xx).
async function fetchOnce(url: string, accept: string, wait: number): Promise<{ text: string | null; why: string }> {
  const ms = Math.min(wait, deadline - Date.now());
  if (ms < 3_000) return { text: null, why: OUT_OF_TIME };
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: accept }, redirect: "follow", signal: AbortSignal.timeout(ms) });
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
async function alreadySeen(admin: SupabaseClient, urls: string[]): Promise<{ done: Set<string>; tries: Map<string, number> }> {
  const done = new Set<string>(), tries = new Map<string, number>();
  for (let i = 0; i < urls.length; i += 200) {
    const { data } = await admin.from("deal_radar_seen").select("url, outcome, tries, tried_at").in("url", urls.slice(i, i + 200));
    for (const r of (data ?? []) as { url: string; outcome: string; tries: number | null; tried_at: string | null }[]) {
      tries.set(r.url, r.tries ?? 1);
      if (!retryDue(r)) done.add(r.url);
    }
  }
  return { done, tries };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  // The scheduler's secret, or a signed-in admin.
  if (authenticateScheduledRequest(req) !== null) {
    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user || !(await isAdminSession(admin, user.id, authHeader))) return json({ error: "Not allowed" }, 403);
  }
  const body = await req.json().catch(() => ({}));
  const limit = Math.min(Math.max(Number(body.limit) || 20, 1), 40);
  // At most 6 runs an hour, whoever starts them (each run makes up to `limit` AI calls).
  if (!(await allow(admin, { key: "deal-radar:run", limit: 6, windowS: 3600 }))) return json({ error: "Too many runs this hour" }, 429);
  deadline = Date.now() + BUDGET_MS;
  try {
    const items = body.action === "backfill" ? await backfillItems(admin, limit) : await newItems(admin, limit);
    return json(await readAll(admin, items));
  } catch (e) {
    await logError("deal-radar", "run failed", String(e));
    return json({ error: "Deal radar failed" }, 500);
  }
});

type Item = FeedItem & { source: string };

/** New funding headlines from the feeds that we haven't read yet, newest first. */
async function newItems(admin: SupabaseClient, limit: number): Promise<Item[]> {
  const found: Item[] = [];
  // One request per site, all sites at once (a slow feed doesn't hold up the others).
  const feeds = await Promise.all(FEEDS.map(async (f) => ({ f, ...(await get(f.url, "application/rss+xml, application/xml, text/xml, */*", 25_000)) })));
  for (const { f, text: xml, why } of feeds) {
    if (!xml) { console.warn("deal-radar feed", f.source, why); continue; }
    for (const it of parseRss(xml)) {
      if (!FUNDING_RE.test(it.title)) continue;
      if (!f.africa && !isAfricaText(it.title)) continue;
      found.push({ ...it, source: f.source });
    }
  }
  const { done: seen } = await alreadySeen(admin, [...new Set(found.map((x) => x.link))]);
  const fresh = found.filter((x, i) => !seen.has(x.link) && found.findIndex((y) => y.link === x.link) === i);
  return fresh.sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? ""))).slice(0, limit);
}

/** Deal articles already on record that the radar hasn't read for people and co-investors. */
async function backfillItems(admin: SupabaseClient, limit: number): Promise<Item[]> {
  const { data } = await admin.from("deals").select("source_url, source_name, date_announced")
    .eq("status", "published").not("source_url", "is", null).order("date_announced", { ascending: false }).limit(1000);
  const rows = ((data ?? []) as { source_url: string; source_name: string | null; date_announced: string | null }[]).filter((r) => /^https?:\/\//.test(r.source_url));
  const out: Item[] = [];
  for (let i = 0; i < rows.length && out.length < limit; i += 200) {
    const batch = rows.slice(i, i + 200);
    const { done: s } = await alreadySeen(admin, batch.map((r) => r.source_url));
    for (const r of batch) {
      if (!s.has(r.source_url) && !out.some((x) => x.link === r.source_url)) out.push({ title: "", link: r.source_url, date: r.date_announced, source: r.source_name ?? new URL(r.source_url).hostname });
      if (out.length >= limit) break;
    }
  }
  return out;
}

async function readAll(admin: SupabaseClient, items: Item[]) {
  const started = Date.now();
  let deals = 0, funds = 0, people = 0, none = 0, unreadable = 0, fromFeed = 0, aiDown = false;
  const { tries } = await alreadySeen(admin, items.map((x) => x.link));
  for (const it of items) {
    if (deadline - Date.now() < 20_000) break;   // the rest are read next run
    const { text: html, why } = await get(it.link, "text/html");
    if (why === OUT_OF_TIME) break;
    let text = html ? htmlText(html) : "";
    // The page didn't load: the feed's own copy of the article is the next best source.
    if (text.length < 200 && (it.text ?? "").length >= 200) { text = it.text!; fromFeed++; }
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
    const d = cleanDeal(raw, `${title}\n${text}`, it.date);
    if (!d) {
      none++;
      await admin.from("deal_radar_seen").upsert({ url: it.link, source: it.source, outcome: "none", tried_at: new Date().toISOString(), detail: null });
      continue;
    }
    const { data, error } = await admin.rpc("deal_radar_ingest", { _url: it.link, _source: it.source, _p: d });
    if (error) {
      await logError("deal-radar", "ingest failed", { url: it.link, error: error.message });
      continue;   // not marked seen: tried again next run
    }
    const r = (data ?? {}) as { deal_id?: string | null; people?: number };
    if (d.kind === "deal") deals++; else funds++;
    people += r.people ?? 0;
    await admin.from("deal_radar_seen").upsert({ url: it.link, source: it.source, outcome: d.kind, deal_id: r.deal_id ?? null, people: r.people ?? 0, tried_at: new Date().toISOString(), detail: null });
  }
  return { articles: items.length, deals, funds, people, none, unreadable, from_feed: fromFeed, ai_down: aiDown, seconds: Math.round((Date.now() - started) / 1000) };
}
