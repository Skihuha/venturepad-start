// ── Home: "This week", one dated list ────────────────────────────────────────
// Investor follow-ups, funding deadlines, the next pitch practice and what
// MyGee found, soonest first (lib/home-plan.ts decides the order).
import { useState } from "react";
import { Link } from "react-router-dom";
import { Award, Briefcase, Clock, Search, Target, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import type { WeekKind, WeekRow } from "@/lib/home-plan";

const ICON: Record<WeekKind, typeof Clock> = { followup: Briefcase, deadline: Award, practice: Target, check: Search, open: Clock };
const LATER = 3;

export function WeekList({ rows, loading, onDismiss }: { rows: WeekRow[]; loading: boolean; onDismiss: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const week = rows.filter((r) => r.group === "week"), later = rows.filter((r) => r.group === "later");
  const item = (r: WeekRow) => {
    const Icon = ICON[r.kind];
    const body = (
      <>
        <Icon className="h-5 w-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{r.title}</span>
          <span className="block text-xs text-muted-foreground line-clamp-2">{r.detail}</span>
        </span>
        {r.when && <span className={cn("shrink-0 text-xs tabular-nums", r.urgent ? "font-semibold text-destructive" : "text-muted-foreground")}>{r.when}</span>}
      </>
    );
    const cls = "flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-2 hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
    return (
      <li key={r.id} className="flex items-center gap-1" data-testid="week-row">
        {/^https?:/.test(r.href)
          ? <a href={r.href} target="_blank" rel="noreferrer" className={cls}>{body}</a>
          : <Link to={r.href} className={cls}>{body}</Link>}
        {r.kind === "check" && (
          <button type="button" onClick={() => onDismiss(r.id)} aria-label={`Dismiss: ${r.title}`}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/5"><X className="h-4 w-4" /></button>
        )}
      </li>
    );
  };
  return (
    <section aria-labelledby="week-title" data-testid="home-week">
      <h2 id="week-title" className="text-base font-semibold">This week</h2>
      {loading ? (
        <div className="mt-2 space-y-2" aria-busy="true" aria-label="Loading this week">{[0, 1, 2].map((n) => <div key={n} className="h-14 animate-pulse rounded-md bg-muted" />)}</div>
      ) : (
        <>
          {week.length > 0
            ? <ul className="-mx-2 mt-1 divide-y divide-border">{week.map(item)}</ul>
            : <p className="mt-1 text-sm text-muted-foreground">
                Nothing due this week. <Link to="/opportunities" className="font-medium text-accent hover:underline">Save a funding call</Link> or{" "}
                <Link to="/crm" className="font-medium text-accent hover:underline">set a follow-up date</Link> and it shows here.
              </p>}
          {later.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-medium text-muted-foreground">Later</h3>
              <ul className="-mx-2 mt-1 divide-y divide-border">{(all ? later : later.slice(0, LATER)).map(item)}</ul>
              {later.length > LATER && <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="min-h-10 text-sm font-medium text-accent">{all ? "Show fewer" : `Show ${later.length - LATER} more`}</button>}
            </>
          )}
        </>
      )}
    </section>
  );
}
