// ── First sign-in for investors, accelerators and advisors ──────────────────
// Founders have OnboardingFlow. Everyone else answers MyGee too, in the same
// style (one question a screen, chips or typed/spoken words):
//   hello → how did you find us (skippable) → investors: what kind of investor
//   (Accelerator switches to the accelerator questions) → main goal (required)
//   → accelerators and advisors: where they are now → investors and
//   accelerators: the thesis in their own words, drafted by MyGee and confirmed
//   (or "I'll fill it in myself") → MyGee draws the plan → a weekly slot in the
//   calendar. The goal can't be skipped: until it's saved there's no close
//   button, only Sign out. Saved in user_goals (lib/role-goals.ts).
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ArrowLeft, ArrowRight, Loader2, X } from "@/components/icons";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GCharacter } from "@/components/g/GCharacter";
import { GeeColourPicker } from "@/components/g/GeeColourPicker";
import { GeePlanScene } from "@/components/g/GeePlanScene";
import { Chip, TypeBox } from "@/components/onboarding/parts";
import { PracticeStep } from "@/components/onboarding/PracticeStep";
import { G_ONBOARD as C } from "@/content/g-copy";
import { HEARD_FROM } from "@/lib/goals";
import { draftThesis, type ThesisDraft } from "@/lib/gee-onboard";
import { THESIS_STAGES, THESIS_MODELS, THESIS_INSTRUMENTS, THESIS_IMPACT } from "@/lib/thesis-options";
import { KINDS, ROLE_GOALS, ROLE_STAGE, ROLE_STEPS, rolePlan, guessRoleGoal, saveUserGoal, type Audience, type UserGoal } from "@/lib/role-goals";
import { supabase } from "@/lib/supabase";
import { trackEvent } from "@/lib/funnel";
import { cn } from "@/lib/utils";

type Step = "hello" | "heard" | "kind" | "goal" | "stage" | "thesis" | "plan" | "practice";

const label = (list: { value: string; label: string }[], v: string) => list.find((x) => x.value === v)?.label ?? v;
const usd = (n: number) => (n >= 1e6 ? `$${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${n}`);

function DraftChips({ title, items, show, onRemove }: { title: string; items: string[]; show?: (v: string) => string; onRemove: (v: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{title}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {items.map((v) => (
          <button key={v} type="button" onClick={() => onRemove(v)} aria-label={`Remove ${show ? show(v) : v}`}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/5 px-3 text-sm font-semibold">
            {show ? show(v) : v} <X className="h-3.5 w-3.5" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function RoleOnboarding({ userId, firstName, startAudience, investorType, onTour, onClose }: {
  userId: string;
  firstName: string;
  startAudience: Audience;
  investorType?: string | null;
  onTour?: () => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [audience, setAudience] = useState<Audience>(startAudience);
  const [step, setStep] = useState<Step>("hello");
  const [history, setHistory] = useState<Step[]>([]);
  const [kind, setKind] = useState<string | null>(investorType ?? null);
  const [a, setA] = useState<Partial<UserGoal>>({});
  const [echo, setEcho] = useState<string | null>(null);
  const [draft, setDraft] = useState<ThesisDraft | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [draftNote, setDraftNote] = useState("");
  const [thesisSaved, setThesisSaved] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const beginRef = useRef<HTMLButtonElement>(null);
  const isInvestorSide = startAudience !== "advisor";

  const go = (next: Step, line?: string | null) => {
    setHistory((h) => [...h, step]);
    if (line !== undefined) setEcho(line);
    setStep(next);
    trackEvent("onboard_step", { step: next, mode: "first", audience });
  };
  const back = () => {
    const prev = history[history.length - 1];
    if (!prev || drafting) return;
    setHistory((h) => h.slice(0, -1));
    setStep(prev);
  };
  const done = (href?: string) => { onClose(); if (href) navigate(href); };
  const signOut = async () => { qc.clear(); await supabase.auth.signOut({ scope: "local" }); navigate("/", { replace: true }); };

  // ── answers
  const pickHeard = (key: string | null, text?: string) => { setA((x) => ({ ...x, heard_from: key, heard_from_text: text ?? null })); go(isInvestorSide ? "kind" : "goal"); };
  const pickKind = async (k: string) => {
    setKind(k);
    const aud: Audience = k === "Accelerator" ? "accelerator" : "investor";
    setAudience(aud);
    try { await supabase.rpc("update_my_investor_profile" as never, { p: { investor_type: k } } as never); qc.invalidateQueries({ queryKey: ["investorProfile"] }); } catch { /* set again in the thesis editor */ }
    go("goal", null);
  };
  const pickGoal = (key: string, text?: string) => {
    const g = ROLE_GOALS[audience].find((x) => x.key === key)!;
    setA((x) => ({ ...x, goal: key, goal_text: text ?? null }));
    const line = text ? C.afterGoalTyped(text) : C.afterRoleGoal(g.label);
    go(audience === "investor" ? "thesis" : "stage", line);
  };
  const pickStage = (key: string) => { setA((x) => ({ ...x, stage: key })); go(audience === "accelerator" ? "thesis" : "plan"); if (audience === "advisor") void finish({ ...a, stage: key }); };

  const finish = async (answers: Partial<UserGoal>, hasThesis = thesisSaved) => {
    trackEvent("goal_set", { goal: `${audience}:${answers.goal}`, heard_from: answers.heard_from ?? "", typed_goal: !!answers.goal_text, mode: "first", thesis: hasThesis });
    try {
      await saveUserGoal(userId, {
        audience, goal: answers.goal ?? ROLE_GOALS[audience][0].key, goal_text: answers.goal_text ?? null,
        stage: audience === "investor" ? (kind ? kind.toLowerCase().replace(/[^a-z]+/g, "_") : null) : answers.stage ?? null,
        win: null, win_text: null, heard_from: answers.heard_from ?? null, heard_from_text: answers.heard_from_text ?? null,
        practice_days: null, practice_time: null,
      });
      setSaveFailed(false);
      qc.invalidateQueries({ queryKey: ["user-goal"] });
    } catch {
      setSaveFailed(true);
    }
  };

  // ── thesis
  const askDraft = async (text: string) => {
    setDrafting(true); setDraftNote("");
    try {
      const d = await draftThesis(text, kind);
      if (d) setDraft(d); else setDraftNote(C.thesisNone);
    } catch (e) {
      setDraftNote((e as Error).message);
    } finally {
      setDrafting(false);
    }
  };
  const drop = (field: keyof ThesisDraft, v: string) => setDraft((d) => (d ? { ...d, [field]: (d[field] as string[]).filter((x) => x !== v) } : d));
  const saveThesis = async () => {
    if (!draft) return;
    setDrafting(true);
    const p: Record<string, unknown> = {
      target_sectors: draft.target_sectors, target_geographies: draft.target_geographies, thesis_stages: draft.thesis_stages,
      target_business_models: draft.target_business_models, thesis_instruments: draft.thesis_instruments, thesis_impact: draft.thesis_impact,
      thesis_keywords: draft.thesis_keywords,
    };
    if (draft.check_size_min_usd != null) p.check_size_min_usd = draft.check_size_min_usd;
    if (draft.check_size_max_usd != null) p.check_size_max_usd = draft.check_size_max_usd;
    if (!kind && draft.investor_type) p.investor_type = draft.investor_type;
    const { error } = await supabase.rpc("update_my_investor_profile" as never, { p } as never);
    setDrafting(false);
    if (error) { setDraftNote(error.message); return; }
    trackEvent("thesis_drafted", { audience, saved: true });
    setThesisSaved(true);
    qc.invalidateQueries({ queryKey: ["investorProfile"] });
    qc.invalidateQueries({ queryKey: ["investor-fits"] });
    go("plan", C.thesisSaved);
    void finish(a, true);
  };
  const skipThesis = () => { trackEvent("thesis_drafted", { audience, saved: false }); go("plan", null); void finish(a, false); };

  const name = firstName.trim();
  const goalChoice = ROLE_GOALS[audience].find((x) => x.key === a.goal);
  const plan = rolePlan(audience, a.goal, thesisSaved);
  const locked = step !== "plan" && step !== "practice"; // no way out but Sign out until the goal is saved
  const question = step === "heard" ? C.heardQ : step === "kind" ? C.kindQ : step === "goal" ? C.roleGoalQ
    : step === "stage" ? ROLE_STAGE[audience === "advisor" ? "advisor" : "accelerator"].q
    : step === "thesis" ? (audience === "accelerator" ? C.thesisAccelQ : C.thesisQ) : "";

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !locked) done(); }}>
      <DialogContent hideClose={locked} className="max-w-lg max-h-[92vh] overflow-y-auto p-5 sm:p-6" data-testid="role-onboarding"
        onEscapeKeyDown={(e) => { if (locked) e.preventDefault(); }} onPointerDownOutside={(e) => { if (locked) e.preventDefault(); }}
        onInteractOutside={(e) => { if (locked) e.preventDefault(); }}
        onOpenAutoFocus={(e) => { if (beginRef.current) { e.preventDefault(); beginRef.current.focus(); } }}>
        <div className="flex items-center justify-between min-h-[40px]">
          {history.length > 0 && locked ? (
            <button type="button" onClick={back} disabled={drafting} className="inline-flex items-center gap-1 min-h-[40px] text-sm font-semibold text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4" /> {C.back}
            </button>
          ) : <span />}
          {locked && (
            <button type="button" onClick={() => void signOut()} className="min-h-[40px] text-sm text-muted-foreground hover:text-foreground" data-testid="onboard-signout">
              {C.signOut}
            </button>
          )}
        </div>

        {step === "hello" ? (
          <div className="text-center g-rise">
            <div className="flex justify-center"><GCharacter pose="acknowledging" size="md" className="g-arrive h-36" animation="idle" title="MyGee, the VenturePrep giraffe, saying hello" /></div>
            <DialogTitle className="mt-3 text-2xl font-extrabold">{C.hello(name)}</DialogTitle>
            <DialogDescription className="mt-2 text-base text-muted-foreground">{C.roleHelloBody}</DialogDescription>
            <GeeColourPicker where="onboarding" showHelp={false} className="mt-5 [&_[role=radiogroup]]:justify-center" />
            <button ref={beginRef} type="button" onClick={() => go("heard")} data-testid="onboard-begin"
              className="mt-6 w-full min-h-[48px] rounded-full bg-primary text-primary-foreground font-bold inline-flex items-center justify-center gap-2">
              {C.helloCta} <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        ) : step === "plan" ? (
          <div className="g-rise" data-testid="onboard-plan">
            <DialogTitle className="text-xl font-extrabold">{C.planTitle(name)}</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-muted-foreground">{C.planBody}</DialogDescription>
            {echo && <GSpeechBubble message={echo} className="mt-3" testId="onboard-echo" />}
            {saveFailed && (
              <p className="mt-3 text-sm text-destructive" role="alert">
                {C.saveError} <button type="button" className="underline min-h-[40px]" onClick={() => void finish(a)}>Try again</button>
              </p>
            )}
            <GeePlanScene className="mt-4" steps={plan.map((k) => ROLE_STEPS[k].tool)} goal={a.goal_text || goalChoice?.label || C.sceneGoal} />
            <ol className="mt-4 space-y-2">
              {plan.map((k, i) => (
                <li key={k}>
                  <div className={cn("w-full flex items-center gap-3 rounded-[10px] border p-3 min-h-[56px]", i === 0 ? "border-2 border-primary bg-primary/5" : "border-border")}>
                    <span className={cn("h-7 w-7 shrink-0 rounded-full inline-flex items-center justify-center text-sm font-bold", i === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{i + 1}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">{i === 0 ? C.planStart : C.planThen}</span>
                      <span className="block text-sm font-semibold">{ROLE_STEPS[k].tool}</span>
                      <span className="block text-xs text-muted-foreground">{ROLE_STEPS[k].why}</span>
                    </span>
                  </div>
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => go("practice")} disabled={saveFailed} data-testid="onboard-plan-next"
              className="mt-4 w-full min-h-[48px] rounded-full bg-primary text-primary-foreground font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50">
              {C.helloCta} <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        ) : step === "practice" ? (
          <>
            <DialogTitle className="sr-only">{C.practiceQ[audience]}</DialogTitle>
            <DialogDescription className="sr-only">{C.practiceHow}</DialogDescription>
            <PracticeStep audience={audience} userId={userId} onDone={() => {
              const first = ROLE_STEPS[plan[0]].href;
              done(first);
              if (onTour && !first.includes("thesis=edit")) setTimeout(onTour, 600);
            }} />
          </>
        ) : (
          <div key={step} data-testid={`onboard-${step}`}>
            <DialogTitle className="sr-only">{question}</DialogTitle>
            <DialogDescription className="sr-only">{step === "goal" ? C.goalRequired : C.typeHint}</DialogDescription>
            <div className="space-y-2">
              {echo && (step === "stage" || step === "thesis") && <GSpeechBubble message={echo} className="g-rise" testId="onboard-echo" />}
              <GSpeechBubble message={<><span className="block font-semibold">{question}</span>
                {step === "heard" && <span className="block text-muted-foreground mt-0.5">{C.heardWhy}</span>}
                {step === "goal" && <span className="block text-muted-foreground mt-0.5">{C.goalRequired}</span>}</>}
                className="g-rise" testId="onboard-question" announce />
            </div>

            <div className="mt-4 flex flex-wrap gap-2 g-rise" style={{ animationDelay: "0.15s" }}>
              {step === "heard" && HEARD_FROM.filter((h) => h.key !== "other").map((h) => <Chip key={h.key} label={h.label} onClick={() => pickHeard(h.key)} selected={a.heard_from === h.key} />)}
              {step === "kind" && KINDS.map((k) => <Chip key={k.key} label={k.label} onClick={() => void pickKind(k.key)} selected={kind === k.key} />)}
              {step === "goal" && ROLE_GOALS[audience].map((g) => <Chip key={g.key} label={g.label} onClick={() => pickGoal(g.key)} selected={a.goal === g.key} />)}
              {step === "stage" && ROLE_STAGE[audience === "advisor" ? "advisor" : "accelerator"].options.map((o) => <Chip key={o.key} label={o.label} onClick={() => pickStage(o.key)} selected={a.stage === o.key} />)}
            </div>

            {step === "heard" && (
              <>
                <TypeBox key="heard" step="heard" placeholder={C.heardOther} max={120} onSend={(t) => pickHeard("other", t)} />
                <button type="button" onClick={() => pickHeard(null)} className="mt-2 min-h-[40px] text-sm text-muted-foreground hover:text-foreground">{C.heardSkip}</button>
              </>
            )}
            {step === "goal" && <TypeBox key="goal" step="goal" placeholder={C.typeHint} onSend={(t) => pickGoal(guessRoleGoal(audience, t), t)} />}
            {step === "thesis" && !draft && (
              <>
                <TypeBox key="thesis" step="thesis" max={600} busy={drafting} placeholder={C.thesisHint} onSend={(t) => void askDraft(t)} />
                {drafting && <GSpeechBubble message={C.thesisDrafting} className="mt-2 g-rise" testId="onboard-thinking" />}
                {draftNote && <p className="mt-2 text-sm text-muted-foreground" role="status">{draftNote}</p>}
                <button type="button" onClick={skipThesis} disabled={drafting} data-testid="thesis-self"
                  className="mt-2 min-h-[40px] text-sm font-semibold text-primary hover:underline">{C.thesisSelf}</button>
              </>
            )}
            {step === "thesis" && draft && (
              <div className="mt-4 g-rise" data-testid="thesis-draft">
                <p className="text-sm">{C.thesisReview}</p>
                {draft.summary && <p className="mt-2 text-sm text-muted-foreground"><span className="font-semibold">{C.thesisSummaryLead}</span> {draft.summary}</p>}
                <DraftChips title="Sectors" items={draft.target_sectors} onRemove={(v) => drop("target_sectors", v)} />
                <DraftChips title="Stages" items={draft.thesis_stages} show={(v) => label(THESIS_STAGES, v)} onRemove={(v) => drop("thesis_stages", v)} />
                <DraftChips title="Places" items={draft.target_geographies} onRemove={(v) => drop("target_geographies", v)} />
                <DraftChips title="Business model" items={draft.target_business_models} show={(v) => label(THESIS_MODELS, v)} onRemove={(v) => drop("target_business_models", v)} />
                <DraftChips title="Instruments" items={draft.thesis_instruments} show={(v) => label(THESIS_INSTRUMENTS, v)} onRemove={(v) => drop("thesis_instruments", v)} />
                <DraftChips title="Impact" items={draft.thesis_impact} show={(v) => label(THESIS_IMPACT, v)} onRemove={(v) => drop("thesis_impact", v)} />
                <DraftChips title="Words to watch for" items={draft.thesis_keywords} onRemove={(v) => drop("thesis_keywords", v)} />
                {(draft.check_size_min_usd != null || draft.check_size_max_usd != null) && (
                  <p className="mt-3 text-sm"><span className="font-semibold">Cheque:</span>{" "}
                    {[draft.check_size_min_usd, draft.check_size_max_usd].filter((n): n is number => n != null).map(usd).join(" to ")}</p>
                )}
                {draftNote && <p className="mt-2 text-sm text-destructive" role="alert">{draftNote}</p>}
                <button type="button" onClick={() => void saveThesis()} disabled={drafting} data-testid="thesis-save"
                  className="mt-4 w-full min-h-[48px] rounded-full bg-primary text-primary-foreground font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50">
                  {drafting ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {C.thesisSave}
                </button>
                <div className="mt-2 flex flex-wrap gap-2 justify-center">
                  <button type="button" onClick={() => { setDraft(null); setDraftNote(""); }} className="min-h-[40px] text-sm font-semibold text-muted-foreground hover:text-foreground">Say it again</button>
                  <button type="button" onClick={skipThesis} className="min-h-[40px] text-sm font-semibold text-primary hover:underline">{C.thesisSelf}</button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
