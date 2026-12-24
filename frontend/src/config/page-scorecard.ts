// ── Page scorecard ───────────────────────────────────────────────────────────
// Every page people can open, and the five things each must get right
// (docs/PAGE_FRAMEWORK.md). A new route without a row here fails
// test/page-scorecard.test.ts. A check that starts with "gap" (then what's missing) is work still to do; keep it honest.
//   outcome  the page says what you'll have at the end, not what the feature is
//   proof    a real result, or a sample marked as one, before any price
//   price    what it costs, what's in it and when it ends (or plainly free)
//   risk     nothing renews; a failed run is given back; what's shared with whom
//   next     one clear next step
export type Check = "yes" | "n/a" | `gap: ${string}`;
export type Group = "public" | "joining" | "founder" | "paying" | "shared" | "roles" | "plain";
export interface PageRow {
  path: string; group: Group;
  outcome: Check; proof: Check; price: Check; risk: Check; next: Check;
  /** The day it was last looked at on a phone-sized screen; null = only read in code. */
  seen: string | null;
}

const D = "2026-12-24";
const row = (group: Group, path: string, c: [Check, Check, Check, Check, Check], seen: string | null = D): PageRow =>
  ({ path, group, outcome: c[0], proof: c[1], price: c[2], risk: c[3], next: c[4], seen });
/** Admin, legal, password and the like: only the name and clear words matter. */
const plain = (path: string, seen: string | null = null) => row("plain", path, ["yes", "n/a", "n/a", "n/a", "n/a"], seen);

export const PAGES: PageRow[] = [
  // Public
  row("public", "/", ["yes", "yes", "yes", "yes", "yes"]),
  row("public", "/tools", ["yes", "yes", "yes", "yes", "yes"]),
  row("public", "/tools/:slug", ["yes", "yes", "yes", "yes", "yes"]),
  row("public", "/solutions/:audience", ["yes", "yes", "yes", "yes", "yes"]),
  row("public", "/this-week", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("public", "/africa-funding", ["yes", "yes", "n/a", "n/a", "yes"], null),
  row("public", "/events", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("public", "/africa-funding/:period", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("public", "/seed-round-size", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("public", "/investors", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("public", "/investors/fund/:slug", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("public", "/investors/:country/:sector", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("public", "/funding-calls", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("public", "/tools/dilution-calculator", ["yes", "yes", "yes", "n/a", "yes"]),
  row("public", "/guides", ["yes", "n/a", "n/a", "n/a", "yes"]),
  row("public", "/guides/:slug", ["yes", "n/a", "n/a", "n/a", "yes"]),
  row("public", "/about", ["yes", "yes", "yes", "n/a", "yes"]),
  row("public", "/methodology", ["yes", "yes", "n/a", "n/a", "n/a"]),
  row("public", "/gee", ["yes", "yes", "yes", "yes", "yes"]),
  row("public", "/gee/try", ["yes", "yes", "n/a", "n/a", "yes"]),
  // Joining
  row("joining", "/welcome", ["yes", "n/a", "n/a", "n/a", "yes"], null),
  row("joining", "/login", ["yes", "n/a", "yes", "n/a", "yes"]),
  row("joining", "/auth", ["yes", "n/a", "yes", "n/a", "yes"]),
  row("joining", "/complete-profile", ["yes", "n/a", "n/a", "n/a", "yes"]),
  // Founder tools
  row("founder", "/dashboard", ["yes", "yes", "yes", "yes", "yes"]),
  row("founder", "/agent0", ["yes", "yes", "yes", "yes", "yes"]),
  row("founder", "/deck", ["yes", "yes", "yes", "yes", "yes"]),
  row("founder", "/deck/review", ["yes", "yes", "yes", "yes", "yes"]),
  row("founder", "/deck/rewrite", ["yes", "yes", "yes", "yes", "yes"]),
  row("founder", "/simulation", ["yes", "yes", "yes", "yes", "yes"]),
  row("founder", "/investor-agent", ["yes", "yes", "yes", "yes", "yes"], null),
  row("founder", "/term-sheet", ["yes", "yes", "yes", "yes", "yes"]),
  row("founder", "/opportunities", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("founder", "/market-intelligence", ["yes", "yes", "n/a", "n/a", "yes"], null),
  row("founder", "/market-intelligence/company", ["yes", "yes", "n/a", "n/a", "yes"], null),
  row("founder", "/market-intelligence/company/:id", ["yes", "yes", "n/a", "n/a", "yes"], null),
  row("founder", "/market-intelligence/investor", ["yes", "yes", "yes", "yes", "yes"], null),
  row("founder", "/market-intelligence/investor/:slug", ["yes", "yes", "yes", "yes", "yes"], null),
  row("founder", "/market-intelligence/graph", ["yes", "yes", "n/a", "n/a", "yes"], null),
  row("founder", "/project", ["yes", "yes", "n/a", "yes", "yes"]),
  row("founder", "/crm", ["yes", "n/a", "n/a", "n/a", "yes"]),
  row("founder", "/advisors", ["yes", "yes", "yes", "yes", "yes"]),
  row("founder", "/sessions", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("founder", "/insights", ["yes", "yes", "n/a", "n/a", "yes"]),
  row("founder", "/gee/helper", ["yes", "yes", "yes", "yes", "yes"], null),
  // Paying
  row("paying", "/credits", ["yes", "yes", "yes", "yes", "yes"]),
  row("paying", "/billing/invoice", ["yes", "n/a", "yes", "n/a", "n/a"], null),
  // Shared links
  row("shared", "/r/:token", ["yes", "yes", "n/a", "yes", "yes"], null),
  row("shared", "/dataroom/:token", ["yes", "yes", "n/a", "yes", "yes"], null),
  // Other roles
  row("roles", "/investor/dashboard", ["yes", "yes", "yes", "yes", "yes"], null),
  row("roles", "/advisor/dashboard", ["yes", "n/a", "n/a", "n/a", "yes"], null),
  row("roles", "/advisor/panel", ["yes", "n/a", "n/a", "n/a", "yes"], null),
  row("roles", "/advisor/apply", ["yes", "n/a", "n/a", "n/a", "yes"]),
  row("roles", "/complete-advisor-application", ["yes", "n/a", "n/a", "n/a", "yes"], null),
  row("roles", "/complete-investor-application", ["yes", "n/a", "n/a", "n/a", "yes"], null),
  row("roles", "/portal", ["yes", "n/a", "n/a", "n/a", "yes"]),
  // Plain
  plain("/reset-password", D), plain("/unsubscribe", D), plain("/privacy", D), plain("/terms", D), plain("/dataroom-privacy", D),
  plain("/gee/uninstalled", D), plain("/auth/callback"), plain("/account/settings"),
  plain("/admin/dashboard"), plain("/admin/funnel"), plain("/admin/email"), plain("/admin/latency"), plain("/admin/simulator"), plain("/admin/investors/scraper"),
];

/** Pages with work left, for the report and docs. */
export const gaps = (rows = PAGES) => rows.flatMap((r) =>
  (["outcome", "proof", "price", "risk", "next"] as const).filter((k) => r[k].startsWith("gap")).map((k) => ({ path: r.path, check: k, note: r[k].slice(5) })));
