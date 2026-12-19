// ── Deal scope: is a stored round a startup round, an exit, or not ours to count? ──
// deal-radar's "scope" run sends rounds that no rule could place (deal_scope_next) to the
// model in one batch and stores the cleaned answers (deal_scope_apply). Only ids from the
// batch, only the three scopes, a short reason; a country only when the round's own text
// names that country (so the model can't invent one).
import { fence, UNTRUSTED_GUARD } from "./untrusted.ts";

export type Scope = "startup" | "exit" | "out_of_scope";

export interface ScopeRow {
  id: string; company: string; website: string | null; description: string | null; sectors: string[] | null;
  country: string | null; round_label: string | null; stage: string | null; instrument: string | null;
  amount_usd: number | null; date_announced: string | null; investors: string | null; words: string | null; source_url: string | null;
}

export interface ScopeAnswer { id: string; scope: Scope; sure: boolean; reason: string; country: string | null }

export const SCOPE_SYSTEM = `You sort funding rounds stored by an African startup-funding tracker. For each round decide:
- "startup": a privately held startup or young tech-enabled company based in Africa (or founded for Africa) raising equity, debt, grants or similar.
- "exit": the company was acquired, merged, bought out, listed on a stock exchange (IPO), or investors sold their shares.
- "out_of_scope": not a startup round: a large established corporation, a state company, a bank or listed group raising money, project or infrastructure finance (refineries, power plants, mines), a public bond of a big company, or a company based outside Africa with no African operations.
Answer with JSON only: {"rounds":[{"id":"the id given","scope":"startup|exit|out_of_scope","sure":true|false,"reason":"why, at most 15 words","country":"ISO 2-letter code of the company's home country if the text below names it, else null"}]}
Use only what is written below. When unsure, answer "startup" with "sure": false.`;

export function scopePrompt(rows: ScopeRow[]): { system: string; user: string } {
  const lines = rows.map((r) => [
    `id: ${r.id}`,
    `company: ${r.company}${r.website ? ` (${r.website})` : ""}`,
    r.description ? `about: ${r.description}` : null,
    r.sectors?.length ? `sectors: ${r.sectors.join(", ")}` : null,
    r.country ? `country on file: ${r.country}` : null,
    [r.round_label, r.stage, r.instrument].filter(Boolean).length ? `round: ${[r.round_label, r.stage, r.instrument].filter(Boolean).join(" / ")}` : null,
    r.amount_usd ? `amount: $${Math.round(r.amount_usd).toLocaleString("en-US")}` : null,
    r.investors ? `investors: ${r.investors}` : null,
    r.words ? `words from the article: ${r.words}` : null,
  ].filter(Boolean).join("\n")).join("\n---\n");
  return { system: `${SCOPE_SYSTEM}\n${UNTRUSTED_GUARD}`, user: fence("rounds", lines.slice(0, 14000)) };
}

const COUNTRY_NAMES: Record<string, string[]> = {
  NG: ["nigeria", "lagos", "abuja"], KE: ["kenya", "nairobi"], ZA: ["south africa", "cape town", "johannesburg"], EG: ["egypt", "cairo"],
  GH: ["ghana", "accra"], MA: ["morocco", "casablanca", "rabat"], TZ: ["tanzania", "dar es salaam"], UG: ["uganda", "kampala"],
  RW: ["rwanda", "kigali"], SN: ["senegal", "dakar"], CI: ["ivory coast", "cote d'ivoire", "côte d'ivoire", "abidjan"], TN: ["tunisia", "tunis"],
  ET: ["ethiopia", "addis ababa"], ZM: ["zambia", "lusaka"], ZW: ["zimbabwe", "harare"], CM: ["cameroon", "douala", "yaounde"],
  DZ: ["algeria", "algiers"], BW: ["botswana", "gaborone"], MZ: ["mozambique", "maputo"], MW: ["malawi", "lilongwe"], BJ: ["benin", "cotonou"],
  TG: ["togo", "lome"], NA: ["namibia", "windhoek"], AO: ["angola", "luanda"], CD: ["drc", "congo", "kinshasa"], MU: ["mauritius"],
  SL: ["sierra leone", "freetown"], LR: ["liberia", "monrovia"], ML: ["mali", "bamako"], BF: ["burkina faso", "ouagadougou"],
  SO: ["somalia", "mogadishu"], SD: ["sudan", "khartoum"], LY: ["libya", "tripoli"], GB: ["united kingdom", "london", "uk"],
  US: ["united states", "usa", "new york", "san francisco"], FR: ["france", "paris"], AE: ["dubai", "united arab emirates", "uae"],
};

/** The text says this country (by name or its main city). */
export function countryNamed(code: string, text: string): boolean {
  const t = ` ${text.toLowerCase().replace(/[^a-z' ]+/g, " ")} `;
  return (COUNTRY_NAMES[code] ?? []).some((n) => t.includes(` ${n} `));
}

/** Keeps only valid answers for ids in the batch. */
export function cleanScopes(raw: unknown, rows: ScopeRow[]): ScopeAnswer[] {
  const list = Array.isArray((raw as any)?.rounds) ? (raw as any).rounds : Array.isArray(raw) ? raw : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: ScopeAnswer[] = [];
  for (const x of list) {
    const row = byId.get(String(x?.id ?? ""));
    if (!row || out.some((o) => o.id === row.id)) continue;
    const scope = x?.scope;
    if (scope !== "startup" && scope !== "exit" && scope !== "out_of_scope") continue;
    const reason = typeof x?.reason === "string" ? x.reason.replace(/\s+/g, " ").trim().slice(0, 160) : "";
    const code = typeof x?.country === "string" ? x.country.trim().toUpperCase() : "";
    const ctx = [row.company, row.description, row.words, row.website].filter(Boolean).join(" ");
    const country = /^[A-Z]{2}$/.test(code) && !row.country && countryNamed(code, ctx) ? code : null;
    out.push({ id: row.id, scope, sure: x?.sure === true, reason, country });
  }
  return out;
}
