// ── MyGee's background checks: the decisions, kept pure so they're tested ─────
// gee-checks (scheduled) runs three jobs for founders and writes what it found
// to gee_checks, which Home shows as "MyGee checked for you". MyGee reports and
// links to the tool; it never acts on the founder's behalf (no charges, no sends
// to investors). See supabase/functions/gee-checks/index.ts.

export type CheckKind = "investors" | "call" | "deck_stale";

export interface Check {
  kind: CheckKind;
  title: string;
  body: string;
  link: string;
  action_label: string;
  dedupe_key: string;
}

// ── Investor Match, weekly: strong fits that weren't there last week ───────
/**
 * New strong-fit investor ids since the last check. The first check only records a
 * baseline (null = nothing to report), so founders aren't told that every existing
 * fit is "new".
 */
export function newStrongFits(seenBefore: string[] | null, strongNow: string[]): string[] | null {
  if (seenBefore === null) return null;
  const seen = new Set(seenBefore);
  return [...new Set(strongNow)].filter((id) => !seen.has(id));
}

export function investorsCheck(uid: string, sector: string, fresh: number, week: string, tiers: { local: number }): Check {
  const n = fresh === 1 ? "1 new strong-fit investor" : `${fresh} new strong-fit investors`;
  const local = tiers.local > 0 ? ` ${tiers.local === fresh ? (fresh === 1 ? "It" : "All of them") : tiers.local} backed a company like yours lately.` : "";
  return {
    kind: "investors",
    title: `${n} for your ${sector} raise`,
    body: `Since last week, Investor Match found ${n.replace(/^\d+ /, fresh === 1 ? "one " : `${fresh} `)} you haven't been given yet.${local} Open Investor Match to see who they are; nothing is charged until you choose to get the list.`,
    link: "/investor-agent",
    action_label: "Open Investor Match",
    dedupe_key: `investors:${uid}:${week}`,
  };
}

// ── New funding calls that fit the founder's Founder DNA ───────────────────
export function callsCheck(uid: string, day: string, calls: { title: string; organization?: string | null; id: string }[]): Check | null {
  if (!calls.length) return null;
  const first = calls[0];
  const more = calls.length - 1;
  return {
    kind: "call",
    title: calls.length === 1 ? `A new funding call fits you: ${first.title}` : `${calls.length} new funding calls fit you`,
    body: calls.slice(0, 3).map((c) => `${c.title}${c.organization ? ` (${c.organization})` : ""}`).join(" · ")
      + (more > 2 ? ` and ${more - 2} more` : "") + ". They match the stage, sector and country in your Founder DNA.",
    link: "/opportunities",
    action_label: calls.length === 1 ? "See the call" : "See the calls",
    dedupe_key: `call:${uid}:${day}`,
  };
}

// ── The deck is older than the numbers in the Vault ────────────────────────
export interface NumberFact { key: string; updated_at: string; as_of?: string | null }
export const STALE_AFTER_DAYS = 14;

const LABELS: Record<string, string> = {
  revenue_monthly: "monthly revenue", mrr: "monthly recurring revenue", arr: "annual recurring revenue", revenue_annual: "annual revenue",
  customers: "customers", paying_customers: "paying customers", users: "users", active_users: "active users", growth_rate: "growth rate",
  burn_monthly: "monthly burn", runway_months: "runway", gmv: "GMV", funding_ask_usd: "the amount you're raising", valuation_usd: "valuation",
  team_size: "team size", traction: "traction",
};
export const factLabel = (key: string) => LABELS[key] ?? key.replace(/_/g, " ");

/**
 * Number facts updated after the deck was last reviewed, when that review is at least
 * STALE_AFTER_DAYS old. Empty = the deck is current (or too recent to nag about).
 */
export function staleDeckFacts(deckReviewedAt: string, facts: NumberFact[], now = Date.now()): NumberFact[] {
  const reviewed = Date.parse(deckReviewedAt);
  if (!Number.isFinite(reviewed) || now - reviewed < STALE_AFTER_DAYS * 86_400_000) return [];
  const byKey = new Map<string, NumberFact>();
  for (const f of facts) {
    const t = Date.parse(f.updated_at);
    if (!Number.isFinite(t) || t <= reviewed + 86_400_000) continue;   // a day's grace for the same upload
    const prev = byKey.get(f.key);
    if (!prev || Date.parse(prev.updated_at) < t) byKey.set(f.key, f);
  }
  return [...byKey.values()].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
}

export function deckCheck(uid: string, reviewId: string, stale: NumberFact[]): Check | null {
  if (!stale.length) return null;
  const names = stale.slice(0, 3).map((f) => factLabel(f.key));
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return {
    kind: "deck_stale",
    title: "Your deck is older than your latest numbers",
    body: `Your Founder Vault has newer ${list} than the deck Deck Doctor last read. Update the slides, then run Deck Doctor again so investors see today's numbers.`,
    link: "/deck/review",
    action_label: "Open Deck Doctor",
    dedupe_key: `deck_stale:${uid}:${reviewId}`,
  };
}

/** Monday of the Nairobi week for a Nairobi day (YYYY-MM-DD). */
export function weekOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}
