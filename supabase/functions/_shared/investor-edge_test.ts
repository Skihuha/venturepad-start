import { feedText, isJunkInvestor, retryDue } from "./investor-edge.ts";
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  applyChatbot, baselineKey, cleanDeal, FUNDING_RE, inNames, isAfricaText, parseNames, parseRss, personLevel, type TeamPerson, whoToEmail,
} from "./investor-edge.ts";

Deno.test("person levels from job titles", () => {
  assertEquals(personLevel("Investment Analyst"), "analyst");
  assertEquals(personLevel("Associate"), "associate");
  assertEquals(personLevel("Associate Partner"), "partner");
  assertEquals(personLevel("Principal"), "principal");
  assertEquals(personLevel("Investment Manager"), "principal");
  assertEquals(personLevel("Venture Partner"), "venture_partner");
  assertEquals(personLevel("Managing Partner"), "leader");
  assertEquals(personLevel("General Partner"), "leader");
  assertEquals(personLevel("Co-founder & CEO"), "leader");
  assertEquals(personLevel("Partner"), "partner");
  assertEquals(personLevel("Scout"), "scout");
  assertEquals(personLevel(""), "other");
  assertEquals(personLevel(null), "other");
});

const person = (p: Partial<TeamPerson>): TeamPerson => ({
  name: "X Y", title: null, level: "other", email: null, linkedin: null, sectors: [], countries: [], evidence: [], last_seen: null, ...p,
});
const NOW = new Date("2026-12-01").getTime();

Deno.test("who to email: an associate in your sector beats the managing partner", () => {
  const w = whoToEmail([
    person({ name: "Grace MP", title: "Managing Partner", level: "leader", evidence: [{ kind: "listing", url: "https://a" }] }),
    person({ name: "Amina Kariuki", title: "Associate", level: "associate", sectors: ["Fintech"], countries: ["KE"],
      evidence: [{ kind: "deal_quote", url: "https://news/1", date: "2026-09-01", company: "PayCo" }] }),
  ], ["fintech", "payment"], "KE", NOW)!;
  assertEquals(w.name, "Amina Kariuki");
  assert(w.why.startsWith("Associate · spoke for the fund on a deal (latest: PayCo, Sep 2026)"));
  assert(w.why.includes("your sector"));
  assertEquals(w.source, "https://news/1");
});

Deno.test("who to email: only partners → say a warm intro works best", () => {
  const w = whoToEmail([person({ name: "Grace MP", title: "Managing Partner", level: "leader" })], ["fintech"], "", NOW)!;
  assert(w.why.includes("warm intro"));
  assertEquals(whoToEmail([], ["fintech"], "", NOW), null);
});

Deno.test("chatbot names match give or take Capital / Ventures", () => {
  const names = parseNames({ investors: ["TLcom Capital", "Partech Africa", { name: "Antler" }, "", 42] });
  assertEquals(names, ["TLcom Capital", "Partech Africa", "Antler", "42"]);
  assert(inNames("TLcom", names));
  assert(inNames("Partech Partners", names));
  assert(inNames("Antler East Africa", names));
  assert(!inNames("Ant Capital", names));
  assert(!inNames("Kepler Fund", names));
  assertEquals(parseNames("nonsense"), []);
});

Deno.test("chatbot picks move down unless asked for, and are marked", () => {
  const ranked = [{ id: "a", score: 70 }, { id: "b", score: 65 }];
  const names = new Map([["a", "Antler"], ["b", "Quiet Angels Kenya"]]);
  const out = applyChatbot(ranked, names, ["Antler"], false);
  assertEquals(out.map((x) => x.id), ["b", "a"]);
  assertEquals(out.find((x) => x.id === "a")!.chatbot, true);
  assertEquals(out.find((x) => x.id === "b")!.chatbot, false);
  assertEquals(applyChatbot(ranked, names, ["Antler"], true).map((x) => x.id), ["a", "b"]);
  assertEquals(applyChatbot(ranked, names, null, false), ranked);
  assertEquals(baselineKey({ sector: " Fintech", stage: "seed", country: "", kinds: ["vc", "angels"] }), "fintech|seed|AF|angels,vc");
});

Deno.test("RSS items, funding headlines and Africa filter", () => {
  const xml = `<rss><channel><item><title><![CDATA[PayCo raises $2M seed &#8211; led by Quiet Angels]]></title><link>https://news.example/payco</link>
    <pubDate>Mon, 24 Nov 2026 09:00:00 +0000</pubDate></item><item><title>No link</title></item></channel></rss>`;
  const items = parseRss(xml);
  assertEquals(items.length, 1);
  assertEquals(items[0].link, "https://news.example/payco");
  assertEquals(items[0].date, "2026-11-24");
  assert(FUNDING_RE.test(items[0].title));
  assert(!FUNDING_RE.test("Ten tips for better sleep"));
  assert(isAfricaText("A Lagos startup"));
  assert(!isAfricaText("A Berlin startup"));
});

const ARTICLE = `Nairobi-based PayCo has raised $2 million in a seed round led by Quiet Angels Kenya, with participation from Acacia Fund and existing investors.
"We back founders who build for the informal economy," said Amina Kariuki, Associate at Quiet Angels Kenya. Separately, Acacia Fund announced the first close of its $40 million Fund II.`;

Deno.test("deal reading keeps only what the article says", () => {
  const d = cleanDeal({
    kind: "deal",
    company: { name: "PayCo", country: "ke", sector: "Fintech", website: "not a url" },
    round: "Seed", amount_usd: 2000000, date: "2026-11-24",
    investors: [{ name: "Quiet Angels Kenya", lead: true }, { name: "Acacia Fund" }, { name: "existing investors" }, { name: "Sequoia" }],
    people: [
      { name: "Amina Kariuki", title: "Associate", firm: "Quiet Angels Kenya", quote: "We back founders who build for the informal economy" },
      { name: "John Invented", title: "Partner", firm: "Quiet Angels Kenya", quote: "made up" },
      { name: "Amina Kariuki", title: "Associate", firm: "Quiet Angels Kenya", quote: null },
    ],
    new_fund: { firm: "Acacia Fund", name: "Fund II", amount_usd: 40000000 },
  }, ARTICLE, "2026-11-20", "2026-12-01")!;
  assertEquals(d.company, { name: "PayCo", website: null, country: "KE", sector: "Fintech" });
  assertEquals(d.investors.map((x) => [x.name, x.lead, x.role]), [["Quiet Angels Kenya", true, "lead"], ["Acacia Fund", false, "participant"]]);
  assertEquals(d.stage, "Seed");
  assertEquals(d.people.length, 1);
  assertEquals(d.people[0].quote, "We back founders who build for the informal economy");
  assertEquals(d.people[0].title, "Associate");
  assertEquals(d.new_fund, { firm: "Acacia Fund", name: "Fund II", amount_usd: 40000000 });
  assertEquals(d.date, "2026-11-24");
});

Deno.test("deal reading: invented quote dropped, future date replaced, no investors = nothing", () => {
  const d = cleanDeal({
    kind: "deal", company: { name: "PayCo" }, date: "2030-01-01", investors: [{ name: "Acacia Fund" }],
    people: [{ name: "Amina Kariuki", title: "Chief Wizard", firm: "Quiet Angels Kenya", quote: "Words she never said at all" }],
  }, ARTICLE, "2026-11-20", "2026-12-01")!;
  assertEquals(d.date, "2026-11-20");
  assertEquals(d.people[0].quote, null);
  assertEquals(d.people[0].title, null);
  assertEquals(cleanDeal({ kind: "deal", company: { name: "PayCo" }, investors: [{ name: "Sequoia" }] }, ARTICLE, null), null);
  assertEquals(cleanDeal({ kind: "none" }, ARTICLE, null), null);
  assertEquals(cleanDeal({ kind: "fund", new_fund: { firm: "Nobody Capital" } }, ARTICLE, null), null);
});

Deno.test("chatbot check never lifts a claim-only fund over a backer of companies like yours", () => {
  const out = applyChatbot([{ id: "a", score: 40, tier: 1 }, { id: "b", score: 80, tier: 4 }], new Map([["a", "Delta40"], ["b", "Big Fund"]]), ["Delta40"], false);
  assertEquals(out.map((x) => x.id), ["a", "b"]);
});

Deno.test("placeholders are not firms; real firms with those words are", () => {
  for (const j of ["Existing investors", "existing investors", "Unnamed angel investor", "Strategic investors", "angel investors", "Undisclosed", "other angel investors", "Local investors"]) assert(isJunkInvestor(j), j);
  for (const f of ["International Finance Corporation", "Local Globe", "LocalGlobe", "Strategic Capital Partners Fund", "Other Ventures"]) assert(!isJunkInvestor(f), f);
});

Deno.test("feeds carry the article text, so a slow site's story can still be read", () => {
  const xml = `<rss><channel><item><title>Khaime Raises USD 500K Pre-Seed</title><link>https://weetracker.com/2026/11/20/khaime/</link>
    <pubDate>Fri, 20 Nov 2026 08:00:00 +0000</pubDate><description><![CDATA[Short teaser]]></description>
    <content:encoded><![CDATA[<p>Kenya&#8217;s Khaime has raised USD 500K led by <strong>Launch Africa Ventures</strong> &#038; others.</p><script>x()</script>]]></content:encoded></item>
    <item><title>No body</title><link>https://x.test/a</link></item></channel></rss>`;
  const items = parseRss(xml);
  assertEquals(items[0].text, "Kenya's Khaime has raised USD 500K led by Launch Africa Ventures & others.");
  assertEquals(items[1].text, "");
  assertEquals(feedText("&lt;p&gt;Escaped &amp;amp; HTML&lt;/p&gt;"), "Escaped & HTML");
});

Deno.test("unreadable articles are retried 3 times, 6 hours apart", () => {
  const now = new Date("2026-12-13T12:00:00Z").getTime();
  assert(retryDue({ outcome: "unreadable", tries: 1, tried_at: "2026-12-13T05:00:00Z" }, now));
  assert(!retryDue({ outcome: "unreadable", tries: 1, tried_at: "2026-12-13T09:00:00Z" }, now));
  assert(!retryDue({ outcome: "unreadable", tries: 3, tried_at: "2026-12-01T00:00:00Z" }, now));
  assert(retryDue({ outcome: "unreadable", tries: null, tried_at: null }, now));   // rows from before tries were kept
  assert(!retryDue({ outcome: "deal", tries: 1, tried_at: null }, now));
});

Deno.test("deal prompt fences the article; a website the article doesn't name is dropped", async () => {
  const { dealPrompt, cleanDeal } = await import("./investor-edge.ts");
  const p = dealPrompt("Acme raises $2M", "Acme raised $2M led by Savanna Fund.");
  assertEquals(p.user.includes("<untrusted_article>"), true);
  const text = "Acme raised $2M led by Savanna Fund. Learn more at acme.co.ke.";
  const keep = cleanDeal({ kind: "deal", company: { name: "Acme", website: "https://acme.co.ke" }, investors: [{ name: "Savanna Fund", lead: true }] }, text, null);
  assertEquals(keep?.company?.website, "https://acme.co.ke");
  const drop = cleanDeal({ kind: "deal", company: { name: "Acme", website: "https://evil.example" }, investors: [{ name: "Savanna Fund", lead: true }] }, text, null);
  assertEquals(drop?.company?.website, null);
});

Deno.test("v2: a lead only when the article says so; roles, instrument and evidence checked against the text", () => {
  const art = `Lagos-based Kudi raised ₦800 million ($1.9 million) in debt financing from Lendable. Acacia Fund participated, and Novastar returned as an existing investor. "We co-led this round with Novastar," said a partner at Savanna Capital. The round was announced on 3 March 2023.`;
  const d = cleanDeal({
    kind: "deal", company: { name: "Kudi" }, round: "Debt", amount_usd: 1900000, date: "2023-03-03",
    amount_original: 800000000, currency: "₦",
    evidence: { amount: "₦800 million ($1.9 million)", date: "announced on 3 March 2023", round: "words never written" },
    investors: [
      { name: "Lendable", role: "debt_provider", quote: "in debt financing from Lendable" },
      { name: "Acacia Fund", role: "lead", lead: true },
      { name: "Novastar", role: "follow_on" },
      { name: "Savanna Capital", role: "co_lead", quote: "We co-led this round with Novastar" },
    ],
  }, art, null, "2026-12-01")!;
  assertEquals(d.investors.map((x) => [x.name, x.role, x.lead]), [
    ["Lendable", "debt_provider", false],
    ["Acacia Fund", "participant", false],      // called lead, but the article never says it led
    ["Novastar", "follow_on", false],
    ["Savanna Capital", "co_lead", true],        // its own quote says it co-led
  ]);
  assertEquals(d.stage, "Debt");
  assertEquals(d.instrument, "Venture debt");
  assertEquals([d.amount_original, d.currency], [800000000, "NGN"]);
  assertEquals(d.evidence, { amount: "₦800 million ($1.9 million)", date: "announced on 3 March 2023" });
});

Deno.test("v2: 'led by X' and 'X led' both count as stated", async () => {
  const { leadStated } = await import("./investor-edge.ts");
  assert(leadStated("Partech Africa", "The $5m round was led by Partech Africa, with others joining.", null));
  assert(leadStated("TLcom", "TLcom led the round alongside Raba.", null));
  assert(!leadStated("Raba", "TLcom led the round alongside Raba.", null));
});

Deno.test("scope: acquisitions are exits whatever the model says; unknown scopes are startup", async () => {
  const { cleanDeal } = await import("./investor-edge.ts");
  const text = "Kenyan logistics startup Sendy was acquired by MOVE Holdings in a deal led by MOVE Holdings. Investors MOVE Holdings backed it.";
  const base = { kind: "deal", company: { name: "Sendy", country: "KE" }, investors: [{ name: "MOVE Holdings", role: "participant" }] };
  assertEquals(cleanDeal({ ...base, round: "Acquisition", scope: "startup" }, text, "2025-01-01")?.scope, "exit");
  assertEquals(cleanDeal({ ...base, round: "Seed", scope: "weird" }, text, "2025-01-01")?.scope, "startup");
  const out = cleanDeal({ ...base, round: "Debt", scope: "out_of_scope", scope_reason: "A refinery loan" }, text, "2025-01-01");
  assertEquals(out?.scope, "out_of_scope");
  assertEquals(out?.scope_reason, "A refinery loan");
});
