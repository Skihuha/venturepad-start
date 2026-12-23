// ── MyGee's own errors in a web page ──────────────────────────────────────────
// Content scripts meet events from every site (1.2.3 crashed on a keydown without a
// key). An uncaught error thrown from MyGee's own script is stopped here, so it doesn't
// land on Chrome's Errors page, and sent to the worker, which reports its name and first
// line only (never page text). The page's own errors are left alone.
export function isGeeError(filename: string | undefined, stack: string | undefined, base: string): boolean {
  if (!base) return false;
  return (filename ?? "").startsWith(base) || (stack ?? "").split("\n").slice(0, 3).some((l) => l.includes(base));
}

export function catchGeeCrashes() {
  if (typeof chrome === "undefined" || !chrome.runtime?.getURL) return;
  const base = chrome.runtime.getURL("");
  let sent = 0;
  const report = (code: string, err: unknown) => {
    if (sent >= 5) return; // a few per page at most
    sent++;
    const message = String((err as Error)?.message ?? err ?? "").split("\n")[0].slice(0, 200);
    try { chrome.runtime.sendMessage({ type: "gee:inline:crash", code, message }).catch(() => undefined); } catch { /* worker asleep or MyGee updated */ }
  };
  window.addEventListener("error", (e) => {
    if (!isGeeError(e.filename, (e.error as Error | undefined)?.stack, base)) return;
    e.preventDefault();
    report("content_uncaught", e.error ?? e.message);
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason as Error | undefined;
    if (!isGeeError(undefined, r?.stack, base)) return;
    e.preventDefault();
    report("content_unhandled", r);
  });
}
