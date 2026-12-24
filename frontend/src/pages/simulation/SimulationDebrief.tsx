// ═══════════════════════════════════════════════════════════════════
// FILE: simulation/SimulationDebrief.tsx
// PURPOSE: After the meeting — the investor's decision, a weighted score per
//          area, the IC memo they'd send their partners, key moments with a
//          stronger answer, every answer reviewed, and what to prepare next.
// KEY SECTIONS:
//   • Outcome + score header
//   • Weighted dimensions
//   • IC memo
//   • Key moments
//   • Next meeting prep + practice focus
//   • Answer-by-answer review (collapsible)
// ═══════════════════════════════════════════════════════════════════

import { ShareWithProgramme } from "@/components/cohort/ShareWithProgramme";
import { EmailReportButton } from "@/components/email/EmailReportButton";
import { ShareWithAdvisor } from "@/components/advisor/ShareWithAdvisor";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Link, useNavigate } from "react-router-dom";
import { RefreshCw, ArrowRight, FileText, Quote, ListChecks, Target, ChevronDown, AlertTriangle, ThumbsUp, ThumbsDown, HelpCircle } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SimReport } from "@/lib/sim-room";
import AdvisorCrossSell from "@/components/advisor/AdvisorCrossSell";
import { stageOptions } from "./simulationConstants";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GCelebrate } from "@/components/g/GCelebrate";
import { G_RESULTS } from "@/content/g-copy";

/** MyGee's line for the debrief, from the scored parts of this meeting (70+ counts as handled well, the same line the score colours use). */
function simLine(dims: { score: number | null }[]): string {
  const scored = dims.filter((d) => d.score != null) as { score: number }[];
  const strong = scored.filter((d) => d.score >= 70).length;
  if (!scored.length || (strong > 0 && strong < scored.length)) return G_RESULTS.simComplete;
  return strong === scored.length ? G_RESULTS.simAllStrong : G_RESULTS.simAllWeak;
}

const OUTCOME: Record<string, { label: string; tone: string }> = {
  term_sheet_interest: { label: "Wants to talk terms", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30" },
  second_meeting: { label: "Second meeting", tone: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30" },
  pass: { label: "Pass", tone: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30" },
};
const scoreTone = (s: number | null) => s === null ? "text-muted-foreground" : s >= 70 ? "text-emerald-600 dark:text-emerald-400" : s >= 50 ? "text-brand-600 dark:text-brand-400" : "text-red-600 dark:text-red-400";
const barTone = (s: number) => (s >= 70 ? "bg-emerald-500" : s >= 50 ? "bg-brand-500" : "bg-red-500");
const QUALITY = ["No answer", "Weak", "Thin", "OK", "Good", "Excellent"];

function Section({ icon: Icon, title, children, className }: { icon: typeof FileText; title: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("p-4 sm:p-6 space-y-4", className)}>
      <h2 className="flex items-center gap-2 font-bold text-base sm:text-lg"><Icon className="h-5 w-5 text-primary shrink-0" />{title}</h2>
      {children}
    </Card>
  );
}

/** The meeting before this one, to show what changed. */
function usePreviousRun() {
  const [prev, setPrev] = useState<{ score: number; dimensions: SimReport["dimensions"] } | null>(null);
  useEffect(() => {
    let off = false;
    supabase.auth.getUser().then(({ data: { user } }) => user && supabase.from("simulation_sessions").select("overall_score, reasoning_state, updated_at")
      .eq("user_id", user.id).eq("status", "completed").not("overall_score", "is", null)
      .order("updated_at", { ascending: false }).limit(2)
      .then(({ data }) => {
        const p = (data ?? [])[1] as any;
        if (!off && p) setPrev({ score: Number(p.overall_score), dimensions: p.reasoning_state?._report?.dimensions ?? [] });
      }));
    return () => { off = true; };
  }, []);
  return prev;
}

export default function SimulationDebrief({ report, onReset, sessionId, programme = false }: { report: SimReport; onReset: () => void; sessionId?: string | null; /** a programme's pitch: the way back is My programme */ programme?: boolean }) {
  const navigate = useNavigate();
  const [showAnswers, setShowAnswers] = useState(false);
  const outcome = OUTCOME[report.outcome] ?? OUTCOME.pass;
  const memo = report.ic_memo ?? {};
  const dims = report.dimensions.filter((d) => d.weight > 0);
  const prev = usePreviousRun();
  const prevDim = new Map((prev?.dimensions ?? []).map((d) => [d.key, d.score]));
  const delta = prev ? Math.round(report.score - prev.score) : null;

  return (
    <div className="max-w-4xl mx-auto w-full space-y-5 animate-fade-in py-6 pb-12">
      <EmailReportButton kind="sim" id={sessionId} className="justify-end" />
      {sessionId && <div className="flex flex-wrap justify-end gap-2"><ShareWithProgramme kind="sim" reportId={sessionId} /><ShareWithAdvisor kind="sim" reportId={sessionId} /></div>}
      {/* MyGee reads the debrief with you; MyGee never speaks for the (fictional) investor. */}
      <div className="relative">
        <GSpeechBubble message={simLine(dims)} reaction="nod" announce testId="g-sim-complete" />
        {/* A strong meeting (70 or more) earns a celebration, once per session. */}
        {report.score >= 70 && sessionId && <GCelebrate id={`sim:${sessionId}`} />}
      </div>
      {/* ── Outcome + score ── */}
      <Card className="p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row gap-5 sm:items-center">
          <div className="text-center sm:text-left shrink-0">
            <div className={cn("text-6xl font-black tabular-nums", scoreTone(report.score))}>{Math.round(report.score)}</div>
            <div className="text-sm text-muted-foreground font-semibold">out of 100</div>
            {delta !== null && (
              <div className={cn("text-xs font-bold mt-1", delta > 0 ? "text-emerald-600 dark:text-emerald-400" : delta < 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground")} data-testid="sim-delta">
                {delta === 0 ? "Same as last time" : `${delta > 0 ? "+" : ""}${delta} since last time (${Math.round(prev!.score)})`}
              </div>
            )}
          </div>
          <div className="flex-1 space-y-2 sm:border-l sm:pl-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("text-xs font-bold px-2.5 py-1 rounded-full border", outcome.tone)}>{outcome.label}</span>
              <span className="text-xs text-muted-foreground">
                {report.persona.name}{report.persona.firm ? `, ${report.persona.firm}` : ""} · {stageOptions.find((o) => o.value === report.stage)?.label ?? report.stage} · {Math.round(report.coverage * 100)}% of the meeting covered
              </span>
            </div>
            {report.headline && <h1 className="text-lg sm:text-xl font-black leading-snug">{report.headline}</h1>}
            {report.outcome_reason && <p className="text-sm text-muted-foreground leading-relaxed">"{report.outcome_reason}"</p>}
          </div>
        </div>
        {report.outcome === "term_sheet_interest" && (
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3" data-testid="model-deal-cta">
            <p className="text-sm flex-1"><b>They want to talk terms.</b> Model the deal before the next call: what you'd give up, what you'd take home, and what to ask for.</p>
            <Button asChild size="sm" className="shrink-0">
              <Link to={`/term-sheet?new=review&investor=${encodeURIComponent(report.persona.name || "")}`}>Model the deal <ArrowRight className="h-4 w-4 ml-1" /></Link>
            </Button>
          </div>
        )}
      </Card>

      {/* ── Weighted dimensions ── */}
      <Section icon={Target} title="How they scored you">
        <p className="text-xs text-muted-foreground -mt-2">Each area counts as much as investors weigh it at your stage. Areas they never got to count against you.</p>
        <div className="space-y-4">
          {dims.map((d) => (
            <div key={d.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">
                  {d.label} <span className="text-xs font-normal text-muted-foreground">· weighs {d.weight}%</span>
                </span>
                <span className={cn("text-sm font-bold tabular-nums shrink-0", scoreTone(d.score))}>
                  {d.score === null ? "Not reached" : `${d.score}/100`}
                  {d.score !== null && prevDim.get(d.key) != null && d.score !== prevDim.get(d.key) && (
                    <span className="ml-1 text-xs font-semibold text-muted-foreground">({d.score - (prevDim.get(d.key) as number) > 0 ? "+" : ""}{d.score - (prevDim.get(d.key) as number)})</span>
                  )}
                </span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                {d.score !== null && <div className={cn("h-full rounded-full", barTone(d.score))} style={{ width: `${d.score}%` }} />}
              </div>
              {d.feedback && <p className="text-xs text-muted-foreground leading-relaxed">{d.feedback}</p>}
            </div>
          ))}
        </div>
        {report.contradictions?.length > 0 && (
          <div className="rounded-[8px] border border-orange-500/30 bg-orange-500/5 p-3 text-sm space-y-1">
            <p className="font-semibold flex items-center gap-1.5"><AlertTriangle className="h-4 w-4 text-orange-500" /> Things that didn't add up</p>
            <ul className="text-muted-foreground text-xs space-y-0.5">{report.contradictions.map((c, i) => <li key={i}>• {c}</li>)}</ul>
          </div>
        )}
      </Section>

      {/* ── IC memo ── */}
      {(memo.summary || memo.strengths?.length || memo.concerns?.length) && (
        <Section icon={FileText} title="The memo they'd send their partners">
          {memo.summary && <p className="text-sm leading-relaxed">{memo.summary}</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {!!memo.strengths?.length && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5"><ThumbsUp className="h-3.5 w-3.5" /> Strengths</p>
                <ul className="text-sm text-muted-foreground space-y-1">{memo.strengths.map((s, i) => <li key={i}>• {s}</li>)}</ul>
              </div>
            )}
            {!!memo.concerns?.length && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400 flex items-center gap-1.5"><ThumbsDown className="h-3.5 w-3.5" /> Concerns</p>
                <ul className="text-sm text-muted-foreground space-y-1">{memo.concerns.map((s, i) => <li key={i}>• {s}</li>)}</ul>
              </div>
            )}
          </div>
          {!!memo.diligence_questions?.length && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><HelpCircle className="h-3.5 w-3.5" /> What they'd need before investing</p>
              <ul className="text-sm text-muted-foreground space-y-1">{memo.diligence_questions.map((s, i) => <li key={i}>• {s}</li>)}</ul>
            </div>
          )}
          {memo.recommendation && <p className="text-sm font-semibold border-t pt-3">Recommendation: <span className="font-normal">{memo.recommendation}</span></p>}
        </Section>
      )}

      {/* ── Key moments ── */}
      {report.key_moments?.length > 0 && (
        <Section icon={Quote} title="The moments that decided it">
          <div className="space-y-4">
            {report.key_moments.map((k, i) => (
              <div key={i} className="space-y-2 border-l-2 border-primary/30 pl-3">
                {k.quote && <p className="text-sm italic">"{k.quote}"{k.turn ? <span className="not-italic text-xs text-muted-foreground"> — answer {k.turn}</span> : null}</p>}
                {k.what_happened && <p className="text-sm text-muted-foreground">{k.what_happened}</p>}
                {k.better_answer && (
                  <div className="rounded-[8px] bg-emerald-500/5 border border-emerald-500/20 p-3">
                    <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">A stronger answer</p>
                    <p className="text-sm leading-relaxed">{k.better_answer}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* ── Next meeting prep ── */}
      {(report.next_meeting_prep?.length > 0 || report.practice_focus) && (
        <Section icon={ListChecks} title="Prepare for the next meeting">
          {report.practice_focus && (
            <p className="text-sm rounded-[8px] bg-primary/5 border border-primary/20 p-3"><span className="font-bold">Practise this first: </span>{report.practice_focus}</p>
          )}
          <Link to="/dashboard#fix-first" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-accent" data-testid="sim-fix-first">See what to fix first across your deck and pitch <ArrowRight className="h-4 w-4" /></Link>
          {report.next_meeting_prep?.length > 0 && (
            <>
              <p className="text-xs text-muted-foreground">Questions you'll face next time — the next simulator meeting will come back to them.</p>
              <ol className="space-y-1.5 text-sm list-decimal pl-5">{report.next_meeting_prep.map((q, i) => <li key={i}>{q}</li>)}</ol>
            </>
          )}
        </Section>
      )}

      {/* ── Answer review ── */}
      {report.answers?.length > 0 && (
        <Card className="p-4 sm:p-6">
          <button onClick={() => setShowAnswers((v) => !v)} className="w-full flex items-center justify-between font-bold text-base" aria-expanded={showAnswers}>
            Every answer, reviewed ({report.answers.length})
            <ChevronDown className={cn("h-5 w-5 transition-transform", showAnswers && "rotate-180")} />
          </button>
          {showAnswers && (
            <div className="mt-4 space-y-4">
              {report.answers.map((a) => (
                <div key={a.index} className="space-y-1.5 border-t pt-4 first:border-t-0 first:pt-0">
                  <p className="text-xs font-semibold text-muted-foreground">Q{a.index}. {a.question}</p>
                  <p className="text-sm">{a.answer}</p>
                  <p className={cn("text-xs font-bold", scoreTone(a.quality * 20))}>{QUALITY[Math.max(0, Math.min(5, Math.round(a.quality)))]}{a.coach?.heard ? <span className="font-normal text-muted-foreground"> — {a.coach.heard}</span> : null}</p>
                  {a.coach?.better_answer && <p className="text-xs text-muted-foreground italic">Better: "{a.coach.better_answer}"</p>}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <AdvisorCrossSell context="simulation" />

      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        {programme ? <Button asChild size="lg" className="shrink-0 sm:flex-1"><Link to="/programme">Back to My programme</Link></Button>
          : <Button size="lg" className="flex-1 gap-2" onClick={onReset}><RefreshCw className="h-4 w-4" /> Practise again</Button>}
        <Button size="lg" variant="outline" className="shrink-0 gap-2 sm:flex-1" onClick={() => navigate("/dashboard")}>Dashboard <ArrowRight className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}
