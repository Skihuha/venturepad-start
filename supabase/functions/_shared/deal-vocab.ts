// ── Deal vocabularies: one spelling for every stage, instrument and investor role ──
// Articles and lists spell the same thing many ways ("seed", "Seed", "Priced Equity",
// "priced_equity"). Every deal is stored with the labels below. The database applies the
// same mapping (deal_stage_norm / deal_instrument_norm in
// 20261231200000_deal_data_v2.sql); deal-vocab_test.ts holds the cases both must agree on.

export const STAGES = [
  "Pre-Seed", "Seed", "Pre-Series A", "Series A", "Pre-Series B", "Series B", "Pre-Series C", "Series C",
  "Series D+", "Growth", "Bridge", "Debt", "Grant", "Acquisition", "IPO",
] as const;
export type Stage = typeof STAGES[number];

export const INSTRUMENTS = [
  "Equity", "SAFE", "Convertible note", "Venture debt", "Grant", "Bond", "Securitisation", "Commercial paper", "Acquisition",
] as const;
export type Instrument = typeof INSTRUMENTS[number];

/** What an investor did in a round. A lead is only what the article calls the lead. */
export const ROLES = ["lead", "co_lead", "participant", "follow_on", "debt_provider", "grant_maker", "unknown"] as const;
export type Role = typeof ROLES[number];
export const LEAD_ROLES: readonly Role[] = ["lead", "co_lead"];

const key = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[_\-–]+/g, " ").replace(/\s+/g, " ").trim();

/** The stored stage for any spelling; null when it says nothing ("Undisclosed", "Series"). */
export function normStage(raw: string | null | undefined): Stage | null {
  if (!raw) return null;
  const k = key(raw);
  if (!k || /^(undisclosed|unknown|n\/?a|none|other|series|series \d+|funding|round)$/.test(k)) return null;
  if (/\bpre ?seed\b/.test(k)) return "Pre-Seed";
  const pre = k.match(/\bpre series ([a-c])\b/);
  if (pre) return `Pre-Series ${pre[1].toUpperCase()}` as Stage;
  const ser = k.match(/\bseries ([a-z])\d?\b/);
  if (ser) {
    const l = ser[1].toUpperCase();
    return l === "A" || l === "B" || l === "C" ? `Series ${l}` as Stage : "Series D+";
  }
  if (/\bseed\b|\bangel\b/.test(k)) return "Seed";
  if (/\b(post ipo|pipe|growth|late stage|private equity|pe)\b/.test(k)) return "Growth";
  if (/\bipo\b|\blisting\b/.test(k)) return "IPO";
  if (/\bbridge\b/.test(k)) return "Bridge";
  if (/\bgrant\b/.test(k)) return "Grant";
  if (/\b(debt|loan|credit|facility)\b/.test(k)) return "Debt";
  if (/\b(acquisition|acquired|merger|buyout)\b/.test(k)) return "Acquisition";
  return null;
}

/** The stored instrument for any spelling; null when it says nothing (or isn't an instrument at all). */
export function normInstrument(raw: string | null | undefined): Instrument | null {
  if (!raw) return null;
  const k = key(raw);
  if (!k || /^https?:|\/\//.test(k) || /^(undisclosed|unknown|n\/?a|none|other)$/.test(k)) return null;
  if (/\bsafe\b/.test(k)) return "SAFE";
  if (/\bconvertible\b/.test(k)) return "Convertible note";
  if (/\bsecuriti[sz]ation\b/.test(k)) return "Securitisation";
  if (/\bcommercial paper\b|^cp$/.test(k)) return "Commercial paper";
  if (/\b(bond|sukuk)\b/.test(k)) return "Bond";
  if (/\b(venture debt|debt|loan|credit|facility)\b/.test(k)) return "Venture debt";
  if (/\bgrant\b/.test(k)) return "Grant";
  if (/\b(all stock|stock deal|acquisition|acquired)\b/.test(k)) return "Acquisition";
  if (/\b(equity|shares?|priced)\b/.test(k)) return "Equity";
  return null;
}

/** The instrument a stage implies when the article names none. */
export function instrumentFromStage(stage: Stage | null): Instrument | null {
  if (stage === "Debt") return "Venture debt";
  if (stage === "Grant") return "Grant";
  if (stage === "Acquisition") return "Acquisition";
  return null;
}

/** A role from the extractor; anything else is "participant" (named in the round, role not stated). */
export function normRole(raw: unknown): Role {
  const k = typeof raw === "string" ? key(raw).replace(/ /g, "_") : "";
  return (ROLES as readonly string[]).includes(k) ? k as Role : "participant";
}

/** ISO 4217 code of a currency as articles write it; null when unknown. */
export function normCurrency(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const k = raw.trim().toUpperCase().replace(/\s+/g, " ");
  const words: Record<string, string> = {
    "$": "USD", "US$": "USD", "DOLLARS": "USD", "€": "EUR", "EUROS": "EUR", "£": "GBP", "POUNDS": "GBP",
    "₦": "NGN", "NAIRA": "NGN", "N": "NGN", "KSH": "KES", "KSHS": "KES", "SHILLINGS": "KES", "R": "ZAR", "RAND": "ZAR",
    "GH₵": "GHS", "GH¢": "GHS", "CEDIS": "GHS", "E£": "EGP", "EGYPTIAN POUNDS": "EGP", "CFA": "XOF", "FCFA": "XOF",
    "DIRHAMS": "MAD", "RWF": "RWF", "UGX": "UGX", "TZS": "TZS",
  };
  if (words[k]) return words[k];
  return /^[A-Z]{3}$/.test(k) ? k : null;
}
