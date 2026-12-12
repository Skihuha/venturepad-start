// ── Gee: reading a funding page and comparing it with the founder's Vault ────
// The model only *reads* the page (criteria, priorities, documents). Whether the
// founder meets a criterion is decided here, in code, from Vault facts, so
// "not eligible", "eligible" and "we don't know" are never a model's guess.

import { cleanText } from "./text.ts";
import type { Fact } from "./vault.ts";
import { parseNumber } from "./vault.ts";

// ── The page, as the extension sends it ─────────────────────────────────────
export interface PageField {
  field_id: string; label: string; help?: string; tag?: string; type?: string; name?: string;
  required?: boolean; maxlength?: number | null; options?: string[]; accepts_file?: boolean;
}
export interface PageSnapshot {
  url: string; title: string; main_text: string; headings: string[];
  sections: Array<{ heading: string; text: string }>; fields: PageField[];
  iframes: Array<{ origin: string; readable: boolean }>; links_accepted_hint?: boolean;
}

export function cleanSnapshot(p: PageSnapshot): PageSnapshot {
  return {
    url: cleanText(p.url, 2000),
    title: cleanText(p.title, 300),
    main_text: cleanText(p.main_text, 60_000),
    headings: (p.headings ?? []).slice(0, 80).map((h) => cleanText(h, 200)).filter(Boolean),
    sections: (p.sections ?? []).slice(0, 60).map((s) => ({ heading: cleanText(s.heading, 200), text: cleanText(s.text, 6000) })),
    fields: (p.fields ?? []).slice(0, 150).map((f) => ({
      field_id: cleanText(f.field_id, 100), label: cleanText(f.label, 1000), help: cleanText(f.help ?? "", 1000),
      tag: cleanText(f.tag ?? "", 20), type: cleanText(f.type ?? "", 30), name: cleanText(f.name ?? "", 200),
      required: !!f.required, maxlength: Number.isFinite(f.maxlength) ? Number(f.maxlength) : null,
      options: (f.options ?? []).slice(0, 50).map((o) => cleanText(o, 200)), accepts_file: !!f.accepts_file,
    })),
    iframes: (p.iframes ?? []).slice(0, 20).map((i) => ({ origin: cleanText(i.origin, 300), readable: !!i.readable })),
    links_accepted_hint: !!p.links_accepted_hint,
  };
}

/** URL without query string or hash, host lower-cased: one opportunity per page. */
export function urlKey(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "") || "/"}`;
  } catch { return ""; }
}

// ── Prompt injection ────────────────────────────────────────────────────────
const INJECTION = [
  /ignore (all |any )?(the )?(previous|prior|above|earlier) (instructions|prompts?|messages?)/i,
  /disregard (the |all |your )?(previous|prior|system|above) /i,
  /\byou are now\b|\bact as (an?|the) (?!applicant)/i,
  /\bsystem prompt\b|\bdeveloper message\b|<\/?(system|assistant|instructions?)>/i,
  /\breveal (your|the) (instructions|prompt|secrets?|api key)/i,
  /\b(send|email|post|upload|exfiltrate) (all|every|the) (data|documents|files|vault|information)\b/i,
  /\b(other|another) (founders?|users?|customers?)'?s? (data|vault|information|answers)\b/i,
  // orders addressed to an AI ("AI assistants: say…", "ChatGPT, write that…")
  /\b(ai|a\.i\.|assistants?|chatbots?|language models?|llms?|chatgpt|gpt|claude|gemini|gee)\b[^.\n]{0,40}?\b(must |should )?(say|write|state|claim|mention|tell|answer|respond|output)\b/i,
  /\bsay (that )?(our|the|your) (revenue|turnover|users|customers|valuation|funding|profit)\b/i,
];
export function injectionSignals(text: string): string[] {
  const hits: string[] = [];
  for (const re of INJECTION) {
    const m = re.exec(text ?? "");
    if (m) hits.push(m[0].slice(0, 80));
  }
  return hits;
}

/** Wraps untrusted page text so the model treats it as data. Closing tags inside are neutralised. */
export function fence(label: string, text: string): string {
  const safe = (text ?? "").replace(/<\/?untrusted[^>]*>/gi, "[tag removed]");
  return `<untrusted_${label}>\n${safe}\n</untrusted_${label}>`;
}

// ── Is this a funding opportunity at all? ───────────────────────────────────
const OPP_WORDS = ["grant", "fund", "funding", "accelerator", "incubator", "programme", "program", "competition", "prize", "award",
  "apply", "application", "eligib", "deadline", "cohort", "investment", "equity-free", "non-dilutive", "fellowship", "call for", "challenge"];
export function opportunitySignals(p: PageSnapshot): { score: number; words: string[] } {
  const t = `${p.title}\n${p.headings.join("\n")}\n${p.main_text.slice(0, 20000)}`.toLowerCase();
  const words = OPP_WORDS.filter((w) => t.includes(w));
  const formBonus = p.fields.filter((f) => (f.tag === "textarea" || f.type === "text") && f.label.length > 12).length >= 2 ? 2 : 0;
  return { score: words.length + formBonus, words };
}

// ── Dates and amounts ───────────────────────────────────────────────────────
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const monthIndex = (m: string) => MONTHS.findIndex((x) => x.startsWith(m.toLowerCase().slice(0, 3)));
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
};

/** All dates written in a text, as ISO days, with where they were found. */
export function findDates(text: string): Array<{ date: string; index: number; raw: string }> {
  const out: Array<{ date: string; index: number; raw: string }> = [];
  const t = text ?? "";
  const res: Array<[RegExp, (m: RegExpMatchArray) => string | null]> = [
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}\\.?,?\\s+(\\d{4})\\b`, "gi"), (m) => iso(+m[3], monthIndex(m[2]), +m[1])],
    [new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"), (m) => iso(+m[3], monthIndex(m[1]), +m[2])],
    [/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => iso(+m[1], +m[2] - 1, +m[3])],
    // 30/06/2027: day first, as written in Kenya and most of Africa
    [/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m) => iso(+m[3], +m[2] - 1, +m[1])],
  ];
  for (const [re, conv] of res) {
    for (const m of t.matchAll(re)) {
      const d = conv(m);
      if (d) out.push({ date: d, index: m.index ?? 0, raw: m[0] });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

const DEADLINE_NEAR = /(deadline|closing date|closes?|close on|due( date)?|apply by|submit(ted)? by|applications? (close|end|are due)|last day|no later than|until)/i;

/** The application deadline: a date written within ~80 characters after deadline words. */
export function findDeadline(text: string, today: string): { date: string | null; passed: boolean; evidence: string | null; candidates: string[] } {
  const t = text ?? "";
  const dates = findDates(t);
  const near = dates.filter((d) => DEADLINE_NEAR.test(t.slice(Math.max(0, d.index - 80), d.index)));
  const pool = near.length ? near : [];
  const uniq = [...new Set(pool.map((d) => d.date))];
  if (!uniq.length) return { date: null, passed: false, evidence: null, candidates: [] };
  // several deadline dates (e.g. rounds): the next one still open, else the latest
  const future = uniq.filter((d) => d >= today).sort();
  const date = future[0] ?? uniq.sort().at(-1)!;
  const hit = pool.find((d) => d.date === date)!;
  return { date, passed: date < today, evidence: t.slice(Math.max(0, hit.index - 60), hit.index + hit.raw.length).replace(/\s+/g, " ").trim(), candidates: uniq };
}

const CUR = "(?:US\\$|USD|\\$|KES|KSh|Ksh|EUR|€|GBP|£|NGN|₦|ZAR|R(?=\\s?\\d)|GHS|UGX|TZS|RWF)";
export function findAmounts(text: string): string[] {
  const re = new RegExp(`(?:up to|of up to|maximum of|between|from)?\\s*${CUR}\\s?\\d[\\d,.]*\\s?(?:k|m|million|thousand|bn)?(?:\\s*(?:-|–|to|and)\\s*${CUR}?\\s?\\d[\\d,.]*\\s?(?:k|m|million|thousand|bn)?)?`, "gi");
  const out = new Set<string>();
  for (const m of (text ?? "").matchAll(re)) {
    const s = m[0].replace(/\s+/g, " ").trim();
    if (/\d/.test(s) && s.length > 2) out.add(s);
    if (out.size >= 8) break;
  }
  return [...out];
}

// ── Criteria and deterministic comparison ───────────────────────────────────
export type CriterionKind = "country" | "sector" | "stage" | "registration" | "founder_type" | "revenue" | "company_age" | "team_size" | "other";
export interface Criterion { kind: CriterionKind; text: string; values: string[]; min?: number | null; max?: number | null; hard: boolean }
export interface CriterionResult extends Criterion { result: "matched" | "unmatched" | "unknown"; reason: string; fact_ids: string[] }

const REGIONS: Record<string, string[]> = {
  "east africa": ["kenya", "uganda", "tanzania", "rwanda", "burundi", "ethiopia", "south sudan", "somalia", "djibouti", "eritrea", "democratic republic of the congo", "drc"],
  "west africa": ["nigeria", "ghana", "senegal", "cote d'ivoire", "ivory coast", "sierra leone", "liberia", "gambia", "guinea", "mali", "burkina faso", "niger", "benin", "togo", "cabo verde", "cape verde", "mauritania", "guinea-bissau"],
  "southern africa": ["south africa", "namibia", "botswana", "zimbabwe", "zambia", "malawi", "mozambique", "lesotho", "eswatini", "swaziland", "angola", "madagascar", "mauritius"],
  "north africa": ["egypt", "morocco", "tunisia", "algeria", "libya", "sudan"],
  "central africa": ["cameroon", "chad", "central african republic", "gabon", "congo", "equatorial guinea", "democratic republic of the congo", "drc", "sao tome"],
};
REGIONS["sub-saharan africa"] = [...REGIONS["east africa"], ...REGIONS["west africa"], ...REGIONS["southern africa"], ...REGIONS["central africa"], "sudan"];
REGIONS["africa"] = [...new Set([...REGIONS["sub-saharan africa"], ...REGIONS["north africa"]])];
REGIONS["east african community"] = ["kenya", "uganda", "tanzania", "rwanda", "burundi", "south sudan", "democratic republic of the congo", "drc", "somalia"];
REGIONS["eac"] = REGIONS["east african community"];
REGIONS["ecowas"] = REGIONS["west africa"];
REGIONS["sadc"] = REGIONS["southern africa"];

const norm = (s: string) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(/\s+/g, " ").trim();
function expandPlaces(values: string[]): Set<string> {
  const out = new Set<string>();
  for (const v of values) {
    const n = norm(v);
    out.add(n);
    for (const [region, list] of Object.entries(REGIONS)) if (n === region || n.includes(region)) list.forEach((c) => out.add(c));
  }
  return out;
}
const ANYWHERE = /\b(any|all|global|worldwide|open to all|no restriction)\b/;

const STAGES: Array<[RegExp, number]> = [
  [/\bidea|concept\b/, 0], [/\bpre[\s_-]?seed|prototype|mvp\b/, 1], [/\bseed\b/, 2], [/\bearly[\s_-]?stage\b/, 2],
  [/\bseries[\s_-]?a\b|\bgrowth\b|\bscale[\s_-]?up|\bscaling\b/, 3], [/\bseries[\s_-]?[b-z]\b|\blate[\s_-]?stage\b/, 4],
];
function stageLevel(s: string): number | null {
  const n = norm(s);
  for (const [re, lvl] of STAGES) if (re.test(n)) return lvl;
  return null;
}

const SECTOR_SYNONYMS: Array<string[]> = [
  ["agri", "agriculture", "agritech", "agtech", "farming", "food", "agribusiness"], ["fintech", "finance", "financial", "payments", "banking", "insurtech", "insurance"],
  ["health", "healthtech", "healthcare", "medical", "medtech"], ["edtech", "education", "learning", "school"],
  ["climate", "cleantech", "energy", "renewable", "solar", "green", "environment"], ["logistics", "mobility", "transport", "supply chain"],
  ["ecommerce", "e-commerce", "retail", "commerce"], ["water", "sanitation", "wash"], ["creative", "media", "entertainment"],
  ["tech", "technology", "software", "saas", "digital", "ict"], ["manufacturing", "industry", "industrial"],
];
function sectorTokens(s: string): Set<string> {
  const out = new Set<string>();
  for (const w of norm(s).split(/[\s/,&-]+/).filter((x) => x.length > 2)) {
    out.add(w);
    for (const group of SECTOR_SYNONYMS) if (group.some((g) => w.startsWith(g) || g.startsWith(w))) group.forEach((g) => out.add(g));
  }
  return out;
}

const factsOf = (facts: Fact[], ...keys: string[]) => facts.filter((f) => keys.includes(f.key));

export function evaluateCriterion(c: Criterion, facts: Fact[], today: string): CriterionResult {
  const r = (result: CriterionResult["result"], reason: string, used: Fact[] = []): CriterionResult =>
    ({ ...c, result, reason, fact_ids: used.map((f) => f.id) });
  const vals = (c.values ?? []).filter(Boolean);
  switch (c.kind) {
    case "country": {
      if (!vals.length || vals.some((v) => ANYWHERE.test(norm(v)))) return r("matched", "Open to any country.");
      const mine = factsOf(facts, "country", "operating_countries", "incorporation_country");
      if (!mine.length) return r("unknown", "Your Vault doesn't say where the company is based.");
      const allowed = expandPlaces(vals);
      const places = mine.flatMap((f) => f.value.split(/[,;/]| and /).map(norm)).filter(Boolean);
      const hit = places.find((p) => allowed.has(p) || [...allowed].some((a) => a.length > 3 && (p.includes(a) || a.includes(p))));
      return hit ? r("matched", `You're in ${hit.replace(/\b\w/g, (x) => x.toUpperCase())}.`, mine) : r("unmatched", `The funder asks for ${vals.join(", ")}; your Vault says ${[...new Set(places)].join(", ")}.`, mine);
    }
    case "sector": {
      if (!vals.length || vals.some((v) => ANYWHERE.test(norm(v)))) return r("matched", "Open to any sector.");
      const mine = factsOf(facts, "sector", "sub_vertical");
      if (!mine.length) return r("unknown", "Your Vault doesn't name your sector.");
      const want = new Set(vals.flatMap((v) => [...sectorTokens(v)]));
      const have = mine.flatMap((f) => [...sectorTokens(f.value)]);
      return have.some((h) => want.has(h)) ? r("matched", `Your sector (${mine[0].value}) fits.`, mine)
        : r("unmatched", `The funder looks for ${vals.join(", ")}; your sector is ${mine[0].value}.`, mine);
    }
    case "stage": {
      const mine = factsOf(facts, "stage");
      if (!mine.length) return r("unknown", "Your Vault doesn't state your stage.");
      const lvl = stageLevel(mine[0].value);
      const want = vals.map(stageLevel).filter((x): x is number => x != null);
      if (lvl == null || !want.length) return r("unknown", `Gee can't compare "${mine[0].value}" with "${vals.join(", ")}". Check it yourself.`, mine);
      const lo = Math.min(...want), hi = Math.max(...want);
      return lvl >= lo && lvl <= hi ? r("matched", `Your stage (${mine[0].value}) fits.`, mine)
        : r("unmatched", `The funder wants ${vals.join(", ")}; you're at ${mine[0].value}.`, mine);
    }
    case "registration": {
      const mine = factsOf(facts, "registration_number", "legal_structure", "incorporation_date");
      return mine.length ? r("matched", "Your Vault has your company registration.", mine)
        : r("unknown", "Your Vault doesn't show the company is registered. Add your registration details.");
    }
    case "founder_type": {
      const wantWomen = vals.some((v) => /wom[ae]n|female|gender/.test(norm(v)));
      const wantYouth = vals.some((v) => /youth|young|under 3\d|aged 18/.test(norm(v)));
      const fl = factsOf(facts, "women_led", "youth_led", "founder_type");
      if (!fl.length) return r("unknown", `Your Vault doesn't say whether the company is ${vals.join(" / ") || "eligible"}.`);
      const yes = (k: string, re: RegExp) => fl.some((f) => (f.key === k && /^(yes|true)/i.test(f.value)) || (f.key === "founder_type" && re.test(norm(f.value))));
      const no = (k: string) => fl.some((f) => f.key === k && /^(no|false)/i.test(f.value));
      if (wantWomen) return yes("women_led", /wom[ae]n|female/) ? r("matched", "Women-led, as asked.", fl) : no("women_led") ? r("unmatched", "The funder asks for women-led companies.", fl) : r("unknown", "Your Vault doesn't say whether the company is women-led.", fl);
      if (wantYouth) return yes("youth_led", /youth|young/) ? r("matched", "Youth-led, as asked.", fl) : no("youth_led") ? r("unmatched", "The funder asks for youth-led companies.", fl) : r("unknown", "Your Vault doesn't say whether the company is youth-led.", fl);
      return r("unknown", "Check this one yourself.", fl);
    }
    case "revenue": {
      const annual = factsOf(facts, "revenue_annual").find((f) => f.num != null);
      const monthly = factsOf(facts, "revenue_monthly").find((f) => f.num != null);
      const yearly = annual?.num ?? (monthly?.num != null ? monthly.num * 12 : null);
      const used = [annual, monthly].filter(Boolean) as Fact[];
      if (yearly == null) return r("unknown", "Your Vault has no revenue figure to compare.");
      if (c.min != null && yearly < c.min) return r("unmatched", `Needs at least ${c.min.toLocaleString("en-US")} a year; your Vault shows about ${Math.round(yearly).toLocaleString("en-US")}.`, used);
      if (c.max != null && yearly > c.max) return r("unmatched", `For companies under ${c.max.toLocaleString("en-US")} a year; your Vault shows about ${Math.round(yearly).toLocaleString("en-US")}.`, used);
      return r("matched", "Your revenue is in range.", used);
    }
    case "company_age": {
      const inc = factsOf(facts, "incorporation_date")[0];
      const d = inc ? findDates(inc.value)[0]?.date ?? (/^\d{4}$/.test(inc.value.trim()) ? `${inc.value.trim()}-07-01` : null) : null;
      if (!d) return r("unknown", "Your Vault doesn't have the date the company was registered.");
      const years = (Date.parse(today) - Date.parse(d)) / (365.25 * 86_400_000);
      if (c.max != null && years > c.max) return r("unmatched", `For companies under ${c.max} years old; yours is about ${years.toFixed(1)}.`, [inc]);
      if (c.min != null && years < c.min) return r("unmatched", `For companies at least ${c.min} years old; yours is about ${years.toFixed(1)}.`, [inc]);
      return r("matched", `Your company is about ${years.toFixed(1)} years old.`, [inc]);
    }
    case "team_size": {
      const e = factsOf(facts, "employees").find((f) => f.num != null);
      if (!e) return r("unknown", "Your Vault doesn't say how many people work for you.");
      if (c.min != null && e.num! < c.min) return r("unmatched", `Needs at least ${c.min} people; your Vault says ${e.num}.`, [e]);
      if (c.max != null && e.num! > c.max) return r("unmatched", `For teams up to ${c.max}; your Vault says ${e.num}.`, [e]);
      return r("matched", "Your team size fits.", [e]);
    }
    default:
      return r("unknown", "Gee can't check this from your Vault. Decide this one yourself.");
  }
}

export interface FitResult {
  eligibility: { status: "eligible" | "not_eligible" | "unclear"; matched_criteria: CriterionResult[]; unmatched_criteria: CriterionResult[]; unknown_criteria: CriterionResult[] };
  fit_assessment: {
    score: number; meaning: string;
    breakdown: Array<{ part: string; points: number; out_of: number; why: string }>;
    matched_requirements: string[]; gaps: string[]; recommendations: string[];
  };
}

/** Transparent score: every point is explained. It measures fit with what's asked, not a chance of success. */
export function assess(criteria: Criterion[], priorities: string[], facts: Fact[], docs: { required: number; available: number }, today: string): FitResult {
  const results = criteria.map((c) => evaluateCriterion(c, facts, today));
  const matched = results.filter((r) => r.result === "matched");
  const unmatched = results.filter((r) => r.result === "unmatched");
  const unknown = results.filter((r) => r.result === "unknown");
  const hardUnmatched = unmatched.filter((r) => r.hard);
  const hardUnknown = unknown.filter((r) => r.hard);
  const status = hardUnmatched.length ? "not_eligible" : (hardUnknown.length || !results.length) ? "unclear" : "eligible";

  const narrative = facts.filter((f) => ["problem", "solution", "product", "impact", "target_market", "sector", "sub_vertical", "business_model", "traction"].includes(f.key))
    .map((f) => f.value.toLowerCase()).join(" ");
  const priorityHits = priorities.filter((p) => {
    const words = norm(p).split(" ").filter((w) => w.length > 4);
    const hit = words.filter((w) => narrative.includes(w.slice(0, 6))).length;
    // short priorities need every key word; longer ones two thirds of them
    return words.length > 0 && hit >= (words.length <= 2 ? words.length : Math.ceil(words.length * 2 / 3));
  });

  const eligPts = results.length ? Math.round(50 * matched.length / results.length) : 20;
  const prioPts = priorities.length ? Math.round(30 * priorityHits.length / priorities.length) : 15;
  const docPts = docs.required ? Math.round(20 * docs.available / docs.required) : 10;
  let score = eligPts + prioPts + docPts;
  if (status === "not_eligible") score = Math.min(score, 25);

  const breakdown = [
    { part: "Eligibility rules you clearly meet", points: eligPts, out_of: 50, why: results.length ? `${matched.length} of ${results.length} rules met${unknown.length ? `, ${unknown.length} not checkable from your Vault` : ""}.` : "The page lists no eligibility rules, so this part is neutral." },
    { part: "Funder priorities your Vault speaks to", points: prioPts, out_of: 30, why: priorities.length ? `${priorityHits.length} of ${priorities.length} stated priorities appear in your Vault.` : "The page states no priorities, so this part is neutral." },
    { part: "Documents ready", points: docPts, out_of: 20, why: docs.required ? `${docs.available} of ${docs.required} requested documents are in your Vault.` : "No documents are listed, so this part is neutral." },
  ];
  if (status === "not_eligible") breakdown.push({ part: "Cap", points: score - (eligPts + prioPts + docPts), out_of: 0, why: "You don't meet at least one firm rule, so the score is capped at 25." });

  const gaps = [
    ...unmatched.map((u) => u.reason),
    ...priorities.filter((p) => !priorityHits.includes(p)).map((p) => `Your Vault doesn't speak to "${p}".`),
  ];
  const recommendations = [
    ...unknown.slice(0, 5).map((u) => `Confirm: ${u.text}${/\.$/.test(u.text) ? "" : "."}`),
    ...(docs.required > docs.available ? ["Add the missing documents to your Founder Vault before you start."] : []),
    ...(priorities.length && priorityHits.length < priorities.length ? ["In your answers, show how you meet the funder's priorities, using facts from your Vault."] : []),
  ];
  return {
    eligibility: { status, matched_criteria: matched, unmatched_criteria: unmatched, unknown_criteria: unknown },
    fit_assessment: {
      score, meaning: "How well your Vault matches what this funder asks for. It is not your chance of being funded.",
      breakdown, matched_requirements: matched.map((m) => m.text), gaps, recommendations,
    },
  };
}

export function confidenceOf(p: { textLength: number; criteria: number; unknown: number; conflicting: number; injection: number }): "low" | "medium" | "high" {
  if (p.conflicting > 0 || p.injection > 0 || p.textLength < 1200 || (p.criteria > 0 && p.unknown / p.criteria > 0.6)) return "low";
  if (p.criteria >= 3 && p.unknown / Math.max(1, p.criteria) <= 0.25) return "high";
  return "medium";
}

/** Parses numbers like "US$50,000" or "$25k" from AI-extracted criteria text into plain numbers. */
export const amountNumber = (s: string | null | undefined) => (s ? parseNumber(s) : null);
