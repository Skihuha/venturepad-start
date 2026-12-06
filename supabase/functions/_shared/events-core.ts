// ── Founder & developer events in Nairobi: page parsers (pure, unit-tested) ───
// Used by the events-feed Edge Function. Every parser reads data the site itself
// publishes in the page (schema.org JSON-LD, or the JSON the page renders from);
// nothing is guessed. Shapes verified against live pages on 2026-12-06:
//   luma.com/nairobi                      __NEXT_DATA__ props.pageProps.initialData.data.events[]
//   eventbrite.com/d/kenya--nairobi/<q>/  JSON-LD ItemList of Event
//   meetup.com/find/?location=ke--Nairobi __NEXT_DATA__ props.pageProps.__APOLLO_STATE__ "Event:<id>"
//   gdg.community.dev/gdg-nairobi/        __NEXT_DATA__ props.pageProps.prerenderData.upcomingEvents.results[]
//   any event's own page                  JSON-LD Event (full description, organizer, offers)

export type EventSource = "luma" | "eventbrite" | "meetup" | "gdg" | "sme";

export interface RawEvent {
  source: EventSource;
  url: string;
  title: string;
  start: string;            // ISO 8601; a bare date means the time isn't known yet
  end?: string | null;
  venue?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;  // ISO code or name
  online: boolean;
  organizer?: string | null;
  description?: string | null;
  price?: string | null;    // "Free", "KES 1,500", "From USD 20"
  image?: string | null;
  attendees?: number | null;
}

const clean = (s: unknown, max = 4000): string | null => {
  if (typeof s !== "string") return null;
  const t = s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  return t ? t.slice(0, max) : null;
};

function nextData(html: string): any | null {
  const m = /<script id="__NEXT_DATA__" type="application\/json"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

/** All schema.org Event objects in a page's JSON-LD (inside ItemLists and @graph too). */
export function jsonLdEvents(html: string): any[] {
  const out: any[] = [];
  const re = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g;
  const visit = (x: any) => {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) { x.forEach(visit); return; }
    const type = Array.isArray(x["@type"]) ? x["@type"].join(" ") : String(x["@type"] ?? "");
    if (/Event\b/.test(type) && x.name && x.startDate) out.push(x);
    if (x.itemListElement) visit(x.itemListElement);
    if (x.item) visit(x.item);
    if (x["@graph"]) visit(x["@graph"]);
  };
  for (let m; (m = re.exec(html));) {
    try { visit(JSON.parse(m[1])); } catch { /* broken block: skip */ }
  }
  return out;
}

function ldPrice(offers: any): string | null {
  const list = Array.isArray(offers) ? offers : offers ? [offers] : [];
  if (!list.length) return null;
  const nums: number[] = [];
  let cur = "";
  for (const o of list) {
    for (const k of ["price", "lowPrice", "highPrice"]) {
      const n = Number(o?.[k]);
      if (o?.[k] !== undefined && o?.[k] !== "" && Number.isFinite(n)) nums.push(n);
    }
    cur ||= String(o?.priceCurrency ?? "").toUpperCase();
  }
  if (!nums.length) return null;
  const lo = Math.min(...nums), hi = Math.max(...nums);
  if (hi === 0) return "Free";
  const fmt = (n: number) => `${cur ? `${cur} ` : ""}${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (lo === 0) return `Free – ${fmt(hi)}`;
  return lo === hi ? fmt(lo) : `From ${fmt(lo)}`;
}

/** One JSON-LD Event → RawEvent. */
export function fromJsonLd(x: any, source: EventSource): RawEvent | null {
  const url = typeof x.url === "string" ? x.url.split("?")[0] : null;
  if (!url || !x.name || !x.startDate) return null;
  const locs = Array.isArray(x.location) ? x.location : x.location ? [x.location] : [];
  const place = locs.find((l: any) => /Place/.test(String(l?.["@type"]))) ?? null;
  const online = /Online/.test(String(x.eventAttendanceMode ?? "")) && !/Mixed/.test(String(x.eventAttendanceMode ?? ""))
    || (!place && locs.some((l: any) => /Virtual/.test(String(l?.["@type"]))));
  const addr = place?.address;
  const org = Array.isArray(x.organizer) ? x.organizer[0] : x.organizer;
  const image = Array.isArray(x.image) ? x.image[0] : x.image;
  return {
    source, url, title: clean(x.name, 200)!, start: String(x.startDate), end: x.endDate ? String(x.endDate) : null,
    venue: clean(place?.name, 160),
    address: typeof addr === "string" ? clean(addr, 200) : clean([addr?.streetAddress, addr?.addressLocality].filter(Boolean).join(", "), 200),
    city: typeof addr === "object" ? clean(addr?.addressLocality, 80) : null,
    country: typeof addr === "object" ? clean(typeof addr?.addressCountry === "object" ? addr.addressCountry?.name : addr?.addressCountry, 60) : null,
    online,
    organizer: clean(typeof org === "string" ? org : org?.name, 120),
    description: clean(x.description),
    price: ldPrice(x.offers),
    image: typeof image === "string" ? image : (image?.url ?? null),
  };
}

export function parseLumaCity(html: string): RawEvent[] {
  const events = nextData(html)?.props?.pageProps?.initialData?.data?.events;
  if (!Array.isArray(events)) return [];
  return events.map((e: any): RawEvent | null => {
    const ev = e?.event;
    if (!ev?.name || !ev?.start_at || !ev?.url) return null;
    const g = ev.geo_address_info ?? {};
    const t = e.ticket_info;
    return {
      source: "luma", url: `https://luma.com/${ev.url}`, title: clean(ev.name, 200)!, start: ev.start_at, end: ev.end_at ?? null,
      venue: clean(g.address, 160), address: clean(g.full_address, 200), city: clean(g.city, 80), country: clean(g.country_code ?? g.country, 60),
      online: ev.location_type === "online",
      // Individual hosts show as a calendar called "Personal": no organizer then.
      organizer: [e.calendar?.name, e.hosts?.[0]?.name].map((n) => clean(n, 120)).find((n) => n && n !== "Personal") ?? null,
      description: null,
      price: t ? (t.is_free ? "Free" : null) : null,
      image: ev.cover_url ?? null,
      attendees: Number.isFinite(e.guest_count) ? e.guest_count : null,
    };
  }).filter((x): x is RawEvent => !!x);
}

export function parseEventbriteList(html: string): RawEvent[] {
  return jsonLdEvents(html).map((x) => fromJsonLd(x, "eventbrite")).filter((x): x is RawEvent => !!x);
}

export function parseMeetupSearch(html: string): RawEvent[] {
  const ap = nextData(html)?.props?.pageProps?.__APOLLO_STATE__;
  if (!ap || typeof ap !== "object") return [];
  const ref = (r: any) => (r?.__ref ? ap[r.__ref] : r);
  const out: RawEvent[] = [];
  for (const [k, e] of Object.entries<any>(ap)) {
    if (!k.startsWith("Event:") || !e?.title || !e?.dateTime || !e?.eventUrl) continue;
    const v = ref(e.venue) ?? {};
    const group = ref(e.group) ?? {};
    const photo = ref(e.featuredEventPhoto) ?? ref(e.displayPhoto);
    const fee = e.feeSettings;
    out.push({
      source: "meetup", url: String(e.eventUrl).split("?")[0], title: clean(e.title, 200)!, start: e.dateTime, end: e.endTime ?? null,
      venue: e.eventType === "ONLINE" ? null : clean(v.name, 160),
      address: clean([v.address, v.city].filter(Boolean).join(", "), 200), city: clean(v.city, 80), country: clean(v.country, 60),
      online: e.eventType === "ONLINE",
      organizer: clean(group.name, 120),
      description: clean(e.description),
      price: fee ? (Number(fee.amount) > 0 ? `${String(fee.currency ?? "").toUpperCase()} ${Number(fee.amount).toLocaleString("en-US")}`.trim() : "Free") : "Free",
      image: photo?.highResUrl ?? photo?.baseUrl ?? null,
      attendees: Number.isFinite(e.rsvps?.totalCount) ? e.rsvps.totalCount : null,
    });
  }
  return out;
}

export function parseGdgChapter(html: string): RawEvent[] {
  const results = nextData(html)?.props?.pageProps?.prerenderData?.upcomingEvents?.results;
  if (!Array.isArray(results)) return [];
  return results.filter((r: any) => r?.title && r?.start_date && r?.url).map((r: any): RawEvent => ({
    source: "gdg", url: r.url, title: clean(r.title, 200)!, start: r.start_date, end: r.end_date ?? null,
    venue: null, address: null, city: "Nairobi", country: "KE", online: /online|virtual/i.test(String(r.event_type_title ?? "")),
    organizer: "GDG Nairobi", description: clean(r.description_short ?? r.description),
    price: /free/i.test(String(r.event_type_title ?? "")) ? "Free" : null,
    image: r.cropped_banner_url ?? r.cropped_picture_url ?? null,
  }));
}

// ── Dates (Nairobi is UTC+3 all year) ─────────────────────────────────────────
const EAT_MS = 3 * 3600_000;
/** True when the source gave a time, not just a day. */
export const hasTime = (iso: string) => /T\d{2}:\d{2}/.test(iso);
/** Calendar day in Nairobi. */
export function nairobiDate(iso: string): string | null {
  if (!hasTime(iso)) return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + EAT_MS).toISOString().slice(0, 10) : null;
}
/** "Tue, 9 Dec 2026 · 17:30 EAT" (or a range). */
export function displayWhen(start: string, end?: string | null): string {
  const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short", year: "numeric" })
    .format(new Date(hasTime(iso) ? iso : `${iso.slice(0, 10)}T12:00:00+03:00`));
  const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
  const d1 = nairobiDate(start), d2 = end ? nairobiDate(end) : null;
  if (d2 && d1 && d2 > d1) return `${day(start)} – ${day(end!)}`;
  return hasTime(start) ? `${day(start)} · ${time(start)}${end && hasTime(end) ? `–${time(end)}` : ""} EAT` : day(start);
}

// ── Where and who ─────────────────────────────────────────────────────────────
const NAIROBI = /\b(nairobi|westlands|kilimani|upper ?hill|karen|lavington|parklands|gigiri|kileleshwa|ngong road|thika road|ruaka|kiambu|cbd|sarit|ihub|nailab)\b/i;
/** In Nairobi (or Kenya without a city), or online. Events elsewhere are dropped. */
export function inScope(e: RawEvent): boolean {
  if (e.online) return true;
  if (e.source === "sme") return true; // curated trade events across Africa: all of them
  const where = [e.city, e.venue, e.address].filter(Boolean).join(" ");
  if (NAIROBI.test(where)) return true;
  const c = (e.country ?? "").toLowerCase();
  return (c === "ke" || c === "kenya") && !e.city;
}

const FOUNDER = /\b(start-?ups?|founders?|entrepreneur\w*|pitch\w*|investor\w*|venture|vc|angel|fundrais\w*|funding|accelerat\w+|incubat\w+|demo ?day|fintech|innovation|sme|business growth|scale-?up|ecosystem|tech summit|africa tech|product|growth)\b/i;
const DEV = /\b(developers?|devs?|devfest|hackathon|coding|code|programming|software|engineer\w*|ai|ml|machine learning|data science|cloud|aws|azure|gcp|google|python|javascript|react|flutter|android|web3|blockchain|open source|devops|api|gdg|tech talk|meetup|build with)\b/i;
const NOISE = /\b(cpr|acls|pals|first aid|nursing|pediatric|medical training|church|believers|worship|gospel|wedding|party|birthday|dinner with|concert|music|fashion|beauty|laundry|cooking|yoga|fitness|zumba|hiking|movie|comedy|karaoke|odoo|phone repair|instructor development|job search|jobs? in|land a job|job seekers?|resume|side hustle|personal brand|easy english|safari|study abroad|university fair|college fair|education fair|life support|bible|art (?:expo|exhibition|fair)|wedding expo|bridal)\b/i;

const BUSINESS = /\b(expo|exhibition|trade (?:fair|show|mission)|fair|b2b|business (?:forum|networking|summit|week|conference|expo)|smes?|msmes?|chamber of commerce|manufacturers?|exporters?|importers?|investment forum|trade|industry week|agribusiness|business community|traders?)\b/i;

/** Keyword view of who an event is for (used when no AI key is set, and as a sanity check on the AI). */
export function keywordAudience(e: RawEvent): { founders: boolean; developers: boolean; business: boolean; noise: boolean } {
  const text = `${e.title}\n${e.organizer ?? ""}\n${(e.description ?? "").slice(0, 1500)}`;
  return { founders: FOUNDER.test(text), developers: DEV.test(text), business: BUSINESS.test(text), noise: NOISE.test(e.title) };
}

/** Same event listed twice (Meetup promoting an Eventbrite event, etc.). */
export function dedupeKey(e: RawEvent): string {
  return `${nairobiDate(e.start)}|${e.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60)}`;
}
