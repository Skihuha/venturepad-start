// ── Home: the founder's goal and the plan built from it ─────────────────────
// Shows what the founder told Gee in the first-sign-in interview (founder_goals)
// and the plan as sketch cards (GSketchCard), each a link to its tool, ticked
// when the founder has used it. The tracker card shows their own funnel.
// "Change" opens the interview again. Founders who joined before the interview
// see a one-line ask to set a goal.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, Flag, Pencil } from "@/components/icons";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { PracticeStep } from "@/components/onboarding/PracticeStep";
import { slotText } from "@/lib/practice";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { GSketchCard } from "@/components/g/GSketchCard";
import { useAuthStore } from "@/stores/auth-store";
import { G_ONBOARD as C } from "@/content/g-copy";
import { GOALS, WINS, STEPS, planFor, useFounderGoal } from "@/lib/goals";
import { loadFounderPath } from "@/lib/founder-path";

export function GoalCard() {
  const user = useAuthStore((s) => s.user);
  const { data: goal, isLoading, isError } = useFounderGoal(!!user);
  const { data: path } = useQuery({ queryKey: ["founder-path"], queryFn: loadFounderPath, staleTime: 30_000, enabled: !!goal });
  const [editing, setEditing] = useState(false);
  const [slot, setSlot] = useState(false);
  const qc = useQueryClient();
  if (!user || isLoading || isError) return null;

  const flow = editing && (
    <OnboardingFlow userId={user.id} firstName={(user.full_name || "").split(" ")[0]} mode="edit" initial={goal} onClose={() => setEditing(false)} />
  );

  if (!goal) {
    return (
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center gap-3" data-testid="home-goal-none">
        <Flag className="h-5 w-5 text-primary shrink-0" />
        <p className="flex-1 text-sm">{C.homeNone}</p>
        <button type="button" onClick={() => setEditing(true)}
          className="min-h-[40px] px-4 rounded-full border border-primary/40 text-sm font-semibold text-primary hover:bg-primary/5 shrink-0">
          {C.homeNoneCta}
        </button>
        {flow}
      </Card>
    );
  }

  const goalLabel = goal.goal_text || GOALS.find((g) => g.key === goal.goal)?.label || "";
  const win = goal.win_30d_text || (goal.win_30d ? WINS[goal.win_30d]?.label : null);
  const plan = planFor(goal);
  return (
    <Card className="p-4" data-testid="home-goal">
      <div className="flex items-start gap-3">
        <Flag className="h-5 w-5 text-primary shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{C.homeTitle}</p>
          <p className="font-bold break-words">{goalLabel}</p>
          {win && <p className="text-sm text-muted-foreground break-words"><span className="font-semibold">{C.homeWin}</span> {win}</p>}
        </div>
        <button type="button" onClick={() => setEditing(true)} aria-label={`${C.homeChange} your goal`}
          className="inline-flex items-center gap-1 min-h-[40px] px-2 text-sm font-semibold text-primary hover:underline shrink-0">
          <Pencil className="h-4 w-4" /> {C.homeChange}
        </button>
      </div>
      {/* Phones: a row that scrolls inside the card; wider screens: three columns. */}
      <ol className="mt-3 -mx-1 px-1 pb-1 flex gap-3 overflow-x-auto snap-x snap-mandatory md:grid md:grid-cols-3 md:overflow-visible" aria-label="Your plan">
        {plan.map((k, i) => (
          <li key={k} className="snap-start shrink-0 w-[82%] sm:w-[300px] md:w-auto">
            <Link to={STEPS[k].href} data-testid={`home-goal-step-${k}`} aria-label={`${i + 1}. ${STEPS[k].cta}`}
              className="block rounded-[12px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary hover:opacity-95">
              <GSketchCard step={k} seed={11 + i * 37} done={!!path?.done?.[k]} funnel={k === "crm" ? path?.funnel ?? null : null} />
            </Link>
          </li>
        ))}
      </ol>
      {(() => {
        const when = slotText(goal.practice_days, goal.practice_time);
        return (
          <button type="button" onClick={() => setSlot(true)} data-testid="home-goal-practice"
            className="mt-2 inline-flex items-center gap-1.5 min-h-[40px] text-sm font-semibold text-primary hover:underline">
            <CalendarPlus className="h-4 w-4" /> {when ? `${C.homePractice} ${when}` : C.homePracticeAdd}
          </button>
        );
      })()}
      <Dialog open={slot} onOpenChange={setSlot}>
        <DialogContent className="max-w-lg">
          <DialogTitle className="sr-only">{C.practiceQ.founder}</DialogTitle>
          <DialogDescription className="sr-only">{C.practiceHow}</DialogDescription>
          <PracticeStep audience="founder" userId={user.id} onDone={() => { setSlot(false); qc.invalidateQueries({ queryKey: ["founder-goal"] }); }} />
        </DialogContent>
      </Dialog>
      {flow}
    </Card>
  );
}
