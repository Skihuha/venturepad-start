// ── Exchange rates for deal amounts (fx_rates) ──────────────────────────────
// A round reported in naira or shillings gets its US dollar value at the announcement
// date's rate (fx_to_usd in SQL). Two free sources, no key:
//   1. the open currency-api (daily rates for every currency, from 2 March 2024), from
//      jsDelivr, or its own mirror when jsDelivr is down;
//   2. Frankfurter (European Central Bank reference rates back to 1999) for the
//      currencies the ECB publishes: euro, pound, rand and others, for older rounds.
// When neither has a rate within 45 days of a round, the round keeps no dollar figure.

/** Currencies African rounds are reported in. */
export const FX_CURRENCIES = [
  "KES", "NGN", "ZAR", "GHS", "EGP", "MAD", "XOF", "XAF", "UGX", "TZS", "RWF", "ETB", "ZMW", "TND", "DZD", "MUR", "BWP",
  "NAD", "MWK", "MZN", "AOA", "SLL", "LRD", "SDG", "SOS", "CDF", "EUR", "GBP", "AED", "SAR", "INR", "CNY", "JPY", "CAD", "CHF",
] as const;
/** The first day the currency-api has. */
export const CURRENCY_API_FIRST = "2024-03-02";
/** The ECB publishes these (Frankfurter); the others have no free history before 2024. */
export const ECB_CURRENCIES = ["EUR", "GBP", "ZAR", "JPY", "CAD", "CHF", "CNY", "INR"] as const;

export type FxRow = { day: string; currency: string; usd_per_unit: number; source: string };

export function currencyApiUrls(day: string | "latest"): string[] {
  return [
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${day}/v1/currencies/usd.min.json`,
    `https://${day}.currency-api.pages.dev/v1/currencies/usd.min.json`,
  ];
}

/** {"date":"2024-03-02","usd":{"kes":143.5,…}} → one row per currency we keep (dollars per unit). */
export function parseCurrencyApi(body: string): FxRow[] {
  let v: { date?: unknown; usd?: Record<string, unknown> };
  try { v = JSON.parse(body); } catch { return []; }
  const day = typeof v?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.date) ? v.date : null;
  if (!day || !v.usd || typeof v.usd !== "object") return [];
  const out: FxRow[] = [];
  for (const c of FX_CURRENCIES) {
    const perUsd = Number(v.usd[c.toLowerCase()]);
    if (Number.isFinite(perUsd) && perUsd > 0) out.push({ day, currency: c, usd_per_unit: round(1 / perUsd), source: "currency-api" });
  }
  return out;
}

/** One year of ECB rates for the currencies it publishes, dollars as base. */
export function frankfurterUrl(year: number): string {
  const to = ECB_CURRENCIES.filter((c) => c !== "EUR").join(",");
  return `https://api.frankfurter.app/${year}-01-01..${year}-12-31?from=USD&to=EUR,${to}`;
}

/** {"rates":{"2015-01-02":{"EUR":0.83,…},…}} → rows (dollars per unit). */
export function parseFrankfurter(body: string): FxRow[] {
  let v: { rates?: Record<string, Record<string, unknown>> };
  try { v = JSON.parse(body); } catch { return []; }
  const out: FxRow[] = [];
  for (const [day, rates] of Object.entries(v?.rates ?? {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !rates || typeof rates !== "object") continue;
    for (const [c, r] of Object.entries(rates)) {
      const perUsd = Number(r);
      if (/^[A-Z]{3}$/.test(c) && Number.isFinite(perUsd) && perUsd > 0) out.push({ day, currency: c, usd_per_unit: round(1 / perUsd), source: "ecb" });
    }
  }
  return out;
}

/** Days from `from` to `to` (inclusive), at most `max`. */
export function daysBetween(from: string, to: string, max: number): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`) && out.length < max; t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

const round = (x: number) => Number(x.toPrecision(8));
