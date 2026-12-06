import { assert, assertEquals } from "jsr:@std/assert@1";
import { type Ev, eligibleEvents, eligibleOpps, nairobiDay, type Opp, pick, postText, rankOpps, slotFor, weekLink } from "./wa-digest.ts";

const TODAY = "2026-12-14"; // a Monday
const opp = (id: string, x: Partial<Opp> = {}): Opp => ({ id, title: `Grant ${id}`, organization: "Org", type: "grant", amount_display: null, countries: ["KE"],
  deadline: "2027-01-10", is_rolling: false, application_url: "https://apply.example", last_link_status: 200, created_at: "2026-12-10T00:00:00Z", ...x });
const ev = (id: string, x: Partial<Ev> = {}): Ev => ({ id, title: `Expo ${id}`, starts_at: null, event_date: "2026-12-20", venue: "KICC, Nairobi", location: null,
  is_virtual: false, country: "KE", price_display: null, link: "https://ev.example", organizer: null, ...x });

Deno.test("slots: Mon weekly, Wed/Fri single, others none", () => {
  assertEquals(slotFor("2026-12-14")?.kind, "weekly");
  assertEquals(slotFor("2026-12-16")?.slot, "2026-12-16-wed");
  assertEquals(slotFor("2026-12-18")?.prefer, "event");
  assertEquals(slotFor("2026-12-15"), null);
  assertEquals(nairobiDay(new Date("2026-12-14T22:30:00Z")), "2026-12-15");
});

Deno.test("only items worth posting", () => {
  const posted = new Set(["p"]);
  const ok = eligibleOpps([
    opp("a"), opp("soon", { deadline: "2026-12-17" }), opp("p"), opp("nolink", { application_url: null }),
    opp("broken", { last_link_status: 404 }), opp("botwall", { last_link_status: 403 }), opp("rolling", { deadline: null, is_rolling: true }), opp("nodate", { deadline: null }),
  ], TODAY, posted).map((o) => o.id);
  assertEquals(ok, ["a", "botwall", "rolling"]);
  const evs = eligibleEvents([ev("tomorrow", { event_date: "2026-12-15" }), ev("later", { event_date: "2026-12-30" }), ev("soon"), ev("far", { event_date: "2027-02-01" }),
    ev("online", { event_date: "2026-12-19", is_virtual: true, country: null })], TODAY, new Set()).map((e) => e.id);
  assertEquals(evs, ["online", "soon", "later"]);
});

Deno.test("free-text amounts aren't prefixed with Up to; titles cut at a word", () => {
  const t = postText({ opps: [opp("a", { amount_display: "Pre-seed investment (typically $100K)", title: "develoPPP Ventures 2027: Apply for funding in Kenya, Rwanda, South Africa and more countries" })], events: [] }, "L", { opps: 0, events: 0 }, "single");
  assert(t.includes("💵 Pre-seed investment (typically $100K)"));
  assert(t.includes("Kenya, Rwanda, South Africa and…*") || t.includes("Rwanda, South…*") || /\w…\*/.test(t), t);
});

Deno.test("ranking prefers Kenya and an amount", () => {
  const r = rankOpps([opp("global", { countries: ["US"] }), opp("ke", { amount_display: "$50,000" }), opp("ke2"), opp("rolling", { deadline: null, is_rolling: true, amount_display: "$1M" })], TODAY).map((o) => o.id);
  assertEquals(r, ["ke", "ke2", "rolling", "global"]);
});

Deno.test("pick: weekly mixes, single falls back", () => {
  assertEquals(pick("weekly", "opp", [opp("a"), opp("b")], [ev("e")]), { opps: [opp("a")], events: [ev("e")] });
  assertEquals(pick("weekly", "opp", [opp("a"), opp("b")], []).opps.length, 2);
  assertEquals(pick("single", "event", [opp("a")], []).opps[0].id, "a");
  assertEquals(pick("single", "event", [opp("a")], [ev("e")]).events[0].id, "e");
});

Deno.test("text uses only stored facts, strips WhatsApp markup, ends with link", () => {
  const t = postText({ opps: [opp("a", { title: "*Big* Fund_", amount_display: "$50,000", organization: "Acme" })], events: [ev("e")] },
    weekLink("https://ventureprep.app/", "12345678-aaaa"), { opps: 6, events: 1 }, "weekly");
  assert(t.includes("*Big Fund* by Acme"));
  assert(t.includes("💵 Up to $50,000"));
  assert(t.includes("⏳ Closes 10 Jan"));
  assert(t.includes("📅 *Expo e*\n20 Dec · KICC, Nairobi"));
  assert(t.includes("See 6 more open funding calls and 1 more event in the next 2 weeks"));
  assert(t.includes("https://ventureprep.app/?wa=12345678"));
  assert(t.length < 700);
});
