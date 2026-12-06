import { assertEquals, assert } from "jsr:@std/assert@1";
import * as c from "./events-core.ts";

const next = (data: unknown) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: data } })}</script></html>`;

Deno.test("Luma city page", () => {
  const html = next({ initialData: { data: { events: [
    { event: { name: "Founders &amp; Funders", start_at: "2026-12-09T14:30:00.000Z", end_at: "2026-12-09T17:30:00.000Z", url: "abc123", location_type: "offline",
      geo_address_info: { address: "iHub", full_address: "Senteu Plaza, Nairobi", city: "Nairobi", country_code: "KE" }, cover_url: "https://img/x.png" },
      calendar: { name: "Personal" }, hosts: [{ name: "Jane" }], ticket_info: { is_free: true }, guest_count: 84 },
    { event: { name: "No date", url: "x" } },
  ] } } });
  const [e, ...rest] = c.parseLumaCity(html);
  assertEquals(rest.length, 0);
  assertEquals(e.url, "https://luma.com/abc123");
  assertEquals(e.title, "Founders & Funders");
  assertEquals(e.organizer, "Jane"); // "Personal" calendar is skipped
  assertEquals(e.price, "Free");
  assertEquals(e.attendees, 84);
  assert(c.inScope(e));
});

Deno.test("Eventbrite JSON-LD list", () => {
  const ld = { "@type": "ItemList", itemListElement: [{ "@type": "ListItem", item: {
    "@type": "Event", name: "AI Summit", url: "https://www.eventbrite.com/e/ai-summit-1?aff=x", startDate: "2027-01-14", endDate: "2027-01-15",
    location: { "@type": "Place", name: "KICC", address: { streetAddress: "Harambee Ave", addressLocality: "Nairobi", addressCountry: "KE" } },
    organizer: { name: "EA Summits" } } }] };
  const html = `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  const [e] = c.parseEventbriteList(html);
  assertEquals(e.url, "https://www.eventbrite.com/e/ai-summit-1");
  assertEquals(e.city, "Nairobi");
  assertEquals(e.organizer, "EA Summits");
  assert(!e.online);
  assertEquals(c.displayWhen(e.start, e.end), "Thu, 14 Jan 2027 – Fri, 15 Jan 2027");
});

Deno.test("Meetup search (Apollo state)", () => {
  const html = next({ __APOLLO_STATE__: {
    "Group:1": { name: "Nairobi Python" },
    "Event:9": { title: "PyData Night", dateTime: "2026-12-10T18:00:00+03:00", eventUrl: "https://www.meetup.com/x/events/9/", eventType: "PHYSICAL",
      venue: { name: "Nailab", address: "Bishop Magua", city: "Nairobi", country: "ke" }, group: { __ref: "Group:1" }, rsvps: { totalCount: 40 } },
  } });
  const [e] = c.parseMeetupSearch(html);
  assertEquals(e.organizer, "Nairobi Python");
  assertEquals(e.venue, "Nailab");
  assertEquals(e.price, "Free");
  assertEquals(c.nairobiDate(e.start), "2026-12-10");
  assert(c.keywordAudience(e).developers);
});

Deno.test("GDG chapter page", () => {
  const html = next({ prerenderData: { upcomingEvents: { results: [
    { title: "DevFest Nairobi", start_date: "2026-12-12T06:00:00Z", url: "https://gdg.community.dev/e/x/", event_type_title: "In-person" },
  ] } } });
  const [e] = c.parseGdgChapter(html);
  assertEquals(e.city, "Nairobi");
  assert(!e.online);
  assert(c.inScope(e));
});

Deno.test("dates in Nairobi time", () => {
  assertEquals(c.nairobiDate("2026-12-09T22:30:00Z"), "2026-12-10"); // 01:30 next day in Nairobi
  assertEquals(c.nairobiDate("2026-12-09"), "2026-12-09");
  assertEquals(c.nairobiDate("soon"), null);
  assertEquals(c.displayWhen("2026-12-09T14:30:00Z", "2026-12-09T17:30:00Z"), "Wed, 9 Dec 2026 · 17:30–20:30 EAT");
});

Deno.test("scope, audience and dedupe", () => {
  const base = { source: "eventbrite" as const, url: "u", title: "Pitch Night for Startups", start: "2026-12-09T15:00:00Z", online: false };
  assert(c.inScope({ ...base, city: "Westlands" }));
  assert(c.inScope({ ...base, country: "Kenya" }));
  assert(!c.inScope({ ...base, city: "Mombasa", country: "KE" }));
  assert(!c.inScope({ ...base, city: "Lagos" }));
  assert(c.inScope({ ...base, online: true }));
  const a = c.keywordAudience(base);
  assert(a.founders && !a.noise);
  assert(c.keywordAudience({ ...base, title: "CPR & First Aid Training" }).noise);
  assertEquals(c.dedupeKey(base), c.dedupeKey({ ...base, source: "meetup", url: "v", title: "PITCH NIGHT for startups!" }));
});
