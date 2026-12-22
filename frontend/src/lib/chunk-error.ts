// ── Page code that didn't download ───────────────────────────────────────────
// Every page is its own file. After a release the old files are gone, so a tab
// opened before it can fail to fetch the next page; a dropped connection does the
// same. One automatic reload picks up the new release; the time is remembered so a
// page that keeps failing shows its message instead of reloading forever.
const KEY = "vp-chunk-reload-at";
const AGAIN_AFTER_MS = 60_000;

export function isChunkError(e: unknown): boolean {
  const m = String((e as { message?: string })?.message ?? e ?? "");
  // Chrome/Edge · Firefox · Safari · Vite's CSS preload
  return /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i.test(m);
}

/** Reloads the page unless it did so in the last minute. Returns true when reloading. */
export function reloadOnce(now = Date.now(), reload: () => void = () => window.location.reload()): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  try {
    const last = Number(sessionStorage.getItem(KEY)) || 0;
    if (now - last < AGAIN_AFTER_MS) return false;
    sessionStorage.setItem(KEY, String(now));
  } catch { return false; } // can't remember it: never risk a reload loop
  reload();
  return true;
}
