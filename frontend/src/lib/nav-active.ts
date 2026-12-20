// ── Which menu item is the current page ──────────────────────────────────────
// A menu href may carry query params (/market-intelligence?tab=pulse): it matches when
// the path matches and every param in it has the same value now. The Market page opens on
// Deals, so a missing tab counts as tab=deals there.
export function navActive(pathname: string, search: string, href: string): boolean {
  const [path, query] = href.split("?");
  if (!query) return path === "/dashboard" ? pathname === path : pathname === path || (path.length > 1 && pathname.startsWith(`${path}/`));
  if (pathname !== path) return false;
  const now = new URLSearchParams(search);
  return [...new URLSearchParams(query).entries()].every(([k, v]) =>
    (now.get(k) ?? (k === "tab" && path === "/market-intelligence" ? "deals" : null)) === v);
}
