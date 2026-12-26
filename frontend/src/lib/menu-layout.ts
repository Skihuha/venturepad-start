// ── Where the menu sits on a computer ────────────────────────────────────────
// Left by default; "Bar at the bottom" stays a choice in Account settings. The
// old key ("vp-layout") was written for everyone, chosen or not, so it says
// nothing about what the person wanted and is no longer read.
export type MenuLayout = "sidebar" | "pill";
const KEY = "vp-menu", OPEN = "vp-menu-open";

export function readMenuLayout(): MenuLayout {
  try { return localStorage.getItem(KEY) === "pill" ? "pill" : "sidebar"; } catch { return "sidebar"; }
}
export function saveMenuLayout(v: MenuLayout) {
  try { localStorage.setItem(KEY, v); } catch { /* storage blocked: the default stays */ }
}

/** Open with names, or closed to icons. Until someone picks, screens too narrow for
 *  the names and three columns of cards start closed. */
export function readMenuOpen(width: number): boolean {
  try { const v = localStorage.getItem(OPEN); if (v) return v === "1"; } catch { /* storage blocked */ }
  return width >= 1280;
}
export function saveMenuOpen(open: boolean) {
  try { localStorage.setItem(OPEN, open ? "1" : "0"); } catch { /* storage blocked */ }
}
