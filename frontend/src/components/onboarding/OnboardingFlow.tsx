// ── First sign-in: MyGee asks what the founder came to do ─────────────────────
// Replaces WelcomeSheet's "what do you need?" buttons. MyGee asks, in order:
//   hello → how did you find us (once, skippable) → main goal → the 30-day win
//   → where the raise stands (only when the goal doesn't already say) → plan.
// Each answer is a tap on a chip or a typed line (on phones also a spoken one,
// written down by gee-onboard). MyGee plays it back in one line before the next
// question: a template for chips (content/g-copy.ts G_ONBOARD), its own words
// for typed answers when gee-onboard answers in time (lib/gee-onboard.ts), the
// template otherwise. The hello screen also lets the founder pick MyGee's colour. The plan is the
// founder's first three tools (lib/goals.ts planFor), saved to founder_goals so
// Home, MyGee chat and every agent know the goal. Opened again from Home's
// "Your goal" card in "edit" mode (no hello, no "how did you find us").
import { useRef, useState } from "react";
import { Chip, TypeBox } from "@/components/onboarding/parts";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ArrowLeft, ArrowRight, Gift } from "@/components/icons";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GCelebrate } from "@/components/g/GCelebrate";
import { GCharacter } from "@/components/g/GCharacter";
import { GSketchCard } from "@/components/g/GSketchCard";
import { GeeColourPicker } from "@/components/g/GeeColourPicker";
import { GeePlanScene } from "@/components/g/GeePlanScene";
import { PracticeStep } from "@/components/onboarding/PracticeStep";
import { supabase } from "@/lib/supabase";
import { playBack } from "@/lib/gee-onboard";
import { WeeklyOptIn } from "@/components/email/WeeklyOptIn";
import { G_ONBOARD as C } from "@/content/g-copy";
import { trackEvent } from "@/lib/funnel";
import { allowanceList, loadBilling, remaining, timeLeft } from "@/lib/billing";
import { cn } from "@/lib/utils";
import {
  GOALS, WINS, WINS_FOR, RAISING, HEARD_FROM, STEPS, planFor, guessGoal, asksRaising, saveGoal,
  type GoalAnswers, type GoalKey, type RaisingStatus,
} from "@/lib/goals";

export const WELCOME_DONE_PREFIX = "vp-welcome-done:";

export function welcomeDone(userId: string): boolean {
  try { return localStorage.getItem(WELCOME_DONE_PREFIX + userId) === "1"; } catch { return true; }
}
function markDone(userId: string) {
  try { localStorage.setItem(WELCOME_DONE_PREFIX + userId, "1"); } catch { /* storage blocked */ }
}

type Step = "hello" | "heard" | "goal" | "win" | "raising" | "plan" | "practice";

export function OnboardingFlow({ userId, firstName, mode = "first", initial, onTour, onClose }: {
  userId: string;
  firstName: string;
  mode?: "first" | "edit";
  initial?: Partial<GoalAnswers> | null;
  onTour?: () => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>(mode === "edit" ? "goal" : "hello");
  const [history, setHistory] = useState<Step[]>([]);
  const [a, setA] = useState<Partial<GoalAnswers>>({ heard_from: initial?.heard_from ?? null, heard_from_text: initial?.heard_from_text ?? null });
  const [echo, setEcho] = useState<string[]>([]);
  const [saveFailed, setSaveFailed] = useState(false);
  const [thinking, setThinking] = useState(false);
  const beginRef = useRef<HTMLButtonElement>(null);
  const [nextHref, setNextHref] = useState<string>("/dashboard");
  // First sign-in: the goal can't be skipped. Until the plan shows there's no
  // close button, Escape and clicks outside do nothing, and only Sign out leaves.
  const locked = mode === "first" && step !== "plan" && step !== "practice";

  const { data: billing } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, staleTime: 60_000, retry: false, enabled: mode === "first" });
  const gift = billing?.passes.find((p) => p.product_id === "welcome");
  const giftLeft = gift ? allowanceList(remaining([gift])) : [];

  const go = (next: Step, line?: string) => {
    setHistory((h) => [...h, step]);
    setEcho((e) => (line ? [...e, line] : e));
    setStep(next);
    trackEvent("onboard_step", { step: next, mode });
  };
  const back = () => {
    if (thinking) return;
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setEcho((e) => e.slice(0, Math.max(0, e.length - 1)));
    setStep(prev);
  };

  const signOut = async () => { qc.clear(); await supabase.auth.signOut({ scope: "local" }); navigate("/", { replace: true }); };
  const close = (href?: string) => {
    if (locked) return;
    markDone(userId);
    if (step !== "plan") trackEvent("onboard_skip", { step, mode });
    onClose();
    if (href) navigate(href);
  };

  const finish = async (answers: GoalAnswers, line?: string) => {
    go("plan", line);
    setA(answers);
    trackEvent("goal_set", {
      goal: answers.goal, win: answers.win_30d ?? "typed", raising: answers.raising_status ?? "",
      heard_from: answers.heard_from ?? "", typed_goal: !!answers.goal_text, mode,
    });
    try {
      await saveGoal(userId, answers);
      markDone(userId);
      qc.invalidateQueries({ queryKey: ["founder-goal"] });
      qc.invalidateQueries({ queryKey: ["founder-path"] });
    } catch {
      setSaveFailed(true);
    }
  };

  // ── answers
  const pickHeard = (key: string | null, text?: string) => {
    setA((x) => ({ ...x, heard_from: key, heard_from_text: text ?? null }));
    go("goal");
  };
  const pickGoal = (goal: GoalKey, text?: string, line?: string) => {
    setA((x) => ({ ...x, goal, goal_text: text ?? null, win_30d: null, win_30d_text: null, raising_status: null }));
    go("win", line ?? (text ? C.afterGoalTyped(text) : C.afterGoal[goal]));
  };
  const pickWin = (win: string | null, text?: string, typedLine?: string) => {
    const next = { ...a, goal: a.goal as GoalKey, win_30d: win, win_30d_text: text ?? null };
    setA(next);
    const line = typedLine ?? C.afterWin(text ?? (win ? WINS[win].label.charAt(0).toLowerCase() + WINS[win].label.slice(1) : ""));
    if (asksRaising(next.goal)) go("raising", line);
    else void finish(next as GoalAnswers, line);
  };
  // Typed (or spoken) answers: MyGee's own play-back when it comes in time, else the template.
  const typedGoal = async (t: string) => {
    setThinking(true);
    const pb = await playBack("goal", t);
    setThinking(false);
    pickGoal(pb?.goal ?? guessGoal(t), t, pb?.line);
  };
  const typedWin = async (t: string) => {
    setThinking(true);
    const pb = await playBack("win", t, GOALS.find((g) => g.key === a.goal)?.label);
    setThinking(false);
    pickWin(null, t, pb?.line);
  };
  const pickRaising = (r: RaisingStatus) => void finish({ ...(a as GoalAnswers), raising_status: r });

  const name = firstName.trim();
  const plan = a.goal ? planFor({ goal: a.goal, win_30d: a.win_30d ?? null }) : [];
  const question =
    step === "heard" ? C.heardQ : step === "goal" ? C.goalQ : step === "win" ? C.winQ : step === "raising" ? C.raisingQ : "";
  const lastEcho = echo[echo.length - 1];

  return (
    <Dialog open onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent hideClose={locked} className="max-w-lg max-h-[92vh] overflow-y-auto p-5 sm:p-6" data-testid="onboarding-flow"
        onEscapeKeyDown={(e) => { if (locked) e.preventDefault(); }} onPointerDownOutside={(e) => { if (locked) e.preventDefault(); }}
        onInteractOutside={(e) => { if (locked) e.preventDefault(); }}
        onOpenAutoFocus={(e) => { if (beginRef.current) { e.preventDefault(); beginRef.current.focus(); } }}>
        <div className="flex items-center justify-between min-h-[40px] pr-8">
          {history.length > 0 && step !== "plan" && step !== "practice" ? (
            <button type="button" onClick={back} disabled={thinking} className="inline-flex items-center gap-1 min-h-[40px] text-sm font-semibold text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4" /> {C.back}
            </button>
          ) : <span />}
          {locked ? (
            <button type="button" onClick={() => void signOut()} className="min-h-[40px] text-sm text-muted-foreground hover:text-foreground" data-testid="onboard-signout">
              {C.signOut}
            </button>
          ) : mode === "edit" && step !== "plan" && (
            <button type="button" onClick={() => close()} className="min-h-[40px] text-sm text-muted-foreground hover:text-foreground" data-testid="onboard-skip">
              {C.skip}
            </button>
          )}
        </div>

        {step === "hello" ? (
          <div className="text-center g-rise">
            <div className="relative flex justify-center">
              <GCharacter pose="acknowledging" size="md" className="g-arrive h-36" animation="idle" title="MyGee, the VenturePrep giraffe, saying hello" />
              <GCelebrate id="signup" delayMs={700} />
            </div>
            <DialogTitle className="mt-3 text-2xl font-extrabold">{C.hello(name)}</DialogTitle>
            <DialogDescription className="mt-2 text-base text-muted-foreground">{C.helloBody}</DialogDescription>
            <GeeColourPicker where="onboarding" showHelp={false} className="mt-5 [&_[role=radiogroup]]:justify-center" />
            <button ref={beginRef} type="button" onClick={() => go("heard")} data-testid="onboard-begin"
              className="mt-6 w-full min-h-[48px] rounded-full bg-primary text-primary-foreground font-bold inline-flex items-center justify-center gap-2">
              {C.helloCta} <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        ) : step === "practice" ? (
          <>
            <DialogTitle className="sr-only">{C.practiceQ.founder}</DialogTitle>
            <DialogDescription className="sr-only">{C.practiceHow}</DialogDescription>
            <PracticeStep audience="founder" userId={userId} onDone={() => close(nextHref)} />
          </>
        ) : step === "plan" ? (
          <div className="g-rise" data-testid="onboard-plan">
            <DialogTitle className="text-xl font-extrabold">{C.planTitle(name)}</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-muted-foreground">{C.planBody}</DialogDescription>
            {lastEcho && <GSpeechBubble message={lastEcho} className="mt-3" testId="onboard-echo" />}
            {saveFailed && <p className="mt-3 text-sm text-destructive" role="alert">{C.saveError}</p>}
            {mode === "first"
              ? <GeePlanScene className="mt-4" steps={plan.map((k) => STEPS[k].tool)} goal={a.goal_text || GOALS.find((g) => g.key === a.goal)?.label || C.sceneGoal} />
              : plan[0] && <GSketchCard step={plan[0]} className="mt-4" />}
            <ol className="mt-4 space-y-2">
              {plan.map((k, i) => {
                const s = STEPS[k];
                return (
                  <li key={k}>
                    <button type="button" onClick={() => { close(s.href); }} data-testid={`onboard-plan-${k}`}
                      className={cn("w-full flex items-center gap-3 rounded-[10px] border p-3 min-h-[56px] text-left transition-colors",
                        i === 0 ? "border-2 border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
                      <span className={cn("h-7 w-7 shrink-0 rounded-full inline-flex items-center justify-center text-sm font-bold",
                        i === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{i + 1}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">{i === 0 ? C.planStart : C.planThen}</span>
                        <span className="block text-sm font-semibold">{s.tool}</span>
                        <span className="block text-xs text-muted-foreground">{s.why}</span>
                      </span>
                      <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    </button>
                  </li>
                );
              })}
            </ol>
            {mode === "first" && gift && giftLeft.length > 0 && (
              <div className="mt-4 rounded-[10px] border border-accent/30 bg-accent/10 p-3 flex items-start gap-3" data-testid="welcome-gift">
                <Gift className="h-5 w-5 text-accent shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold">My gift to you: {giftLeft.join(", ")}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Use them whenever you're ready. No payment needed.</p>
                </div>
              </div>
            )}
            {mode === "first" && <div className="mt-3"><WeeklyOptIn variant="tick" /></div>}
            {mode === "first" && (
              <button type="button" onClick={() => close(plan[0] ? STEPS[plan[0]].href : "/dashboard")} data-testid="onboard-plan-next"
                className="mt-4 w-full min-h-[48px] rounded-full bg-primary text-primary-foreground font-bold inline-flex items-center justify-center gap-2">
                {plan[0] ? C.planGo(STEPS[plan[0]].tool) : C.helloCta} <ArrowRight className="h-5 w-5" />
              </button>
            )}
            {mode === "first" && (
              <button type="button" onClick={() => { setNextHref("/dashboard"); go("practice"); }} data-testid="onboard-plan-practice"
                className="mt-2 w-full min-h-[40px] text-sm font-semibold text-primary hover:underline">
                {C.planPractice}
              </button>
            )}
            <div className="flex flex-col sm:flex-row gap-2 pt-3">
              {mode === "first" && onTour && (
                <button type="button" onClick={() => { close(); onTour(); }} className="flex-1 min-h-[40px] text-sm font-semibold text-primary hover:underline">
                  {C.planTour}
                </button>
              )}
              <button type="button" onClick={() => close(mode === "first" ? "/dashboard" : undefined)} className="flex-1 min-h-[40px] text-sm text-muted-foreground hover:text-foreground">
                {C.planHome}
              </button>
            </div>
          </div>
        ) : (
          <div key={step} data-testid={`onboard-${step}`}>
            <DialogTitle className="sr-only">{question}</DialogTitle>
            <DialogDescription className="sr-only">{step === "heard" ? C.heardWhy : C.typeHint}</DialogDescription>
            <div className="space-y-2">
              {lastEcho && step !== "heard" && <GSpeechBubble message={lastEcho} className="g-rise" testId="onboard-echo" />}
              <GSpeechBubble
                message={<><span className="block font-semibold">{question}</span>{step === "heard" && <span className="block text-muted-foreground mt-0.5">{C.heardWhy}</span>}</>}
                className="g-rise" testId="onboard-question" announce />
            </div>

            <div className={cn("mt-4 flex flex-wrap gap-2 g-rise", thinking && "pointer-events-none opacity-60")} aria-disabled={thinking || undefined} style={{ animationDelay: "0.15s" }}>
              {step === "heard" && HEARD_FROM.filter((h) => h.key !== "other").map((h) => (
                <Chip key={h.key} label={h.label} onClick={() => pickHeard(h.key)} selected={a.heard_from === h.key} />
              ))}
              {step === "goal" && GOALS.map((g) => <Chip key={g.key} label={g.label} onClick={() => pickGoal(g.key)} selected={initial?.goal === g.key && !a.goal} />)}
              {step === "win" && a.goal && WINS_FOR[a.goal].map((w) => <Chip key={w} label={WINS[w].label} onClick={() => pickWin(w)} />)}
              {step === "raising" && RAISING.map((r) => <Chip key={r.key} label={r.label} onClick={() => pickRaising(r.key)} />)}
            </div>

            {step === "heard" && (
              <>
                <TypeBox key="heard" step="heard" placeholder={C.heardOther} max={120} onSend={(t) => pickHeard("other", t)} />
                <button type="button" onClick={() => pickHeard(null)} className="mt-2 min-h-[40px] text-sm text-muted-foreground hover:text-foreground">{C.heardSkip}</button>
              </>
            )}
            {step === "goal" && <TypeBox key="goal" step="goal" busy={thinking} placeholder={C.typeHint} onSend={(t) => void typedGoal(t)} />}
            {step === "win" && <TypeBox key="win" step="win" busy={thinking} placeholder={C.typeHint} onSend={(t) => void typedWin(t)} />}
            {thinking && <GSpeechBubble message={C.thinking} className="mt-2 g-rise" testId="onboard-thinking" />}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
