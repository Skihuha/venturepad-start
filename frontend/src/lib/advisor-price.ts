// ── What an advisor charges, and when it's paid ─────────────────────────────
// The same rules as the payments function (_shared/payments-core.ts advisorPriceUsd):
// a price is only ever one the advisor set. Founders pay after the advisor accepts.
interface Priced { pricing?: { standard_usd?: number | null } | null; packages?: { name?: string; price_usd?: number | null }[] | null }

/** The lowest price this advisor set, in US$; null when they haven't set one. */
export function fromPriceUsd(a: Priced | null | undefined): number | null {
  const all = [a?.pricing?.standard_usd, ...(Array.isArray(a?.packages) ? a!.packages.map((p) => p?.price_usd) : [])]
    .map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return all.length ? Math.min(...all) : null;
}

interface Job { status?: string | null; price_usd?: number | null; payment_status?: string | null }
const PAID = ["held", "released", "transferred"];

/** Sent, and the advisor hasn't answered: nothing charged, can be withdrawn. */
export const isWaiting = (j: Job) => ["pending", "review_pending"].includes(j.status ?? "") && !PAID.includes(j.payment_status ?? "");
/** The advisor said yes and there's a fee to pay before work starts. */
export const needsPayment = (j: Job) =>
  ["accepted", "review_accepted"].includes(j.status ?? "") && Number(j.price_usd) > 0 && !PAID.includes(j.payment_status ?? "");
