// ── Home: the founder's goal and the plan built from it ─────────────────────
// Shows what the founder told Gee in the first-sign-in interview (founder_goals)
// and the tools for that goal, in order. "Change" opens the interview again.
// Founders who joined before the interview see a one-line ask to set a goal.
import { useState } from "react";
import { Link } from "react-router-dom";
import { Flag, ArrowRight, Pencil } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { useAuthStore } from "@/stores/auth-store";
import { G_ONBOARD as C } from "@/content/g-copy";
import { GOALS, WINS, STEPS, planFor, useFounderGoal } from "@/lib/goals";

export function GoalCard() {
  const user = useAuthStore((s) => s.user);
  const { data: goal, isLoading, isError } = useFounderGoal(!!user);
  const [editing, setEditing] = useState(false);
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
      <div className="mt-3 flex flex-wrap gap-2">
        {plan.map((k, i) => (
          <Link key={k} to={STEPS[k].href} data-testid={`home-goal-step-${k}`}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full border border-border text-sm font-semibold hover:border-primary/50 hover:bg-primary/5">
            <span className="text-muted-foreground">{i + 1}.</span> {STEPS[k].tool} {i === 0 && <ArrowRight className="h-3.5 w-3.5" />}
          </Link>
        ))}
      </div>
      {flow}
    </Card>
  );
}
