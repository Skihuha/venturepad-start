// ── graph-crawl: the self-expanding investor ↔ startup knowledge graph ───────
// Scheduled (pg_cron, every few minutes). Each run leases a small batch of nodes:
//   • investor → finds its portfolio page and reads the companies it lists
//                (each usually links to the company's own website)
//   • startup  → reads the "backed by / our investors" section of its site
// Everything found goes through public.graph_ingest (resolve → create thin
// profile → edge with source URL), and new nodes become crawl targets in turn.
//
// Manners: obeys robots.txt, identifies itself, one request at a time, small
// pages only, no logins, no bot-check circumvention. AI is a fallback only.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { aiChat } from "../_shared/ai.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
import { safeFetch } from "../_shared/safe-fetch.ts";
setAiAgent("graph-crawl");
const UA = "VenturePrepGraphBot/0.1 (+https://ventureprepservices.com; startup-ecosystem research)";
const MAX_BYTES = 1_500_000;
const RUN_BUDGET_MS = 110_000;
let DIAG: Record<string, unknown>[] = [];

const PORTFOLIO_HINT = /(portfolio|our-companies|companies|investments|startups|founders|our-founders|backed|ventures)/i;
const BACKED_HINT = /(backed by|our investors|investors include|supported by|funded by|our backers|in partnership with)/i;
const SOCIAL_OR_GENERIC = /(^|\.)(linkedin|facebook|twitter|x|instagram|youtube|youtu|medium|github|tiktok|apple|google|play\.google|apps\.apple|wa\.me|whatsapp|t\.me|calendly|typeform|hubspot|mailchimp|wordpress|wix|squarespace|webflow|vimeo|spotify|substack|notion|crunchbase|angel|wellfound|pitchbook|cbinsights|bit|tinyurl|goo|eventbrite|zoom|gravatar|cloudflare|gstatic|googleapis|w3|schema|creativecommons|cookiebot|onetrust|vercel|netlify|framer|figma|shopify|stripe|paypal)\.[a-z.]+$/i;
const JUNK_NAME = /^(learn more|read more|visit( website| site)?|website|view|more|details|explore|see more|click here|home|about|contact|portfolio|apply|logo|image|icon|careers|blog|news|press|team|privacy|terms|cookie.*|log ?in|sign ?up|subscribe|menu|close|next|previous|linkedin|twitter|facebook|instagram|youtube)$/i;

type Target = { entity_type: "investor" | "company"; entity_id: string; name: string; website: string; depth: number | null };
type Found = { name: string; website?: string; unconfirmed?: boolean };

const regDomain = (host: string) => host.toLowerCase().replace(/^www\./, "").split(".").slice(-2).join(".");

function safeUrl(raw: string, base?: string): URL | null {
  try {
    const u = new URL(raw, base);
    if (!/^https?:$/.test(u.protocol)) return null;
    const h = u.hostname.toLowerCase();
    // never fetch internal / literal-IP / localhost targets
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || /^[\d.]+$/.test(h) || h.includes(":")) return null;
    return u;
  } catch { return null; }
}

async function fetchText(url: URL, ms = 9000): Promise<{ ok: boolean; status: number; text: string; finalUrl: string }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await safeFetch(url.toString(), { headers: { "User-Agent": UA, Accept: "text/html,text/plain;q=0.9" }, signal: ctrl.signal });
    const type = res.headers.get("content-type") || "";
    if (!res.ok || !/text\/(html|plain)/i.test(type)) return { ok: false, status: res.status, text: "", finalUrl: res.url };
    const reader = res.body?.getReader();
    let size = 0; const chunks: Uint8Array[] = [];
    while (reader) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      size += value.length; chunks.push(value);
      if (size > MAX_BYTES) { try { await reader.cancel(); } catch { /* ignore */ } break; }
    }
    const buf = new Uint8Array(size); let o = 0; for (const c of chunks) { buf.set(c.subarray(0, Math.min(c.length, size - o)), o); o += c.length; if (o >= size) break; }
    return { ok: true, status: res.status, text: new TextDecoder().decode(buf), finalUrl: res.url };
  } catch {
    return { ok: false, status: 0, text: "", finalUrl: url.toString() };
  } finally { clearTimeout(t); }
}

// Minimal robots.txt check for our UA / "*": Disallow prefixes, Allow overrides.
const robotsCache = new Map<string, { allow: string[]; disallow: string[] }>();
async function allowedByRobots(u: URL): Promise<boolean> {
  const key = u.origin;
  if (!robotsCache.has(key)) {
    const r = await fetchText(new URL("/robots.txt", u.origin), 5000);
    const rules = { allow: [] as string[], disallow: [] as string[] };
    if (r.ok) {
      let applies = false;
      for (const line of r.text.split(/\r?\n/)) {
        const [k, ...rest] = line.split(":"); const v = rest.join(":").trim(); const key2 = k.trim().toLowerCase();
        if (key2 === "user-agent") applies = v === "*" || v.toLowerCase().includes("ventureprepgraphbot");
        else if (applies && key2 === "disallow" && v) rules.disallow.push(v);
        else if (applies && key2 === "allow" && v) rules.allow.push(v);
      }
    }
    robotsCache.set(key, rules);
  }
  const { allow, disallow } = robotsCache.get(key)!;
  const p = u.pathname;
  const longest = (list: string[]) => Math.max(-1, ...list.filter((x) => p.startsWith(x.replace(/\*.*$/, ""))).map((x) => x.length));
  return longest(allow) >= longest(disallow);
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&[a-z]+;/g, " ");
const strip = (s: string) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function cleanName(raw: string): string | null {
  const n = decode(raw).replace(/\b(logo|icon|image|img|photo)\b/gi, "").replace(/[_|]+/g, " ").replace(/\s+/g, " ").trim().replace(/^[-–—:·•]+|[-–—:·•]+$/g, "").trim();
  if (n.length < 2 || n.length > 60 || JUNK_NAME.test(n) || /^\d+$/.test(n) || /\.(png|jpe?g|svg|webp|gif)$/i.test(n)) return null;
  return n;
}

const nameFromDomain = (host: string) => {
  const core = host.replace(/^www\./, "").split(".")[0];
  return core.length > 1 ? core.charAt(0).toUpperCase() + core.slice(1) : null;
};

// Page chrome (menus, header, footer, scripts) never holds the portfolio.
const withoutChrome = (html: string) =>
  html.replace(/<(script|style|noscript|svg|nav|header|footer|form)\b[\s\S]*?<\/\1>/gi, " ");

// A plausible entity name: short, not a sentence, not a URL, not site chrome.
function entityName(raw: string | undefined | null): string | null {
  let n = raw ? cleanName(raw) : null;
  if (!n) return null;
  // "honeycoin.app" → "Honeycoin"
  if (/^(www\.)?[a-z0-9-]+\.[a-z.]{2,}$/i.test(n)) n = nameFromDomain(n.replace(/^www\./i, "")) ?? n;
  if (/https?:|www\.|\/|@/.test(n)) return null;
  if (/[.!?]\s|[.!?]$/.test(n) && !/\b(inc|ltd|co|corp)\.$/i.test(n)) return null;
  if (n.split(/\s+/).length > 5) return null;
  if (/\b(log ?in|log ?out|sign ?(in|up)|portal|dashboard|cookies?|privacy|terms of|subscribe|download|read the|our story|get started)\b/i.test(n)) return null;
  if (/^(events?|careers?|jobs|app|login|faq|resources|insights|programs?|accelerators?|community|partners?|mentors?|our team|newsletter|podcast|case studies|apply now|get in touch|join us|all|filter|sort|search|load more|show more)$/i.test(n)) return null;
  return n;
}

type Card = { name: string; website?: string; key: string };

// Portfolio pages render companies as a repeated set of cards. Collect every
// link, group them by layout (class attribute) and by URL pattern
// (/companies/x, /portfolio/x), and keep the largest consistent group.
function extractPortfolioGrid(html: string, pageUrl: string, ownDomain: string): Found[] {
  const body = withoutChrome(html);
  const cards: Card[] = [];
  for (const m of body.matchAll(/<a\b([^>]*)href\s*=\s*["']([^"'#]+)["']([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = m[1] + " " + m[3];
    const u = safeUrl(m[2], pageUrl);
    if (!u) continue;
    const internal = regDomain(u.hostname) === regDomain(ownDomain);
    if (!internal && SOCIAL_OR_GENERIC.test(u.hostname)) continue;
    const inner = m[4];
    const name =
      entityName(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(inner)?.[1] ? strip(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(inner)![1]) : null) ??
      entityName(/alt\s*=\s*["']([^"']{2,80})["']/i.exec(inner)?.[1]) ??
      entityName(/(?:title|aria-label)\s*=\s*["']([^"']{2,80})["']/i.exec(attrs)?.[1]) ??
      entityName(strip(inner));
    if (!name) continue;
    const cls = (/class\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1] || "").trim().split(/\s+/).sort().join(".");
    const seg = internal ? u.pathname.split("/").filter(Boolean) : [];
    // URL pattern only counts for detail pages one level under a listing path
    const pathKey = internal && seg.length === 2 && /portfolio|compan|startup|invest|founder|venture/i.test(seg[0]) ? `path:${seg[0]}` : null;
    const website = internal ? undefined : `${u.protocol}//${u.hostname}`;
    if (pathKey) cards.push({ name, website, key: pathKey });
    cards.push({ name, website, key: `class:${cls || "none"}:${internal ? "in" : "ext"}` });
  }
  const groups = new Map<string, Map<string, Card>>();
  for (const c of cards) {
    if (!groups.has(c.key)) groups.set(c.key, new Map());
    const g = groups.get(c.key)!;
    if (!g.has(c.name.toLowerCase())) g.set(c.name.toLowerCase(), c);
  }
  // Trusted: a grid of cards linking OUT to company websites (≥4 distinct sites).
  let best: Card[] = [];
  for (const [key, g] of groups) {
    if (!key.endsWith(":ext")) continue;
    const list = [...g.values()];
    const sites = new Set(list.map((c) => c.website));
    if (sites.size >= 4 && list.length > best.length) best = list;
  }
  if (best.length) return best.map(({ name, website }) => ({ name, website }));
  // Unconfirmed: internal detail pages (/companies/x). Returned flagged so the
  // caller asks the AI to confirm they are portfolio companies, not categories.
  let internal: Card[] = [];
  for (const [key, g] of groups) {
    if (!key.startsWith("path:")) continue;
    const list = [...g.values()];
    if (list.length >= 4 && list.length > internal.length) internal = list;
  }
  return internal.map(({ name }) => ({ name, unconfirmed: true }));
}

// Next.js / Nuxt pages ship their data as JSON: look for lists of objects that
// have a name and an outbound website (the shape of a portfolio list).
function extractFromPageData(html: string, ownDomain: string): Found[] {
  const blob = /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html)?.[1];
  if (!blob) return [];
  let data: unknown;
  try { data = JSON.parse(blob); } catch { return []; }
  let best: Found[] = [];
  const visit = (v: unknown, depth: number) => {
    if (depth > 12 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      const items: Found[] = [];
      for (const o of v) {
        if (!o || typeof o !== "object" || Array.isArray(o)) continue;
        const rec = o as Record<string, unknown>;
        const name = entityName(String(rec.name ?? rec.title ?? rec.companyName ?? ""));
        const site = String(rec.website ?? rec.websiteUrl ?? rec.url ?? rec.link ?? rec.companyUrl ?? "");
        const u = site ? safeUrl(site) : null;
        if (name && u && regDomain(u.hostname) !== regDomain(ownDomain) && !SOCIAL_OR_GENERIC.test(u.hostname)) {
          items.push({ name, website: `${u.protocol}//${u.hostname}` });
        }
      }
      if (items.length >= 4 && items.length > best.length) best = items;
      v.forEach((x) => visit(x, depth + 1));
    } else {
      Object.values(v as Record<string, unknown>).forEach((x) => visit(x, depth + 1));
    }
  };
  visit(data, 0);
  return best;
}

// Ask the AI which candidate names are portfolio companies (not categories,
// programmes, menu items). Only names from the given list can come back.
async function aiConfirm(candidates: string[], pageText: string, owner: string): Promise<string[]> {
  if (!candidates.length) return [];
  try {
    const { text: reply } = await aiChat([
      { role: "system", content: "You check web page extracts. Output strict JSON {\"companies\": [\"…\"]} containing ONLY items from the candidate list that are individual companies/startups this investor backs. Exclude programme names, sectors, categories, cohorts, locations, menu items." },
      { role: "user", content: `Investor: ${owner}\nCandidates: ${JSON.stringify(candidates.slice(0, 120))}\n\nPage text (excerpt):\n${pageText.slice(0, 2500)}` },
    ], { maxTokens: 900, temperature: 0, timeoutMs: 20_000 });
    const json = JSON.parse((reply || "").replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, "$1"));
    const allowed = new Set(candidates.map((c) => c.toLowerCase()));
    return (Array.isArray(json?.companies) ? json.companies : []).filter((n: unknown): n is string => typeof n === "string" && allowed.has(n.toLowerCase()));
  } catch { return []; }
}

// External links inside a block (used for "backed by" sections).
function extractExternalEntities(html: string, pageUrl: string, ownDomain: string): Found[] {
  const out = new Map<string, Found>();
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const u = safeUrl(m[1], pageUrl);
    if (!u) continue;
    const host = u.hostname.toLowerCase();
    const dom = regDomain(host);
    if (dom === regDomain(ownDomain) || SOCIAL_OR_GENERIC.test(host)) continue;
    const name = entityName(/alt\s*=\s*["']([^"']{2,80})["']/i.exec(m[2])?.[1]) ?? entityName(strip(m[2])) ?? nameFromDomain(host);
    if (name && !out.has(dom)) out.set(dom, { name, website: `${u.protocol}//${u.hostname}` });
  }
  return [...out.values()];
}

// Logo alts / names in the block after a "Backed by …" heading.
function extractBackers(html: string, pageUrl: string, ownDomain: string): Found[] {
  const body = html.replace(/<(script|style|noscript|svg|nav|form)\b[\s\S]*?<\/\1>/gi, " ");
  const idx = body.search(BACKED_HINT);
  if (idx < 0) return [];
  const block = body.slice(idx, idx + 6000);
  const found = new Map<string, Found>(extractExternalEntities(block, pageUrl, ownDomain).map((f) => [f.name.toLowerCase(), f]));
  for (const m of block.matchAll(/<img\b[^>]*alt\s*=\s*["']([^"']{2,80})["'][^>]*>/gi)) {
    const n = entityName(m[1]);
    if (n && !found.has(n.toLowerCase())) found.set(n.toLowerCase(), { name: n });
  }
  // a real "backed by" strip has a few logos; a single hit is usually noise
  return found.size >= 2 ? [...found.values()].slice(0, 40) : [];
}

async function aiExtract(kind: "portfolio" | "investors", pageText: string, owner: string): Promise<Found[]> {
  const text = pageText.slice(0, 7000);
  const ask = kind === "portfolio"
    ? `List the companies that "${owner}" says it has invested in or backs, from the page text below.`
    : `List the investors / funds that the company "${owner}" says have backed it, from the page text below.`;
  try {
    const { text: reply } = await aiChat([
      { role: "system", content: "You extract names from web page text. Only output names that appear verbatim in the text. Output strict JSON: {\"names\": [\"…\"]}. If none, {\"names\": []}." },
      { role: "user", content: `${ask}\n\nPAGE TEXT:\n${text}` },
    ], { maxTokens: 500, temperature: 0, timeoutMs: 20_000 });
    const json = JSON.parse((reply || "").replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, "$1"));
    const lower = text.toLowerCase();
    return (Array.isArray(json?.names) ? json.names : [])
      .map((n: unknown) => (typeof n === "string" ? entityName(n) : null))
      .filter((n: string | null): n is string => !!n && lower.includes(n.toLowerCase())) // quote check: no invented names
      .slice(0, 80)
      .map((name: string) => ({ name }));
  } catch { return []; }
}

// The site's own summary and logo, used to fill empty profiles.
type SiteMeta = { description?: string; logo?: string };
function siteMeta(html: string, pageUrl: string): SiteMeta {
  const meta = (re: RegExp) => decode(re.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const description =
    meta(/<meta[^>]+(?:name|property)=["'](?:og:description|description|twitter:description)["'][^>]+content=["']([^"']{20,600})["']/i) ||
    meta(/<meta[^>]+content=["']([^"']{20,600})["'][^>]+(?:name|property)=["'](?:og:description|description)["']/i);
  const img =
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ??
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(html)?.[1] ??
    /<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]+href=["']([^"']+)["']/i.exec(html)?.[1];
  const logo = img ? safeUrl(img, pageUrl)?.toString() : undefined;
  return { description: description || undefined, logo: logo && /^https:/.test(logo) ? logo : undefined };
}

async function crawlInvestor(t: Target, deadline: number) {
  const home = safeUrl(t.website.startsWith("http") ? t.website : `https://${t.website}`);
  if (!home) return { status: "failed", error: "bad website", found: [] as Found[], url: t.website };
  if (!(await allowedByRobots(home))) return { status: "blocked", error: "robots.txt", found: [], url: home.toString() };
  const h = await fetchText(home);
  if (!h.ok) return { status: "failed", error: `home ${h.status}`, found: [], url: home.toString() };
  const own = new URL(h.finalUrl).hostname;
  const meta = siteMeta(h.text, h.finalUrl);

  // candidate portfolio pages from same-site links, best first
  const links = new Set<string>();
  for (const m of h.text.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const u = safeUrl(m[1], h.finalUrl);
    if (u && regDomain(u.hostname) === regDomain(own) && (PORTFOLIO_HINT.test(u.pathname) || /portfolio|our companies|investments/i.test(strip(m[2])))) {
      links.add(u.origin + u.pathname);
    }
  }
  const candidates = [...links].sort((a, b) => Number(/portfolio/i.test(b)) - Number(/portfolio/i.test(a))).slice(0, 2);
  DIAG.push({ home: h.finalUrl, home_bytes: h.text.length, home_links: (h.text.match(/<a\b/gi) || []).length, candidates });
  let best: { found: Found[]; url: string; text: string } = { found: [], url: h.finalUrl, text: strip(h.text) };
  for (const c of candidates) {
    if (Date.now() > deadline) break;
    const u = safeUrl(c)!;
    if (!(await allowedByRobots(u))) continue;
    const p = await fetchText(u);
    if (!p.ok) continue;
    let found = extractFromPageData(p.text, own);
    if (found.length < 4) found = extractPortfolioGrid(p.text, p.finalUrl, own);
    if (found.length && found.every((f) => f.unconfirmed) && Date.now() < deadline) {
      const ok = new Set((await aiConfirm(found.map((f) => f.name), strip(withoutChrome(p.text)), t.name)).map((n) => n.toLowerCase()));
      found = found.filter((f) => ok.has(f.name.toLowerCase())).map(({ name }) => ({ name }));
    }
    DIAG.push({ page: p.finalUrl, bytes: p.text.length, anchors: (p.text.match(/<a\b/gi) || []).length, imgs: (p.text.match(/<img\b/gi) || []).length, next_data: /__NEXT_DATA__|__NUXT__|data-wf-|webflow/i.test(p.text), found: found.length, sample: found.slice(0, 5).map((f) => f.name) });
    if (found.length > best.found.length) best = { found, url: p.finalUrl, text: strip(p.text) };
  }
  if (best.found.length < 3 && /portfolio/i.test(best.url) && Date.now() < deadline) {
    const ai = await aiExtract("portfolio", best.text, t.name);
    if (ai.length > best.found.length) best.found = ai;
  }
  return { status: best.found.length ? "done" : "empty", error: null, found: best.found.slice(0, 300), url: best.url, meta };
}

async function crawlCompany(t: Target, deadline: number) {
  const home = safeUrl(t.website.startsWith("http") ? t.website : `https://${t.website}`);
  if (!home) return { status: "failed", error: "bad website", found: [] as Found[], url: t.website };
  if (!(await allowedByRobots(home))) return { status: "blocked", error: "robots.txt", found: [], url: home.toString() };
  const h = await fetchText(home);
  if (!h.ok) return { status: "failed", error: `home ${h.status}`, found: [], url: home.toString() };
  const own = new URL(h.finalUrl).hostname;
  const meta = siteMeta(h.text, h.finalUrl);
  let found = extractBackers(h.text, h.finalUrl, own);
  let url = h.finalUrl;
  if (!found.length && Date.now() < deadline) {
    // an "about" page often carries the investor logos
    const about = [...h.text.matchAll(/href\s*=\s*["']([^"'#]*(about|investors|company)[^"'#]*)["']/gi)].map((m) => safeUrl(m[1], h.finalUrl)).find((u) => u && regDomain(u.hostname) === regDomain(own));
    if (about && (await allowedByRobots(about))) {
      const a = await fetchText(about);
      if (a.ok) { found = extractBackers(a.text, a.finalUrl, own); url = a.finalUrl; }
    }
  }
  return { status: found.length ? "done" : "empty", error: null, found, url, meta };
}

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const started = Date.now();
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  let n = 6; let debug = false; let only: string[] = [];
  try {
    const b = await req.json();
    n = Math.min(20, Math.max(1, Number(b?.batch) || 6));
    debug = !!b?.debug;
    only = Array.isArray(b?.investor_ids) ? b.investor_ids.filter((x: unknown) => typeof x === "string").slice(0, 10) : [];
  } catch { /* default */ }

  let targets: Target[] | null = null;
  if (only.length) {
    // debugging a specific crawl: read these investors directly (no lease)
    const { data } = await admin.from("investors").select("id, name, website, graph_depth").in("id", only);
    targets = (data ?? []).map((r) => ({ entity_type: "investor" as const, entity_id: r.id, name: r.name, website: r.website, depth: r.graph_depth }));
    for (const t of targets) await admin.from("graph_crawl_state").upsert({ entity_type: "investor", entity_id: t.entity_id, status: "running" });
  } else {
    const { data, error } = await admin.rpc("graph_claim_crawl", { _n: n });
    if (error) return new Response(JSON.stringify({ error: error.message, code: "server_error" }), { status: 500 });
    targets = data as Target[];
  }

  const summary: Record<string, unknown>[] = [];
  for (const t of (targets ?? []) as Target[]) {
    const deadline = started + RUN_BUDGET_MS;
    if (Date.now() > deadline) {
      await admin.rpc("graph_finish_crawl", { _type: t.entity_type, _id: t.entity_id, _status: "failed", _url: t.website, _found: 0, _new: 0, _error: "run budget" });
      continue;
    }
    DIAG = [];
    const r = t.entity_type === "investor" ? await crawlInvestor(t, deadline) : await crawlCompany(t, deadline);
    let created = 0;
    if (r.found.length) {
      const depth = (t.depth ?? 0) + 1;
      const rows = r.found.map((f) => t.entity_type === "investor"
        ? { investor: { id: t.entity_id, name: t.name }, company: { name: f.name, website: f.website, depth, extra: { source_url: r.url } },
            edge: { evidence: "investor_listed", source_url: r.url, source_name: `${t.name} website`, confidence: 0.75 } }
        : { investor: { name: f.name, website: f.website, depth, extra: { source_url: r.url } }, company: { id: t.entity_id, name: t.name },
            edge: { evidence: "company_listed", source_url: r.url, source_name: `${t.name} website`, confidence: 0.6 } });
      const { data: res, error: ingErr } = await admin.rpc("graph_ingest", { _rows: rows, _source: "graph-crawl" });
      if (ingErr) r.error = `ingest: ${ingErr.message}`;
      created = Number((res as { edges_created?: number } | null)?.edges_created ?? 0);
    }
    // fill empty description / logo on this node's profile from its own site
    const m = (r as { meta?: SiteMeta }).meta;
    if (m && (m.description || m.logo)) {
      const table = t.entity_type === "investor" ? "investors" : "companies";
      const { data: cur } = await admin.from(table).select("description, logo_url").eq("id", t.entity_id).maybeSingle();
      const patch: Record<string, string> = {};
      if (m.description && !cur?.description) patch.description = m.description.slice(0, 600);
      if (m.logo && !cur?.logo_url) patch.logo_url = m.logo;
      if (Object.keys(patch).length) await admin.from(table).update(patch).eq("id", t.entity_id);
    }
    await admin.rpc("graph_finish_crawl", { _type: t.entity_type, _id: t.entity_id, _status: r.status, _url: r.url, _found: r.found.length, _new: created, _error: r.error });
    summary.push({ type: t.entity_type, name: t.name, status: r.status, found: r.found.length, new_edges: created, error: r.error, ...(debug ? { diag: DIAG } : {}) });
  }
  return new Response(JSON.stringify({ ms: Date.now() - started, crawled: summary }), { headers: { "Content-Type": "application/json" } });
});
