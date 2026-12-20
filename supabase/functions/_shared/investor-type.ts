// ── Investor types: what kind of investor an "unknown" one is, asked of the model ──
// deal-radar's "types" run sends investors still typed "unknown" (investor_type_next) to the
// model in one batch, with their name, website, description and the article's words about
// them, and stores only sure answers (investor_type_apply, source 'ai'). Unsure stays unknown.
// The same call asks where each investor's head office is (two-letter country code), so the
// charts can say whether a round was led from Africa. A country is kept only when a second call,
// which sees the name, website and description but no article words (so it can't take the
// startup's country), gives the same country and both are sure (agreeCountries).
import { fence, UNTRUSTED_GUARD } from "./untrusted.ts";

export const INVESTOR_TYPES = [
  "vc", "angel", "angel_network", "accelerator", "cvc", "pe", "dfi", "impact_fund", "family_office",
  "bank", "government", "sovereign_fund", "foundation", "venture_debt", "other",
] as const;
export type InvestorType = typeof INVESTOR_TYPES[number];

export interface TypeRow {
  id: string; name: string; website: string | null; description: string | null; entity_kind: string | null;
  hq_country: string | null; words: string | null; rounds: number; type_on_file?: string | null;
}
export interface TypeAnswer {
  id: string; type: InvestorType | null; sure: boolean; reason: string;
  /** Head office country, ISO 3166 two letters, upper case; null when not given. */
  country: string | null; country_sure: boolean;
}

export const TYPE_SYSTEM = `You classify investors named in African startup funding news. For each investor pick one type:
vc (venture capital fund or firm), angel (one named person investing their own money), angel_network (a group or syndicate of angels),
accelerator (accelerator, incubator, venture studio or startup programme that invests), cvc (the venture arm of a company, or a company investing in a startup),
pe (private equity), dfi (development finance institution, e.g. IFC, Proparco, BII, FMO, AfDB), impact_fund (impact investor or impact fund),
family_office, bank (a commercial bank lending or investing), government (a government agency or state fund that is not a sovereign wealth fund),
sovereign_fund, foundation (philanthropy or grant-making foundation), venture_debt (a lender to startups), other (anything else you can name, e.g. a crowdfunding platform).
Also give the country of the investor's head office as a two-letter ISO code (e.g. KE, NG, ZA, EG, GB, US, FR), or null if you don't know.
For a fund, that is where the firm that manages it is based, not where it invests. For a person, where they live and work.
Answer with JSON only: {"investors":[{"id":"the id given","type":"one of the types","sure":true|false,"country":"XX"|null,"country_sure":true|false,"reason":"why, at most 12 words"}]}
Use the name, website, description and words below, and well-known facts about widely known investors. "sure" and "country_sure": true only when you are confident; otherwise false. Never guess a country from where a startup is.`;

export function typePrompt(rows: TypeRow[]): { system: string; user: string } {
  const lines = rows.map((r) => [
    `id: ${r.id}`,
    `name: ${r.name}${r.website ? ` (${r.website})` : ""}`,
    r.entity_kind ? `kind on file: ${r.entity_kind}` : null,
    r.hq_country ? `based in: ${r.hq_country}` : null,
    r.type_on_file && r.type_on_file !== "unknown" ? `type on file: ${r.type_on_file}` : null,
    r.description ? `about: ${r.description}` : null,
    r.words ? `words from articles: ${r.words}` : null,
  ].filter(Boolean).join("\n")).join("\n---\n");
  return { system: `${TYPE_SYSTEM}\n${UNTRUSTED_GUARD}`, user: fence("investors", lines.slice(0, 14000)) };
}

/** Keeps only valid answers for ids in the batch. A person's name can't be a fund type unless the
 *  model says angel; an obvious fund word in the name wins over an "angel" answer. */
export function cleanTypes(raw: unknown, rows: TypeRow[]): TypeAnswer[] {
  const list = Array.isArray((raw as any)?.investors) ? (raw as any).investors : Array.isArray(raw) ? raw : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: TypeAnswer[] = [];
  for (const x of list) {
    const row = byId.get(String(x?.id ?? ""));
    if (!row || out.some((o) => o.id === row.id)) continue;
    const t = typeof x?.type === "string" ? x.type.trim().toLowerCase() : "";
    const type = (INVESTOR_TYPES as readonly string[]).includes(t) ? t as InvestorType : null;
    const cc = typeof x?.country === "string" ? x.country.trim().toUpperCase() : "";
    const country = /^[A-Z]{2}$/.test(cc) ? cc : null;
    if (!type && !country) continue;
    let sure = type != null && x?.sure === true;
    if (type === "angel" && /\b(capital|ventures?|partners|fund|holdings|group|bank|foundation|investments?|labs?|llc|ltd|limited|inc)\b/i.test(row.name)) sure = false;
    const reason = typeof x?.reason === "string" ? x.reason.replace(/\s+/g, " ").trim().slice(0, 140) : "";
    out.push({ id: row.id, type, sure, reason, country, country_sure: country != null && x?.country_sure === true });
  }
  return out;
}

// ── Second opinion on head office countries ──────────────────────────────────
export const COUNTRY_SYSTEM = `For each investor below, give the country of its head office: where the firm that manages it is based (for a person, where they live and work), as a two-letter ISO code, or null if you don't know.
Answer with JSON only: {"investors":[{"id":"the id given","country":"XX"|null,"sure":true|false}]}
"sure": true only when you know this investor and its head office; otherwise false.`;

export function countryPrompt(rows: TypeRow[]): { system: string; user: string } {
  const lines = rows.map((r) => [
    `id: ${r.id}`,
    `name: ${r.name}${r.website ? ` (${r.website})` : ""}`,
    r.description ? `about: ${r.description}` : null,
  ].filter(Boolean).join("\n")).join("\n---\n");
  return { system: `${COUNTRY_SYSTEM}\n${UNTRUSTED_GUARD}`, user: fence("investors", lines.slice(0, 10000)) };
}

/** Keeps a country only where the second call names the same country and is sure too. */
export function agreeCountries(answers: TypeAnswer[], raw: unknown): TypeAnswer[] {
  const list = Array.isArray((raw as any)?.investors) ? (raw as any).investors : Array.isArray(raw) ? raw : [];
  const second = new Map<string, string>();
  for (const x of list) {
    const cc = typeof x?.country === "string" ? x.country.trim().toUpperCase() : "";
    if (x?.sure === true && /^[A-Z]{2}$/.test(cc) && !second.has(String(x?.id ?? ""))) second.set(String(x.id), cc);
  }
  return answers.map((a) => ({ ...a, country_sure: a.country_sure && a.country != null && second.get(a.id) === a.country }));
}
