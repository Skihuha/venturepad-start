// ── Page skeleton: the shape of a page while it loads (no "Loading…" text) ────
export function PageSkeleton({ full = false }: { full?: boolean }) {
  return (
    <div className={full ? "min-h-screen" : ""} role="status" aria-live="polite" aria-label="Loading">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-4 animate-pulse">
        <div className="h-7 w-48 rounded-md bg-muted" />
        <div className="h-4 w-72 max-w-full rounded-md bg-muted/70" />
        <div className="h-28 rounded-lg bg-muted/60" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="h-40 rounded-lg bg-muted/50" />
          <div className="h-40 rounded-lg bg-muted/50" />
        </div>
      </div>
      <span className="sr-only">Loading</span>
    </div>
  );
}
