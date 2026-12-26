// ── Home ─────────────────────────────────────────────────────────────────────
// One thing to do next, one dated list, then four closed rows for the detail:
// readiness, what to fix, the goal, reports and news. The open row is in the
// address (?open=), so a refresh or a link keeps it. What comes first and the
// order of the list are decided in lib/home-plan.ts.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Briefcase, Newspaper, UserCheck } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/layout/LoadError";
import { InstallPrompt } from "@/components/layout/InstallPrompt";
import { WeeklyOptIn } from "@/components/email/WeeklyOptIn";
import { IntroRequests } from "@/components/investor/FounderInvestorCards";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { G_DASHBOARD } from "@/content/g-copy";
import { useFixes } from "@/hooks/use-fixes";
import { useUrlState } from "@/hooks/use-url-state";
import { loadFounderPath } from "@/lib/founder-path";
import { useGeeChecks } from "@/lib/gee-checks";
import { GOALS } from "@/lib/goals";
import { homeNext, homeWeek } from "@/lib/home-plan";
import { readMenuLayout } from "@/lib/menu-layout";
import { firstOccurrence } from "@/lib/practice";
import { nairobiDay } from "@/lib/tz";
import { FixList } from "./FixList";
import { GoalPlan } from "./GoalPlan";
import { HomeProgress } from "./HomeProgress";
import { HomeRow } from "./HomeRow";
import { WeekList } from "./WeekList";

// MyGee greets a founder on their first Home visit only (remembered on this device).
const G_GREETED = "vp-g-greeted";
function useFirstGreeting() {
  const [first] = useState(() => { try { return localStorage.getItem(G_GREETED) !== "1"; } catch { return false; } });
  const [open, setOpen] = useState(first);
  useEffect(() => { if (first) { try { localStorage.setItem(G_GREETED, "1"); } catch { /* private mode */ } } }, [first]);
  return { open, close: () => setOpen(false) };
}

const OPEN = ["none", "progress", "fixes", "goal", "more"] as const;
export type HomeSection = (typeof OPEN)[number];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function HomeTop({ readiness, more }: { readiness: any; more: ReactNode }) {
  const { hash } = useLocation();
  const [open, setOpen] = useUrlState<HomeSection>("open", "none", OPEN);
  const pathQ = useQuery({ queryKey: ["founder-path"], queryFn: loadFounderPath, staleTime: 30_000 });
  const path = pathQ.data;
  const fixes = useFixes();
  const { checks, loading: checksLoading, dismiss } = useGeeChecks();
  const greeting = useFirstGreeting();

  // "See what to fix first" on a debrief (and links in older emails) lands on the list, opened.
  // Opening the row rewrites the address and drops the #, so the jump is remembered here.
  const jump = useRef(false);
  useEffect(() => { if (hash === "#fix-first") { jump.current = true; setOpen("fixes"); } }, [hash]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!jump.current || open !== "fixes" || fixes.loading || pathQ.isLoading) return;
    jump.current = false;
    document.getElementById("row-fixes")?.scrollIntoView();
  }, [open, fixes.loading, pathQ.isLoading]);

  const score = Math.round(readiness?.overall ?? 0);
  const next = homeNext(path?.next, fixes.items);
  const waiting = pathQ.isLoading || fixes.loading;
  const goal = path?.goal ?? null;
  const rows = useMemo(() => {
    const slot = goal?.practice_days?.length && goal.practice_time ? firstOccurrence(goal.practice_days, goal.practice_time) : null;
    return homeWeek({
      today: nairobiDay(), followUps: path?.followUps ?? [], deadlines: path?.deadlines ?? [], checks,
      open: (path?.continueItems ?? []).filter((c) => c.open),
      practice: slot && goal?.practice_time ? { date: slot.date.replace(/(\d{4})(\d\d)(\d\d)/, "$1-$2-$3"), time: goal.practice_time } : null,
    });
  }, [path, goal, checks]);
  const goalText = goal ? goal.goal_text || GOALS.find((g) => g.key === goal.goal)?.label : path ? "Not set yet" : null;
  const toggle = (s: HomeSection) => () => setOpen(open === s ? "none" : s);

  if (pathQ.isError) return <LoadError what="Home" onRetry={() => pathQ.refetch()} />;
  return (
    <div className="space-y-8" data-testid="home-top">
      {greeting.open && <GSpeechBubble message={G_DASHBOARD.firstGreeting} dismissible onDismiss={greeting.close} testId="g-greeting" />}

      <Card className="p-5 sm:p-6" data-testid="next-step">
        {waiting ? (
          <div aria-busy="true" aria-label="Loading your next step" className="space-y-2"><div className="h-4 w-24 animate-pulse rounded bg-muted" /><div className="h-7 w-2/3 animate-pulse rounded bg-muted" /><div className="h-11 w-44 animate-pulse rounded bg-muted" /></div>
        ) : (
          <>
            <h2 className="text-sm font-medium text-muted-foreground">{next?.kind === "fix" ? "Fix this next" : "Do this next"}</h2>
            <p className="mt-1 text-xl font-semibold leading-snug">{next?.title ?? "You've done every step. Keep it fresh."}</p>
            <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">{next?.why ?? "Check your follow-ups and new funding calls each week."}</p>
            {next?.detail && <p className="mt-2 max-w-[65ch] text-sm">{next.detail}</p>}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button asChild className="h-11 gap-1.5"><Link to={next?.href ?? "/opportunities"}>{next?.cta ?? "See funding calls"} <ArrowRight className="h-4 w-4" /></Link></Button>
              {next?.dnaId && <Button variant="outline" className="h-11" disabled={fixes.busy === next.dnaId} onClick={() => fixes.setDone(next.dnaId!, next.title, true)}>Done</Button>}
              {next?.then && <Button asChild variant="ghost" className="h-11"><Link to={next.then.href}>Then: {next.then.label}</Link></Button>}
            </div>
          </>
        )}
      </Card>

      <IntroRequests show="pending" />

      <WeekList rows={rows} loading={pathQ.isLoading || checksLoading} onDismiss={dismiss} />

      <div className="-mx-2 divide-y divide-border border-y border-border">
        <HomeRow id="progress" title="Readiness" open={open === "progress"} onToggle={toggle("progress")}
          note={path && <><span className="font-semibold tabular-nums text-foreground">{score > 0 ? score : "Not scored"}</span>{score > 0 && " of 100"} · {path.doneCount} of {path.steps.length} steps done</>}>
          {path && <HomeProgress dims={readiness?.dimensions ?? {}} path={path} />}
        </HomeRow>
        {(fixes.checked || fixes.error) && (
          <HomeRow id="fixes" title="What to fix" note={fixes.error ? "Didn't load" : fixes.items.length ? `${fixes.items.length} left` : "Nothing big"} open={open === "fixes"} onToggle={toggle("fixes")}>
            <FixList fixes={fixes} />
          </HomeRow>
        )}
        <HomeRow id="goal" title="Your goal" note={goalText} open={open === "goal"} onToggle={toggle("goal")}><GoalPlan /></HomeRow>
        <HomeRow id="more" title="Reports and news" note="Founder DNA reports, advisors, articles" open={open === "more"} onToggle={toggle("more")}>
          <div data-testid="more-on-home">
            <IntroRequests show="answered" />
            {more}
          </div>
        </HomeRow>
      </div>

      {/* The bar at the bottom has no room for these; the left menu and the phone's More list them. */}
      {readMenuLayout() === "pill" && (
        <section className="hidden md:block" data-testid="home-workspace">
          <h2 className="text-base font-semibold">Your workspace</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {([["/crm", Briefcase, "Investor tracker"], ["/advisors", UserCheck, "Advisors"], ["/insights", Newspaper, "Articles"]] as const).map(([to, Icon, title]) => (
              <Button key={to} asChild variant="outline" className="h-11 gap-2"><Link to={to}><Icon className="h-4 w-4" /> {title}</Link></Button>
            ))}
          </div>
        </section>
      )}

      <WeeklyOptIn variant="card" />
      <InstallPrompt />
    </div>
  );
}
