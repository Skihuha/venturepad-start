// ── The programme team's portal (/portal) ────────────────────────────────────
//   /portal                       picks the cohort (or opens the only one)
//   /portal/:cohort/:section      today · startups · programme · sessions · people · report
//   /portal/:cohort/startups/:id  one startup
// Admins run the programme; mentors see the startups assigned to them. What each may see is
// decided by the server: a part a founder hasn't shared arrives empty and says so.
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DayBar, Empty, Loading } from "@/components/cohort/Parts";
import { LoadError } from "@/components/layout/LoadError";
import { useAuthStore } from "@/stores/auth-store";
import { cn } from "@/lib/utils";
import { cohortCall, CohortError, currentCohort, errorText, fmtDay, isStaff, type Overview, ROLE_NAME, useMyCohorts } from "@/lib/cohort";
import { portalNav } from "@/lib/portal-nav";
import { Today } from "./Today";
import { Startups } from "./Startups";
import { StartupPage } from "./StartupPage";
import { Plan } from "./Plan";
import { Sessions } from "./Sessions";
import { PeoplePage } from "./People";
import { ReportPage } from "./Report";

const Frame = ({ children }: { children: React.ReactNode }) => <div className="mx-auto max-w-6xl space-y-6 px-3 py-4 pb-24 sm:px-6 sm:py-8" data-testid="portal-page">{children}</div>;

export default function PortalPage() {
  const { cohort, section: at, startup } = useParams();
  const section = startup ? "startups" : at ?? "today";
  // Accounts made only for a programme have these pages as their menu already.
  const ownMenu = useAuthStore((s) => s.user?.role) === "programme";
  const navigate = useNavigate();
  const mine = useMyCohorts();
  const staff = (mine.data ?? []).filter(isStaff);
  const { data: v, error, refetch } = useQuery({
    queryKey: ["cohort", "overview", cohort], queryFn: () => cohortCall<Overview>("overview", { cohort_id: cohort }), enabled: !!cohort, staleTime: 60_000,
    retry: (n, e) => n < 1 && (e as CohortError).status >= 500,
  });

  if (!cohort) {
    if (mine.isError) return <Frame><LoadError what="your programmes" onRetry={() => void mine.refetch()} /></Frame>;
    if (!mine.data) return <Frame><Loading what="your programmes" /></Frame>;
    if (!staff.length && currentCohort(mine.data)) return <Navigate to="/programme" replace />;
    if (staff.length === 1) return <Navigate to={`/portal/${staff[0].id}/today`} replace />;
    return (
      <Frame>
        <h1 className="text-2xl font-extrabold">Your programmes</h1>
        {!staff.length ? <Empty>You're not on a programme's team yet. Hubs and accelerators are set up by VenturePrep: write to us from the chat, and open the link in the invite email you get.</Empty> : (
          <div className="grid gap-3 md:grid-cols-2">{staff.map((c) => (
            <Link key={c.id} to={`/portal/${c.id}/today`}><Card className="flex min-h-16 items-center gap-3 p-4 hover:border-accent/50"><span className="min-w-0 flex-1"><b className="block">{c.name}</b><span className="text-sm text-muted-foreground">{c.hub} · {ROLE_NAME[c.role]} · {fmtDay(c.start_date)} to {fmtDay(c.end_date)}</span></span><ArrowRight className="h-4 w-4" /></Card></Link>
          ))}</div>
        )}
      </Frame>
    );
  }
  if (error) {
    const e = error as CohortError;
    if (e.code === "two_step") return (
      <Frame><Card className="mx-auto max-w-lg space-y-3 p-5" role="alert"><h1 className="text-xl font-extrabold">One more step to keep founders' work safe</h1><p className="text-sm">{errorText(e)}</p><Button className="h-11" onClick={() => navigate("/account/settings")}>Set up two-step sign-in</Button></Card></Frame>
    );
    if (e.status === 404 || e.status === 403 || e.status === 400) return <Frame><Empty>We couldn't find that programme, or you're not on its team. <Link to="/portal" className="font-semibold text-accent">Your programmes</Link></Empty></Frame>;
    return <Frame><LoadError what="your programme" onRetry={() => void refetch()} /></Frame>;
  }
  if (!v) return <Frame><Loading what="your programme" /></Frame>;

  const tabs = portalNav(cohort, v.role);
  const page = startup ? <StartupPage id={startup} />
    : section === "startups" ? <Startups v={v} /> : section === "programme" ? <Plan v={v} /> : section === "sessions" ? <Sessions v={v} />
    : section === "people" && v.role === "admin" ? <PeoplePage v={v} /> : section === "report" && v.role === "admin" ? <ReportPage v={v} /> : section === "today" ? <Today v={v} /> : null;
  if (!page) return <Navigate to={`/portal/${cohort}/today`} replace />;
  return (
    <Frame>
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><p className="text-sm font-semibold text-muted-foreground">{v.cohort.hub}</p><p className="text-xl font-extrabold tracking-tight sm:text-2xl">{v.cohort.name}</p></div>
          <div className="flex items-center gap-2">{v.cohort.is_test && <Badge variant="outline">Test cohort</Badge>}{staff.length > 1 && <Button asChild variant="outline" className="h-10"><Link to="/portal">Switch programme</Link></Button>}</div>
        </div>
        <DayBar c={v.cohort} />
        {v.cohort.status === "draft" && <Card className="p-3 text-sm">Not started yet: invite people and set the plan now. It goes live when VenturePrep switches it on{v.role === "admin" ? ", or you do in Programme" : ""}.</Card>}
        {v.cohort.status === "ended" && <Card className="p-3 text-sm">This programme has ended. You can read everything until {fmtDay(v.cohort.access_until)}; founders' new work isn't shown.</Card>}
        {!ownMenu && <nav aria-label="Programme" className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0"><ul className="flex w-max gap-1 border-b border-border">{tabs.map((t) => {
          const on = t.section === section;
          return <li key={t.section}><Link to={t.href} aria-current={on ? "page" : undefined} className={cn("flex h-11 items-center border-b-2 px-3 text-sm font-semibold", on ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{t.label}</Link></li>;
        })}</ul></nav>}
      </header>
      {page}
    </Frame>
  );
}
