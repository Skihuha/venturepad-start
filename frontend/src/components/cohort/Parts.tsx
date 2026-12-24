// ── Programme parts shared by My programme and the portal ────────────────────
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, CheckCircle2, Circle, Clock, ExternalLink, Loader2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { nairobiDay } from "@/lib/tz";
import { openUrl } from "@/lib/safe-url";
import { type CohortFounder, type CohortHead, type CohortSession, fmtDay, fmtWhen, type Milestone, milestoneLink, POINT_NAME, SESSION_KIND, zoneName } from "@/lib/cohort";

export const Section = ({ id, title, aside, children, className }: { id?: string; title: string; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section id={id} aria-label={title} className={cn("scroll-mt-24", className)} data-testid={id ? `cohort-${id}` : undefined}>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">{title}</h2>{aside}</div>
    {children}
  </section>
);
export const Empty = ({ children }: { children: ReactNode }) => <Card className="p-4 text-sm text-muted-foreground">{children}</Card>;
export const Loading = ({ what }: { what: string }) => (
  <div role="status" aria-label={`Loading ${what}`} className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />)}</div>
);
export const NotShared = ({ who }: { who: string }) => <p className="text-sm text-muted-foreground">{who} hasn't chosen to share this. Only they can switch it on, in My programme.</p>;

/** Day 41 of 84 as a bar. The words carry it; the bar is decoration. */
export function DayBar({ c }: { c: CohortHead }) {
  const day = Math.max(0, Math.min(c.day, c.days));
  const words = c.status === "ended" ? `Ended ${fmtDay(c.end_date)}` : c.status === "draft" ? `Starts ${fmtDay(c.start_date)}` : c.day < 1 ? `Starts ${fmtDay(c.start_date)}` : `Day ${day} of ${c.days}`;
  return (
    <div>
      <p className="text-sm font-semibold">{words}<span className="font-normal text-muted-foreground"> · {fmtDay(c.start_date)} to {fmtDay(c.end_date)}</span></p>
      <div className="mt-1.5 h-1.5 rounded-full bg-border" aria-hidden><div className="h-full rounded-full bg-accent" style={{ width: `${(day / c.days) * 100}%` }} /></div>
    </div>
  );
}

/** Scores in order, oldest first: "48 → 61 → 66". One score says so instead of pretending to be a trend. */
export function Trail({ scores, empty = "None yet", className }: { scores: (number | null)[]; empty?: string; className?: string }) {
  const s = scores.filter((x): x is number => x != null);
  if (!s.length) return <span className={cn("text-muted-foreground", className)}>{empty}</span>;
  const shown = s.length > 4 ? [s[0], null, ...s.slice(-2)] : s;
  return (
    <span className={cn("tabular-nums", className)} aria-label={s.length === 1 ? `Score ${s[0]}` : `Scores: ${s.join(", then ")}`}>
      {shown.map((x, i) => <span key={i} aria-hidden>{i > 0 && <span className="text-muted-foreground"> → </span>}<span className={i === shown.length - 1 ? "font-bold" : ""}>{x ?? "…"}</span></span>)}
    </span>
  );
}

export function MilestoneList({ milestones, own, onTick, busy }: { milestones: Milestone[]; own: boolean; onTick?: (m: Milestone, done: boolean) => void; busy?: string | null }) {
  const [all, setAll] = useState(false);
  const firstOpen = milestones.findIndex((m) => !m.done_at);
  const start = all || firstOpen < 0 ? 0 : Math.max(0, firstOpen - 1);
  const shown = all ? milestones : milestones.slice(start, start + 5);
  if (!milestones.length) return <Empty>No milestones yet.</Empty>;
  return (
    <Card className="p-2 sm:p-3">
      <ol>
        {shown.map((m) => {
          const link = own ? milestoneLink(m) : null;
          const manual = own && m.kind === "manual" && onTick;
          return (
            <li key={m.id} className="flex items-start gap-1 border-b border-border/50 py-1 last:border-0" data-testid="cohort-milestone">
              {manual ? (
                <button type="button" disabled={busy === m.id} aria-pressed={!!m.done_at} aria-label={`${m.done_at ? "Mark as not done" : "Mark as done"}: ${m.title}`} onClick={() => onTick(m, !m.done_at)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md hover:bg-muted">
                  {busy === m.id ? <Loader2 className="h-5 w-5 animate-spin" /> : m.done_at ? <CheckCircle2 className="h-5 w-5 text-green-500" /> : <Circle className="h-5 w-5 text-muted-foreground" />}
                </button>
              ) : <span className="flex h-11 w-11 shrink-0 items-center justify-center">{m.done_at ? <CheckCircle2 className="h-5 w-5 text-green-500" aria-label="Done" /> : <Circle className="h-5 w-5 text-muted-foreground" aria-label="Not done" />}</span>}
              <div className="min-w-0 flex-1 py-2">
                <p className={cn("text-sm font-semibold", m.done_at && "text-muted-foreground")}>{m.title}</p>
                {!m.done_at && m.detail && <p className="text-sm text-muted-foreground">{m.detail}</p>}
                <p className={cn("text-xs", m.late && !m.done_at ? "font-semibold text-orange-500" : "text-muted-foreground")}>{m.done_at ? `Done ${fmtDay(m.done_at)}` : `${m.late ? "Was due" : "Due"} ${fmtDay(m.due_on)}`}</p>
              </div>
              {link && !m.done_at && (m.opens_on && m.opens_on > nairobiDay() ? <span className="shrink-0 py-2 pr-1 text-xs text-muted-foreground">Opens {fmtDay(m.opens_on)}</span> : <Button asChild size="sm" variant="outline" className="mt-1.5 h-10 shrink-0"><Link to={link}>Open</Link></Button>)}
            </li>
          );
        })}
      </ol>
      {milestones.length > 5 && <Button variant="ghost" className="h-11 w-full" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `See all ${milestones.length}`}</Button>}
    </Card>
  );
}

export function SessionCard({ s, tz, children }: { s: CohortSession; tz: string; children?: ReactNode }) {
  const over = Date.parse(s.at) + s.minutes * 60_000 < Date.now();
  return (
    <Card className="space-y-2 p-4" data-testid="cohort-session">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><p className="font-semibold">{s.title}</p>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><CalendarDays className="h-4 w-4 shrink-0" />{fmtWhen(s.at, tz)}, {zoneName(tz)}</p>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Clock className="h-4 w-4 shrink-0" />{s.minutes} minutes · {SESSION_KIND[s.kind] ?? "Session"}</p></div>
        {s.status === "cancelled" && <Badge variant="outline">Cancelled</Badge>}
      </div>
      {s.description && <p className="text-sm">{s.description}</p>}
      {s.status !== "cancelled" && (
        <div className="flex flex-wrap gap-2">
          {s.link && !over && <Button className="h-11 gap-1.5" onClick={() => openUrl(s.link!)}>Join <ExternalLink className="h-4 w-4" /></Button>}
          {s.recording && <Button variant="outline" className="h-11 gap-1.5" onClick={() => openUrl(s.recording!)}>Watch the recording <ExternalLink className="h-4 w-4" /></Button>}
          {children}
        </div>
      )}
    </Card>
  );
}

/** One founder's progress: deck versions, programme pitches, tracker counts. Null parts aren't shared. */
export function FounderProgress({ f, own }: { f: CohortFounder; own: boolean }) {
  const who = f.name.split(" ")[0], p = f.progress, t = f.tracker;
  const missing = p?.decks[p.decks.length - 1]?.missing ?? [], weak = p?.pitches[p.pitches.length - 1]?.weak ?? [];
  const you = own ? "You haven't shared this with your programme." : "";
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Card className="p-4">
        <p className="text-sm font-semibold">Deck</p>
        {!p ? (own ? <p className="text-sm text-muted-foreground">{you}</p> : <NotShared who={who} />) : <>
          <p className="text-xl"><Trail scores={p.decks.map((d) => d.score)} empty="No review yet" /></p>
          <p className="text-sm text-muted-foreground">{p.decks.length} {p.decks.length === 1 ? "version" : "versions"} reviewed, scores out of 100</p>
          {missing.length > 0 && <p className="mt-1 text-sm">Still missing: {missing.slice(0, 4).join(", ")}</p>}
        </>}
      </Card>
      <Card className="p-4">
        <p className="text-sm font-semibold">Programme pitches</p>
        {!p ? (own ? <p className="text-sm text-muted-foreground">{you}</p> : <NotShared who={who} />) : <>
          {p.pitches.length ? <ul className="mt-1 space-y-0.5 text-sm">{p.pitches.map((x) => <li key={x.id}>{POINT_NAME[x.key]}: <b className="tabular-nums">{x.score ?? "no score"}</b> <span className="text-muted-foreground">on {fmtDay(x.at)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">Not pitched yet</p>}
          {weak.length > 0 && <p className="mt-1 text-sm">Weakest: {weak.join(", ").toLowerCase()}</p>}
          <p className="mt-1 text-xs text-muted-foreground">Same investor, stage and difficulty each time, so the scores compare.{p.practices > 0 && ` ${p.practices} practice ${p.practices === 1 ? "pitch" : "pitches"} since joining.`}</p>
        </>}
      </Card>
      <Card className="p-4">
        <p className="text-sm font-semibold">Investors</p>
        {!t ? (own ? <p className="text-sm text-muted-foreground">{you}</p> : <NotShared who={who} />) : (
          <dl className="mt-1 grid grid-cols-3 gap-2 text-center">
            {([["Listed", "listed"], ["Contacted", "contacted"], ["Met", "met"]] as const).map(([label, k]) => (
              <div key={k}><dd className="text-xl font-bold tabular-nums">{t.now[k]}</dd><dt className="text-xs text-muted-foreground">{label}{t.start[k] > 0 && ` (from ${t.start[k]})`}</dt></div>
            ))}
          </dl>
        )}
      </Card>
    </div>
  );
}
