// ── Deal Room core (pure, tested in deal-core_test.ts) ───────────────────────
// Prompts and output cleaning for the deal-room function. The AI reads terms out of
// a document and explains wording; it never computes money (the app does that), and
// whatever it returns is clamped to the shapes below before it is saved.

export const INSTRUMENTS = ["safe", "note", "equity", "loan"] as const;
export const TOPICS = [
  "ownership", "discount", "cap_type", "mfn", "interest", "maturity", "liq_pref", "pool", "anti_dilution", "board",
  "vesting", "dividends", "redemption", "no_shop", "vetoes", "pro_rata", "drag", "structure", "other",
] as const;

const NUM_KEYS = ["amount", "pre_money", "valuation_cap", "discount_pct", "interest_pct", "term_months", "option_pool_pct",
  "liq_pref_multiple", "participation_cap", "board_investor", "board_founder", "board_independent", "vesting_months",
  "vesting_cliff_months", "vesting_credit_months", "dividends_pct", "redemption_years", "no_shop_days"] as const;
const PCT_KEYS = new Set(["discount_pct", "interest_pct", "option_pool_pct", "dividends_pct"]);
const BOOL_KEYS = ["mfn", "pro_rata", "pool_pre_money", "participating", "cumulative_dividends", "redemption", "drag_along"] as const;
const TEXT_KEYS = ["investor_name", "governing_law", "holding_company", "security"] as const;

export interface Clause { topic: string; quote: string; plain: string; why: string; unusual: boolean }
export interface Extracted { terms: Record<string, unknown>; clauses: Clause[]; summary: string; missing: string[] }

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** "2.5M", "$2,500,000", "KES 10m", 2500000 -> number. */
export function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const m = /(-?\d[\d,]*(?:\.\d+)?)\s*(k|thousand|m|mn|million|b|bn|billion)?\b/i.exec(v.replace(/[$€£₦]|ksh|kes|ngn|usd|zar/gi, " "));
  if (!m) return null;
  const base = Number(m[1].replace(/,/g, ""));
  const unit = (m[2] ?? "").toLowerCase();
  const mult = unit.startsWith("k") || unit === "thousand" ? 1e3 : unit.startsWith("m") ? 1e6 : unit.startsWith("b") ? 1e9 : 1;
  return Number.isFinite(base) ? base * mult : null;
}

/** Clamp whatever the AI returned to DealTerms. Unknown or silly values become null. */
export function cleanTerms(raw: unknown): Record<string, unknown> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const inst = String(r.instrument ?? "").toLowerCase();
  out.instrument = (INSTRUMENTS as readonly string[]).includes(inst) ? inst
    : /safe/.test(inst) ? "safe" : /note|convertible/.test(inst) ? "note" : /loan|debt/.test(inst) ? "loan" : /equity|share|priced|series/.test(inst) ? "equity" : null;
  const cur = str(r.currency, 3).toUpperCase();
  out.currency = /^[A-Z]{3}$/.test(cur) ? cur : "USD";
  for (const k of NUM_KEYS) {
    let v = toNumber(r[k]);
    if (v !== null) {
      if (v < 0) v = null;
      else if (PCT_KEYS.has(k) && v > 0 && v < 1) v = v * 100; // 0.2 -> 20%
      if (v !== null && PCT_KEYS.has(k) && v > 100) v = null;
      if (v !== null && k === "liq_pref_multiple" && v > 10) v = null;
    }
    out[k] = v;
  }
  for (const k of BOOL_KEYS) out[k] = typeof r[k] === "boolean" ? r[k] : null;
  for (const k of TEXT_KEYS) out[k] = str(r[k], 120) || null;
  const capType = String(r.cap_type ?? "").toLowerCase();
  out.cap_type = capType.startsWith("post") ? "post" : capType.startsWith("pre") ? "pre" : null;
  const ad = String(r.anti_dilution ?? "").toLowerCase();
  out.anti_dilution = /ratchet/.test(ad) ? "full_ratchet" : /narrow/.test(ad) ? "narrow_wa" : /broad|weighted/.test(ad) ? "broad_wa" : /none|no /.test(ad) ? "none" : null;
  out.protective_provisions = Array.isArray(r.protective_provisions)
    ? r.protective_provisions.map((p) => str(p, 160)).filter(Boolean).slice(0, 20) : null;
  return out;
}

export function cleanExtracted(raw: unknown): Extracted {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const clauses = Array.isArray(r.clauses) ? r.clauses : [];
  return {
    terms: cleanTerms(r.terms),
    clauses: clauses.slice(0, 30).map((c) => {
      const x = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
      const topic = String(x.topic ?? "other");
      return {
        topic: (TOPICS as readonly string[]).includes(topic) ? topic : "other",
        quote: str(x.quote, 600), plain: str(x.plain, 500), why: str(x.why, 300), unusual: x.unusual === true,
      };
    }).filter((c) => c.quote || c.plain),
    summary: str(r.summary, 300),
    missing: Array.isArray(r.missing) ? r.missing.map((m) => str(m, 120)).filter(Boolean).slice(0, 10) : [],
  };
}

/** First JSON object in a model reply. */
export function parseJson(text: string | undefined): unknown {
  const m = /\{[\s\S]*\}/.exec(text ?? "");
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

export const EXTRACT_SYSTEM = `You read startup investment documents (term sheets, SAFEs, convertible notes, loan offers, investor emails) for African founders.
Answer with JSON only. Copy numbers exactly as written; never calculate, estimate or invent. If a term is not in the document, use null.`;

export function extractPrompt(text: string): string {
  return `Document:
"""
${text.slice(0, 45_000)}
"""

Return:
{"terms": {
  "instrument": "safe"|"note"|"equity"|"loan",
  "currency": "USD"|"KES"|"NGN"|"ZAR"|"EGP"|"GHS"|"EUR"|"GBP"|...,
  "investor_name": string|null,
  "amount": number|null, "pre_money": number|null, "valuation_cap": number|null, "cap_type": "post"|"pre"|null,
  "discount_pct": number|null, "interest_pct": number|null, "term_months": number|null,
  "mfn": bool|null, "pro_rata": bool|null,
  "option_pool_pct": number|null, "pool_pre_money": bool|null,
  "liq_pref_multiple": number|null, "participating": bool|null, "participation_cap": number|null,
  "anti_dilution": "none"|"broad_wa"|"narrow_wa"|"full_ratchet"|null,
  "board_investor": number|null, "board_founder": number|null, "board_independent": number|null,
  "vesting_months": number|null, "vesting_cliff_months": number|null, "vesting_credit_months": number|null,
  "dividends_pct": number|null, "cumulative_dividends": bool|null, "redemption": bool|null, "redemption_years": number|null,
  "drag_along": bool|null, "no_shop_days": number|null, "protective_provisions": [short phrases]|null,
  "governing_law": string|null, "holding_company": string|null, "security": string|null
},
"clauses": [{"topic": one of ${TOPICS.join("|")}, "quote": "the exact words (max 2 sentences)", "plain": "what it means for the founder, in plain English", "why": "why an investor asks for this", "unusual": true if this is not normal for an early-stage deal}],
"summary": "the deal in one line, e.g. '$250k post-money SAFE at a $2.5M cap with a 20% discount'",
"missing": ["important things the document doesn't say, e.g. 'no maturity date'"]}`;
}

export interface Ask { title: string; value?: string; ask?: string; trade?: string }

export function counterPrompt(o: { investor: string; founder: string; company: string; asks: Ask[]; tone: string }): string {
  return `Write a short, warm email from ${o.founder || "the founder"} of ${o.company || "the company"} to ${o.investor || "the investor"}, replying to their term sheet.
Tone: ${o.tone === "firm" ? "friendly but firm" : "warm and collaborative"}. Thank them, say you're excited, then raise ONLY these points, each in 1-2 sentences with the reason and the fair trade offered:
${o.asks.map((a, i) => `${i + 1}. ${a.title}${a.value ? ` (currently: ${a.value})` : ""}. Ask: ${a.ask ?? ""}${a.trade ? ` Trade: ${a.trade}` : ""}`).join("\n")}
End by proposing a short call. Under 220 words. No legal jargon, no threats, no exaggeration. Return JSON {"subject": "...", "body": "..."}.`;
}

export function investorSystem(o: { investor: string; terms: string; asks: Ask[] }): string {
  return `You are ${o.investor || "the lead investor"}, an experienced early-stage investor in Africa, on a call with a founder about the term sheet you sent.
Your terms: ${o.terms}
The founder will try to negotiate: ${o.asks.map((a) => a.title).join(", ") || "some terms"}.
Behave like a real investor: friendly, busy, commercially minded. Defend each term with your real reason. Concede only when the founder gives a good reason or offers a fair trade (e.g. a hiring plan for a smaller pool, a lower valuation for a cleaner preference, a milestone-based second tranche). Never concede everything; push back on weak arguments and on aggression. Ask one question at a time.
Reply in 1-4 sentences as JSON {"reply": "...", "conceded": "the term you just gave ground on, or empty"}.`;
}

export const DEBRIEF_PROMPT = `Coach the founder on the negotiation above. Return JSON {"score": 1-10, "went_well": ["max 3"], "improve": ["max 3, concrete"], "agreed": ["terms the investor conceded"], "next_line": "the single best sentence the founder could say next time"}.`;
