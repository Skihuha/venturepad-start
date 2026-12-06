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

/** Start watching (production builds only). */
export function watchForNewVersion() {
  const mine = currentEntry();
  if (!mine || import.meta.env.DEV) return;
  const run = () => { if (!stale) void check(mine); };
  setInterval(run, CHECK_EVERY_MS);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
}

/** Called on every route change: reload into the new release if there is one. */
export function reloadIfStale(to: string) {
  if (!stale) return;
  // Fresh loads only work on "/" on this host, so go through "/?to=" (lib/auth-redirect.ts).
  window.location.assign(to.startsWith("/?") || to === "/" ? to : `/?to=${encodeURIComponent(to)}`);
}
