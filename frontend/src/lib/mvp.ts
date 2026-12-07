// ── MVP scope ─────────────────────────────────────────────────────────────────
// The MVP shows four agents: Founder DNA, Deck Doctor, Investor Simulation and the
// Deal Room (which now holds the financial calculators). Everything below
// is PARKED: the code, data and routes stay, but nothing in the app links to it and
// its URLs forward to the closest MVP screen. To bring a feature back, delete its
// line here; nav, dashboard, guide and redirects all read this list.
export const PARKED: Record<string, { feature?: string; redirect: string; why: string }> = {
  "/pitch":         { feature: "agent3-pitch", redirect: "/simulation", why: "Pitch Master (voice & video coach) is outdated" },
  "/voice":         { redirect: "/simulation", why: "part of Pitch Master" },
  "/video":         { redirect: "/simulation", why: "part of Pitch Master" },
  "/diy":           { feature: "agent4-diy", redirect: "/dashboard", why: "DIY King is outdated" },
  "/skills":        { redirect: "/dashboard", why: "part of DIY King" },
  "/prompts":       { redirect: "/dashboard", why: "part of DIY King" },
  "/deck/build":    { redirect: "/deck/review", why: "Deck Maker needs templates we don't have yet" },
  "/deck/architect":{ redirect: "/deck/review", why: "Deck Maker" },
  "/runway":        { redirect: "/term-sheet?mode=tools&tab=runway", why: "calculators live inside the Deal Room" },
  "/dilution":      { redirect: "/term-sheet?mode=tools&tab=dilution", why: "calculators live inside the Deal Room" },
  "/referrals":    { redirect: "/dashboard", why: "referral credits were never used; needs a server-side rewrite before it returns" },
  "/admin/prompts/workflow": { redirect: "/admin/dashboard", why: "generates the DIY King prompt library, which is parked" },
  "/toolbox":       { feature: "toolbox", redirect: "/term-sheet?mode=tools", why: "calculators live inside the Deal Room" },
};

export const PARKED_FEATURE_KEYS = new Set(Object.values(PARKED).map((p) => p.feature).filter(Boolean) as string[]);

/** True when a link points at a parked screen (query string ignored). */
export function isParked(href: string | null | undefined): boolean {
  if (!href) return false;
  const path = href.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return path in PARKED;
}

/** Where a parked link should go instead (keeps ?tab= for the calculators). */
export function mvpHref(href: string): string {
  const [path, query] = href.split("?");
  const p = PARKED[path.replace(/\/+$/, "")];
  if (!p) return href;
  if (path.startsWith("/toolbox") && query) return `${p.redirect}&${query}`;
  return p.redirect;
}

export const DECK_BUILDER_PARKED = "/deck/build" in PARKED;
