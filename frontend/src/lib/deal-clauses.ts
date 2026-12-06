// ── Clause library ───────────────────────────────────────────────────────────
// What each term means, why investors ask for it, what's normal (with African market
// notes), and a deterministic Standard / Negotiable / Walk-away rating from the
// numbers. The AI only explains wording; the rating never depends on it.
// Not legal advice, and not yet reviewed by a lawyer: the page says so.
import type { DealTerms } from "@/lib/deal-math";
import { round, type CapTable } from "@/lib/deal-math";

export type Rating = "standard" | "negotiable" | "walk_away" | "info";

export interface ClauseCheck {
  key: string;
  title: string;
  rating: Rating;
  value: string;          // what this deal says
  plain: string;          // what it means
  why: string;            // why investors ask for it
  normal: string;         // what's usual, incl. African markets
  ask?: string;           // what to ask for instead (negotiable / walk-away)
  trade?: string;         // a fair trade to offer
}

const n = (v: number | null | undefined) => typeof v === "number" && Number.isFinite(v);

export const RATING_LABEL: Record<Rating, string> = {
  standard: "Standard", negotiable: "Negotiable", walk_away: "Push back hard", info: "Note",
};

/** Ratings for every term the deal states, worst first. */
export function checkClauses(t: DealTerms, cap: CapTable): ClauseCheck[] {
  const out: ClauseCheck[] = [];
  const r = round(t, cap, null);
  const isEquity = t.instrument === "equity", isConv = t.instrument === "safe" || t.instrument === "note";

  // Ownership sold
  if (r.ok && t.instrument !== "loan") {
    const s = r.newInvestor * 100;
    out.push({
      key: "ownership", title: "How much of the company you sell",
      rating: s <= 25 ? "standard" : s <= 33 ? "negotiable" : "walk_away",
      value: `${s.toFixed(1)}% to this investor${isConv ? " when it converts" : ""}`,
      plain: "The share of your company this money buys. Every later round dilutes you further, so selling too much early leaves too little for the next investors and your team.",
      why: "Investors need enough ownership for a winner to return their fund.",
      normal: "Pre-seed and seed rounds usually sell 10–25%. Across African seed rounds 15–20% is common; above a third, later investors may worry the founders are too diluted to stay motivated.",
      ask: s > 25 ? "Raise less now, or ask for a higher valuation (or cap), so this round sells 15–25%." : undefined,
      trade: s > 25 ? "Offer a smaller first cheque with a pre-agreed second tranche on a milestone." : undefined,
    });
  }

  // Valuation cap / discount
  if (isConv) {
    if (n(t.discount_pct)) {
      const d = t.discount_pct!;
      out.push({
        key: "discount", title: "Discount", rating: d <= 20 ? "standard" : d <= 25 ? "negotiable" : "walk_away", value: `${d}%`,
        plain: "When the SAFE or note converts, the investor buys shares this much cheaper than the next round's investors.",
        why: "It rewards them for taking the risk earlier than everyone else.",
        normal: "10–20% is normal (20% most common). Above 25% is aggressive.",
        ask: d > 20 ? "Ask for a 20% discount." : undefined,
      });
    }
    if (!n(t.valuation_cap) && n(t.discount_pct)) {
      out.push({
        key: "no_cap", title: "No valuation cap", rating: "standard", value: "Discount only",
        plain: "Without a cap, the investor's price depends only on the next round's valuation minus the discount.",
        why: "Rare: investors usually want a cap to protect against a very high next valuation.",
        normal: "Uncapped SAFEs are founder-friendly; don't give one up lightly.",
      });
    }
    if (t.instrument === "safe" && t.cap_type) {
      out.push({
        key: "cap_type", title: t.cap_type === "post" ? "Post-money cap" : "Pre-money cap", rating: "info",
        value: t.cap_type === "post" ? "Post-money SAFE" : "Pre-money SAFE",
        plain: t.cap_type === "post"
          ? "The cap includes all SAFE money, so each SAFE's share is fixed: amount ÷ cap. But every extra SAFE you sign dilutes you, not the earlier SAFE holders."
          : "The cap is before the SAFE money, so SAFE holders dilute each other and you a little less, but the maths is harder to predict.",
        why: "The post-money SAFE (Y Combinator's standard since 2018) makes ownership easy for investors to know.",
        normal: "Most SAFEs used in Africa are YC post-money SAFEs, often issued by a Delaware or Mauritius holding company. Add up all your SAFEs before signing another.",
      });
    }
    if (t.mfn) {
      out.push({
        key: "mfn", title: "Most-favoured nation (MFN)", rating: "standard", value: "Included",
        plain: "If you later give another SAFE investor better terms, this investor can take them too.",
        why: "It protects early investors from being undercut by later, cheaper deals.", normal: "Common on uncapped SAFEs and small angel cheques.",
      });
    }
  }

  // Note specifics
  if (t.instrument === "note" || t.instrument === "loan") {
    if (n(t.interest_pct)) {
      const i = t.interest_pct!;
      const loan = t.instrument === "loan";
      out.push({
        key: "interest", title: "Interest rate", value: `${i}% a year`,
        rating: loan ? (i <= 18 ? "standard" : i <= 25 ? "negotiable" : "walk_away") : (i <= 8 ? "standard" : i <= 12 ? "negotiable" : "walk_away"),
        plain: loan ? "The yearly cost of the loan, paid in cash." : "Interest on a convertible note usually isn't paid in cash: it's added to the amount that converts into shares.",
        why: loan ? "Lenders price in risk and local base rates." : "It compensates the investor for the time before conversion.",
        normal: loan
          ? "Local-currency venture debt in Kenya and Nigeria is often priced well above central-bank rates (high teens or more); USD loans are cheaper but carry exchange-rate risk if your revenue is in local currency."
          : "Convertible notes usually carry 4–8% interest. Higher rates mean more shares for the investor.",
        ask: (loan ? i > 18 : i > 8) ? (loan ? "Compare offers from at least two lenders and ask for a grace period before repayments start." : "Ask for 5–8% simple interest.") : undefined,
      });
    }
    if (n(t.term_months)) {
      const m = t.term_months!;
      out.push({
        key: "maturity", title: t.instrument === "loan" ? "Loan term" : "Maturity date", value: `${m} months`,
        rating: t.instrument === "loan" ? "info" : m >= 18 ? "standard" : m >= 12 ? "negotiable" : "walk_away",
        plain: t.instrument === "loan" ? "How long you have to repay." : "If you haven't raised a priced round by this date, the investor can ask for their money back or convert on their terms.",
        why: "Investors don't want their money stuck in an instrument forever.",
        normal: "18–24 months is common for notes. Under 12 months is risky: African rounds often take 6–9 months to close.",
        ask: t.instrument !== "loan" && m < 18 ? "Ask for 24 months, with conversion (not repayment) at maturity." : undefined,
      });
    }
  }

  // Liquidation preference
  if (isEquity) {
    const mult = n(t.liq_pref_multiple) ? t.liq_pref_multiple! : 1;
    const part = !!t.participating;
    const capped = n(t.participation_cap);
    const rating: Rating = mult <= 1 && !part ? "standard" : mult <= 1 && part && capped ? "negotiable" : "walk_away";
    out.push({
      key: "liq_pref", title: "Liquidation preference", rating,
      value: `${mult}x ${part ? `participating${capped ? ` (capped at ${t.participation_cap}x)` : ""}` : "non-participating"}`,
      plain: part
        ? "If the company is sold, the investor first takes their money back, then ALSO shares in what's left. They are paid twice."
        : "If the company is sold, the investor chooses either their money back or their share of the sale, whichever is bigger.",
      why: "It protects investors if the company sells for less than they paid.",
      normal: "1x non-participating is the norm for seed and Series A, in Africa as elsewhere. Participation or 2x+ shows up in tough markets or bridge rounds.",
      ask: rating !== "standard" ? "Ask for 1x non-participating." : undefined,
      trade: rating !== "standard" ? "If they insist, offer participation capped at 2–3x, or a slightly lower valuation instead of a heavier preference." : undefined,
    });
  }

  // Option pool
  if (isEquity && n(t.option_pool_pct)) {
    const p = t.option_pool_pct!;
    const shuffle = !!t.pool_pre_money;
    out.push({
      key: "pool", title: "Employee option pool", value: `${p}% of post-money${shuffle ? ", created before the investment" : ""}`,
      rating: p <= 10 && !shuffle ? "standard" : p <= 15 ? "negotiable" : "walk_away",
      plain: shuffle
        ? `Shares set aside for future hires, created BEFORE the investor's money comes in, so only existing shareholders are diluted. It lowers your real valuation${r.ok && r.poolShuffleCost ? ` by about ${Math.round(r.poolShuffleCost).toLocaleString()} ${t.currency}` : ""}.`
        : "Shares set aside for future hires. Everyone is diluted when it's created.",
      why: "Investors want you to be able to hire senior people without coming back to them.",
      normal: "10% at seed is typical; 15%+ is usually only justified by a big hiring plan. Creating the pool pre-money is common but negotiable.",
      ask: p > 10 || shuffle ? "Size the pool to your 18-month hiring plan (often 5–10%), and count unused options from any existing pool." : undefined,
      trade: "Bring a hiring plan with roles and option grants: it's the strongest argument for a smaller pool.",
    });
  }

  // Anti-dilution
  if (isEquity && t.anti_dilution) {
    const a = t.anti_dilution;
    out.push({
      key: "anti_dilution", title: "Anti-dilution protection",
      rating: a === "broad_wa" || a === "none" ? "standard" : a === "narrow_wa" ? "negotiable" : "walk_away",
      value: { none: "None", broad_wa: "Broad-based weighted average", narrow_wa: "Narrow-based weighted average", full_ratchet: "Full ratchet" }[a],
      plain: a === "full_ratchet"
        ? "If you ever raise at a lower price, this investor's price is reset to that lower price in full, however small the new round. It can wipe out founders in a down round."
        : "If you raise at a lower price later, the investor gets some extra shares to soften the blow.",
      why: "It protects investors if they overpaid.",
      normal: "Broad-based weighted average is the global standard. Full ratchet is rare and a red flag.",
      ask: a === "full_ratchet" || a === "narrow_wa" ? "Ask for broad-based weighted average." : undefined,
    });
  }

  // Board
  if (n(t.board_investor) || n(t.board_founder)) {
    const inv = t.board_investor ?? 0, fo = t.board_founder ?? 0, ind = t.board_independent ?? 0;
    out.push({
      key: "board", title: "Board seats", value: `${fo} founder · ${inv} investor · ${ind} independent`,
      rating: inv < fo ? "standard" : inv === fo ? (ind > 0 ? "negotiable" : "standard") : "walk_away",
      plain: "The board hires and fires the CEO and approves big decisions. Who holds the majority controls the company.",
      why: "Investors want a voice in big decisions and early warning of problems.",
      normal: "At seed, founders usually keep board control (e.g. 2 founders + 1 investor). Investors controlling the board before Series B is unusual.",
      ask: inv > fo ? "Keep a founder majority, or add an independent director both sides agree on." : undefined,
    });
  }

  // Vesting
  if (n(t.vesting_months)) {
    const m = t.vesting_months!, cliff = t.vesting_cliff_months ?? 0, credit = t.vesting_credit_months ?? 0;
    out.push({
      key: "vesting", title: "Founder vesting", value: `${m} months, ${cliff}-month cliff${credit ? `, ${credit} months credited` : ""}`,
      rating: m <= 48 && cliff <= 12 && credit > 0 ? "standard" : m <= 48 ? "negotiable" : "walk_away",
      plain: "Your own shares are 'earned' over time; if you leave early, the company can buy back the unvested part.",
      why: "It protects the company (and investors) if a co-founder walks away early.",
      normal: "4 years with a 1-year cliff is standard, with credit for time you've already worked on the company.",
      ask: !credit ? "Ask for credit for time already served (e.g. 12 months vested on signing) and acceleration if you're fired without cause after a sale." : undefined,
    });
  }

  // Dividends / redemption
  if (t.cumulative_dividends) {
    out.push({
      key: "dividends", title: "Cumulative dividends", value: `${t.dividends_pct ?? "?"}% a year, cumulative`, rating: "walk_away",
      plain: "A dividend that builds up every year and must be paid (or added to the preference) before founders get anything.",
      why: "It guarantees the investor a minimum return.",
      normal: "Rare in venture deals; non-cumulative dividends 'when declared' are the norm.",
      ask: "Ask for non-cumulative dividends, only when declared by the board.",
    });
  }
  if (t.redemption) {
    const y = t.redemption_years;
    out.push({
      key: "redemption", title: "Redemption right", value: y ? `After ${y} years` : "Included",
      rating: y && y >= 5 ? "negotiable" : "walk_away",
      plain: "The investor can force the company to buy back their shares for cash after a set time. Most startups can't afford that.",
      why: "It gives the investor an exit if there's no sale or IPO. Common with development-finance and impact investors in Africa.",
      normal: "Rare from VCs; more common from DFIs and family offices. If accepted, it should start no earlier than 5–7 years and be payable only from legally available funds.",
      ask: "Remove it, or push it to year 7 and make it payable only from available profits.",
    });
  }

  // No-shop
  if (n(t.no_shop_days)) {
    const d = t.no_shop_days!;
    out.push({
      key: "no_shop", title: "Exclusivity (no-shop)", value: `${d} days`, rating: d <= 45 ? "standard" : d <= 60 ? "negotiable" : "walk_away",
      plain: "You can't talk to other investors during this period.",
      why: "They spend money on due diligence and lawyers and don't want to be used as a stalking horse.",
      normal: "30–45 days is typical. Make sure it ends automatically if they walk away.",
      ask: d > 45 ? "Ask for 30–45 days, ending if they stop working towards closing." : undefined,
    });
  }

  // Protective provisions
  if (t.protective_provisions?.length) {
    const ops = t.protective_provisions.filter((p) => /hir|salar|budget|contract|supplier|bank|expens|spend|employ|lease/i.test(p));
    out.push({
      key: "vetoes", title: "Investor vetoes", value: t.protective_provisions.slice(0, 4).join("; ") + (t.protective_provisions.length > 4 ? "…" : ""),
      rating: ops.length ? "walk_away" : t.protective_provisions.length > 8 ? "negotiable" : "standard",
      plain: "Decisions you can't take without this investor's approval.",
      why: "Investors want a say over things that change their investment: new share classes, selling the company, big debt.",
      normal: "Vetoes over major corporate events are normal. Vetoes over day-to-day running (hiring, budgets, suppliers) are not.",
      ask: ops.length ? `Limit vetoes to major events; remove: ${ops.slice(0, 3).join("; ")}.` : undefined,
    });
  }

  // Pro-rata, drag-along: usually fine
  if (t.pro_rata) out.push({
    key: "pro_rata", title: "Pro-rata right", rating: "standard", value: "Included",
    plain: "The investor may invest in later rounds to keep their percentage.", why: "It lets them back winners.", normal: "Standard for lead investors; for very small cheques some founders limit it to 'major investors'.",
  });
  if (t.drag_along) out.push({
    key: "drag", title: "Drag-along", rating: "standard", value: "Included",
    plain: "If enough shareholders agree to sell the company, the rest must sell too.", why: "It stops a small holder blocking a sale.",
    normal: "Normal, as long as the founders' approval (or the common shareholders' majority) is part of the threshold.",
  });

  // Structure and law: always a note for African deals
  if (t.governing_law || t.holding_company) {
    out.push({
      key: "structure", title: "Where the deal is done", rating: "info",
      value: [t.holding_company, t.governing_law].filter(Boolean).join(" · "),
      plain: "Which country's company issues the shares and whose law governs the agreement.",
      why: "Many international investors prefer Delaware, Mauritius or the UK because the law is familiar and exits are easier.",
      normal: "Common for African startups, but moving your company offshore (a 'flip') costs legal fees and may need approvals: South Africa's exchange-control rules and Nigeria's foreign-investment registration (a Certificate of Capital Importation for foreign money) are typical examples. Get a local lawyer before agreeing to a flip.",
    });
  }

  const order: Record<Rating, number> = { walk_away: 0, negotiable: 1, standard: 2, info: 3 };
  return out.sort((a, b) => order[a.rating] - order[b.rating]);
}

/** The few asks worth making: walk-aways first, then negotiables, at most `max`. */
export function topAsks(checks: ClauseCheck[], max = 3): ClauseCheck[] {
  return checks.filter((c) => c.ask && (c.rating === "walk_away" || c.rating === "negotiable")).slice(0, max);
}

/** Overall verdict in one line. */
export function verdict(checks: ClauseCheck[]): { tone: "good" | "mixed" | "bad"; text: string } {
  const bad = checks.filter((c) => c.rating === "walk_away").length;
  const mid = checks.filter((c) => c.rating === "negotiable").length;
  if (bad) return { tone: "bad", text: `${bad} term${bad > 1 ? "s" : ""} worth pushing back on hard${mid ? `, ${mid} more to negotiate` : ""}.` };
  if (mid) return { tone: "mixed", text: `Mostly standard; ${mid} term${mid > 1 ? "s" : ""} worth negotiating.` };
  return { tone: "good", text: "These terms look standard for an early-stage round." };
}
