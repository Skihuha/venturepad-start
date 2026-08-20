// ═══════════════════════════════════════════════════════════════════
// FILE: simulation/SimulationDebrief.tsx
// PURPOSE: Post-session debrief screen — renders scoring, 4-step analysis,
//          trust-loss moments, verbal forensics, and CTA buttons
// KEY SECTIONS:
//   • SimulationDebriefProps interface
//   • steps array builder (4 analysis steps)
//   • Debrief render (score card, step cards, trust-loss, forensics, CTAs)
// EXTERNAL DEPS: lucide-react, Card, Button, Badge, cn,
//               ScoreGauge + DimensionBar (./SimulationHelpers)
// ═══════════════════════════════════════════════════════════════════

import { Award, AlertTriangle, Zap, RefreshCw, ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ScoreGauge } from "./SimulationHelpers";
import AdvisorCrossSell from "@/components/advisor/AdvisorCrossSell";

// ── SECTION: Props Interface ──────────────────────────────────────────────────
interface SimulationDebriefProps {
  session: any;
  report: any;
  onReset: () => void;
}

// ── SECTION: Debrief Render ───────────────────────────────────────────────────
export default function SimulationDebrief({ session, report, onReset }: SimulationDebriefProps) {
  const steps = [
    {
      num: "01",
      label: "THE REAL STORY",
      subtitle: "What you were actually saying vs. what you thought you were saying",
      content: report.step1_real_talk || report.core_thesis || "",
      type: "text" as const,
      color: "border-blue-500/40 bg-blue-500/5",
      labelColor: "text-blue-600 dark:text-blue-400",
      numColor: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    },
    {
      num: "02",
      label: "WHERE YOUR LOGIC BREAKS",
      subtitle: "The specific assumptions that don't hold",
      content: report.step2_broken_logic || report.critical_weak_points || [],
      type: "list" as const,
      color: "border-red-500/40 bg-red-500/5",
      labelColor: "text-red-600 dark:text-red-400",
      numColor: "bg-red-500/10 text-red-600 dark:text-red-400",
    },
    {
      num: "03",
      label: "WHAT YOU'RE AVOIDING — AND THE COST",
      subtitle: "The questions you dodged and what that evasion is costing you",
      content: report.step3_avoidance_cost || "",
      type: "text" as const,
      color: "border-amber-500/40 bg-amber-500/5",
      labelColor: "text-amber-600 dark:text-amber-400",
      numColor: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
    {
      num: "04",
      label: "THE EXPERT GAP",
      subtitle: "What someone actually at your target level would do differently",
      content: report.step4_expert_gap || report.expert_founder_actions || [],
      type: "list" as const,
      color: "border-emerald-500/40 bg-emerald-500/5",
      labelColor: "text-emerald-600 dark:text-emerald-400",
      numColor: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
  ];

  return (
    <div className="max-w-3xl mx-auto w-full space-y-6 animate-fade-in py-8 pb-16">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 bg-primary/10 text-primary px-4 py-1.5 rounded-full text-sm font-semibold mb-2">
          <Award className="h-4 w-4" /> Brutal Honest Debrief
        </div>
        <h1 className="font-sans text-4xl font-black">Session Analysis</h1>
        <p className="text-muted-foreground text-sm">
          Not a score card. A mirror — with {session?.persona?.name || "the investor"}.
        </p>
      </div>

      {/* Score */}
      <Card className="p-8 text-center border-2 border-primary/20 bg-gradient-to-b from-primary/5 to-transparent">
        <ScoreGauge score={report.score || 0} />
      </Card>

      {/* 4 Steps */}
      {steps.map((step) =>
        (step.type === "text" ? !!step.content : (step.content as string[]).length > 0) ? (
          <Card key={step.num} className={cn("p-6 border-2", step.color)}>
            <div className="flex items-start gap-4">
              <div
                className={cn(
                  "h-9 w-9 rounded-[8px] flex items-center justify-center font-black text-sm shrink-0",
                  step.numColor
                )}
              >
                {step.num}
              </div>
              <div className="flex-1 space-y-3">
                <div>
                  <p className={cn("text-xs font-black uppercase tracking-widest", step.labelColor)}>
                    {step.label}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">{step.subtitle}</p>
                </div>
                {step.type === "text" ? (
                  <p className="text-sm leading-relaxed">{step.content as string}</p>
                ) : (
                  <ul className="space-y-2">
                    {(step.content as string[]).map((item, i) => (
                      <li key={i} className="flex gap-3 text-sm">
                        <span className={cn("font-bold shrink-0 mt-0.5", step.labelColor)}>→</span>
                        <span className="leading-relaxed">{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Card>
        ) : null
      )}

      {/* Trust loss moments */}
      {report.trust_loss_moments && report.trust_loss_moments.length > 0 && (
        <Card className="p-6 border-2 border-rose-500/40 bg-rose-500/5">
          <div className="flex items-start gap-4">
            <div className="h-9 w-9 rounded-[8px] bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="flex-1 space-y-3">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-rose-600 dark:text-rose-400">
                  TRUST LOSS MOMENTS
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Specific moments where the investor's confidence in you dropped
                </p>
              </div>
              <div className="space-y-3">
                {report.trust_loss_moments.map((m: any, i: number) => (
                  <div
                    key={i}
                    className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-3 space-y-1.5"
                  >
                    <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 italic">
                      "{m.trigger}"
                    </p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      <span className="font-bold text-foreground/70">Why it hurt: </span>
                      {m.reason}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Next focus */}
      {(report.next_session_focus || report.next_session_strategy) && (
        <Card className="p-5 border border-primary/30 bg-primary/5">
          <div className="flex items-start gap-3">
            <Zap className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-primary mb-1">
                Before Your Next Session
              </p>
              <p className="text-sm leading-relaxed">
                {report.next_session_focus || report.next_session_strategy}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* ── SECTION: Verbal Forensics ─────────────────────────────────────────── */}
      {report.verbal_forensics && Object.keys(report.verbal_forensics).length > 0 && (
        <Card className="p-6 border-2 border-blue-500/30 bg-blue-500/5">
          <div className="flex items-start gap-4">
            <div className="h-9 w-9 rounded-[8px] bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0 text-sm font-black">
              %
            </div>
            <div className="flex-1 space-y-4">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
                  VERBAL FORENSICS
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  What your speech patterns revealed to the investor
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {report.verbal_forensics.filler_density !== undefined && (
                  <div className="p-3 rounded-lg bg-card border space-y-0.5">
                    <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                      Filler Density
                    </p>
                    <p
                      className={cn(
                        "text-xl font-black",
                        report.verbal_forensics.filler_density > 5
                          ? "text-red-500"
                          : report.verbal_forensics.filler_density > 2
                          ? "text-amber-500"
                          : "text-emerald-500"
                      )}
                    >
                      {report.verbal_forensics.filler_density?.toFixed(1)}
                      <span className="text-xs font-normal text-muted-foreground ml-1">/exchange</span>
                    </p>
                  </div>
                )}
                {report.verbal_forensics.hedge_count !== undefined && (
                  <div className="p-3 rounded-lg bg-card border space-y-0.5">
                    <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                      Hedges Used
                    </p>
                    <p
                      className={cn(
                        "text-xl font-black",
                        report.verbal_forensics.hedge_count > 6
                          ? "text-red-500"
                          : report.verbal_forensics.hedge_count > 3
                          ? "text-amber-500"
                          : "text-emerald-500"
                      )}
                    >
                      {report.verbal_forensics.hedge_count}
                      <span className="text-xs font-normal text-muted-foreground ml-1">phrases</span>
                    </p>
                  </div>
                )}
                {report.verbal_forensics.precision_ratio !== undefined && (
                  <div className="p-3 rounded-lg bg-card border space-y-0.5">
                    <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                      Answer Precision
                    </p>
                    <p
                      className={cn(
                        "text-xl font-black",
                        report.verbal_forensics.precision_ratio > 0.6
                          ? "text-emerald-500"
                          : report.verbal_forensics.precision_ratio > 0.3
                          ? "text-amber-500"
                          : "text-red-500"
                      )}
                    >
                      {Math.round((report.verbal_forensics.precision_ratio || 0) * 100)}
                      <span className="text-xs font-normal text-muted-foreground ml-1">% specific</span>
                    </p>
                  </div>
                )}
                {report.verbal_forensics.silence_fills !== undefined && (
                  <div className="p-3 rounded-lg bg-card border space-y-0.5">
                    <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                      Silence Fills
                    </p>
                    <p
                      className={cn(
                        "text-xl font-black",
                        report.verbal_forensics.silence_fills > 3
                          ? "text-red-500"
                          : report.verbal_forensics.silence_fills > 1
                          ? "text-amber-500"
                          : "text-emerald-500"
                      )}
                    >
                      {report.verbal_forensics.silence_fills}
                      <span className="text-xs font-normal text-muted-foreground ml-1">times</span>
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </Card>
      )}

      <AdvisorCrossSell context="simulation" />

      {/* CTAs */}
      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <Button size="lg" className="flex-1 gap-2" onClick={onReset}>
          <RefreshCw className="h-4 w-4" /> Run Another Session
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="flex-1 gap-2"
          onClick={() => (window.location.href = "/dashboard")}
        >
          Dashboard <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
