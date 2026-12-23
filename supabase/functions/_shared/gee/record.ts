// ── MyGee: a fund's record from VenturePrep's rounds (for the extension's drawing) ─
// Pure shaping of rows the gee function reads with the service client, the same
// numbers as investor_insights() on the web profile: the investors it backs
// rounds with most (top 5) and the round sizes it joined (p25, median, p75, n).
// Real rows only: with fewer than 3 sized rounds there is no size line.

export interface CoInvestor { slug: string; name: string; rounds: number; they_led: number; you_led: number }
export interface RoundSize { p25: number; median: number; p75: number; n: number }
export interface FundRecord { co_investors: CoInvestor[]; round_size: RoundSize | null }

/** Same as Postgres percentile_cont: linear between the two nearest ranks. */
export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const at = (sorted.length - 1) * p;
  const lo = Math.floor(at), hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}

export function roundSize(amounts: Array<number | string | null | undefined>): RoundSize | null {
  const xs = amounts.map(Number).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (xs.length < 3) return null;
  return { p25: Math.round(percentile(xs, 0.25)), median: Math.round(percentile(xs, 0.5)), p75: Math.round(percentile(xs, 0.75)), n: xs.length };
}

type RelRow = { rounds: number; led_other_joined: number; other_led_joined: number; last_on?: string | null; investors?: { slug?: string; name?: string; is_active?: boolean } | null };

export function coInvestors(rows: RelRow[], limit = 5): CoInvestor[] {
  return rows
    .filter((r) => r.investors?.name && r.investors?.slug && r.investors.is_active !== false && r.rounds > 0)
    .sort((a, b) => b.rounds - a.rounds || String(b.last_on ?? "").localeCompare(String(a.last_on ?? "")))
    .slice(0, limit)
    .map((r) => ({ slug: r.investors!.slug!, name: r.investors!.name!, rounds: r.rounds, they_led: r.other_led_joined, you_led: r.led_other_joined }));
}
