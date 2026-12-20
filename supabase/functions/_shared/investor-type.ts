// ── Investor types: what kind of investor an "unknown" one is, asked of the model ──
// deal-radar's "types" run sends investors still typed "unknown" (investor_type_next) to the
// model in one batch, with their name, website, description and the article's words about
// them, and stores only sure answers (investor_type_apply, source 'ai'). Unsure stays unknown.
import { fence, UNTRUSTED_GUARD } from "./untrusted.ts";

export const INVESTOR_TYPES = [
  "vc", "angel", "angel_network", "accelerator", "cvc", "pe", "dfi", "impact_fund", "family_office",
  "bank", "government", "sovereign_fund", "foundation", "venture_debt", "other",
] as const;
export type InvestorType = typeof INVESTOR_TYPES[number];

export interface TypeRow {
  id: string; name: string; website: string | null; description: string | null; entity_kind: string | null;
  hq_country: string | null; words: string | null; rounds: number;
}
export interface TypeAnswer { id: string; type: InvestorType; sure: boolean; reason: string }

export const TYPE_SYSTEM = `You classify investors named in African startup funding news. For each investor pick one type:
vc (venture capital fund or firm), angel (one named person investing their own money), angel_network (a group or syndicate of angels),
accelerator (accelerator, incubator, venture studio or startup programme that invests), cvc (the venture arm of a company, or a company investing in a startup),
pe (private equity), dfi (development finance institution, e.g. IFC, Proparco, BII, FMO, AfDB), impact_fund (impact investor or impact fund),
family_office, bank (a commercial bank lending or investing), government (a government agency or state fund that is not a sovereign wealth fund),
sovereign_fund, foundation (philanthropy or grant-making foundation), venture_debt (a lender to startups), other (anything else you can name, e.g. a crowdfunding platform).
Answer with JSON only: {"investors":[{"id":"the id given","type":"one of the types","sure":true|false,"reason":"why, at most 12 words"}]}
Use the name, website, description and words below, and well-known facts about widely known investors. "sure": true only when you are confident; otherwise "sure": false.`;

export function typePrompt(rows: TypeRow[]): { system: string; user: string } {
  const lines = rows.map((r) => [
    `id: ${r.id}`,
    `name: ${r.name}${r.website ? ` (${r.website})` : ""}`,
    r.entity_kind ? `kind on file: ${r.entity_kind}` : null,
    r.hq_country ? `based in: ${r.hq_country}` : null,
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
    const type = typeof x?.type === "string" ? x.type.trim().toLowerCase() : "";
    if (!(INVESTOR_TYPES as readonly string[]).includes(type)) continue;
    let sure = x?.sure === true;
    if (type === "angel" && /\b(capital|ventures?|partners|fund|holdings|group|bank|foundation|investments?|labs?|llc|ltd|limited|inc)\b/i.test(row.name)) sure = false;
    const reason = typeof x?.reason === "string" ? x.reason.replace(/\s+/g, " ").trim().slice(0, 140) : "";
    out.push({ id: row.id, type: type as InvestorType, sure, reason });
  }
  return out;
}
