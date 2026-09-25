import { useState, useEffect, useCallback, useRef } from "react";
import {
  Zap, Loader2, CheckCircle, CheckCircle2, AlertCircle, Target, Mail, RefreshCw, ChevronRight,
  Brain, Flame, Shield, Star, TrendingUp, Users, ArrowRight, Download,
  Lock, UserPlus, BarChart3, Activity, Award, Eye, BookOpen, Compass, Clock, MessageCircle,
} from "lucide-react";
import agent0Visual from "@/assets/agent0-visual.png";
const visualImg = agent0Visual;
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { HowToButton } from "@/components/ui/HowToButton";
import AdvisorCrossSell from "@/components/advisor/AdvisorCrossSell";

// ═══════════════════════════════════════════════════════════════════
// FILE: Agent0Page.tsx
// PURPOSE: Founder DNA assessment — multi-screen quiz that produces a deep psychological founder report
// KEY SECTIONS: (auto-generated — grep "SECTION:" to find line numbers)
//   • Type definitions (Choice, Question, Level, Report, etc.)
//   • ReportCard sub-component
//   • SignUpGate sub-component
//   • Component state declarations
//   • Data fetching / API calls (load levels, check existing report, poll for report)
//   • Answer submission handler (submitAssessment)
//   • Answer navigation handler (handleAnswer)
//   • Report generation / sign-up handlers
//   • Start screen render
//   • Stage selection screen render
//   • Level intro screen render
//   • Question screen render
//   • Voice capture screen render
//   • Sign-up gate screen render
//   • Processing screen render
//   • Report screen render
// EXTERNAL DEPS: apiClient (/agent0/*), useAuthStore, react-router-dom navigate, lucide-react
// ═══════════════════════════════════════════════════════════════════

// ── SECTION: Type Definitions ─────────────────────────────────────────────────

interface Choice {
  id: string;
  label: string;
  weight: number;
}

interface Question {
  id: number;
  level: number;
  level_label: string;
  text: string;
  humor_note?: string;
  is_open_ended?: boolean;
  is_dynamic_pushback?: boolean;
  text_fetched?: boolean;
  choices: Choice[];
}

interface Level {
  level: number;
  label: string;
  emoji: string;
  tagline: string;
  description: string;
  questions: Question[];
}

interface FamousMirror {
  person: string;
  role?: string;
  connection?: string;
  note?: string;
  the_parallel?: string;
}

interface AntiMirror {
  person: string;
  role?: string;
  the_warning?: string;
}

interface LevelInsights {
  ignition?: string;
  build?: string;
  raise?: string;
  legacy?: string;
}

interface BrutalCheck {
  claim_vs_reality?: string;
  conviction_test?: string[];
  assumption_risk?: string;
}

interface Report {
  session_id: string;
  archetype: string;
  archetype_tag?: string;
  // DNA Character fields
  dna_portrait?: string;
  core_drive?: string;
  decision_engine?: string;
  relationship_with_failure?: string;
  what_they_optimize_for?: string;
  the_thing_they_wont_say?: string;
  primary_fracture?: string;
  avoidance_pattern?: string;
  immediate_move?: string;
  six_month_test?: string;
  the_question_to_sit_with?: string;
  investor_lens?: string;
  // Legacy fields (backwards compat)
  headline?: string;
  opening_hook?: string;
  superpower?: string;
  shadow?: string;
  unspoken_reality?: string;
  logic_fracture?: string;
  avoidance_tax?: string;
  expert_contrast?: string;
  famous_mirror?: FamousMirror | null;
  anti_mirror?: AntiMirror | null;
  unlock?: string;
  level_insights?: LevelInsights | null;
  strengths: string[];
  blind_spots: string[];
  investor_match?: string;
  readiness_score?: number;
  dimension_scores?: any;
  brutal_check?: BrutalCheck | null;
  next_steps: string[];
  status?: string;
}

// ── SECTION: Screen Enum ──────────────────────────────────────────────────────

type Screen =
  | "start"
  | "stage_selection"
  | "level_intro"
  | "question"
  | "voice_capture"
  | "signup_gate"
  | "processing"
  | "report";

// ── SECTION: ReportCard Sub-Component ────────────────────────────────────────

function ReportCard({ report, onRetake, isLoggedIn }: {
  report: Report;
  onRetake?: () => void;
  isLoggedIn?: boolean;
}) {
  const BLIND_SPOT_TOOL_MAP: Record<string, { label: string; href: string }> = {
    "narrative": { label: "Deck Master", href: "/deck/build" },
    "story":     { label: "Deck Master", href: "/deck/build" },
    "pitch":     { label: "Pitch Master", href: "/pitch" },
    "investor":  { label: "Investor Discovery", href: "/investors" },
    "market":    { label: "Deck Doctor", href: "/deck/review" },
    "financial": { label: "Agent Toolbox", href: "/toolbox" },
    "team":      { label: "Simulation", href: "/simulation" },
    "execution": { label: "Simulation", href: "/simulation" },
    "traction":  { label: "Simulation", href: "/simulation" },
  };

  function toolForBlindSpot(bs: string) {
    const l = bs.toLowerCase();
    for (const [k, t] of Object.entries(BLIND_SPOT_TOOL_MAP)) if (l.includes(k)) return t;
    return null;
  }

  const handleDownload = () => {
    const portrait = report.dna_portrait || report.opening_hook || "";
    const paragraphs = portrait.split("\n").filter(Boolean).map(p =>
      `<p>${p}</p>`
    ).join("");

    const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/>
<title>Founder DNA — ${report.archetype}</title>
<style>
  *{box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,sans-serif;max-width:760px;margin:56px auto;padding:0 40px;color:#111;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .label{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.14em;color:#9ca3af;margin:0 0 6px}
  .archetype{font-size:44px;font-weight:900;margin:0 0 6px;letter-spacing:-0.02em;line-height:1.1}
  .tag{font-size:17px;color:#6b7280;font-style:italic;margin:0 0 40px}
  .section-title{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.14em;color:#9ca3af;margin:32px 0 10px;padding-top:24px;border-top:1px solid #f0f0f0}
  .section-title:first-of-type{border-top:none;padding-top:0}
  p{font-size:15px;line-height:1.8;color:#374151;margin:0 0 16px}
  .portrait p{font-size:16px;line-height:1.9;color:#111}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:16px 0}
  .card{background:#f9f9f9;border-radius:10px;padding:20px 22px}
  .card-label{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:#9ca3af;margin:0 0 8px}
  .optimize{font-size:20px;font-weight:800;color:#111;margin:0}
  .mirror{background:#fef9ec;border:2px solid #F5C518;border-radius:12px;padding:24px 28px;margin:16px 0}
  .mirror-name{font-size:28px;font-weight:900;margin:0 0 4px}
  .mirror-role{font-size:13px;color:#6b7280;margin:0 0 14px}
  .mirror-conn{font-style:italic;border-left:3px solid #F5C518;padding-left:14px;font-size:14px;color:#374151}
  .fracture{background:#fff5f5;border-left:4px solid #ef4444;padding:20px 24px;border-radius:0 10px 10px 0;margin:8px 0}
  .strength{color:#059669;font-size:14px;margin:4px 0}
  .blind{color:#dc2626;font-size:14px;margin:4px 0}
  .moves{background:#111;color:#fff;border-radius:14px;padding:28px 32px;margin:16px 0}
  .move-label{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;opacity:.45;margin:0 0 6px}
  .move-text{font-size:16px;font-weight:600;line-height:1.6;margin:0 0 20px}
  .question{background:#fef9ec;border-radius:12px;padding:22px 26px;margin:16px 0;font-style:italic;font-size:16px;color:#111;font-weight:600;line-height:1.7}
  .footer{margin-top:60px;padding-top:14px;border-top:1px solid #f0f0f0;font-size:11px;color:#9ca3af;display:flex;justify-content:space-between}
  @media print{body{margin:0;padding:28px}@page{margin:1.5cm}}
</style></head><body>

<div class="label">Founder DNA Report</div>
<h1 class="archetype">${report.archetype}</h1>
${report.archetype_tag ? `<p class="tag">${report.archetype_tag}</p>` : ""}

<div class="section-title">Character Portrait</div>
<div class="portrait">${paragraphs}</div>

<div class="grid2">
  ${report.core_drive ? `<div class="card"><div class="card-label">Core Drive</div><p style="margin:0">${report.core_drive}</p></div>` : ""}
  ${report.decision_engine ? `<div class="card"><div class="card-label">Decision Engine</div><p style="margin:0">${report.decision_engine}</p></div>` : ""}
  ${report.relationship_with_failure ? `<div class="card"><div class="card-label">Relationship with Failure</div><p style="margin:0">${report.relationship_with_failure}</p></div>` : ""}
  ${report.what_they_optimize_for ? `<div class="card"><div class="card-label">What You Optimise For</div><p class="optimize">${report.what_they_optimize_for}</p></div>` : ""}
</div>

${report.the_thing_they_wont_say ? `<div class="section-title">The Thing You Won't Say</div><div class="fracture">${report.the_thing_they_wont_say}</div>` : ""}

${report.famous_mirror ? `
<div class="section-title">DNA Mirror</div>
<div class="mirror">
  <div class="mirror-name">${report.famous_mirror.person}</div>
  ${report.famous_mirror.role ? `<div class="mirror-role">${report.famous_mirror.role}</div>` : ""}
  ${report.famous_mirror.connection ? `<p class="mirror-conn">"${report.famous_mirror.connection}"</p>` : ""}
  ${(report.famous_mirror as any).the_parallel ? `<p style="margin-top:12px;font-size:14px">${(report.famous_mirror as any).the_parallel}</p>` : report.famous_mirror.note ? `<p style="margin-top:12px;font-size:14px">${report.famous_mirror.note}</p>` : ""}
</div>` : ""}

${report.primary_fracture ? `<div class="section-title">Primary Fracture</div><div class="fracture">${report.primary_fracture}</div>` : ""}

${report.strengths?.length ? `<div class="section-title">Core Strengths</div>${report.strengths.map(s => `<p class="strength">✓ ${s}</p>`).join("")}` : ""}
${report.blind_spots?.length ? `<div class="section-title">Blind Spots</div>${report.blind_spots.map(b => `<p class="blind">· ${b}</p>`).join("")}` : ""}

${(report.immediate_move || report.six_month_test) ? `
<div class="moves">
  ${report.immediate_move ? `<div class="move-label">Your Immediate Move</div><p class="move-text">${report.immediate_move}</p>` : ""}
  ${report.six_month_test ? `<div class="move-label">6-Month Test</div><p class="move-text" style="margin:0">${report.six_month_test}</p>` : ""}
</div>` : ""}

${report.the_question_to_sit_with ? `<div class="section-title">The Question to Sit With</div><div class="question">"${report.the_question_to_sit_with}"</div>` : ""}

${(report.investor_lens || report.investor_match) ? `<div class="section-title">Investor Lens</div><p>${report.investor_lens || report.investor_match}</p>` : ""}

<div class="footer">
  <span>VenturePrep Founder DNA</span>
  <span>${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span>
</div>
</body></html>`;

    const w = window.open("", "_blank");
    if (w) { w.document.write(html); w.document.close(); setTimeout(() => w.print(), 600); }
  };

  // Detect new-format report (has dna_portrait) vs legacy
  const isNewFormat = !!(report.dna_portrait || report.core_drive);
  const portrait = report.dna_portrait || report.opening_hook;
  const primaryFracture = report.primary_fracture || report.logic_fracture;
  const investorText = report.investor_lens || report.investor_match;
  const immediateAction = report.immediate_move || report.unlock;

  return (
    <div className="max-w-3xl mx-auto space-y-0 animate-fade-in pb-20">

      {/* ══ COVER ══════════════════════════════════════════════════════════ */}
      <div className="py-14 text-center space-y-5 border-b border-border/30">
        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
          Founder DNA Report
        </span>
        <h1 className="font-sans text-5xl sm:text-6xl font-black tracking-tight leading-none">
          {report.archetype}
        </h1>
        {report.archetype_tag && (
          <p className="text-xl text-muted-foreground italic font-light max-w-lg mx-auto leading-relaxed">
            {report.archetype_tag}
          </p>
        )}
      </div>

      {/* ══ DNA PORTRAIT — centrepiece ══════════════════════════════════════ */}
      {portrait && (
        <div className="py-12 space-y-4 border-b border-border/20">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            Character Portrait
          </p>
          <div className="space-y-5">
            {portrait.split("\n").filter(Boolean).map((para, i) => (
              <p key={i} className="text-[17px] leading-[1.85] text-foreground font-normal">
                {para}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* ══ CHARACTER THREADS ═══════════════════════════════════════════════ */}
      {(report.core_drive || report.decision_engine || report.relationship_with_failure || report.what_they_optimize_for) && (
        <div className="py-12 space-y-6 border-b border-border/20">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            Character Threads
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            {report.core_drive && (
              <div className="p-6 rounded-[8px] bg-secondary/30 border border-border/30 space-y-3">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">Core Drive</span>
                <p className="text-sm leading-relaxed text-foreground">{report.core_drive}</p>
              </div>
            )}
            {report.decision_engine && (
              <div className="p-6 rounded-[8px] bg-secondary/30 border border-border/30 space-y-3">
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">Decision Engine</span>
                <p className="text-sm leading-relaxed text-foreground">{report.decision_engine}</p>
              </div>
            )}
            {report.relationship_with_failure && (
              <div className="p-6 rounded-[8px] bg-secondary/30 border border-border/30 space-y-3">
                <span className="text-[10px] font-black uppercase tracking-wider text-purple-600 dark:text-purple-400">Relationship with Failure</span>
                <p className="text-sm leading-relaxed text-foreground">{report.relationship_with_failure}</p>
              </div>
            )}
            {report.what_they_optimize_for && (
              <div className="p-6 rounded-[8px] bg-primary/5 border border-primary/20 flex flex-col justify-center space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-primary">What You Optimise For</span>
                <p className="font-sans text-xl font-black text-foreground leading-tight">{report.what_they_optimize_for}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ THE THING THEY WON'T SAY ════════════════════════════════════════ */}
      {report.the_thing_they_wont_say && (
        <div className="py-12 border-b border-border/20 space-y-4">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            The Thing You Won't Say
          </p>
          <div className="p-7 rounded-[8px] bg-foreground/[0.03] border border-foreground/10">
            <p className="text-base leading-relaxed text-foreground">{report.the_thing_they_wont_say}</p>
          </div>
        </div>
      )}

      {/* ══ DNA MIRROR & ANTI-MIRROR ════════════════════════════════════════ */}
      {(report.famous_mirror || report.anti_mirror) && (
        <div className="py-12 border-b border-border/20 space-y-8">
          {report.famous_mirror && (
            <div className="space-y-5">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
                DNA Mirror (Success Path)
              </p>
              <div className="p-7 rounded-[8px] border-2 border-primary/30 bg-primary/[0.03] space-y-4">
                <div>
                  <p className="font-sans text-4xl font-black">{report.famous_mirror.person}</p>
                  {report.famous_mirror.role && (
                    <p className="text-sm text-muted-foreground mt-1">{report.famous_mirror.role}</p>
                  )}
                </div>
                {report.famous_mirror.connection && (
                  <div className="border-l-4 border-primary pl-5">
                    <p className="text-base italic text-foreground">"{report.famous_mirror.connection}"</p>
                  </div>
                )}
                {(report.famous_mirror.the_parallel || report.famous_mirror.note) && (
                  <p className="text-sm leading-relaxed text-muted-foreground mt-4 border-t border-primary/10 pt-4">
                    <span className="font-bold text-primary mr-2">The Parallel:</span>
                    {report.famous_mirror.the_parallel || report.famous_mirror.note}
                  </p>
                )}
              </div>
            </div>
          )}

          {report.anti_mirror && (
            <div className="space-y-5">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
                Anti-Mirror (Failure Path)
              </p>
              <div className="p-7 rounded-[8px] border-2 border-rose-500/30 bg-rose-500/[0.03] space-y-4">
                <div>
                  <p className="font-sans text-3xl font-black text-rose-600 dark:text-rose-500">{report.anti_mirror.person}</p>
                  {report.anti_mirror.role && (
                    <p className="text-sm text-muted-foreground mt-1">{report.anti_mirror.role}</p>
                  )}
                </div>
                {report.anti_mirror.the_warning && (
                  <div className="border-l-4 border-rose-500 pl-5">
                    <p className="text-sm leading-relaxed text-rose-900 dark:text-rose-200">
                      <span className="font-bold uppercase tracking-wider text-[10px] block mb-2 opacity-60">The Warning</span>
                      {report.anti_mirror.the_warning}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ FRACTURES ═══════════════════════════════════════════════════════ */}
      {(primaryFracture || report.avoidance_pattern || report.avoidance_tax) && (
        <div className="py-12 border-b border-border/20 space-y-5">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            The Fractures
          </p>
          {primaryFracture && (
            <div className="p-6 rounded-[8px] border border-rose-500/25 bg-rose-500/[0.04] space-y-2">
              <p className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">Primary Fracture</p>
              <p className="text-sm leading-relaxed text-foreground">{primaryFracture}</p>
            </div>
          )}
          {(report.avoidance_pattern || report.avoidance_tax) && (
            <div className="p-5 rounded-[8px] border border-orange-500/20 bg-orange-500/[0.04] flex items-start gap-3">
              <AlertCircle className="h-4 w-4 text-orange-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-orange-600 dark:text-orange-400 mb-1">Avoidance Pattern</p>
                <p className="text-sm text-foreground">{report.avoidance_pattern || report.avoidance_tax}</p>
              </div>
            </div>
          )}
          {report.expert_contrast && !isNewFormat && (
            <div className="p-6 rounded-[8px] bg-secondary/30 border border-border/30 space-y-2">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">World-Class Contrast</p>
              <p className="text-sm leading-relaxed text-foreground">{report.expert_contrast}</p>
            </div>
          )}
        </div>
      )}

      {/* ══ STRENGTHS & BLIND SPOTS ═════════════════════════════════════════ */}
      {(report.strengths?.length > 0 || report.blind_spots?.length > 0) && (
        <div className="py-12 border-b border-border/20 space-y-5">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            Strengths & Blind Spots
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            {report.strengths?.length > 0 && (
              <div className="space-y-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Core Strengths</p>
                <ul className="space-y-3">
                  {report.strengths.map((s, i) => (
                    <li key={i} className="flex gap-2.5 text-sm text-foreground leading-relaxed">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {report.blind_spots?.length > 0 && (
              <div className="space-y-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">Blind Spots</p>
                <ul className="space-y-3">
                  {report.blind_spots.map((b, i) => {
                    const tool = toolForBlindSpot(b);
                    return (
                      <li key={i} className="space-y-1">
                        <div className="flex gap-2.5 text-sm text-foreground leading-relaxed">
                          <AlertCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </div>
                        {tool && (
                          <button onClick={() => window.location.href = tool.href}
                            className="ml-6.5 text-[11px] font-bold text-primary hover:underline underline-offset-2 flex items-center gap-1">
                            <ChevronRight className="h-3 w-3" /> Work on this →
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ BRUTAL CHECK ════════════════════════════════════════════════════ */}
      {report.brutal_check && (
        <div className="py-12 border-b border-border/20 space-y-5">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            Investor Due Diligence
          </p>
          <div className="p-7 rounded-[8px] border-2 border-rose-500/20 bg-rose-500/[0.03] space-y-6">
            <p className="text-xs text-muted-foreground italic">What a sharp investor finds when they go past your pitch.</p>
            {report.brutal_check.claim_vs_reality && (
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">Claim vs. Reality</p>
                <p className="text-sm leading-relaxed text-foreground">{report.brutal_check.claim_vs_reality}</p>
              </div>
            )}
            {report.brutal_check.conviction_test?.length > 0 && (
              <div className="space-y-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-orange-600 dark:text-orange-400">Questions You Must Be Able to Answer</p>
                <ol className="space-y-3">
                  {report.brutal_check.conviction_test.map((q, i) => (
                    <li key={i} className="flex gap-3 text-sm">
                      <span className="font-black text-rose-500 shrink-0">{i + 1}.</span>
                      <span className="leading-relaxed italic text-foreground">"{q}"</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {report.brutal_check.assumption_risk && (
              <div className="p-4 rounded-[8px] bg-rose-500/10 border border-rose-500/20 space-y-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">Core Assumption Risk</p>
                <p className="text-sm text-foreground">{report.brutal_check.assumption_risk}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ THE MOVES ═══════════════════════════════════════════════════════ */}
      {(immediateAction || report.six_month_test) && (
        <div className="py-12 border-b border-border/20 space-y-5">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            The Moves
          </p>
          <div className="p-7 rounded-[8px] bg-foreground text-background space-y-6">
            {immediateAction && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider opacity-40">Immediate Move</p>
                <p className="text-lg font-semibold leading-relaxed">{immediateAction}</p>
              </div>
            )}
            {report.six_month_test && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider opacity-40">6-Month Test</p>
                <p className="text-base font-medium leading-relaxed opacity-80">{report.six_month_test}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ THE QUESTION ════════════════════════════════════════════════════ */}
      {report.the_question_to_sit_with && (
        <div className="py-12 border-b border-border/20 space-y-4">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            The Question to Sit With
          </p>
          <div className="p-8 rounded-[8px] border border-primary/20 bg-primary/[0.03]">
            <p className="font-sans text-xl font-bold italic leading-relaxed text-foreground">
              "{report.the_question_to_sit_with}"
            </p>
          </div>
        </div>
      )}

      {/* ══ INVESTOR LENS ═══════════════════════════════════════════════════ */}
      {investorText && (
        <div className="py-12 border-b border-border/20 space-y-4">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            Investor Lens
          </p>
          <p className="text-sm leading-relaxed text-foreground">{investorText}</p>
          {isLoggedIn && (
            <Button size="sm" variant="outline" className="gap-2 mt-2" onClick={() => window.location.href = "/investors"}>
              <Users className="h-4 w-4" /> Browse Matched Investors
            </Button>
          )}
        </div>
      )}

      {isLoggedIn && (
        <div className="pt-10">
          <AdvisorCrossSell context="agent0" />
        </div>
      )}

      {/* ══ CTA ROW ═════════════════════════════════════════════════════════ */}
      <div className="pt-10 flex flex-col sm:flex-row gap-3">
        {isLoggedIn ? (
          <Button size="lg" className="flex-1 gap-2" style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }} onClick={() => window.location.href = "/project"}>
            <ArrowRight className="h-4 w-4" /> Next Step: Build Your Startup Vault
          </Button>
        ) : (
          <Button size="lg" className="flex-1 gap-2"
            style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}
            onClick={() => window.location.href = "/login?signup=1"}>
            <UserPlus className="h-4 w-4" /> Save Report — Create Free Account
          </Button>
        )}
        <Button variant="outline" size="lg" className="gap-2" onClick={handleDownload}>
          <Download className="h-4 w-4" /> Download
        </Button>
        {onRetake && (
          <Button variant="outline" size="lg" className="gap-2" onClick={onRetake}>
            <RefreshCw className="h-4 w-4" /> Retake
          </Button>
        )}
      </div>
    </div>
  );
}

// ── SECTION: SignUpGate Sub-Component ────────────────────────────────────────

function SignUpGate({ onSignUpStarted, onSubmitAnonymous, submitting }: {
  onSignUpStarted: () => void;
  onSubmitAnonymous: (email: string) => void;
  submitting: boolean;
}) {
  const [email, setEmail] = useState("");
  const { toast } = useToast();

  const handleAnon = () => {
    if (!email.trim() || !email.includes("@")) {
      toast({ title: "Enter a valid email to receive your report", variant: "destructive" });
      return;
    }
    onSubmitAnonymous(email.trim());
  };

  return (
    <div className="max-w-lg mx-auto py-12 animate-fade-in space-y-8">
      <div className="text-center space-y-4">
        <div className="h-20 w-20 rounded-[8px] bg-emerald-500/10 flex items-center justify-center mx-auto">
          <CheckCircle className="h-10 w-10 text-emerald-500" />
        </div>
        <h1 className="font-sans text-3xl font-black">Assessment Complete!</h1>
        <p className="text-muted-foreground leading-relaxed max-w-sm mx-auto">
          Your Founder DNA Report is ready to generate. Create a free account to save it permanently — or enter your email for a one-time report.
        </p>
      </div>

      {/* Sign Up CTA — primary */}
      <Card className="p-7 space-y-5 border-2 border-primary/30 bg-primary/5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center shrink-0">
            <UserPlus className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="font-semibold text-foreground">Create your free account</p>
            <p className="text-xs text-muted-foreground">Save your report · Access full toolkit · Track progress</p>
          </div>
        </div>

        <ul className="space-y-2">
          {[
            "Your DNA report saved to your profile forever",
            "Full Investor Database — 40+ matched investors",
            "Deck Doctor, Simulation, AI Prompt Library",
            "Download your report anytime from your dashboard",
          ].map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-foreground">
              <CheckCircle className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
              {item}
            </li>
          ))}
        </ul>

        <Button
          size="lg"
          className="w-full gap-2"
          style={{ background: "hsl(var(--accent))", color: "#000", boxShadow: "0 4px 16px hsl(46 91% 53% / 0.4)" }}
          onClick={onSignUpStarted}
        >
          <UserPlus className="h-5 w-5" />
          Sign Up Free — Generate My Report
        </Button>
      </Card>

      {/* Divider */}
      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-border" />
        <span className="text-xs text-muted-foreground">or continue without an account</span>
        <div className="flex-1 h-px bg-border" />
      </div>

      {/* Anonymous email option */}
      <Card className="p-6 space-y-4">
        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Mail className="h-4 w-4 text-muted-foreground" />
          Email me the report (one-time, no account)
        </p>
        <div className="flex gap-2">
          <Input
            type="email"
            placeholder="you@startup.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleAnon()}
            className="flex-1"
          />
          <Button onClick={handleAnon} disabled={submitting || !email.trim()} size="sm" className="gap-2 shrink-0">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
            {submitting ? "Generating..." : "Generate"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">No spam. No account required. Report won't be saved after this session.</p>
      </Card>
    </div>
  );
}


// ── SECTION: Component State Declarations ────────────────────────────────────

const REPORT_CACHE_KEY = "vp_dna_report_cache";

function getCachedReport(): Report | null {
  try {
    const raw = localStorage.getItem(REPORT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // Treat cache as stale after 10 minutes
    if (Date.now() - (parsed._ts || 0) > 10 * 60 * 1000) return null;
    return parsed.report as Report;
  } catch { return null; }
}

function setCachedReport(report: Report) {
  try { localStorage.setItem(REPORT_CACHE_KEY, JSON.stringify({ report, _ts: Date.now() })); } catch {}
}

export default function Agent0Page() {
  const { user } = useAuthStore();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // If URL has ?report=SESSION_ID, jump straight to that report
  const reportIdFromUrl = searchParams.get("report");

  const [screen, setScreen] = useState<Screen>("start");
  const [founderStage, setFounderStage] = useState<"idea" | "mvp" | "traction" | "seed">("idea");
  const [levels, setLevels] = useState<Level[]>([]);
  const [allQuestions, setAllQuestions] = useState<Question[]>([]);
  const [filteredQuestions, setFilteredQuestions] = useState<Question[]>([]);
  const [levelsReady, setLevelsReady] = useState(false);
  const [loadingStage, setLoadingStage] = useState<string | null>(null);

  const [collectedAnswers, setCollectedAnswers] = useState<{ question_id: number; choice_id?: string; text_answer?: string }[]>([]);
  const [voiceText, setVoiceText] = useState("");
  const [openEndedText, setOpenEndedText] = useState("");
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [currentLevelIdx, setCurrentLevelIdx] = useState(0);

  const [existingReport, setExistingReport] = useState<Report | null>(null);
  const [finalReport, setFinalReport] = useState<Report | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pollingSessionId, setPollingSessionId] = useState<string | null>(null);
  const [pollAttempts, setPollAttempts] = useState(0);

  // Use a ref so submitAssessment can be called from inside handleAnswer without
  // creating a circular dependency
  const collectedAnswersRef = useRef(collectedAnswers);
  useEffect(() => { collectedAnswersRef.current = collectedAnswers; }, [collectedAnswers]);

  // ── SECTION: Data Fetching / API Calls ───────────────────────────────────────
  // ── Load levels + check existing report ───────────────────────────────────
  useEffect(() => {
    setLevelsReady(true);

    // ── URL param: ?report=SESSION_ID — jump directly to that report ──────
    if (reportIdFromUrl) {
      // Show cached data instantly if available
      const cached = getCachedReport();
      if (cached && cached.session_id === reportIdFromUrl) {
        setFinalReport(cached);
        setScreen("report");
      }
      // Always fetch fresh from API
      apiClient.get<Report>(`/agent0/report/${reportIdFromUrl}`)
        .then(report => {
          if (report?.archetype && report.archetype !== "Processing...") {
            setCachedReport(report);
            setFinalReport(report);
            setScreen("report");
          }
        })
        .catch(() => {
          if (!cached) {
            toast({ title: "Couldn't load report", description: "Please refresh the page to try again.", variant: "destructive" });
          }
        });
      return;
    }

    if (user) {
      // Check for pending anonymous session to link
      const pendingSid = sessionStorage.getItem("vp_pending_session_id");
      if (pendingSid) {
        apiClient.post(`/agent0/link-session/${pendingSid}`)
          .then(() => {
            sessionStorage.removeItem("vp_pending_session_id");
            setPollingSessionId(pendingSid);
            setScreen("processing");
          })
          .catch(() => {
            sessionStorage.removeItem("vp_pending_session_id");
            setPollingSessionId(pendingSid);
            setScreen("processing");
          });
      } else {
        // Show cached report instantly, then refresh in background
        const cached = getCachedReport();
        if (cached) {
          setExistingReport(cached);
        }

        apiClient.get<Report>("/agent0/my-report")
          .then(report => {
            if (report?.archetype && report.archetype !== "Generating..." && report.archetype !== "Processing...") {
              setCachedReport(report);
              setExistingReport(report);
            }
          })
          .catch(() => {});
      }
    }
  }, [user, reportIdFromUrl]);

  // ── Poll for report ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!pollingSessionId || screen !== "processing") return;
    const interval = setInterval(async () => {
      try {
        const report = await apiClient.get<Report>(`/agent0/report/${pollingSessionId}`);
        if (report?.status === "completed" && report.archetype !== "Processing...") {
          clearInterval(interval);
          setCachedReport(report);
          setFinalReport(report);
          setScreen("report");
        } else {
          setPollAttempts(a => a + 1);
        }
      } catch {
        setPollAttempts(a => a + 1);
      }
    }, 3000);

    const timeout = setTimeout(() => {
      clearInterval(interval);
      toast({ title: "Still generating...", description: "Your report is taking longer than usual. Refresh in a minute." });
    }, 180_000);

    return () => { clearInterval(interval); clearTimeout(timeout); };
  }, [pollingSessionId, screen]);

  const totalQuestions = filteredQuestions.length;
  const currentQ = filteredQuestions[currentQIdx];
  const currentLevel = levels[currentLevelIdx];
  const progressPercent = totalQuestions > 0 ? (currentQIdx / totalQuestions) * 100 : 0;

  // ── SECTION: Answer Submission Handler (submitAssessment) ────────────────────
  // ── Core submit ───────────────────────────────────────────────────────────
  const submitAssessment = useCallback(async (emailToUse: string | null, answersToUse?: { question_id: number; choice_id?: string; text_answer?: string }[]) => {
    const answers = answersToUse ?? collectedAnswers;
    if (!answers || answers.length === 0) {
      toast({ title: "No answers found", description: "The assessment context was lost. Please retake the questions.", variant: "destructive" });
      return;
    }

    setSubmitting(true);
    // Use user email if logged in, otherwise use provided, otherwise null
    const finalEmail = user?.email || (emailToUse && emailToUse.trim() !== "" ? emailToUse.trim() : null);

    try {
      console.log("Submitting Agent 0 Session:", { email: finalEmail, answerCount: answers.length, stage: founderStage });
      const result = await apiClient.post<{ session_id: string; status: string }>(
        "/agent0/complete",
        { 
          email: finalEmail, 
          answers,
          founder_stage: founderStage,
          founder_voice_capture: voiceText
        },
        undefined,
        30_000,
      );
      
      // Clear any old session before setting the new one
      sessionStorage.removeItem("vp_pending_session_id");
      setPollingSessionId(result.session_id);
      if (!user) {
        // Only store for anonymous users so we can link after sign-up
        sessionStorage.setItem("vp_pending_session_id", result.session_id);
      }
      setPollAttempts(0);
      setScreen("processing");
    } catch (e: any) {
      console.error("Agent 0 Submission Error:", e);
      let detail = "Could not reach the server. Make sure the backend is running.";
      if (e?.detail) detail = String(e.detail);
      else if (e?.message) detail = String(e.message);
      
      toast({ 
        title: "Submission Failed", 
        description: `Backend error: ${detail}. Your progress is saved locally — try again in a moment.`, 
        variant: "destructive" 
      });
    } finally {
      setSubmitting(false);
    }
  }, [toast, user, collectedAnswers]);

  // ── SECTION: Question Navigation / Answer Handler ────────────────────────────
  // ── Answer handler (uses ref to avoid circular dep) ───────────────────────
  const handleAnswer = useCallback(
    (choiceId?: string, questionId?: number, textAnswer?: string) => {
      const qId = questionId ?? allQuestions[currentQIdx]?.id;
      const newAnswer = { 
        question_id: qId, 
        choice_id: choiceId,
        text_answer: textAnswer 
      };
      const updatedAnswers = [...collectedAnswersRef.current, newAnswer];
      setCollectedAnswers(updatedAnswers);
      setOpenEndedText(""); // Clear for next potential open question

      const nextIdx = currentQIdx + 1;

      const proceedToNext = (q: Question, currentLevels = levels, currentLevelIdxValue = currentLevelIdx) => {
        const nextLevel = currentLevels.findIndex(l => l.level === q.level);
        if (nextLevel !== -1 && nextLevel !== currentLevelIdxValue) {
          setCurrentLevelIdx(nextLevel);
          setCurrentQIdx(nextIdx);
          setScreen("level_intro");
        } else {
          setCurrentQIdx(nextIdx);
          setScreen("question");
        }
      };

      // 1. Check if this is the Q1 stage routing question (101, 201, 301, 401)
      const isQ1Routing = [101, 201, 301, 401].includes(qId);
      if (isQ1Routing && textAnswer) {
        setSubmitting(true);
        apiClient.post<{ path: string }>("/agent0/classify-routing", {
          stage: founderStage,
          answer: textAnswer
        })
          .then((res) => {
            const classifiedPath = res?.path || "market_thesis";
            // Fetch the updated dynamic level/question config
            return apiClient.get<Level[]>(`/agent0/levels?stage=${founderStage}&path=${classifiedPath}`);
          })
          .then((data) => {
            const newLevels = data ?? [];
            const newQuestions = newLevels.flatMap(l => l.questions);
            setLevels(newLevels);
            setAllQuestions(newQuestions);
            setFilteredQuestions(newQuestions);

            if (nextIdx >= newQuestions.length) {
              setScreen("voice_capture");
            } else {
              proceedToNext(newQuestions[nextIdx], newLevels, currentLevelIdx);
            }
          })
          .catch((err) => {
            console.error("Routing classification failed:", err);
            // Fallback: proceed to whatever question was next
            if (nextIdx >= filteredQuestions.length) {
              setScreen("voice_capture");
            } else {
              proceedToNext(filteredQuestions[nextIdx]);
            }
          })
          .finally(() => {
            setSubmitting(false);
          });
        return;
      }

      if (nextIdx >= filteredQuestions.length) {
        setScreen("voice_capture");
        return;
      }

      const nextQ = filteredQuestions[nextIdx];

      if (nextQ.is_dynamic_pushback && !nextQ.text_fetched) {
        setSubmitting(true);
        const formattedAnswers = updatedAnswers.map(a => {
           const q = filteredQuestions.find(fq => fq.id === a.question_id);
           const c = q?.choices.find(ch => ch.id === a.choice_id);
           return { question: q?.text, answer: c?.label || a.text_answer };
        });
        
        apiClient.post<{pushback: string}>("/agent0/generate-pushback", { stage: founderStage, answers: formattedAnswers })
          .then((res) => {
             const pushbackText = res?.pushback || nextQ.text;
             const updatedAll = [...allQuestions];
             const updatedFiltered = [...filteredQuestions];
             updatedFiltered[nextIdx] = { ...nextQ, text: pushbackText, text_fetched: true };
             
             const allIdx = allQuestions.findIndex(q => q.id === nextQ.id);
             if (allIdx >= 0) updatedAll[allIdx] = updatedFiltered[nextIdx];
             
             setAllQuestions(updatedAll);
             setFilteredQuestions(updatedFiltered);
             proceedToNext(updatedFiltered[nextIdx]);
          })
          .catch((e) => {
             console.error("Pushback generation error:", e);
             proceedToNext(nextQ);
          })
          .finally(() => setSubmitting(false));
          return;
      }

      proceedToNext(nextQ);
    },
    [currentQIdx, filteredQuestions.length, allQuestions, filteredQuestions, levels, currentLevelIdx, founderStage]
  );

  // ── SECTION: Sign-Up / Retake Handlers ───────────────────────────────────────
  // ── Sign up redirects to /login?signup=1 with answers stored in sessionStorage ─
  const handleSignUpStarted = useCallback(() => {
    // Save answers so after sign-up we can still process them
    sessionStorage.setItem("vp_pending_answers", JSON.stringify(collectedAnswersRef.current));
    navigate("/login?signup=1&from=agent0");
  }, [navigate]);

  // ── Retake ────────────────────────────────────────────────────────────────
  const handleRetake = useCallback(() => {
    // Clear all stale session state
    sessionStorage.removeItem("vp_pending_session_id");
    sessionStorage.removeItem("vp_pending_answers");
    setFinalReport(null);
    setCollectedAnswers([]);
    setCurrentQIdx(0);
    setCurrentLevelIdx(0);
    setPollingSessionId(null);
    setPollAttempts(0);
    setVoiceText("");
    setOpenEndedText("");
    setScreen("start");
  }, []);

  // ── SECTION: Start Screen Render ─────────────────────────────────────────────
  if (screen === "start") {
    return (
      <div className="max-w-5xl mx-auto w-full py-12 animate-fade-in flex flex-col md:flex-row items-center gap-12">
        <div className="flex-1 space-y-8 text-center md:text-left">
          <div className="space-y-4">
            <div className="flex items-center gap-3 flex-wrap justify-center md:justify-start">
              <span className="text-xs font-black uppercase tracking-widest text-primary/60 bg-primary/5 border border-primary/20 rounded-full px-3 py-1">Agent 0</span>
              <HowToButton agentId="agent0" size="sm" />
            </div>
            <h1 className="font-sans text-4xl sm:text-5xl font-black text-foreground leading-tight tracking-tight">
              Founder DNA
              <span className="block text-primary mt-1">Readiness Coach</span>
            </h1>
            <p className="text-xl text-muted-foreground leading-relaxed max-w-lg mx-auto md:mx-0">
              10 high-stakes scenario questions. 2 levels. One deep report that maps who you are as a founder, what you're avoiding, and what an investor would find when they dig past the pitch.
            </p>
          </div>

          <div className="bg-muted p-6 rounded-[8px] border text-sm text-foreground space-y-4 max-w-lg mx-auto md:mx-0 text-left shadow-sm">
            <div className="flex items-center gap-3">
              <Clock className="w-5 h-5 text-primary shrink-0" />
              <p>Takes about <strong>5-7 minutes</strong> to complete</p>
            </div>
            <div className="flex items-center gap-3">
              <Shield className="w-5 h-5 text-primary shrink-0" />
              <p>Identifies your <strong>Founder Archetype</strong> and Superpower</p>
            </div>
            <div className="flex items-center gap-3">
              <Target className="w-5 h-5 text-primary shrink-0" />
              <p>Unlocks personalized steps to fill funding gaps</p>
            </div>
          </div>

          {existingReport && (
            <div className="bg-primary/5 border border-primary/20 rounded-[8px] p-5 text-left max-w-lg mx-auto md:mx-0 space-y-4">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-widest text-primary">Your Previous Report</p>
                <p className="font-sans text-2xl font-black text-foreground">{existingReport.archetype}</p>
                {existingReport.archetype_tag && (
                  <p className="text-sm text-muted-foreground italic">{existingReport.archetype_tag}</p>
                )}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="flex-1 gap-2 border-primary/20 hover:bg-primary/10" onClick={() => { setFinalReport(existingReport); setScreen("report"); }}>
                  <Eye className="h-4 w-4" /> View Full Report
                </Button>
                <Button variant="outline" size="sm" className="flex-1 gap-2 border-primary/20 hover:bg-primary/10" onClick={() => {
                  const portrait = existingReport.dna_portrait || existingReport.opening_hook || "";
                  const lines = [
                    `FOUNDER DNA — ${existingReport.archetype}`,
                    existingReport.archetype_tag ? `"${existingReport.archetype_tag}"` : "",
                    ``,
                    portrait,
                    ``,
                    existingReport.core_drive ? `CORE DRIVE\n${existingReport.core_drive}` : "",
                    ``,
                    existingReport.the_thing_they_wont_say ? `THE THING YOU WON'T SAY\n${existingReport.the_thing_they_wont_say}` : "",
                    ``,
                    `STRENGTHS:`,
                    ...(existingReport.strengths ?? []).map(s => `• ${s}`),
                    ``,
                    `BLIND SPOTS:`,
                    ...(existingReport.blind_spots ?? []).map(b => `• ${b}`),
                    ``,
                    existingReport.immediate_move ? `IMMEDIATE MOVE\n${existingReport.immediate_move}` : "",
                    ``,
                    existingReport.the_question_to_sit_with ? `THE QUESTION TO SIT WITH\n"${existingReport.the_question_to_sit_with}"` : "",
                  ].filter(l => l !== "").join("\n");
                  const blob = new Blob([lines], { type: "text/plain" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `founder-dna-${existingReport.archetype.toLowerCase().replace(/\s/g, "-")}.txt`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}>
                  <Download className="h-4 w-4" /> Download
                </Button>
              </div>
            </div>
          )}

          <Button
            size="lg"
            className="w-full md:w-auto px-10 h-14 text-lg font-bold shadow-none min-w-[250px]"
            onClick={() => {
              if (!levelsReady) {
                toast({ title: "Module loading...", description: "Please wait a moment and try again." });
                return;
              }
              setCollectedAnswers([]);
              setCurrentQIdx(0);
              setCurrentLevelIdx(0);
              setScreen("stage_selection");
            }}
            disabled={!levelsReady}
          >
            {levelsReady ? (
              <>{existingReport ? "Retake Assessment" : "Start Assessment"} <ArrowRight className="h-5 w-5 ml-2" /></>
            ) : (
              <><Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading...</>
            )}
          </Button>
        </div>

        <div className="flex-1 w-full max-w-md mx-auto aspect-square rounded-[2rem] border bg-[#F5F5F0] dark:bg-card flex items-center justify-center p-8 shadow-none relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-white/20 to-transparent pointer-events-none z-10" />
          <img 
            src={visualImg} 
            alt="Agent 0 Visual" 
            className="w-full h-full object-contain filter drop-shadow-none group-hover:scale-105 transition-transform duration-700 mix-blend-multiply" 
          />
        </div>
      </div>
    );
  }

  // ── SECTION: Stage Selection Screen Render ───────────────────────────────────
  if (screen === "stage_selection") {
    const stages = [
      { id: "idea", label: "Idea Stage", desc: "Just a concept or deck", icon: "💡" },
      { id: "mvp", label: "MVP Stage", desc: "Prototype or beta live", icon: "🛠️" },
      { id: "traction", label: "Traction Stage", desc: "Active users/revenue", icon: "📈" },
      { id: "seed", label: "Scaling Stage", desc: "Seed/Series A ready", icon: "🚀" },
    ] as const;

    return (
      <div className="max-w-4xl mx-auto py-16 animate-fade-in text-center space-y-12">
        <div className="space-y-4">
          <h1 className="font-sans text-4xl font-black">Where is your startup?</h1>
          <p className="text-muted-foreground text-lg">We adjust Agent 0's dimensions based on your current depth.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 px-4">
          {stages.map(s => (
            <button
              key={s.id}
              onClick={async () => {
                setLoadingStage(s.id);
                try {
                  const data = await apiClient.get<Level[]>(`/agent0/levels?stage=${s.id}`);
                  setLevels(data ?? []);
                  setAllQuestions((data ?? []).flatMap(l => l.questions));
                  setFilteredQuestions((data ?? []).flatMap(l => l.questions));
                  setFounderStage(s.id);
                  setScreen("level_intro");
                } catch (err: any) {
                  console.error("Error loading stage questions:", err);
                  const errMsg = err?.detail || err?.message || JSON.stringify(err);
                  toast({
                    title: "Error loading stage",
                    description: `Could not load questions: ${errMsg}`,
                    variant: "destructive"
                  });
                } finally {
                  setLoadingStage(null);
                }
              }}
              disabled={loadingStage !== null}
              className={`flex flex-col items-center p-8 rounded-[2rem] border-2 transition-all text-center group shadow-sm hover:shadow-none active:scale-95 ${loadingStage === s.id ? "border-primary bg-primary/5 opacity-80" : "border-border/40 hover:border-accent hover:bg-accent/5"}`}
            >
              <span className="text-5xl mb-6 group-hover:scale-125 transition-transform duration-500">
                {loadingStage === s.id ? <Loader2 className="w-10 h-10 animate-spin text-primary" /> : s.icon}
              </span>
              <h3 className="font-sans font-bold text-xl mb-2">{s.label}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">{s.desc}</p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── SECTION: Level Intro Screen Render ───────────────────────────────────────
  if (screen === "level_intro" && currentLevel) {
    return (
      <div className="max-w-2xl mx-auto py-16 animate-fade-in">
        <div className="text-center space-y-8">
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Level {currentLevel.level} of {levels.length}
            </p>
            <div className="text-8xl drop-shadow-sm">{currentLevel.emoji}</div>
            <h1 className="font-sans text-4xl font-black">{currentLevel.label}</h1>
            <p className="text-primary font-semibold text-base">{currentLevel.tagline}</p>
            <p className="text-muted-foreground max-w-md mx-auto leading-relaxed">{currentLevel.description}</p>
          </div>

          <Button
            size="lg"
            className="gap-2 px-10"
            onClick={() => setScreen("question")}
          >
            Let's Go
            <ChevronRight className="h-4 w-4" />
          </Button>

          <Progress value={progressPercent} className="h-1.5 bg-muted/30" />
        </div>
      </div>
    );
  }

  // ── SECTION: Question Screen Render ──────────────────────────────────────────
  if (screen === "question" && currentQ) {
    return (
      <div className="max-w-2xl mx-auto py-8 animate-fade-in">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-semibold text-primary flex items-center gap-2">
            <span>{currentLevel?.emoji}</span>
            {currentLevel?.label}
          </span>
          <span className="text-sm text-muted-foreground bg-muted/60 px-3 py-1 rounded-full font-medium">
            {currentQIdx + 1} / {totalQuestions}
          </span>
        </div>
        <Progress value={progressPercent} className="mb-8 h-1.5 bg-muted/30" />

        <Card className="p-8 rounded-[8px] shadow-none border-primary/10">
          <h2 className="font-sans text-xl font-bold mb-3 leading-relaxed text-foreground">
            {currentQ.text}
          </h2>
          {currentQ.humor_note && (
            <p className="text-sm text-muted-foreground italic mb-6 border-l-2 border-primary/30 pl-3">
              {currentQ.humor_note}
            </p>
          )}
          <div className="space-y-4 mt-8">
            {currentQ.is_open_ended ? (
              <div className="space-y-4 animate-fade-in">
                <textarea
                  value={openEndedText}
                  onChange={e => setOpenEndedText(e.target.value)}
                  className="w-full min-h-[180px] p-5 rounded-[8px] bg-muted/30 border-2 border-border/40 focus:border-primary/50 focus:ring-0 text-base leading-relaxed resize-none transition-all outline-none"
                  placeholder="Type your response here..."
                  autoFocus
                />
                <div className="flex justify-end pt-2">
                  <Button 
                    onClick={() => handleAnswer(undefined, currentQ.id, openEndedText)}
                    disabled={!openEndedText.trim() || submitting}
                    className="h-12 px-8 rounded-[8px] text-base font-black bg-primary text-primary-foreground shadow-none shadow-primary/20 gap-2 transition-transform hover:scale-105 active:scale-95"
                  >
                    {submitting ? "Analyzing..." : "Confirm & Next"}
                    {!submitting && <ChevronRight className="h-5 w-5" />}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {currentQ.choices.map(choice => (
                  <Button
                    key={choice.id}
                    variant="outline"
                    disabled={submitting}
                    onClick={() => handleAnswer(choice.id, currentQ.id)}
                    className="w-full justify-start text-left h-auto py-5 px-6 text-sm font-medium border-2 hover:border-primary hover:bg-primary/5 transition-all duration-200 group rounded-[8px]"
                  >
                    <span className="text-primary font-black mr-4 text-base opacity-40 group-hover:opacity-100 shrink-0">
                      {choice.id}
                    </span>
                    <span className="whitespace-normal leading-relaxed">{choice.label}</span>
                  </Button>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>
    );
  }

  // ── SECTION: Voice Capture Screen Render ─────────────────────────────────────
  if (screen === "voice_capture") {
    return (
      <div className="max-w-2xl mx-auto py-16 animate-fade-in text-center space-y-10 px-4">
        <div className="h-20 w-20 rounded-3xl bg-accent/10 flex items-center justify-center mx-auto">
          <MessageCircle className="h-10 w-10 text-accent" />
        </div>
        <div className="space-y-4">
          <h1 className="font-sans text-3xl font-black">Speak Your Mind.</h1>
          <p className="text-muted-foreground text-lg leading-relaxed">
            The questions were specific, but startups are nuanced. Use this space to tell Agent 0 anything else about your vision, your struggle, or your "why".
          </p>
        </div>
        
        <Card className="p-6 border-accent/20 shadow-none">
          <textarea
            value={voiceText}
            onChange={e => setVoiceText(e.target.value)}
            className="w-full min-h-[220px] bg-transparent border-none focus:ring-0 text-lg leading-relaxed italic custom-scrollbar resize-none"
            placeholder="I believe we are building the first truly decentralized..."
          />
          <div className="pt-4 flex justify-end">
             <Button 
               size="lg" 
               className="gap-2 px-10 h-14 font-black shadow-none shadow-gold/20 bg-accent text-black hover:bg-accent-hover"
               disabled={submitting}
               onClick={() => {
                 setScreen("processing");
                 submitAssessment(user?.email || null, (collectedAnswersRef as any).current);
               }}
             >
               {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : "Generate DNA Report"}
               {!submitting && <ChevronRight className="h-5 w-5" />}
             </Button>
          </div>
        </Card>
        
        <p className="text-xs text-muted-foreground flex items-center justify-center gap-2">
          <Zap className="h-3 w-3 text-accent" />
          This transcript will be used to initialize your Founder Vault identity.
        </p>
      </div>
    );
  }

  // ── SECTION: Sign-Up Gate Screen Render ──────────────────────────────────────
  if (screen === "signup_gate") {
    return (
      <SignUpGate
        submitting={submitting}
        onSignUpStarted={handleSignUpStarted}
        onSubmitAnonymous={(email) => submitAssessment(email, collectedAnswers)}
      />
    );
  }

  // ── SECTION: Processing Screen Render ────────────────────────────────────────
  if (screen === "processing") {
    return (
      <div className="max-w-4xl mx-auto py-12 animate-fade-in flex flex-col md:flex-row gap-12">
        <div className="flex-1 space-y-8">
          <div className="space-y-4 text-center md:text-left">
            <div className="h-20 w-20 rounded-3xl bg-primary/10 flex items-center justify-center mx-auto md:ml-0">
              <Brain className="h-10 w-10 text-primary animate-pulse" />
            </div>
            <h1 className="font-sans text-4xl font-black">Analysing your DNA...</h1>
            <p className="text-muted-foreground leading-relaxed max-w-sm mx-auto md:ml-0">
              We're reading your answers, mapping your character threads, and writing your personal founder DNA report. ~30-40 seconds.
            </p>
          </div>

          <div className="space-y-3">
            {[
              { done: pollAttempts >= 2, label: "Reading your answer patterns..." },
              { done: pollAttempts >= 5, label: "Mapping founder archetype signals..." },
              { done: pollAttempts >= 8, label: "Building your character threads..." },
              { done: pollAttempts >= 12, label: "Writing your DNA portrait..." },
              { done: pollAttempts >= 16, label: "Finalising fractures & investor lens..." },
            ].map((step, i) => (
              <div key={i} className="flex items-center gap-3 text-sm">
                {step.done ? (
                  <CheckCircle className="h-4 w-4 text-emerald-500 shrink-0" />
                ) : i === Math.floor(pollAttempts / 3.5) ? (
                  <Loader2 className="h-4 w-4 text-primary animate-spin shrink-0" />
                ) : (
                  <div className="h-4 w-4 rounded-full border-2 border-muted shrink-0" />
                )}
                <span className={step.done ? "text-foreground font-medium" : "text-muted-foreground"}>{step.label}</span>
              </div>
            ))}
          </div>

          <div className="bg-muted p-4 rounded-[8px] border flex items-center gap-3 text-xs text-muted-foreground">
            <Clock className="h-4 w-4" />
            <span>Process usually completes in 20-40 seconds. Stay on this page.</span>
          </div>
        </div>

        {!user && (
          <div className="flex-1">
            <Card className="p-8 border-2 border-primary/20 bg-primary/5 space-y-6 shadow-none shadow-primary/5">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-2 py-1 rounded-md bg-primary text-[10px] font-black text-black uppercase tracking-widest">
                  Highly Recommended
                </div>
                <h2 className="text-2xl font-sans font-bold">Secure your results.</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Your report will be ready in seconds. Sign up now to save it to your dashboard and unlock the full VenturePrep toolkit.
                </p>
              </div>

              <ul className="space-y-3">
                {[
                  "Persistent storage of your DNA profile",
                  "Unlock Investor Database matches",
                  "Access Deck Doctor & VC Simulation",
                  "Download PDF/Text reports anytime"
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm">
                    <CheckCircle className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="space-y-4 pt-2">
                <Button 
                  size="lg" 
                  className="w-full gap-2 font-bold shadow-none shadow-gold/20" 
                  onClick={handleSignUpStarted}
                  style={{ background: "hsl(var(--accent))", color: "#000" }}
                >
                  <UserPlus className="h-5 w-5" />
                  Sign Up Free
                </Button>
                <div className="text-center">
                  <p className="text-[10px] text-muted-foreground">
                    Already have an account? <Link to="/login" className="text-primary font-bold hover:underline">Login</Link>
                  </p>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
    );
  }


  // ── SECTION: Report Screen Render ────────────────────────────────────────────
  if (screen === "report" && finalReport) {
    const reportIsEmpty = !finalReport.dna_portrait && !finalReport.core_drive && !finalReport.opening_hook && !finalReport.superpower;
    const handleRegenerate = async () => {
      if (!finalReport.session_id) return;
      try {
        setSubmitting(true);
        const result = await apiClient.post<Report>(`/agent0/sessions/${finalReport.session_id}/regenerate`, {}, undefined, 200_000);
        if (result && (result as any).dna_portrait) {
          setCachedReport(result as Report);
          setFinalReport(result as Report);
        } else {
          // Fallback: poll for result
          setPollingSessionId(finalReport.session_id);
          setPollAttempts(0);
          setScreen("processing");
        }
      } catch (e: any) {
        toast({ title: "Regeneration failed", description: e?.detail || "Could not restart report generation.", variant: "destructive" });
      } finally {
        setSubmitting(false);
      }
    };
    return (
      <div className="py-8">
        {reportIsEmpty && (
          <div className="max-w-3xl mx-auto mb-6 p-5 rounded-[8px] border border-amber-500/30 bg-amber-500/[0.06] flex items-center justify-between gap-4">
            <div>
              <p className="font-bold text-sm text-amber-700 dark:text-amber-400">Report content is incomplete</p>
              <p className="text-xs text-muted-foreground mt-0.5">The AI analysis didn't save correctly. Click regenerate to rebuild the full report from your existing answers.</p>
            </div>
            <Button size="sm" className="gap-2 shrink-0" onClick={handleRegenerate} disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Regenerate
            </Button>
          </div>
        )}
        <ReportCard
          report={finalReport}
          onRetake={handleRetake}
          isLoggedIn={!!user}
        />
      </div>
    );
  }

  // Fallback
  return (
    <div className="max-w-md mx-auto py-16 text-center space-y-4">
      <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
      <p className="text-muted-foreground">Loading assessment...</p>
    </div>
  );
}
