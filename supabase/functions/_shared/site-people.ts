// ── People named on an organisation's website ────────────────────────────────
// Reads the home page and up to two team/about pages, asks the AI to list the people
// the text names, and keeps only names that really appear in the text
// (verifyPeople). Shared by investor-agent and crm-ai.
import { aiChain } from "./ai.ts";
import { fence, injectionSignals, UNTRUSTED_GUARD } from "./untrusted.ts";
import { parseJson } from "./deal-core.ts";
import { safeFetch } from "./safe-fetch.ts";
import {
  applyLinks, htmlText, pageLinks, parseTicket, type Person, type SiteFacts, siteEmails, stagesIn, teamPages, verifyPeople, verifyQuotes,
} from "./investor-match.ts";

const UA = "Mozilla/5.0 (compatible; VenturePrepBot/1.0; +https://ventureprep.app)";

export async function fetchPage(u: string, ms = 7000): Promise<{ html: string; url: string } | null> {
  try {
    const target = /^https?:\/\//i.test(u) ? u : `https://${u}`;
    const res = await safeFetch(target, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(ms) });
    if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "html")) return null;
    const html = (await res.text()).slice(0, 600_000);
    return { html, url: res.url || target };
  } catch { return null; }
}

const PEOPLE_SYSTEM = `You read text copied from an organisation's website and list the people named on it who work there.
Answer with JSON only: {"people":[{"name":"Full Name","role":"their title","linkedin":"url or null"}]}.
Copy names exactly as written. Only people the text says work at the organisation (partners, founders, directors, team).
Never add anyone who is not in the text. If nobody is named, return {"people":[]}.
${UNTRUSTED_GUARD}`;

/** People who work at an organisation, read from its website (home + team/about pages). */
/** `ok` is false when the site couldn't be read or the AI never answered — such a result
 *  is not cached, so the next view tries again. */
export async function peopleFrom(website: string | null, org: string, focus: "team" | "founders", chain: string[]): Promise<{ people: Person[]; sources: string[]; ok: boolean }> {
  if (!website) return { people: [], sources: [], ok: true };
  const home = await fetchPage(website);
  if (!home) return { people: [], sources: [], ok: false };
  const pages = [home, ...(await Promise.all(teamPages(pageLinks(home.html, home.url), home.url, focus === "team" ? 2 : 1).map((u) => fetchPage(u, 6000))))]
    .filter((p): p is { html: string; url: string } => !!p);
  const people: Person[] = [];
  const sources: string[] = [];
  let answered = 0;
  // Team pages first: that's where names are.
  for (const p of pages.slice(1).concat(pages[0])) {
    const text = htmlText(p.html);
    if (text.length < 80) continue;
    // a page that talks to AI tools isn't read by one: its people would be untrustworthy
    if (injectionSignals(text).length) { console.warn("site-people: page skipped, instructions aimed at AI", p.url); continue; }
    const links = pageLinks(p.html, p.url);
    const want = focus === "team" ? "the investment team: partners, managing directors, principals, founders of the firm" : "the founders, co-founders and CEO of the company";
    try {
      const r = await aiChain(chain, [
        { role: "system", content: PEOPLE_SYSTEM },
        { role: "user", content: `Organisation: ${org}\nPage: ${p.url}\nList ${want}.\nLinkedIn links on the page:\n${links.filter((l) => /linkedin\.com\/in\//i.test(l)).slice(0, 40).join("\n") || "(none)"}\n\nPage text:\n${fence("page", text.slice(0, 9000))}` },
      ], { maxTokens: 700, temperature: 0, json: true, timeoutMs: 15_000, maxWaitS: 5 });
      answered++;
      const found = verifyPeople(parseJson(r.text), text, links, p.url, focus === "team" ? 6 : 3)
        .filter((x) => !people.some((y) => y.name.toLowerCase() === x.name.toLowerCase()));
      if (found.length) { people.push(...found); sources.push(p.url); }
    } catch (e) { console.warn("investor-agent people", org, String(e)); }
    if (people.length >= (focus === "team" ? 6 : 3)) break;
  }
  return { people, sources, ok: answered > 0 || people.length > 0 };
}


// ── Deep dive: one read of an investor's site gives the team AND what they say ──
// One AI call per page (Groq's per-minute token limit is tight): people who work there,
// plus sentences copied word for word about what they invest in. Names and quotes are
// kept only if they really appear on the page.
const SITE_SYSTEM = `You read text copied from an investor's website. Answer with JSON only:
{"people":[{"name":"Full Name","role":"their title","linkedin":"url or null"}],"quotes":["exact sentence", ...]}
people: only people the text says work at the firm (partners, managing directors, principals, founders of the firm, investment team). Copy names exactly.
quotes: up to 4 sentences copied WORD FOR WORD that say what they invest in, what they look for, their cheque size or stage, or how to pitch them.
Never rephrase, summarise or add anything that is not in the text. Use [] when there is nothing.
${UNTRUSTED_GUARD}`;

const INVEST_RE = /\b(invest|ticket|cheque|check size|we back|we fund|funding|stage)\b/i;

export async function investorSite(website: string | null, org: string, chain: string[]): Promise<{ people: Person[]; facts: SiteFacts; ok: boolean }> {
  const facts: SiteFacts = { quotes: [], emails: [], apply_url: null, ticket_min_usd: null, ticket_max_usd: null, stages: [], sources: [] };
  if (!website) return { people: [], facts, ok: true };
  const home = await fetchPage(website);
  if (!home) return { people: [], facts, ok: false };
  const links = pageLinks(home.html, home.url);
  facts.apply_url = applyLinks(links, home.url);
  const host = (() => { try { return new URL(home.url).host; } catch { return ""; } })();
  const extra = [...new Set([
    ...teamPages(links, home.url, 2),
    facts.apply_url,
    links.find((l) => /\/contact/i.test(l) && l.includes(host)),
  ].filter((x): x is string => !!x))].slice(0, 3);
  const pages = [home, ...(await Promise.all(extra.map((u) => fetchPage(u, 6000))))].filter((p): p is { html: string; url: string } => !!p);
  facts.emails = [...new Set(pages.flatMap((p) => siteEmails(p.html, website)))].slice(0, 4);

  const people: Person[] = [];
  let answered = 0;
  for (const p of pages) {
    const text = htmlText(p.html);
    if (text.length < 80) continue;
    // Cheque and stage: only from sentences about investing (no AI needed).
    for (const sentence of text.split(/(?<=[.!?])\s+/).filter((x) => INVEST_RE.test(x)).slice(0, 40)) {
      const t = parseTicket(sentence);
      if ((t.min || t.max) && facts.ticket_min_usd === null && facts.ticket_max_usd === null) {
        facts.ticket_min_usd = t.min; facts.ticket_max_usd = t.max;
        if (!facts.sources.includes(p.url)) facts.sources.push(p.url);
      }
      for (const st of stagesIn(sentence)) if (!facts.stages.includes(st)) facts.stages.push(st);
    }
    if (people.length >= 6 && facts.quotes.length >= 4) continue;
    if (injectionSignals(text).length) { console.warn("site-people: page skipped, instructions aimed at AI", p.url); continue; }
    const pageLinksHere = pageLinks(p.html, p.url);
    try {
      const r = await aiChain(chain, [
        { role: "system", content: SITE_SYSTEM },
        { role: "user", content: `Investor: ${org}\nPage: ${p.url}\nLinkedIn links on the page:\n${pageLinksHere.filter((l) => /linkedin\.com\/in\//i.test(l)).slice(0, 30).join("\n") || "(none)"}\n\nPage text:\n${fence("page", text.slice(0, 7000))}` },
      ], { maxTokens: 900, temperature: 0, json: true, timeoutMs: 15_000, maxWaitS: 8 });
      answered++;
      const raw = parseJson(r.text);
      const found = verifyPeople(raw, text, pageLinksHere, p.url, 6).filter((x) => !people.some((y) => y.name.toLowerCase() === x.name.toLowerCase()));
      people.push(...found.slice(0, 6 - people.length));
      const qs = verifyQuotes(raw, text, p.url, 4 - facts.quotes.length);
      facts.quotes.push(...qs);
      if ((found.length || qs.length) && !facts.sources.includes(p.url)) facts.sources.push(p.url);
    } catch (e) { console.warn("investor site", org, String(e)); }
  }
  return { people, facts, ok: answered > 0 || people.length > 0 || facts.emails.length > 0 };
}
