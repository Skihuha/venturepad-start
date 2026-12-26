// ── Which menu item is the current page ──────────────────────────────────────
// A menu href may carry query params (/market-intelligence?tab=pulse): it matches when
// the path matches and every param in it has the same value now. The Market page opens on
// Deals, so a missing tab counts as tab=deals there. Pass the menu's other hrefs and a plain
// link gives way to one that names the open tab (Panel stays off while Profile is on).
export function navActive(pathname: string, search: string, href: string, menu: string[] = []): boolean {
  const [path, query] = href.split("?");
  if (!query && menu.some((h) => h.startsWith(`${path}?`) && navActive(pathname, search, h))) return false;
  if (!query) return path === "/dashboard" ? pathname === path : pathname === path || (path.length > 1 && pathname.startsWith(`${path}/`));
  if (pathname !== path) return false;
  const now = new URLSearchParams(search);
  return [...new URLSearchParams(query).entries()].every(([k, v]) =>
    (now.get(k) ?? (k === "tab" && path === "/market-intelligence" ? "deals" : null)) === v);
}
