// ── opportunities-feeds ─────────────────────────────────────────────────────
// Daily job (call with CRON_SECRET). Pulls current funding opportunities from
// public opportunity-site RSS feeds and adds the startup-relevant ones.
//   1. read each feed, keep items about startups / founders / SMEs
//      (scholarships, jobs, internships, degrees and conferences are skipped)
//   2. the deadline is read from the item's own text ("Deadline: 15 December 2026");
//      nothing is guessed
//   3. AI (when a key is set) names the organisation, type, countries and sectors;
//      the organisation is kept only if those exact words appear in the item
//   4. publish as 'open' only when: deadline is at least 2 days away AND an official
//      apply link (off the feed's own site) answers. Otherwise -> needs_review.
//   Items already stored (same source_url) are never re-added.
// SME Support Centre: POST {"source":"sme"} (own daily schedule) reads the
// sme-supportcentre.com funding table (curated, updated weekly) — see runSme().
// LinkedIn: scripts/linkedin_opportunities.py (run on an admin's own computer with
// their own LinkedIn session) POSTs {"posts": [...]} here with the service-role key;
// those posts go through exactly the same checks instead of the RSS feeds.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { aiChat } from "../_shared/ai.ts";
import { timingSafeEqual } from "node:crypto";
import { duplicateCalls, fetchTable, fundingTitle, type ListedCall, SME_FUNDING_PAGE, smeFunding, type SmeFunding } from "../_shared/sme-centre.ts";
import { nairobiDay } from "../_shared/tz.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
import { safeFetch } from "../_shared/safe-fetch.ts";
setAiAgent("opportunities-feeds");
// WordPress feeds show 10 posts per page, so read a few pages of each, plus the
// sites' entrepreneurship categories (most relevant, so read deeper).
const SITES = [
  "https://www.opportunitiesforafricans.com",
  "https://opportunitydesk.org",
  "https://www.opportunitiesforyouth.org",
  "https://opportunitiescorners.com",
];
const CATEGORY_FEEDS = [
  "https://www.opportunitiesforafricans.com/category/entrepreneurship/feed/",
  "https://www.opportunitiesforafricans.com/category/business-competitions/feed/",
  "https://www.opportunitiesforafricans.com/category/grants/feed/",
  "https://opportunitydesk.org/category/entrepreneurship/feed/",
  "https://opportunitydesk.org/category/grants/feed/",
  "https://www.opportunitiesforyouth.org/category/entrepreneurship/feed/",
];
const FEEDS = [
  ...SITES.flatMap((s) => [1, 2, 3].map((p) => `${s}/feed/${p > 1 ? `?paged=${p}` : ""}`)),
  ...CATEGORY_FEEDS.flatMap((f) => [1, 2, 3, 4].map((p) => `${f}${p > 1 ? `?paged=${p}` : ""}`)),
];

const KEEP = /\b(start-?ups?|entrepreneur\w*|founders?|accelerat\w+|incubat\w+|venture|smes?|small businesses|innovation (?:challenge|prize|fund)|pitch|seed fund\w*|business plan|social enterprise\w*|equity-free|non-dilutive)\b/i;
const DROP = /\b(scholarships?|internships?|vacanc\w+|jobs?\b|master'?s|mba|phd|doctoral|undergraduate|postgraduate|essay|conference|summit|webinar|volunteer\w*|exchange program\w*|training course|online course|writing contest|photography)\b/i;

const MONTHS = ["january","february","march","april","may","june","july","august","september","october","november","december"];
const MON_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";

const decode = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&#8217;|&#039;|&rsquo;/g, "'").replace(/&#8211;|&#8212;|&ndash;|&mdash;/g, "-")
  .replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&amp;|&#038;/g, "&").replace(/&#124;/g, "|").replace(/&nbsp;|&#160;/g, " ")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const strip = (html: string) => decode(html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return m ? decode(m[1]).trim() : "";
};

interface FeedItem { title: string; link: string; html: string; text: string; categories: string[]; feed: string; published: number }

function parseFeed(xml: string, feed: string): FeedItem[] {
  const out: FeedItem[] = [];
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const it = m[0];
    const html = tag(it, "content:encoded") || tag(it, "description");
    const title = strip(tag(it, "title"));
    const link = strip(tag(it, "link"));
    if (!title || !link) continue;
    const categories = [...it.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/gi)].map((c) => strip(c[1]));
    const published = Date.parse(strip(tag(it, "pubDate"))) || 0;
    out.push({ title, link, html, text: strip(html), categories, feed, published });
  }
  return out;
}

function toIso(y: number, m: number, d: number): string | null {
  if (!(y >= 2020 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return dt.toISOString().slice(0, 10);
}
const monthNo = (s: string) => MONTHS.findIndex((f) => f.startsWith(s.toLowerCase().replace(".", "").slice(0, 3))) + 1;

// First date written right after a deadline phrase. Returns null when the text has none.
export function findDeadline(text: string): { date: string; quote: string } | null {
  const cue = /(deadline|closing date|applications? (?:close|closes|due)|apply (?:by|before)|submission deadline|closes on|due date)/gi;
  for (const c of text.matchAll(cue)) {
    const win = text.slice(c.index!, c.index! + 120);
    const pats: [RegExp, (m: RegExpExecArray) => string | null][] = [
      [new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON_RE},?\\s+(20\\d\\d)`, "i"), (m) => toIso(+m[3], monthNo(m[2]), +m[1])],
      [new RegExp(`${MON_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d\\d)`, "i"), (m) => toIso(+m[3], monthNo(m[1]), +m[2])],
      [/(20\d\d)-(\d{2})-(\d{2})/, (m) => toIso(+m[1], +m[2], +m[3])],
      [/(\d{1,2})\/(\d{1,2})\/(20\d\d)/, (m) => toIso(+m[3], +m[2], +m[1])], // dd/mm/yyyy (feeds here are non-US)
    ];
    let best: { at: number; iso: string; q: string } | null = null;
    for (const [re, conv] of pats) {
      const m = re.exec(win);
      if (!m) continue;
      const iso = conv(m);
      if (iso && (!best || m.index < best.at)) best = { at: m.index, iso, q: win.slice(0, m.index + m[0].length) };
    }
    if (best) return { date: best.iso, quote: best.q.trim() };
  }
  return null;
}

// Official link: an anchor off the feed's own site whose text says apply / official / register.
function officialLink(html: string, feedUrl: string, labelledOnly = false): string | null {
  const home = new URL(feedUrl).hostname.replace(/^www\./, "");
  const SOCIAL = /(facebook|twitter|x\.com|linkedin|instagram|whatsapp|t\.me|telegram|youtube|pinterest|wp\.com|gravatar)/i;
  let fallback: string | null = null;
  for (const a of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u: URL;
    try { u = new URL(decode(a[1])); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, "").endsWith(home) || SOCIAL.test(u.hostname)) continue;
    const label = strip(a[2]);
    if (/apply|official|register|application|submit|more information|visit/i.test(label)) return u.toString();
    fallback ??= u.toString();
  }
  return labelledOnly ? null : fallback;
}

// The article itself, for when the feed only carries an excerpt. Only the post body is kept.
async function fetchArticle(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await safeFetch(url, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; VenturePrepFeeds/1.0)" } });
    if (!res.ok) { await res.body?.cancel(); return ""; }
    const html = await res.text();
    const start = html.search(/<(article|div[^>]+class=["'][^"']*(entry-content|post-content|td-post-content)[^"']*["'])/i);
    if (start < 0) return "";
    const body = html.slice(start, start + 300_000);
    const end = body.slice(200).search(/<(footer|aside)\b|class=["'][^"']*(related|comments|sharedaddy|jp-relatedposts)/i);
    return end >= 0 ? body.slice(0, end + 200) : body;
  } catch { return ""; } finally { clearTimeout(timer); }
}

async function checkLink(url: string): Promise<boolean | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await safeFetch(url, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; VenturePrepLinkCheck/1.0)" } });
    await res.body?.cancel();
    if (res.status < 400) return true;
    if ([401, 403, 405, 429, 503].includes(res.status)) return null;
    return false;
  } catch { return false; } finally { clearTimeout(timer); }
}

function guessType(t: string): string {
  if (/accelerat|incubat|bootcamp/i.test(t)) return "accelerator";
  if (/competition|challenge|prize|award|pitch/i.test(t)) return "competition";
  if (/fellowship/i.test(t)) return "fellowship";
  if (/loan|debt|credit facility/i.test(t)) return "debt_facility";
  if (/invest(ment|or)|equity|venture capital|seed fund/i.test(t)) return "investor_call";
  if (/grant|fund/i.test(t)) return "grant";
  return "other";
}
const TYPES = new Set(["grant", "accelerator", "investor_call", "competition", "fellowship", "debt_facility", "other"]);

interface AiFacts { organization?: string; type?: string; countries?: string[]; sectors?: string[]; startup_relevant?: boolean; amount?: string }
async function aiFacts(item: FeedItem): Promise<AiFacts | null> {
  try {
    const { text } = await aiChat([
      { role: "system", content: "You extract facts from a funding-opportunity post. Answer with JSON only. Use only words that appear in the post; if unsure, leave the field empty." },
      { role: "user", content: `Title: ${item.title}\n\nPost:\n${item.text.slice(0, 5000)}\n\nReturn {"organization": the organisation running it, copied exactly as written in the post, "type": one of grant|accelerator|investor_call|competition|fellowship|debt_facility|other, "countries": countries or regions eligible (["Africa"] if pan-African, [] if global), "sectors": up to 3 sectors, "amount": prize or funding amount as written or "", "startup_relevant": true only if startups, founders or small businesses can apply}` },
    ], { maxTokens: 400, temperature: 0, timeoutMs: 20_000 });
    const m = /\{[\s\S]*\}/.exec(text ?? "");
    return m ? JSON.parse(m[0]) : null;
  } catch (e) { console.warn("aiFacts failed:", (e as Error).message); return null; }
}
// Name of the organisation from the title, for when AI is unavailable ("FATE Foundation Youth … 2027" -> "FATE Foundation Youth …").
const titleOrg = (t: string) => t.replace(/^(the|call for (proposals|applications)):?\s+/i, "").split(/\s+(?:20\d\d|for|[-–:|(])\s*/)[0].trim().slice(0, 120);


// ── LinkedIn posts → feed items ─────────────────────────────────────────────
// Posts arrive as {url, text, posted_date ("3d", "2w"…), article_url, page}. Links in
// LinkedIn posts are lnkd.in short links; they are resolved to the real page here.
interface LinkedInPost { url?: string; text?: string; posted_date?: string; article_url?: string; page?: string }
const LI_HOME = "https://www.linkedin.com/";

function ageMs(rel?: string): number | null {
  const m = /(\d+)\s*(h|d|w|mo|m|y)/i.exec(rel ?? "");
  if (!m) return null;
  const unit = m[2].toLowerCase();
  const day = 86400_000;
  return +m[1] * (unit === "h" ? day / 24 : unit === "d" ? day : unit === "w" ? 7 * day : unit === "y" ? 365 * day : 30 * day);
}

async function resolveShortLink(url: string): Promise<string> {
  if (!/^https?:\/\/lnkd\.in\//i.test(url)) return url;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10_000);
    const res = await safeFetch(url, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; VenturePrepLinkCheck/1.0)" } });
    clearTimeout(t);
    if (!/lnkd\.in|linkedin\.com/i.test(new URL(res.url).hostname)) { await res.body?.cancel(); return res.url; }
    // "You're leaving LinkedIn" page: the destination is the one external link on it.
    const html = await res.text();
    const m = /href=["'](https?:\/\/(?!(?:[\w-]+\.)*(?:linkedin\.com|lnkd\.in|licdn\.com))[^"']+)["']/i.exec(html);
    return m ? decode(m[1]) : url;
  } catch { return url; }
}

async function linkedInItems(posts: LinkedInPost[]): Promise<FeedItem[]> {
  const out: FeedItem[] = [];
  for (const p of posts) {
    const text = (p.text ?? "").replace(/\s+/g, " ").trim().slice(0, 6000);
    if (!p.url || !/^https:\/\/(www\.)?linkedin\.com\//i.test(p.url) || text.length < 40) continue;
    const urls = [...new Set([...(text.match(/https?:\/\/[^\s)\]>"']+/g) ?? []), ...(p.article_url ? [p.article_url] : [])])].slice(0, 5);
    const resolved = await Promise.all(urls.map(resolveShortLink));
    // Make the links look like the "Apply" anchors officialLink() expects.
    const html = `<p>${text.replace(/[<>]/g, " ")}</p>` + resolved.map((u) => `<a href="${u.replace(/"/g, "%22")}">apply</a>`).join(" ");
    const firstLine = (p.text ?? "").split(/\n|(?<=[.!?])\s/)[0].replace(/https?:\/\/\S+/g, "").trim();
    const age = ageMs(p.posted_date);
    out.push({
      title: `${p.page ? `${p.page}: ` : ""}${firstLine}`.slice(0, 160),
      link: p.url.split("?")[0], html, text, categories: [], feed: LI_HOME,
      published: age === null ? Date.now() : Date.now() - age,
    });
  }
  return out;
}

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").slice(0, 70);

// ── SME Support Centre funding table ────────────────────────────────────────
// Every row is a live call a person curates weekly, so everything listed is taken:
//   new row    -> added; 'open' when its deadline is 2+ days away (or it is rolling)
//                 and its apply link answers, otherwise 'needs_review'
//   known row  -> deadline / rolling refreshed; rolling ones stay confirmed while listed
//   dropped    -> a rolling call that is no longer listed goes to review
//   past       -> rows whose deadline has passed are not added (the verifier closes old ones)
//   held       -> still listed, timely and the apply link answers again -> published
//   repeated   -> the same call (same apply page) listed twice -> one listing kept
const SME_SOURCE = "feed:sme-supportcentre.com";
const SME_MAX_NEW = 90; // per run; the rest come the next morning
const SME_RECHECK = 60; // held calls re-checked per run

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

/** AI: a short programme title, the type and any stated amount, from the call's own words. */
async function smeFacts(batch: SmeFunding[]): Promise<Array<{ title?: string; type?: string; amount?: string } | null>> {
  try {
    const { text } = await aiChat([
      { role: "system", content: "You label funding calls. Answer with JSON only. Use only words from each call; never invent amounts." },
      { role: "user", content: `Calls: ${JSON.stringify(batch.map((f, i) => ({ i, funder: f.funder, call: f.text.slice(0, 700) })))}
Return {"calls":[{"i":index,"title":"the programme's name as written (max 90 chars), else '<funder> <what it funds>'","type":"grant|accelerator|investor_call|competition|fellowship|debt_facility|other","amount":"funding amount exactly as written, or ''"}]}` },
    ], { maxTokens: 1800, temperature: 0, timeoutMs: 40_000 });
    const m = /\{[\s\S]*\}/.exec(text ?? "");
    const arr = m ? (JSON.parse(m[0]).calls ?? []) : [];
    return batch.map((_, i) => arr.find((x: any) => x?.i === i) ?? null);
  } catch (e) { console.warn("smeFacts failed:", (e as Error).message); return batch.map(() => null); }
}

async function runSme(admin: any, dryRun: boolean) {
  const today = nairobiDay();
  const minDeadline = nairobiDay(2);
  const now = new Date().toISOString();
  const summary = { listed: 0, known: 0, refreshed: 0, past: 0, duplicates: 0, published: [] as string[], review: [] as string[], unlisted: 0, deferred: 0, merged: 0, republished: [] as string[], errors: [] as string[] };
  const rows = await fetchTable(SME_FUNDING_PAGE);
  const items = rows.map((r) => smeFunding(r, today)).filter((x): x is SmeFunding => !!x);
  summary.listed = items.length;

  const { data: mine } = await admin.from("opportunities").select("id, source_url, status, deadline, is_rolling").eq("data_source", SME_SOURCE);
  const known = new Map<string, any>((mine ?? []).map((r: any) => [r.source_url, r]));

  // Known rows: keep the deadline current.
  for (const f of items.filter((x) => known.has(x.source_url))) {
    summary.known++;
    const r = known.get(f.source_url);
    const patch: Record<string, unknown> = { deadline_note: `Deadline as stated: “${f.deadlineText.slice(0, 120)}”.` };
    if (f.deadline && f.deadline !== r.deadline) patch.deadline = f.deadline;
    if (f.rolling) { patch.is_rolling = true; patch.rolling_confirmed_at = now; }
    if (f.past && r.status !== "closed") { patch.status = "closed"; patch.verification_note = `Closed ${today}: the listed deadline has passed.`; }
    if (!dryRun) await admin.from("opportunities").update(patch).eq("id", r.id);
    summary.refreshed++;
  }
  // Rolling calls no longer listed: a person should look before they stay up.
  const listed = new Set(items.map((f) => f.source_url));
  const gone = (mine ?? []).filter((r: any) => !listed.has(r.source_url) && r.is_rolling && r.status === "open");
  summary.unlisted = gone.length;
  if (!dryRun && gone.length) await admin.from("opportunities").update({ status: "needs_review", verification_note: `Held ${today}: no longer on the curated funding list.` }).in("id", gone.map((r: any) => r.id));

  // New rows.
  let fresh = items.filter((f) => !known.has(f.source_url));
  summary.past = fresh.filter((f) => f.past).length;
  fresh = fresh.filter((f) => !f.past);
  // Already on the list from another feed: same funder and deadline.
  const norm = (v: string) => v.toLowerCase().replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").slice(0, 3).join(" ");
  const { data: dated } = await admin.from("opportunities").select("organization, deadline").neq("data_source", SME_SOURCE).not("deadline", "is", null).gte("deadline", today);
  const taken = new Set((dated ?? []).map((r: any) => `${norm(r.organization)}|${r.deadline}`));
  const before = fresh.length;
  fresh = fresh.filter((f) => !(f.deadline && taken.has(`${norm(f.funder)}|${f.deadline}`)));
  summary.duplicates = before - fresh.length;
  summary.deferred = Math.max(0, fresh.length - SME_MAX_NEW);
  fresh = fresh.slice(0, SME_MAX_NEW);

  const facts: Array<{ title?: string; type?: string; amount?: string } | null> = [];
  for (let i = 0; i < fresh.length; i += 15) facts.push(...(await smeFacts(fresh.slice(i, i + 15))));
  const linkOk = await pool(fresh, 8, (f) => f.apply[0] ? checkLink(f.apply[0].url) : Promise.resolve(false as boolean | null));

  const { data: slugs } = await admin.from("opportunities").select("slug");
  const usedSlugs = new Set((slugs ?? []).map((s: any) => s.slug));
  for (let i = 0; i < fresh.length; i++) {
    const f = fresh[i], ai = facts[i];
    const lower = f.text.toLowerCase();
    const title = (ai?.title && ai.title.length > 4 ? ai.title : fundingTitle(f)).slice(0, 200);
    const type = ai?.type && TYPES.has(ai.type) ? ai.type : guessType(f.text);
    const amount = ai?.amount && lower.includes(ai.amount.toLowerCase()) ? ai.amount.slice(0, 80) : null;
    const apply = f.apply[0]?.url ?? null;
    // The list is curated by people; a link that refuses bots (403/429…) still counts as live.
    const live = linkOk[i] !== false && !!apply;
    const timely = (!!f.deadline && f.deadline >= minDeadline) || (!f.deadline && f.rolling);
    const canPublish = live && timely;
    const reasons = [!apply && "no apply link", apply && !live && "apply link did not answer", !timely && (f.deadline ? "deadline under 2 days away" : "no deadline stated")].filter(Boolean);
    let slug = slugify(title) || crypto.randomUUID().slice(0, 8);
    while (usedSlugs.has(slug)) slug = `${slug.slice(0, 64)}-${crypto.randomUUID().slice(0, 5)}`;
    usedSlugs.add(slug);
    const others = f.apply.slice(1).map((a) => `${a.label || "Apply"}: ${a.url}`).join("\n");
    const row = {
      slug, title, organization: f.funder, type,
      description: (f.text + (others ? `\n\nOther application links:\n${others}` : "")).slice(0, 2000),
      amount_display: amount, countries: f.countries, sectors: f.sectors,
      eligibility: f.countriesText ? `Open to: ${f.countriesText}` : null,
      source_url: f.source_url, application_url: apply, apply_via: "url",
      deadline: f.deadline, is_rolling: !f.deadline && f.rolling, rolling_confirmed_at: !f.deadline && f.rolling ? now : null,
      deadline_note: `Deadline as stated: “${f.deadlineText.slice(0, 120)}”.`,
      status: canPublish ? "open" : "needs_review",
      last_verified_at: canPublish ? now : null, last_link_check_at: now,
      verification_note: canPublish
        ? `Added ${today} from the curated funding list; apply link answers.`
        : `From the curated funding list ${today}; held for review: ${reasons.join("; ")}.`,
      data_source: SME_SOURCE,
    };
    if (!dryRun) {
      const { error } = await admin.from("opportunities").insert(row);
      if (error) { summary.errors.push(`${title.slice(0, 40)}: ${error.message}`); continue; }
    }
    (canPublish ? summary.published : summary.review).push(`${f.deadline ?? (f.rolling ? "rolling" : "?")} ${title.slice(0, 70)}${canPublish ? "" : ` — ${reasons.join("; ")}`}`);
  }

  // The same call listed more than once (same apply page): keep one listing.
  const { data: shown } = await admin.from("opportunities")
    .select("id, slug, status, deadline, application_url, data_source, created_at")
    .in("status", ["open", "upcoming", "needs_review"]).not("application_url", "is", null);
  const dups = duplicateCalls((shown ?? []) as ListedCall[], SME_SOURCE, today);
  const dropped = new Set(dups.map((d) => d.id));
  summary.merged = dups.length;
  if (!dryRun) {
    for (const d of dups) {
      await admin.from("opportunities").update({ status: "closed", verification_note: `Merged ${today}: same call as ${d.keeper.slug} (same apply page).` }).eq("id", d.id);
    }
  }

  // Calls held for review that SME Support Centre still lists: publish once the
  // apply link answers and the deadline is 2+ days away (or the call is rolling).
  const byUrl = new Map(items.map((f) => [f.source_url, f]));
  const { data: held } = await admin.from("opportunities")
    .select("id, slug, title, source_url, application_url, deadline, is_rolling")
    .eq("data_source", SME_SOURCE).eq("status", "needs_review").not("application_url", "is", null);
  const recheck = (held ?? []).filter((r: any) => {
    const f = byUrl.get(r.source_url);
    if (!f || f.past || dropped.has(r.id)) return false;
    return (!!f.deadline && f.deadline >= minDeadline) || (!f.deadline && f.rolling);
  }).slice(0, SME_RECHECK);
  const recheckOk = await pool(recheck, 8, (r: any) => checkLink(r.application_url));
  for (let i = 0; i < recheck.length; i++) {
    const r = recheck[i];
    if (recheckOk[i] === false) continue; // still not answering: stays in review
    if (!dryRun) {
      await admin.from("opportunities").update({
        status: "open", last_verified_at: now, last_link_check_at: now, link_check_failures: 0,
        verification_note: `Published ${today}: still on the curated funding list and the apply link answers.`,
      }).eq("id", r.id);
    }
    summary.republished.push(`${r.deadline ?? "rolling"} ${String(r.title).slice(0, 70)}`);
  }
  return summary;
}

serve(async (req) => {
  // Cron secret (daily job) or the service-role key (the local LinkedIn script).
  const bearer = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  const serviceKey = getServiceKey();
  const isService = !!serviceKey && bearer.length === serviceKey.length && timingSafeEqual(new TextEncoder().encode(bearer), new TextEncoder().encode(serviceKey));
  if (!isService) {
    const denied = authenticateScheduledRequest(req);
    if (denied) return denied;
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  const dryRun = !!body.dry_run;
  if (body.source === "sme") {
    try {
      const out = await runSme(admin, dryRun);
      console.log("opportunities-feeds sme", JSON.stringify({ ...out, published: out.published.length, review: out.review.length, republished: out.republished.length }));
      return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
    } catch (e) {
      return new Response(JSON.stringify({ error: (e as Error).message, code: "upstream_error" }), { status: 502, headers: { "Content-Type": "application/json" } });
    }
  }
  const today = nairobiDay();
  const minDeadline = nairobiDay(2);
  const summary = { feeds: {} as Record<string, number | string>, seen: 0, relevant: 0, known: 0, published: [] as string[], review: [] as string[], skipped: 0 };

  const items: FeedItem[] = [];
  const fromLinkedIn = Array.isArray(body.posts);
  if (fromLinkedIn) items.push(...(await linkedInItems(body.posts.slice(0, 300))));
  else await Promise.all(FEEDS.map(async (f) => {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15_000);
      const res = await safeFetch(f, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; VenturePrepFeeds/1.0)", Accept: "application/rss+xml, application/xml, text/xml" } });
      clearTimeout(t);
      if (!res.ok) { summary.feeds[f] = `HTTP ${res.status}`; await res.body?.cancel(); return; }
      const got = parseFeed(await res.text(), f);
      summary.feeds[f] = got.length;
      items.push(...got);
    } catch (e) { summary.feeds[f] = `error: ${(e as Error).message.slice(0, 60)}`; }
  }));
  const byLink = new Map(items.map((i) => [i.link, i]));
  items.length = 0; items.push(...byLink.values());
  summary.seen = items.length;

  // Category feeds reach back years; only posts from the last 120 days can still be open.
  const fresh = Date.now() - (fromLinkedIn ? 45 : 120) * 86400_000;
  const candidates = items.filter((i) => {
    if (i.published < fresh) return false;
    const hay = `${i.title} ${i.categories.join(" ")} ${i.text.slice(0, 1500)}`;
    // A LinkedIn post must also be a call to apply, not just news about startups.
    if (fromLinkedIn && !/\b(apply|applications?|deadline|call for|nominations?|register)\b/i.test(i.text)) return false;
    return KEEP.test(hay) && !DROP.test(fromLinkedIn ? i.text.slice(0, 300) : i.title);
  });
  summary.relevant = candidates.length;
  if (body.titles) return new Response(JSON.stringify({ ...summary, titles: candidates.map((c) => c.title), dropped: items.filter((i) => !candidates.includes(i)).map((i) => i.title) }), { headers: { "Content-Type": "application/json" } });

  const { data: known } = await admin.from("opportunities").select("source_url, slug").in("source_url", candidates.map((c) => c.link));
  const knownUrls = new Set((known ?? []).map((k) => k.source_url));
  const { data: slugs } = await admin.from("opportunities").select("slug");
  const usedSlugs = new Set((slugs ?? []).map((s) => s.slug));

  const seenKeys = new Set<string>();
  {
    const { data: openRows } = await admin.from("opportunities").select("organization, title, deadline").not("deadline", "is", null).gte("deadline", today);
    const n = (v: string) => v.toLowerCase().replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    for (const r of openRows ?? []) {
      seenKeys.add(`${n(r.organization).split(" ").slice(0, 3).join(" ")}|${r.deadline}`);
      seenKeys.add(`t:${n(titleOrg(r.title)).split(" ").slice(0, 3).join(" ")}|${r.deadline}`);
    }
  }
  for (const item of candidates) {
    if (knownUrls.has(item.link)) { summary.known++; continue; }
    let dl = findDeadline(item.text);
    let apply = officialLink(item.html, item.feed);
    if ((!dl || !apply) && !fromLinkedIn) { // LinkedIn post pages need a login; the post text is all there is
      const page = await fetchArticle(item.link);
      if (page) {
        const pageText = strip(page);
        dl ??= findDeadline(pageText);
        apply ??= officialLink(page, item.feed, true);
        if (pageText.length > item.text.length) item.text = pageText;
      }
    }
    if (dl && dl.date < today) { summary.skipped++; if (body.list) summary.review.push(`SKIP closed ${dl.date}: ${item.title.slice(0, 60)}`); continue; } // already closed: don't add

    const facts = await aiFacts(item);
    if (facts && facts.startup_relevant === false) { summary.skipped++; if (body.list) summary.review.push(`SKIP not for startups: ${item.title.slice(0, 60)}`); continue; }
    const norm = (v: string) => v.toLowerCase().replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const lower = `${item.title} ${item.text}`.toLowerCase();
    const org = facts?.organization && norm(facts.organization).length > 1 && norm(`${item.title} ${item.text}`).includes(norm(facts.organization)) ? facts.organization.slice(0, 120) : null;
    const type = facts?.type && TYPES.has(facts.type) ? facts.type : guessType(item.title);
    const amount = facts?.amount && lower.includes(facts.amount.toLowerCase()) ? facts.amount.slice(0, 80) : null;

    // If AI could not answer at all, the title names the organiser well enough; a wrong AI answer still blocks.
    const orgName = org ?? (facts ? null : titleOrg(item.title));
    // Without AI there is no relevance check, so the title itself must be about startups/founders.
    const relevantEnough = !!facts || KEEP.test(item.title);
    // The same programme is often posted by several sites: one row per organiser + deadline.
    const dupKey = `${norm(orgName ?? titleOrg(item.title)).split(" ").slice(0, 3).join(" ")}|${dl?.date ?? ""}`;
    // …and by the programme name in the title, since the organiser can be written several ways.
    const titleKey = `t:${norm(titleOrg(item.title)).split(" ").slice(0, 3).join(" ")}|${dl?.date ?? ""}`;
    if (dl && (seenKeys.has(dupKey) || seenKeys.has(titleKey))) { summary.skipped++; if (body.list) summary.review.push(`SKIP duplicate: ${item.title.slice(0, 60)}`); continue; }
    seenKeys.add(dupKey); seenKeys.add(titleKey);
    const canPublish = relevantEnough && !!dl && dl.date >= minDeadline && !!apply && !!orgName && (await checkLink(apply)) === true;
    const reasons = [!relevantEnough && "not clearly for startups",!dl && "no deadline stated in the post", dl && dl.date < minDeadline && "deadline under 2 days away", !apply && "no official apply link in the post", !orgName && "organisation not confirmed"].filter(Boolean);

    let slug = slugify(item.title) || crypto.randomUUID().slice(0, 8);
    while (usedSlugs.has(slug)) slug = `${slug.slice(0, 64)}-${crypto.randomUUID().slice(0, 5)}`;
    usedSlugs.add(slug);

    const row = {
      slug,
      title: item.title.slice(0, 200),
      organization: orgName ?? titleOrg(item.title),
      type,
      description: item.text.slice(0, 1200),
      amount_display: amount,
      countries: (facts?.countries ?? []).filter((c) => typeof c === "string").slice(0, 10),
      sectors: (facts?.sectors ?? []).filter((c) => typeof c === "string").slice(0, 3),
      source_url: item.link,
      application_url: apply,
      apply_via: "url",
      deadline: dl?.date ?? null,
      deadline_note: dl ? `Post says: “${dl.quote.slice(0, 160)}”` : null,
      status: canPublish ? "open" : "needs_review",
      last_verified_at: canPublish ? new Date().toISOString() : null,
      last_link_check_at: new Date().toISOString(),
      verification_note: canPublish
        ? `Auto-added ${today} from ${new URL(item.feed).hostname}: deadline stated in the post, official link answers.`
        : `From ${new URL(item.feed).hostname} ${today}; held for review: ${reasons.join("; ") || "official link did not answer"}.`,
      data_source: `feed:${new URL(item.feed).hostname.replace(/^www\./, "")}`,
    };
    if (!dryRun) {
      const { error } = await admin.from("opportunities").insert(row);
      if (error) { summary.skipped++; continue; }
    }
    (canPublish ? summary.published : summary.review).push(canPublish ? item.title.slice(0, 80) : `${item.title.slice(0, 60)} — ${row.verification_note.split(": ").slice(1).join(": ")}${facts ? ` [ai org: ${facts.organization}]` : " [ai: none]"}`);
  }

  return new Response(JSON.stringify(summary), { headers: { "Content-Type": "application/json" } });
});
