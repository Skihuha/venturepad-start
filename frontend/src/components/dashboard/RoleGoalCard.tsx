// ── Home for investors, accelerators and advisors: their goal and plan ──────
// Shows what they told MyGee on first sign-in (user_goals) and the three steps
// of the plan as links, the first one marked "Start here". "Change" lets them
// pick another goal; the weekly slot can be added to the calendar again.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Flag, Pencil } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Chip } from "@/components/onboarding/parts";
import { PracticeStep } from "@/components/onboarding/PracticeStep";
import { useAuthStore } from "@/stores/auth-store";
import { G_ONBOARD as C } from "@/content/g-copy";
import { ROLE_GOALS, ROLE_STEPS, rolePlan, saveUserGoal, useUserGoal } from "@/lib/role-goals";
import { slotText } from "@/lib/practice";
import { cn } from "@/lib/utils";

export function RoleGoalCard({ className }: { className?: string }) {
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const { data: goal } = useUserGoal(!!user && (user.role === "investor" || user.role === "advisor"));
  const [changing, setChanging] = useState(false);
  const [slot, setSlot] = useState(false);
  if (!user || !goal) return null;

  const choice = ROLE_GOALS[goal.audience]?.find((g) => g.key === goal.goal);
  const plan = rolePlan(goal.audience, goal.goal).filter((k) => !(k === "thesis" && goal.audience === "advisor"));
  const when = slotText(goal.practice_days, goal.practice_time);
  const pick = async (key: string) => {
    await saveUserGoal(user.id, { ...goal, goal: key, goal_text: null });
    qc.invalidateQueries({ queryKey: ["user-goal"] });
    setChanging(false);
  };

  return (
    <Card className={cn("p-4", className)} data-testid="home-role-goal">
      <div className="flex items-start gap-3">
        <Flag className="h-5 w-5 text-primary shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{C.homeTitle}</p>
          <p className="font-bold break-words">{goal.goal_text || choice?.label}</p>
        </div>
        <button type="button" onClick={() => setChanging(true)} aria-label={`${C.homeChange} your goal`}
          className="inline-flex items-center gap-1 min-h-[40px] px-2 text-sm font-semibold text-primary hover:underline shrink-0">
          <Pencil className="h-4 w-4" /> {C.homeChange}
        </button>
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-3" aria-label="Your plan">
        {plan.map((k, i) => (
          <li key={k}>
            <Link to={ROLE_STEPS[k].href} data-testid={`home-role-step-${k}`}
              className={cn("block h-full rounded-[10px] border p-3 min-h-[56px] hover:border-primary/60", i === 0 ? "border-2 border-primary bg-primary/5" : "border-border")}>
              <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">{i === 0 ? C.planStart : C.planThen}</span>
              <span className="block text-sm font-semibold">{ROLE_STEPS[k].tool}</span>
            </Link>
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => setSlot(true)} className="mt-2 inline-flex items-center gap-1.5 min-h-[40px] text-sm font-semibold text-primary hover:underline">
        <CalendarPlus className="h-4 w-4" /> {when ? `${when} · ${C.practiceGoogle}` : C.practiceQ[goal.audience].split("?")[0] + "?"}
      </button>

      <Dialog open={changing} onOpenChange={setChanging}>
        <DialogContent className="max-w-lg">
          <DialogTitle>{C.roleGoalQ}</DialogTitle>
          <DialogDescription className="sr-only">{C.goalRequired}</DialogDescription>
          <div className="mt-2 flex flex-wrap gap-2">
            {ROLE_GOALS[goal.audience].map((g) => <Chip key={g.key} label={g.label} selected={g.key === goal.goal} onClick={() => void pick(g.key)} />)}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={slot} onOpenChange={setSlot}>
        <DialogContent className="max-w-lg">
          <DialogTitle className="sr-only">{C.practiceQ[goal.audience]}</DialogTitle>
          <DialogDescription className="sr-only">{C.practiceHow}</DialogDescription>
          <PracticeStep audience={goal.audience} userId={user.id} onDone={() => { setSlot(false); qc.invalidateQueries({ queryKey: ["user-goal"] }); }} />
        </DialogContent>
      </Dialog>
    </Card>
  );
}
