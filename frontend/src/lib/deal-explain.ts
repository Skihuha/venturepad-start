// ── "Explain it to me": every term in plain words, with a worked example ─────
// Examples are illustrations in the founder's currency (sizes scaled roughly so they
// look realistic); they are not market data.
import type { DealTerms } from "@/lib/deal-math";

/** Rough units per US$1, ONLY to make example amounts a sensible size. */
const EXAMPLE_SCALE: Record<string, number> = { USD: 1, EUR: 1, GBP: 1, KES: 130, NGN: 1500, ZAR: 18, EGP: 50, GHS: 15, RWF: 1400, UGX: 3700, TZS: 2600 };

export function exampleMoney(usd: number, currency = "USD"): string {
  const k = EXAMPLE_SCALE[currency] ?? 1;
  const v = usd * k;
  const nice = v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v / 1e3).toLocaleString("en-US")}k` : String(Math.round(v));
  return `${EXAMPLE_SCALE[currency] ? currency : "USD"} ${nice}`;
}

export interface Explainer { plain: string; example: (m: (usd: number) => string) => string; watch?: string }

export const EXPLAIN: Partial<Record<keyof DealTerms, Explainer>> = {
  instrument: {
    plain: "The kind of deal. Equity: you sell shares now at an agreed price. SAFE: money now, shares later at a price set in your next round. Convertible note: like a SAFE but it's a loan until it converts, with interest and a repayment date. Loan: you repay it with interest and give up no shares.",
    example: (m) => `An angel gives you ${m(50_000)} on a SAFE today. When you raise a priced round in 18 months, their ${m(50_000)} turns into shares at that round's price (or better).`,
  },
  amount: { plain: "How much money the investor puts in.", example: (m) => `${m(250_000)} to cover 18 months of a ${m(12_000)}-a-month team plus a buffer.` },
  pre_money: {
    plain: "What the company is valued at just before the new money comes in. Post-money = pre-money + the investment. The investor's share = investment ÷ post-money.",
    example: (m) => `${m(1_000_000)} pre-money + ${m(250_000)} invested = ${m(1_250_000)} post-money. The investor owns ${m(250_000)} ÷ ${m(1_250_000)} = 20%.`,
    watch: "Check whether a new option pool is created before the money — that quietly lowers your real pre-money.",
  },
  valuation_cap: {
    plain: "The highest valuation your SAFE or note converts at. If the next round is priced higher, this investor still converts at the cap — their reward for coming in early.",
    example: (m) => `Cap ${m(2_000_000)}, investment ${m(100_000)}. Next round is priced at ${m(5_000_000)}, but this investor converts at ${m(2_000_000)}, so they get about 5% instead of 2%.`,
  },
  cap_type: {
    plain: "Post-money cap (the standard YC SAFE): the cap already includes the SAFE money, so you can work out exactly what you sold. Pre-money cap: the SAFE money comes on top, so you sell a bit more than it looks.",
    example: (m) => `${m(100_000)} on a ${m(1_000_000)} post-money cap = exactly 10%. On a ${m(1_000_000)} pre-money cap it's 100k ÷ 1.1M ≈ 9.1% — but several pre-money SAFEs dilute each other in ways that are hard to see.`,
  },
  discount_pct: {
    plain: "A discount on the next round's share price when the SAFE or note converts. The investor gets whichever is better: the cap or the discount.",
    example: () => "20% discount: if new investors pay 1.00 a share, this investor pays 0.80.",
  },
  interest_pct: { plain: "Yearly interest. On a convertible note it usually turns into more shares rather than cash; on a loan you pay it.", example: (m) => `${m(100_000)} at 8% for 2 years ≈ ${m(16_000)} of interest.` },
  term_months: { plain: "When a note must convert or be repaid, or how long a loan runs.", example: () => "24 months: if you haven't raised a priced round by then, the investor can ask for their money back or agree to extend.", watch: "Ask for automatic extension or conversion at maturity — a repayment demand can sink a young company." },
  option_pool_pct: { plain: "Shares set aside for future hires. Investors want it big enough to hire your next key people.", example: () => "10% pool after the round: enough for a few senior hires over the next 18–24 months.", watch: "If the pool is created in the pre-money, it comes only out of the founders' share." },
  pool_pre_money: { plain: "Whether the new option pool is carved out before the investment (only founders pay for it) or after (everyone shares the cost).", example: (m) => `${m(1_000_000)} pre-money, ${m(250_000)} invested, 10% pool in the pre-money: the pool (${m(125_000)}) comes out of your side, so your real pre-money is ${m(875_000)}.` },
  liq_pref_multiple: {
    plain: "When the company is sold, investors get their money back (× this number) before anyone else is paid. 1× is standard.",
    example: (m) => `1× on ${m(500_000)}: in a ${m(1_000_000)} sale the investor takes back ${m(500_000)} first (or their share of the sale, if that's more). At 2×, they'd take ${m(1_000_000)} — everything.`,
  },
  participating: {
    plain: "Participating: after taking their money back, the investor ALSO shares in what's left. Non-participating (standard): they choose one or the other.",
    example: (m) => `${m(500_000)} for 20%, sold for ${m(3_000_000)}. Non-participating: they take 20% = ${m(600_000)}. Participating: ${m(500_000)} + 20% of the remaining ${m(2_500_000)} = ${m(1_000_000)}.`,
  },
  participation_cap: { plain: "A ceiling on what a participating investor can take in total, as a multiple of what they put in.", example: () => "Capped at 3×: once they've received 3× their money, they stop participating." },
  pro_rata: { plain: "The investor's right to invest again in later rounds to keep their percentage.", example: () => "They own 10%; in your next round they can buy enough new shares to stay at 10%." },
  mfn: { plain: "Most-favoured nation: if you later give another SAFE investor better terms, this investor gets them too.", example: () => "You later sign a SAFE with a lower cap — the earlier MFN investor can switch to that lower cap." },
  anti_dilution: {
    plain: "Protection for the investor if you later raise at a LOWER price (a down round). Broad-based weighted average is standard and mild. Full ratchet is harsh: it reprices their shares to the new low price.",
    example: () => "Investor paid 1.00 a share; next round is at 0.50. Full ratchet doubles their shares (at the founders' expense). Weighted average adjusts only partly.",
  },
  board_investor: { plain: "Board seats the investor gets. The board hires and fires the CEO and approves big decisions.", example: () => "A common early board: 2 founders + 1 investor. Avoid investors controlling the board early." },
  board_founder: { plain: "Board seats for founders.", example: () => "2 founder seats out of 3 keeps day-to-day control with you." },
  board_independent: { plain: "Seats for someone independent of both founders and investors, usually agreed by both.", example: () => "In a 5-person board: 2 founders, 2 investors, 1 independent tie-breaker." },
  vesting_months: { plain: "Founders earn their shares over time. If a founder leaves early, the company can buy back the unearned part. Protects everyone from a co-founder walking away with a big stake.", example: () => "48 months with a 12-month cliff: leave after 6 months → nothing; after 2 years → half." },
  vesting_cliff_months: { plain: "The first period in which nothing vests; then a block vests at once.", example: () => "12-month cliff: on day 365 a quarter of your shares vest at once, then monthly after that." },
  vesting_credit_months: { plain: "Time you've already worked that counts toward vesting.", example: () => "You've built for 18 months: ask for 12–18 months of credit so you don't start from zero." },
  dividends_pct: { plain: "A yearly return paid (or accrued) on investors' shares. In startups it is usually non-cumulative and rarely paid.", example: (m) => `8% on ${m(500_000)} = ${m(40_000)} a year — if declared.`, watch: "Cumulative dividends pile up and are paid on exit before founders — push back." },
  cumulative_dividends: { plain: "Unpaid dividends add up each year and are owed later, usually at a sale.", example: (m) => `8% cumulative on ${m(500_000)} for 5 years = ${m(200_000)} owed before founders get paid.` },
  redemption: { plain: "The investor's right to make the company buy back their shares after some years.", example: () => "After 5 years they can demand their money back — like turning equity into debt.", watch: "Rare in good early-stage deals. Push back." },
  redemption_years: { plain: "After how many years redemption can be demanded.", example: () => "5–7 years if you can't remove it." },
  drag_along: { plain: "If a majority agrees to sell the company, the others must sell too. Normal — check who counts as the majority.", example: () => "Founders + investors holding 60% agree to a sale: everyone else must join." },
  no_shop_days: { plain: "How long you agree not to talk to other investors after signing the term sheet.", example: () => "30–45 days is normal; 60+ is long." },
  governing_law: { plain: "Which country's law applies to the deal.", example: () => "Kenya, Nigeria, Delaware or England — affects which lawyers you need and where disputes go." },
  holding_company: { plain: "Where the company that issues the shares is registered. Many African startups raising from foreign VCs use a Delaware or Mauritius holding company.", example: () => "A Delaware parent owning your Kenyan operating company." },
  protective_provisions: { plain: "Decisions the investor must approve (vetoes). Normal ones protect their investment; too many let them run your company.", example: () => "Normal: selling the company, new share classes. Too far: hiring, budgets, every contract over a small amount." },
  security: { plain: "What the lender can take if a loan isn't repaid.", example: () => "Company equipment or receivables. Avoid personal guarantees and your home." },
  investor_name: { plain: "Who the investor is.", example: () => "Their fund name as it will appear on the documents." },
};
