// ── Home: the founder's programme in one card ────────────────────────────────
// Only for founders in a running cohort: where they are, the next step and the next session.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { cohortCall, currentCohort, fmtDay, fmtWhen, type StartupView, useMyCohorts } from "@/lib/cohort";
import { DayBar } from "./Parts";

export function ProgrammeCard() {
  const c = currentCohort(useMyCohorts().data);
  const running = !!c && (c.status === "live" || c.status === "draft");
  const { data: v } = useQuery({ queryKey: ["cohort", "home", c?.id], queryFn: () => cohortCall<StartupView>("home", { cohort_id: c!.id }), enabled: running, staleTime: 60_000, retry: false });
  if (!running || !v) return null;
  const step = v.milestones.find((m) => !m.done_at);
  const session = (v.sessions ?? []).find((s) => s.status === "scheduled" && Date.parse(s.at) > Date.now());
  const todo = v.notes.filter((n) => n.kind === "action" && !n.done_at).length;
  return (
    <Link to="/programme" className="block" data-testid="home-programme">
      <Card className="space-y-3 p-4 hover:border-accent/50">
        <div className="flex items-center justify-between gap-3"><p className="font-bold">{c.name}</p><span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-accent">My programme <ArrowRight className="h-4 w-4" /></span></div>
        <DayBar c={v.cohort} />
        <div className="grid gap-1 text-sm sm:grid-cols-3">
          <p>{step ? <><span className="text-muted-foreground">Next step: </span>{step.title}, {step.late ? "was due" : "due"} {fmtDay(step.due_on)}</> : "Every step done"}</p>
          <p>{session ? <><span className="text-muted-foreground">Next session: </span>{session.title}, {fmtWhen(session.at, v.cohort.time_zone)}</> : <span className="text-muted-foreground">No session planned</span>}</p>
          <p>{todo ? `${todo} ${todo === 1 ? "to-do" : "to-dos"} from your programme` : <span className="text-muted-foreground">No open to-dos</span>}</p>
        </div>
      </Card>
    </Link>
  );
}
