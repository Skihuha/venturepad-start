// ── A title for every page ───────────────────────────────────────────────────
// Browser tabs, history, bookmarks and screen readers all name a page by its
// title. Pages about one record (a fund, a company) set their own name with
// setPageTitle once it has loaded.
import { seoFor } from "@/lib/seo";

const SITE = "VenturePrep";
export const HOME_TITLE = "VenturePrep — Everything between you and closing the round";

const TITLES: Record<string, string> = {
  "/dashboard": "Home", "/investor/dashboard": "Home", "/advisor/panel": "Advisor panel", "/advisor/dashboard": "Advisor requests",
  "/deck": "Deck Doctor", "/deck/review": "Deck Doctor", "/deck/rewrite": "Deck Rewrite", "/investor-agent": "Investor Match",
  "/simulation": "Pitch Simulator", "/agent0": "Founder DNA", "/term-sheet": "Deal Room", "/crm": "Investor tracker",
  "/project": "Founder Vault", "/opportunities": "Funding calls", "/advisors": "Advisors", "/advisor/apply": "Become an advisor",
  "/market-intelligence": "Market", "/market-intelligence/graph": "Investor graph", "/market-intelligence/investor": "Investor profile",
  "/market-intelligence/company": "Company profile", "/africa-funding": "African startup funding", "/methodology": "How we count",
  "/this-week": "This week", "/events": "Events", "/sessions": "Events", "/insights": "Articles", "/portal": "Accelerator portal",
  "/tools": "Tools", "/gee": "MyGee for Chrome", "/gee/try": "Try MyGee", "/gee/uninstalled": "MyGee was removed", "/gee/helper": "Your MyGee team seat",
  "/login": "Log in", "/auth": "Log in", "/auth/callback": "Signing you in", "/reset-password": "Choose a new password", "/welcome": "Meet MyGee",
  "/complete-profile": "Complete your profile", "/complete-advisor-application": "Advisor application", "/complete-investor-application": "Investor application",
  "/account/settings": "Settings", "/credits": "Packages", "/billing/invoice": "Invoice", "/referrals": "Invite friends",
  "/unsubscribe": "Email settings", "/terms": "Terms of Service", "/privacy": "Privacy Policy", "/dataroom-privacy": "Data room privacy",
  "/admin/dashboard": "Admin console", "/admin/funnel": "Admin funnel", "/admin/email": "Admin email", "/admin/latency": "Admin latency",
  "/admin/simulator": "Admin simulator", "/admin/investors/scraper": "Admin investors",
};
const PREFIXES: [string, string][] = [
  ["/investors/", "Investors"], ["/africa-funding/", "African startup funding"], ["/guides/", "Guides"],
  ["/market-intelligence/investor/", "Investor profile"], ["/market-intelligence/company/", "Company profile"],
  ["/solutions/", "Solutions"], ["/tools/", "Tools"], ["/r/", "Shared deck review"], ["/dataroom/", "Data room"],
];
const MARKET_TABS: Record<string, string> = { deals: "Deals", pulse: "Funding trends", leads: "Lead investors", coinvestors: "Co-investors", patterns: "Market reports" };

export function pageTitle(pathname: string, search = ""): string {
  const path = pathname.replace(/\/+$/, "") || "/";
  const q = new URLSearchParams(search);
  if (path === "/") return q.has("d") ? `Data room · ${SITE}` : HOME_TITLE;
  if ((path === "/login" || path === "/auth") && (q.get("signup") === "1" || q.get("mode") === "signup")) return `Create your account · ${SITE}`;
  // Public pages: the same title search engines are given (lib/seo.ts).
  const pub = seoFor(path)?.title;
  if (pub) return pub;
  const tab = path === "/market-intelligence" ? MARKET_TABS[q.get("tab") ?? ""] : undefined;
  const name = tab ?? TITLES[path] ?? PREFIXES.find(([p]) => path.startsWith(p))?.[1] ?? "Page not found";
  return `${name} · ${SITE}`;
}

/** For a page about one record: "Novastar Ventures · VenturePrep". */
export function setPageTitle(name: string) { document.title = `${name} · ${SITE}`; }
