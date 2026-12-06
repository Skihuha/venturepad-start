// ── events-feed ─────────────────────────────────────────────────────────────
// Daily job (Bearer CRON_SECRET, ~06:37 Nairobi). Keeps the Events tab to real,
// upcoming events in Nairobi (or online, Kenya-focused) for founders and developers.
//   1. read the public listings: Luma Nairobi, Eventbrite Nairobi searches, Meetup
//      Nairobi searches, GDG Nairobi (parsers in _shared/events-core.ts)
//   2. keep upcoming (today .. +300 days), in Nairobi or online; drop obvious noise
//   3. open each new event's own page for the full description, time, price, organizer
//   4. AI decides relevance and writes a short summary and a tip for founders, using
//      only what the page says; without an AI key a keyword rule decides
//   5. insert new events, refresh known ones (by link), and switch off past events
// POST {"dry_run": true} returns what it would do without writing.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { aiChat } from "../_shared/ai.ts";
import {
  dedupeKey, displayWhen, fromJsonLd, inScope, jsonLdEvents, keywordAudience, nairobiDate,
  parseEventbriteList, parseGdgChapter, parseLumaCity, parseMeetupSearch, type RawEvent,
} from "../_shared/events-core.ts";

const UA = "Mozilla/5.0 (compatible; VenturePrepEvents/1.0; +https://venture-prep-start.lovable.app)";
const EB_QUERIES = ["startup", "tech", "technology", "entrepreneurship", "investment", "business", "ai", "fintech", "networking"];
const MEETUP_QUERIES = ["startup", "tech", "developer", "AI", "fintech", "founders", "python", "data science", "cloud"];
const GDG_CHAPTERS = ["gdg-nairobi"];
const HORIZON_DAYS = 300; // big conferences are announced months ahead
const MAX_DETAIL_FETCHES = 45;
const AI_BATCH = 8;

const SOURCES: Array<{ url: string; parse: (html: string) => RawEvent[] }> = [
  { url: "https://luma.com/nairobi", parse: parseLumaCity },
  ...EB_QUERIES.map((q) => ({ url: `https://www.eventbrite.com/d/kenya--nairobi/${q}/`, parse: parseEventbriteList })),
  ...["startup", "tech"].map((q) => ({ url: `https://www.eventbrite.com/d/kenya--nairobi/${q}/?page=2`, parse: parseEventbriteList })),
  ...MEETUP_QUERIES.map((q) => ({ url: `https://www.meetup.com/find/?location=ke--Nairobi&source=EVENTS&keywords=${encodeURIComponent(q)}`, parse: parseMeetupSearch })),
  ...GDG_CHAPTERS.map((c) => ({ url: `https://gdg.community.dev/${c}/`, parse: parseGdgChapter })),
];

async function get(url: string, timeoutMs = 25_000): Promise<string | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { "user-agent": UA, accept: "text/html" } });
    return res.ok ? await res.text() : null;
  } catch { return null; } finally { clearTimeout(t); }
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

/** Fill in what the listing didn't show, from the event's own JSON-LD. */
async function withDetails(e: RawEvent): Promise<RawEvent> {
  if (e.source === "meetup" && e.description) return e;
  const html = await get(e.url);
  if (!html) return e;
  const ld = jsonLdEvents(html).map((x) => fromJsonLd(x, e.source)).find(Boolean);
  if (!ld) return e;
  return {
    ...e,
    start: ld.start && /T\d/.test(ld.start) ? ld.start : e.start,
    end: ld.end ?? e.end,
    venue: e.venue && !/tba|to be confirmed/i.test(e.venue) ? e.venue : (ld.venue ?? e.venue),
    address: e.address ?? ld.address, city: e.city ?? ld.city, country: e.country ?? ld.country,
    organizer: e.organizer && e.organizer !== "Personal" ? e.organizer : (ld.organizer ?? e.organizer),
    description: ld.description && ld.description.length > (e.description?.length ?? 0) ? ld.description : e.description,
    price: ld.price ?? e.price,
    image: e.image ?? ld.image,
  };
}

interface Judged {
  keep: boolean; audience: "founders" | "developers" | "both"; category: string;
  summary: string; tip: string; people: string[]; reason?: string;
}
const CATEGORIES = ["conference", "summit", "pitch", "demo-day", "mixer", "workshop", "hackathon", "meetup", "panel", "webinar", "expo"];

/** AI: is this for Nairobi founders/developers, and what's it about (only from the page text). */
async function judge(batch: RawEvent[]): Promise<Array<Judged | null>> {
  const items = batch.map((e, i) => ({
    i, title: e.title, when: displayWhen(e.start, e.end), where: e.online ? "Online" : [e.venue, e.city].filter(Boolean).join(", "),
    organizer: e.organizer ?? "", price: e.price ?? "", text: (e.description ?? "").slice(0, 1400),
  }));
  try {
    const { text } = await aiChat([
      { role: "system", content: "You curate an events list for startup founders and software developers in Nairobi, Kenya. Answer with JSON only. Use only facts in the event text; never invent speakers, investors or prices." },
      { role: "user", content: `For each event decide if it belongs on the list.
KEEP: startup/founder events (pitching, fundraising, investor meetups, accelerator demo days, founder mixers, ecosystem conferences, fintech/climate/AI industry events where founders network), and developer events (tech meetups, hackathons, DevFests, AI/ML/cloud/data community events, coding workshops). Online events only if run by a Kenyan or African community or clearly aimed at Kenyan founders/developers.
DROP: job hunting, CV/personal branding, side hustles, generic paid software-vendor training (e.g. Odoo academy), medical/CPR courses, religious, parties, social games, lifestyle, global get-rich webinars.
Events: ${JSON.stringify(items)}
Return {"events":[{"i":index,"keep":true|false,"audience":"founders"|"developers"|"both","category":one of ${CATEGORIES.join("|")},"summary":"2 sentences: what it is and who it's for","tip":"one practical sentence for a founder or developer attending","people":["named speakers/investors/companies stated in the text"],"reason":"if dropped, 3-6 words"}]}` },
    ], { maxTokens: 2200, temperature: 0, timeoutMs: 45_000 });
    const m = /\{[\s\S]*\}/.exec(text ?? "");
    const arr = m ? (JSON.parse(m[0]).events ?? []) : [];
    return batch.map((_, i) => {
      const r = arr.find((x: any) => x?.i === i);
      if (!r || typeof r.keep !== "boolean") return null;
      return {
        keep: r.keep, audience: ["founders", "developers", "both"].includes(r.audience) ? r.audience : "both",
        category: CATEGORIES.includes(r.category) ? r.category : "meetup",
        summary: String(r.summary ?? "").slice(0, 400), tip: String(r.tip ?? "").slice(0, 240),
        people: Array.isArray(r.people) ? r.people.filter((p: unknown) => typeof p === "string").slice(0, 8) : [],
        reason: r.reason ? String(r.reason).slice(0, 80) : undefined,
      };
    });
  } catch (e) {
    console.warn("[events-feed] AI failed:", (e as Error).message);
    return batch.map(() => null);
  }
}

function keywordJudge(e: RawEvent): Judged {
  const k = keywordAudience(e);
  const keep = !k.noise && (k.founders || k.developers) && !(e.online && !/kenya|nairobi|africa/i.test(`${e.organizer} ${e.title}`));
  return {
    keep, audience: k.founders && k.developers ? "both" : k.developers ? "developers" : "founders",
    category: /hackathon/i.test(e.title) ? "hackathon" : /pitch|demo day/i.test(e.title) ? "pitch" : /summit/i.test(e.title) ? "summit" : /conference/i.test(e.title) ? "conference" : "meetup",
    summary: (e.description ?? "").replace(/\s+/g, " ").slice(0, 300), tip: "", people: [], reason: keep ? undefined : "keyword rule",
  };
}

function row(e: RawEvent, j: Judged, today: string) {
  const date = nairobiDate(e.start);
  const end = e.end ? nairobiDate(e.end) : null;
  return {
    title: e.title.slice(0, 200),
    date_time: displayWhen(e.start, e.end),
    location: e.online ? "Online" : [e.venue, e.city ?? "Nairobi"].filter(Boolean).join(", ").slice(0, 200),
    venue: e.online ? null : e.venue,
    link: e.url,
    description: j.summary || (e.description ?? "").slice(0, 600) || null,
    full_description: e.description?.slice(0, 4000) ?? null,
    tips: j.tip || null,
    key_investors: j.people.length ? j.people.join(", ") : null,
    speakers: j.people,
    category: j.category,
    audience: j.audience,
    event_date: date,
    event_end_date: end && end !== date ? end : null,
    starts_at: /T\d/.test(e.start) ? new Date(e.start).toISOString() : null,
    ends_at: e.end && /T\d/.test(e.end) ? new Date(e.end).toISOString() : null,
    is_virtual: e.online,
    organizer: e.organizer,
    price_display: e.price,
    image_url: e.image,
    attendee_count: e.attendees ?? null,
    source_platform: e.source,
    is_active: !!date && (end ?? date) >= today,
    last_seen_at: new Date().toISOString(),
  };
}

async function run(admin: SupabaseClient, dryRun: boolean) {
  const today = nairobiDate(new Date().toISOString())!;
  const horizon = nairobiDate(new Date(Date.now() + HORIZON_DAYS * 86_400_000).toISOString())!;
  const summary = { sources: {} as Record<string, number>, candidates: 0, added: [] as string[], refreshed: 0, dropped: [] as string[], deactivated: 0, ai: 0, errors: [] as string[] };

  // 1. listings
  const pages = await pool(SOURCES, 4, async (s) => ({ s, html: await get(s.url) }));
  const seen = new Map<string, RawEvent>();
  const byKey = new Set<string>();
  for (const { s, html } of pages) {
    const host = new URL(s.url).hostname.replace(/^www\./, "");
    if (!html) { summary.errors.push(`no answer: ${s.url}`); continue; }
    const evs = s.parse(html);
    summary.sources[host] = (summary.sources[host] ?? 0) + evs.length;
    for (const e of evs) {
      const d = nairobiDate(e.end ?? e.start);
      const start = nairobiDate(e.start);
      if (!d || !start || d < today || start > horizon || !inScope(e)) continue;
      const k = dedupeKey(e);
      if (seen.has(e.url) || byKey.has(k)) continue;
      seen.set(e.url, e); byKey.add(k);
    }
  }
  const candidates = [...seen.values()];
  summary.candidates = candidates.length;

  // 2. what we already have
  const { data: existing } = await admin.from("networking_events").select("id,link,audience").in("link", candidates.map((c) => c.url));
  const known = new Map((existing ?? []).map((r) => [r.link as string, r]));

  // 3. new ones: details, then judge
  const fresh = candidates.filter((c) => !known.has(c.url) && !keywordAudience(c).noise);
  for (const c of candidates) if (!known.has(c.url) && keywordAudience(c).noise) summary.dropped.push(`${c.title.slice(0, 60)} (noise)`);
  const detailed = await pool(fresh.slice(0, MAX_DETAIL_FETCHES), 5, withDetails);
  const judged: Array<Judged | null> = [];
  for (let i = 0; i < detailed.length; i += AI_BATCH) {
    const batch = detailed.slice(i, i + AI_BATCH);
    const res = await judge(batch);
    summary.ai += res.filter(Boolean).length;
    judged.push(...res);
  }

  for (let i = 0; i < detailed.length; i++) {
    const e = detailed[i];
    const j = judged[i] ?? keywordJudge(e);
    if (!j.keep) { summary.dropped.push(`${e.title.slice(0, 60)} (${j.reason ?? "not relevant"})`); continue; }
    const r = row(e, j, today);
    if (!r.event_date) continue;
    if (!dryRun) {
      const { error } = await admin.from("networking_events").insert(r);
      if (error) { summary.errors.push(`insert ${e.title.slice(0, 40)}: ${error.message}`); continue; }
    }
    summary.added.push(`${r.event_date} ${e.title.slice(0, 70)} [${j.audience}/${j.category}]`);
  }

  // 4. known ones: keep date, time, price and venue current (relevance was decided when added)
  for (const e of candidates.filter((c) => known.has(c.url))) {
    const date = nairobiDate(e.start);
    const patch: Record<string, unknown> = {
      date_time: displayWhen(e.start, e.end), event_date: date, last_seen_at: new Date().toISOString(),
      starts_at: /T\d/.test(e.start) ? new Date(e.start).toISOString() : undefined,
    };
    if (e.price) patch.price_display = e.price;
    if (e.attendees != null) patch.attendee_count = e.attendees;
    if (!dryRun) await admin.from("networking_events").update(patch).eq("id", known.get(e.url)!.id);
    summary.refreshed++;
  }

  // 5. past events off the list
  if (!dryRun) {
    const { data: off } = await admin.from("networking_events").update({ is_active: false })
      .eq("is_active", true).lt("event_date", today).or(`event_end_date.is.null,event_end_date.lt.${today}`).select("id");
    summary.deactivated = (off ?? []).length;
  }
  return summary;
}

Deno.serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const summary = await run(admin, body?.dry_run === true);
    console.log("[events-feed]", JSON.stringify({ ...summary, dropped: summary.dropped.length }));
    return new Response(JSON.stringify(summary), { headers: { "content-type": "application/json" } });
  } catch (e) {
    console.error("[events-feed]", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: { "content-type": "application/json" } });
  }
});
