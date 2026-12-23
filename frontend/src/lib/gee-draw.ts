// ── MyGee draws the answer: which drawing a chat question asks for ────────────
// Pure (tested in test/gee-draw.test.ts). When the answer to a question in MyGee
// chat is a shape, MyGee draws it next to the reply (components/g/GeeDrawing.tsx)
// from real data only: the founder's own tracker rows and deadlines, the round
// they name in the question, or VenturePrep's published rounds for a fund. If
// the data isn't there, the drawing says so instead of inventing numbers.

export type DrawRequest =
  | { kind: "funnel" }
  | { kind: "timeline" }
  | { kind: "dilution"; raise: number | null; pre: number | null }
  | { kind: "investor"; name: string };

/** "$500k", "2.5m", "KES 10 million", "1,200,000" → a number (currency is the founder's own). */
export function parseMoney(s: string): number | null {
  const m = s.toLowerCase().replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|m|mn|bn|b|thousand|million|billion)?\b/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const mult = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 }[m[2] ?? ""] ?? 1;
  return Number.isFinite(n) && n > 0 ? n * mult : null;
}

const MONEY = String.raw`(?:[$€£]|usd|kes|ksh|ngn|zar|ghs|eur|gbp)?\s?\d[\d,]*(?:\.\d+)?\s?(?:k|m|mn|bn|b|thousand|million|billion)?\b`;

/** The raise and pre-money a question names ("raise $500k at a $2M pre-money"; a post-money works too). */
export function roundFrom(q: string): { raise: number | null; pre: number | null } {
  const t = q.toLowerCase();
  const raiseM = t.match(new RegExp(String.raw`(?:rais(?:e|ing)|take|taking|invest(?:s|ing)?|for)\s+(${MONEY})`));
  const preM = t.match(new RegExp(String.raw`(${MONEY})\s*(?:pre(?:[- ]?money)?|valuation)`)) ?? t.match(new RegExp(String.raw`(?:pre(?:[- ]?money)?|valuation)(?:\s+(?:of|is|at))?\s+(${MONEY})`));
  const postM = t.match(new RegExp(String.raw`(${MONEY})\s*post(?:[- ]?money)?`)) ?? t.match(new RegExp(String.raw`post(?:[- ]?money)?(?:\s+(?:of|is|at))?\s+(${MONEY})`));
  const raise = raiseM ? parseMoney(raiseM[1]) : null;
  let pre = preM && !/post/.test(preM[0]) ? parseMoney(preM[1]) : null;
  if (pre == null && postM && raise != null) { const post = parseMoney(postM[1]); if (post != null && post > raise) pre = post - raise; }
  return { raise, pre };
}

/** The drawing a question asks for, or null for a plain answer. */
export function drawFor(question: string): DrawRequest | null {
  const q = question.toLowerCase().trim();
  if (q.length < 6) return null;
  if (/dilut|how much (of my company|equity|of the company)|give up|(my|our) (stake|share|ownership) after|cap table after/.test(q)) {
    return { kind: "dilution", ...roundFrom(q) };
  }
  const inv = q.match(/who (?:does|do) (.{2,60}?) (?:co-?invest|invest alongside|invest with|syndicate with)/)
    ?? q.match(/(?:co-?investors|partners) (?:of|for) (.{2,60}?)(?:\?|$|\.)/)
    ?? q.match(/(?:round sizes?|cheque sizes?|check sizes?|how big are the rounds?) (?:does |that )?(.{2,60}?) (?:lead|leads|write|writes|invest)/)
    ?? q.match(/how much does (.{2,60}?) (?:usually |normally |typically )?(?:invest|lead|write)/);
  if (inv) {
    const name = question.trim().slice(q.indexOf(inv[1]), q.indexOf(inv[1]) + inv[1].length).replace(/^(the|a)\s+/i, "").trim();
    if (name.length >= 2 && !/^(i|we|you|they|investors?|my investors?)$/i.test(name)) return { kind: "investor", name };
  }
  if (/(my|our) (funnel|pipeline|outreach)|how (is|are) my (outreach|investors|tracker)|how many investors (have i|did i|replied|said)|where (am i|are we) with investors|investor tracker/.test(q)) {
    return { kind: "funnel" };
  }
  if (/(my|our|what'?s|what is) (deadlines?|timeline)|what'?s due|due (this|next) (week|month)|deadlines? (coming|soon|next)|when (is|are) my deadlines?/.test(q)) {
    return { kind: "timeline" };
  }
  return null;
}

/** Share of the company the new investors take: raise ÷ (pre + raise). */
export function dilution(raise: number, pre: number): { investors: number; existing: number } {
  const investors = raise / (pre + raise);
  return { investors, existing: 1 - investors };
}

/** Deadlines from today on a line (positions 0–1), at most 5, earliest first; none in the past. */
export function timelinePoints(items: { title: string; deadline: string | null; href: string }[], today: string): { title: string; deadline: string; href: string; at: number; days: number }[] {
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86400000;
  const up = items.filter((i): i is { title: string; deadline: string; href: string } => !!i.deadline && i.deadline >= today)
    .sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 5);
  if (!up.length) return [];
  const span = Math.max(14, day(up[up.length - 1].deadline) - day(today));
  return up.map((i) => { const days = Math.round(day(i.deadline) - day(today)); return { ...i, days, at: days / span }; });
}

export const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
export function money(n: number): string {
  if (n >= 1e9) return `${+(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(Math.round(n));
}
