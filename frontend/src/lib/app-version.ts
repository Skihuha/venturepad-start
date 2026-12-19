// ── Pick up new releases in tabs that stay open ──────────────────────────────
// The app is one long-lived page: after a release, an open tab keeps running the old
// code until it reloads (it did: a founder kept copying old-format investor links).
// We compare the main script in the live index.html with ours every few minutes and
// when the tab comes back into view. If it changed, the next in-app navigation does a
// full page load instead, so nobody loses what they're typing.

const CHECK_EVERY_MS = 5 * 60_000;
let stale = false;

function currentEntry(): string | null {
  const s = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
  return s ? new URL(s.src, location.origin).pathname : null;
}

async function check(mine: string) {
  try {
    const res = await fetch(`/?v=${Date.now()}`, { cache: "no-store", headers: { accept: "text/html" } });
    if (!res.ok) return;
    const m = /\/assets\/index-[^"']+\.js/.exec(await res.text());
    if (m && m[0] !== mine) stale = true;
  } catch { /* offline: try later */ }
}

const RELOADED_KEY = "vp:chunk-reload";

/** Where a fresh load should go to land on `path` (fresh loads only work on "/"; lib/auth-redirect.ts). */
export function freshLoadUrl(path: string): string {
  return path.startsWith("/?") || path === "/" ? path : `/?to=${encodeURIComponent(path)}`;
}

/** True when a reload for a missing file is allowed now: at most one every 30 s, so a real outage can't loop. */
export function mayReloadForChunk(now: number, last: number | null): boolean {
  return last === null || !Number.isFinite(last) || now - last > 30_000;
}

/**
 * A release deletes the old build's files. A tab opened before it, moving to a page it
 * hasn't loaded yet, asks for a file that is gone ("Failed to fetch dynamically imported
 * module"). Vite reports that as `vite:preloadError`: load the page again from the new release.
 */
function reloadOnMissingChunk() {
  window.addEventListener("vite:preloadError", () => {
    let last: number | null = null;
    try { last = Number(sessionStorage.getItem(RELOADED_KEY)) || null; } catch { /* storage off */ }
    const now = Date.now();
    if (!mayReloadForChunk(now, last)) return;   // already tried: let the page show its error
    try { sessionStorage.setItem(RELOADED_KEY, String(now)); } catch { /* storage off */ }
    window.location.assign(freshLoadUrl(location.pathname + location.search + location.hash));
  });
}

/** Start watching (production builds only). */
export function watchForNewVersion() {
  const mine = currentEntry();
  if (!mine || import.meta.env.DEV) return;
  reloadOnMissingChunk();
  const run = () => { if (!stale) void check(mine); };
  setInterval(run, CHECK_EVERY_MS);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
}

/** Called on every route change: reload into the new release if there is one. */
export function reloadIfStale(to: string) {
  if (!stale) return;
  window.location.assign(freshLoadUrl(to));
}
