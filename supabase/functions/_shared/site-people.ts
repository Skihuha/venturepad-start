// ── People named on an organisation's website ────────────────────────────────
// Reads the home page and up to two team/about pages, asks the AI to list the people
// the text names, and keeps only names that really appear in the text
// (verifyPeople). Shared by investor-agent and crm-ai.
import { aiChain } from "./ai.ts";
import { parseJson } from "./deal-core.ts";
import { htmlText, pageLinks, type Person, teamPages, verifyPeople } from "./investor-match.ts";

const UA = "Mozilla/5.0 (compatible; VenturePrepBot/1.0; +https://ventureprep.app)";

async function fetchPage(u: string, ms = 7000): Promise<{ html: string; url: string } | null> {
  try {
    const target = /^https?:\/\//i.test(u) ? u : `https://${u}`;
    const res = await fetch(target, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(ms) });
    if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "html")) return null;
    const html = (await res.text()).slice(0, 600_000);
    return { html, url: res.url || target };
  } catch { return null; }
}

const PEOPLE_SYSTEM = `You read text copied from an organisation's website and list the people named on it who work there.
Answer with JSON only: {"people":[{"name":"Full Name","role":"their title","linkedin":"url or null"}]}.
Copy names exactly as written. Only people the text says work at the organisation (partners, founders, directors, team).
Never add anyone who is not in the text. If nobody is named, return {"people":[]}.`;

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
    const links = pageLinks(p.html, p.url);
    const want = focus === "team" ? "the investment team: partners, managing directors, principals, founders of the firm" : "the founders, co-founders and CEO of the company";
    try {
      const r = await aiChain(chain, [
        { role: "system", content: PEOPLE_SYSTEM },
        { role: "user", content: `Organisation: ${org}\nPage: ${p.url}\nList ${want}.\nLinkedIn links on the page:\n${links.filter((l) => /linkedin\.com\/in\//i.test(l)).slice(0, 40).join("\n") || "(none)"}\n\nPage text:\n"""\n${text.slice(0, 9000)}\n"""` },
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

