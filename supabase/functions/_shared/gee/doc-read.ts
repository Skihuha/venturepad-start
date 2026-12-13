// ── Gee: reading the founder's own Vault documents ──────────────────────────
// Many founders only upload a pitch deck (maybe a financial model) and never fill
// in the Vault forms. Gee reads those files in full, once per file version, and
// turns what they state into facts in the fact ledger (gee_facts, source
// "document", verification "ai_extracted"), each with the file, page and the
// words it came from.
//
// The model only proposes facts. Code keeps a proposal only when its quote is
// really on that page of the file and every number in the value is in the quote;
// anything else is dropped. Nothing here is shared or sent anywhere.

import { classify, type VaultDoc } from "./documents.ts";
import { numbersIn } from "./consistency.ts";
import { type Fact, LABELS, parseNumber } from "./vault.ts";
import { squash, unspace } from "./text-clean.ts";

/** Keys a document can supply. Registration numbers and similar are left to the founder. */
export const DOC_FACT_KEYS = [
  "company_name", "website", "country", "operating_countries", "sector", "stage", "founder_name",
  "problem", "solution", "product", "business_model", "target_market", "target_customer", "market_size", "competition",
  "traction", "customers_count", "revenue_monthly", "revenue_annual", "expenditure_monthly", "unit_economics", "projections", "profitability",
  "team", "employees", "impact", "funding_raised", "funding_ask_usd", "use_of_funds",
] as const;
const ALLOWED = new Set<string>(DOC_FACT_KEYS);
/** One value per file for these; narrative keys may hold a few. */
const SINGLE = new Set(["company_name", "website", "country", "stage", "sector", "founder_name", "customers_count", "revenue_monthly", "revenue_annual",
  "expenditure_monthly", "employees", "funding_raised", "funding_ask_usd"]);
const NUMERIC = new Set(["customers_count", "revenue_monthly", "revenue_annual", "expenditure_monthly", "employees", "funding_raised", "funding_ask_usd"]);

/** Kinds of file worth reading in full, best first. */
const READ_ORDER = ["pitch_deck", "business_plan", "financial_model", "management_accounts", "audited_financials", "cap_table", "impact_report", "team_cvs"];

export interface DocPage { page_no: number; text: string }
export interface ReadableDoc { id: string; title: string; version: number; kind: string; pages: DocPage[] }

/** The files to read, best first: decks, plans and money files that have text. */
export function pickDocsToRead(docs: VaultDoc[], already: Set<string>, max = 3, hasText?: Set<string>): Array<{ doc: VaultDoc; kind: string }> {
  const out: Array<{ doc: VaultDoc; kind: string; rank: number }> = [];
  for (const d of docs) {
    if (already.has(d.id)) continue;
    // with the text index known, any file with text is worth reading (a datasheet, a CR12, a
    // contract); without it, only files whose prepared pages can be trusted
    if (hasText) { if (!hasText.has(d.id) || d.render_status === "processing") continue; }
    else if (d.render_status && ["processing", "failed", "unsupported"].includes(d.render_status)) continue;
    const types = classify(d).types;
    const known = READ_ORDER.find((k) => types.includes(k));
    if (!known && !hasText) continue;
    out.push({ doc: d, kind: known ?? types[0] ?? "document", rank: known ? READ_ORDER.indexOf(known) : READ_ORDER.length + (types.length ? 0 : 1) });
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, max).map(({ doc, kind }) => ({ doc, kind }));
}

/** The file's text as the model sees it: page by page, cut to a sane size. */
export function docText(doc: ReadableDoc, maxChars = 24_000): string {
  let out = "";
  for (const p of [...doc.pages].sort((a, b) => a.page_no - b.page_no)) {
    const t = unspace(p.text).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (!t) continue;
    const block = `--- Page ${p.page_no} ---\n${t}\n`;
    if (out.length + block.length > maxChars) { out += block.slice(0, Math.max(0, maxChars - out.length)); break; }
    out += block;
  }
  return out;
}

/**
 * The file in parts the model can read carefully: a long deck, a 15-sheet model or a
 * long contract is read part by part, never cut off after the first part.
 */
export function docChunks(doc: ReadableDoc, chunkChars = 10_000, maxChunks = 8): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of [...doc.pages].sort((a, b) => a.page_no - b.page_no)) {
    const t = unspace(p.text).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (!t) continue;
    const block = `--- Page ${p.page_no} ---\n${t.slice(0, chunkChars)}\n`;
    if (cur && cur.length + block.length > chunkChars) { out.push(cur); cur = ""; }
    if (out.length >= maxChunks) break;
    cur += block;
  }
  if (cur && out.length < maxChunks) out.push(cur);
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}%$.]+/gu, " ").replace(/\s+/g, " ").trim();
const words = (s: string) => norm(s).split(" ").filter((w) => w.length >= 2);

/** Is this quote on that page (or the page next to it, decks often run a sentence over)? */
export function quoteOnPage(quote: string, pages: DocPage[], page: number | null): DocPage | null {
  const q = words(quote);
  if (q.length < 2) return null;
  const candidates = page == null ? pages : pages.filter((p) => Math.abs(p.page_no - page) <= 1).sort((a, b) => Math.abs(a.page_no - page) - Math.abs(b.page_no - page));
  const sq = squash(quote);
  for (const p of candidates) {
    const text = norm(unspace(p.text));
    if (text.includes(q.join(" "))) return p;
    // letter-spaced headings ("T R A C T I O N") and words run together still match
    if (sq.length >= 12 && squash(p.text).includes(sq)) return p;
    const have = new Set(text.split(" "));
    const found = q.filter((w) => have.has(w)).length;
    if (found / q.length >= 0.85) return p;
  }
  return null;
}

/** Every figure in the value must be stated in the quote (k/m and commas allowed). */
export function numbersBacked(value: string, quote: string): boolean {
  const inQuote = numbersIn(quote);
  for (const n of numbersIn(value)) {
    if (n.value < 10 && !n.percent) continue; // "3 founders", "2 pilots": counted words are often spelled out
    const ok = inQuote.some((m) => m.percent === n.percent && Math.abs(m.value - n.value) <= Math.max(0.5, 0.005 * n.value));
    if (!ok) return false;
  }
  return true;
}

export interface Proposed { key: string; value: string; page?: number | null; quote: string }
export interface Kept { key: string; value: string; value_num: number | null; page: number; quote: string }

/** Keeps proposals whose words and figures really are in the file. */
export function verifyExtracted(raw: Proposed[], doc: ReadableDoc): { kept: Kept[]; dropped: number } {
  const kept: Kept[] = [];
  let dropped = 0;
  const perKey = new Map<string, number>();
  for (const f of raw) {
    const key = String(f.key ?? "").trim().toLowerCase();
    const value = String(f.value ?? "").replace(/\s+/g, " ").trim();
    const quote = String(f.quote ?? "").replace(/\s+/g, " ").trim();
    if (!ALLOWED.has(key) || value.length < 2 || !quote) { dropped++; continue; }
    const page = quoteOnPage(quote, doc.pages, typeof f.page === "number" ? f.page : null);
    if (!page || !numbersBacked(value, quote)) { dropped++; continue; }
    const n = perKey.get(key) ?? 0;
    if ((SINGLE.has(key) && n >= 1) || n >= 6) { dropped++; continue; }
    perKey.set(key, n + 1);
    kept.push({ key, value: value.slice(0, 1200), value_num: NUMERIC.has(key) ? parseNumber(value) : null, page: page.page_no, quote: quote.slice(0, 400) });
  }
  return { kept, dropped };
}

/** The ledger note that says where a fact came from (shown to the founder). */
export function sourceNote(title: string, page: number, quote: string): string {
  const t = title.length > 80 ? `${title.slice(0, 77)}...` : title;
  const q = quote.length > 160 ? `${quote.slice(0, 157)}...` : quote;
  return `${t}, page ${page}: "${q}"`.slice(0, 300);
}

/** Where a fact came from, in a few words: "your pitch deck, page 4", "your Vault profile". */
export function factFrom(f: Fact): string {
  if (f.origin === "fact_ledger" && f.source === "document" && f.note) {
    const m = /^(.*), page (\d+):/.exec(f.note);
    return m ? `${m[1]}, page ${m[2]}` : f.note.slice(0, 80);
  }
  if (f.origin === "founder_profile") return "your VenturePrep profile";
  if (f.origin === "vault_identity") return "your Vault's startup details";
  return "a fact you added";
}

export interface DocRead { file_id: string; title: string; kind: string; pages: number; facts: number; status: string }

/**
 * What Gee can and can't say from what the founder has given it. Plain lines, honest,
 * no scolding: Gee works with what there is and names what's missing.
 */
export function documentGaps(facts: Fact[], docs: VaultDoc[], scanned: string[] = [], pageText = "", reading: string[] = []): string[] {
  const kinds = new Set(docs.flatMap((d) => classify(d).types));
  // a topic the files' pages clearly cover isn't "missing", even before it's in the ledger
  const said = squash(pageText);
  const onPages: Record<string, RegExp> = {
    team: /founders?|cofounder|ceo|cto|coo|managingdirector|ourteam|theteam/,
    traction: /traction|signedcustomers|customerssigned|payingcustomers|pilots?with|letterofintent|memorandumofunderstanding|partnershipagreement|commercialagreement/,
    customers_count: /traction|signedcustomers/,
    unit_economics: /uniteconomics|grossmargin|contributionmargin|customeracquisition|lifetimevalue|payback|costperflight|grossprofit|cacltv|ltvcac/,
  };
  const has = (k: string) => facts.some((f) => f.key === k) || (!!said && !!onPages[k]?.test(said));
  const out: string[] = [];
  const money = kinds.has("financial_model") || kinds.has("management_accounts") || kinds.has("audited_financials");
  if (!money) {
    out.push(has("unit_economics") || has("projections") || has("revenue_monthly") || has("revenue_annual")
      ? "There's no financial model in your Vault, so money questions use only the figures your deck states."
      : "There's no financial model in your Vault and your files don't state revenue, unit economics or projections, so Gee will leave those blank for you to fill.");
  } else if (!has("unit_economics")) {
    out.push("Your files don't state unit economics (what one customer costs and earns), so Gee won't write any.");
  }
  if (!kinds.has("pitch_deck") && !kinds.has("business_plan")) out.push("There's no pitch deck or business plan in your Vault, so Gee only has the details you typed in. Add your deck under Your files: click Gee in your Chrome toolbar.");
  if (!has("team")) out.push("Nothing in your Vault describes your team.");
  if (!has("traction") && !has("customers_count")) out.push("Nothing in your Vault states traction (customers, users or pilots).");
  if (reading.length) {
    out.unshift(`Gee is reading ${reading.length === 1 ? `the scanned file "${reading[0]}"` : `${reading.length} scanned files`} now; what ${reading.length === 1 ? "it says" : "they say"} will be used in a minute or two.`);
  }
  if (scanned.length) {
    out.unshift(`${scanned.length === 1 ? `"${scanned[0]}" is a scan` : `${scanned.length} of your files are scans (e.g. "${scanned[0]}")`} with no text, so Gee can't read ${scanned.length === 1 ? "it" : "them"}. Add a version with text (exported, not scanned), or put the key points in your deck.`);
  }
  return out.slice(0, 5);
}

export const KEY_LABELS: Record<string, string> = { ...LABELS, unit_economics: "Unit economics" };
