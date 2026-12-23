// ── Crashes in MyGee's own pages and worker ──────────────────────────────────
// Uncaught errors are reported with where they happened and the error's name and
// first line only: never page text, answers or Vault content.
import { reportError } from "./api";

export function reportCrashes(where: "popup" | "panel" | "worker" | "welcome") {
  const scope = globalThis as unknown as { addEventListener: (t: string, f: (e: unknown) => void) => void };
  const line = (v: unknown) => String((v as Error)?.message ?? v ?? "").split("\n")[0].slice(0, 200);
  scope.addEventListener("error", (e) => reportError(where, "uncaught", line((e as ErrorEvent).error ?? (e as ErrorEvent).message)));
  scope.addEventListener("unhandledrejection", (e) => {
    const r = (e as PromiseRejectionEvent).reason;
    if ((r as { status?: number })?.status !== undefined) return; // API errors are reported where they happen
    reportError(where, "unhandled_rejection", line(r));
  });
}
