// ── Programme cohorts: startups picked by accelerators, competitions, grant programmes ──
// The idea and MVP companies angels and accelerators look for rarely raise a reported round;
// they show up when a programme names them ("X selects 12 startups for its third cohort").
// deal-radar reads such headlines (isCohortHeadline) with COHORT_SYSTEM; cleanCohort keeps a
// company only when its name is in the article, and its quote only when the words are there.
// cohort_ingest (SQL, 20261231430000_programme_cohorts.sql) stores them apart from rounds.
import { fence, UNTRUSTED_GUARD } from "./untrusted.ts";
import { FUNDING_RE, inText, isAfricaText } from "./investor-edge.ts";

const COHORT_RE = /\b(cohort|accelerator|incubat\w*|selects?|selected|shortlist\w*|finalists?|winners?|wins?|won|prize|competition|challenge|grantees?|fellows(hip)?|demo day|bootcamp|class of)\b/i;
const STARTUP_RE = /\b(startups?|start-ups?|founders?|entrepreneurs?|ventures?|innovators?|companies|smes?)\b/i;

/** A programme headline that is not already a funding headline. */
export function isCohortHeadline(title: string, africaSite: boolean): boolean {
  if (FUNDING_RE.test(title) || !COHORT_RE.test(title) || !STARTUP_RE.test(title)) return false;
  return africaSite || isAfricaText(title);
}

export const COHORT_KINDS = ["accelerator", "incubator", "competition", "grant", "fellowship", "other"] as const;
export const COHORT_RESULTS = ["selected", "finalist", "winner", "grantee"] as const;

export const COHORT_SYSTEM = `You read one news article about a programme that picked African startups: an accelerator or incubator cohort, a competition's finalists or winners, a grant programme's grantees, or a fellowship. Answer with JSON only:
{"is_cohort":true|false,"programme":"programme name as written","organiser":"organisation that runs it, as written, or null",
 "kind":"accelerator|incubator|competition|grant|fellowship|other","date":"YYYY-MM-DD of the announcement or null",
 "per_company_usd":number each company gets in US dollars, only if the article says so, else null,"evidence":"the exact words about money per company, or null",
 "companies":[{"name":"startup name as written","country":"ISO 2-letter code of its home country or null","sector":"one or two words or null",
   "one_liner":"what it does, from the article, at most 15 words, or null","result":"selected|finalist|winner|grantee","quote":"the exact words naming it"}]}
Rules: is_cohort is false when the article is not about a programme naming startups. List every startup the article names, never the
organiser, sponsors, judges or investors. Copy names and quotes word for word. Never guess: leave out what the article doesn't say.`;

export function cohortPrompt(title: string, text: string): { system: string; user: string } {
  return { system: `${COHORT_SYSTEM}\n${UNTRUSTED_GUARD}`, user: `Headline: ${fence("headline", title.slice(0, 300))}\n\nArticle:\n${fence("article", text.slice(0, 14000))}` };
}

export interface CohortCompany { name: string; country: string | null; sector: string | null; one_liner: string | null; result: string; quote: string | null }
export interface Cohort {
  programme: string; organiser: string | null; kind: string; date: string | null; per_company_usd: number | null; evidence: string | null;
  companies: CohortCompany[];
}

// Judges' and sponsors' firms, not picked startups.
const FIRM_RE = /\b(ventures|capital|partners|fund|foundation|bank|investments?|holdings|group|agency|ministry|university)$/i;
const str = (x: unknown, max = 200) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "");
const flat = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const quoted = (q: string, text: string) => q.length >= 8 && ` ${flat(text)} `.includes(` ${flat(q)} `);

export function cleanCohort(raw: unknown, text: string, fallbackDate: string | null, today = new Date().toISOString().slice(0, 10)): Cohort | null {
  const r = (raw ?? {}) as Record<string, any>;
  if (r.is_cohort !== true) return null;
  const programme = str(r.programme);
  if (!programme || !inText(programme, text)) return null;
  const organiser = str(r.organiser) || null;
  const kind = (COHORT_KINDS as readonly string[]).includes(r.kind) ? r.kind : "other";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(r.date)) && str(r.date) <= today && str(r.date) >= "2015-01-01" ? str(r.date) : fallbackDate;
  const evidence = str(r.evidence, 400) || null;
  const amt = Number(r.per_company_usd);
  // Money per company only with the words that say it.
  const per = Number.isFinite(amt) && amt >= 500 && amt <= 5_000_000 && evidence && quoted(evidence, text) ? Math.round(amt) : null;
  const companies: CohortCompany[] = [];
  const skip = [programme, organiser ?? ""].map(flat);
  for (const c of Array.isArray(r.companies) ? r.companies : []) {
    const name = str(c?.name, 120);
    if (name.length < 2 || !inText(name, text) || skip.includes(flat(name)) || FIRM_RE.test(name) || companies.some((x) => flat(x.name) === flat(name))) continue;
    const quote = str(c?.quote, 400);
    const country = /^[A-Za-z]{2}$/.test(str(c?.country)) ? str(c.country).toUpperCase() : null;
    companies.push({
      name, country, sector: str(c?.sector, 60) || null,
      one_liner: str(c?.one_liner, 200) || null,
      result: (COHORT_RESULTS as readonly string[]).includes(c?.result) ? c.result : "selected",
      quote: quote && quoted(quote, text) && inText(name, quote) ? quote : null,
    });
    if (companies.length >= 80) break;
  }
  if (!companies.length) return null;
  return { programme, organiser: organiser && inText(organiser, text) ? organiser : null, kind, date, per_company_usd: per, evidence: per ? evidence : null, companies };
}
