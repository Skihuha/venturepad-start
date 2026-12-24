// ═══════════════════════════════════════════════════════════════════
// FILE: simulation/SimulationLobby.tsx
// PURPOSE: Lobby screen — stage picker, investor persona grid, difficulty picker,
//          and the vault-brief modal that shows before entering the room
// KEY SECTIONS:
//   • SimulationLobbyProps interface
//   • Pre-meeting card (what the investor knows, the arc, focus from past meetings)
//   • Lobby render: what it is + example, 1 stage (what you'll be asked), 2 how to practise
//     (three presets, the rest folded), 3 investor (one picked already), how you're scored, Start
// ═══════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { OverlayPanel } from "@/components/ui/overlay-panel";
import {
  Target, Loader2, ArrowRight, MapPin, DollarSign,
  TrendingUp, CheckCircle2, Briefcase, GraduationCap, Swords, BookOpen, EyeOff, Users, History, ChevronDown,
} from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HowToButton } from "@/components/ui/HowToButton";
import { PitchExample } from "@/components/simulation/PitchExample";
import { HowYoureScored, WhatYoullBeAsked } from "@/components/simulation/SimGuide";
import { stageOptions, difficultyOptions } from "./simulationConstants";
import ObjectionPracticeDesk from "./ObjectionPracticeDesk";
import CreditCostBadge from "@/components/credits/CreditCostBadge";
import type { SimMemory, SimMode, SimStage } from "@/lib/sim-room";

// ── SECTION: Props Interface ──────────────────────────────────────────────────
interface SimulationLobbyProps {
  stageOptions: typeof stageOptions;
  difficultyOptions: typeof difficultyOptions;
  personas: any[];
  isLoadingPersonas: boolean;
  isPersonasError: boolean;
  selectedStage: string;
  setSelectedStage: (v: string) => void;
  selectedPersona: string;
  setSelectedPersona: (v: string) => void;
  selectedDifficulty: string;
  setSelectedDifficulty: (v: string) => void;
  stageFilter: string;
  setStageFilter: (v: string) => void;
  memory: SimMemory | null;
  panelPersona: string;
  setPanelPersona: (v: string) => void;
  mode: SimMode;
  setMode: (v: SimMode) => void;
  briefMode: "read" | "cold";
  setBriefMode: (v: "read" | "cold") => void;
  loading: boolean;
  showBrief: boolean;
  onShowBrief: () => void;
  onCloseBrief: () => void;
  /** Starts the meeting (from the pre-meeting card) */
  onConfirm: () => void;
}

const OUTCOME_LABEL: Record<string, string> = {
  term_sheet_interest: "Wants to talk terms",
  second_meeting: "Second meeting",
  pass: "Passed",
};

const CHOICE = "rounded-xl border-2 p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CHOSEN = "border-primary bg-primary/5";
const UNCHOSEN = "border-border hover:border-primary/40";

/** Three ways to practise; "More choices" has every setting. Times match startQuestionTimer in SimulationPage. */
export const PRESETS = [
  { key: "first", title: "Warm-up", mode: "coach", difficulty: "easy", icon: GraduationCap, what: "A friendly investor and no clock. A tip and a stronger answer after every reply.", best: "your first run." },
  { key: "practice", title: "Practice", mode: "coach", difficulty: "medium", icon: Target, what: "A typical investor and no clock. Still a tip after every reply.", best: "fixing weak answers." },
  { key: "real", title: "Real meeting", mode: "real", difficulty: "medium", icon: Swords, what: "90 seconds for each answer. No help until it's over.", best: "the week before you pitch." },
] as const;

/** Used when the investor list doesn't load; the meeting room knows these three. */
const DEFAULT_PERSONAS = [
  {
    id: "alex_chen",
    name: "Alex Chen",
    firm: "Savanna Capital",
    geography: "East Africa",
    ticket_size: "$250K–$2M",
    description: "Sector-agnostic early stage",
  },
  {
    id: "priya_sharma",
    name: "Priya Sharma",
    firm: "Catalyst Ventures",
    geography: "Pan-Africa",
    ticket_size: "$500K–$5M",
    description: "Impact-first B2B focus",
  },
  {
    id: "marcus_okafor",
    name: "Marcus Okafor",
    firm: "Lagos Growth Capital",
    geography: "West Africa",
    ticket_size: "$1M–$10M",
    description: "Growth-stage specialist",
  },
];

function StepNo({ n }: { n: number }) {
  return <span aria-hidden className="text-accent">{n}. </span>;
}

// ── SECTION: Lobby + Vault Brief Combined Component ───────────────────────────
export default function SimulationLobby({
  stageOptions,
  difficultyOptions,
  personas,
  isLoadingPersonas,
  isPersonasError,
  selectedStage,
  setSelectedStage,
  selectedPersona,
  setSelectedPersona,
  selectedDifficulty,
  setSelectedDifficulty,
  stageFilter,
  setStageFilter,
  memory,
  panelPersona,
  setPanelPersona,
  mode,
  setMode,
  briefMode,
  setBriefMode,
  loading,
  showBrief,
  onShowBrief,
  onCloseBrief,
  onConfirm,
}: SimulationLobbyProps) {
  const isMobile = useIsMobile();
  const [allPersonas, setAllPersonas] = useState(false);
  const list: any[] = personas.length ? personas : isLoadingPersonas ? [] : DEFAULT_PERSONAS;
  const firstId = list[0]?.id;
  useEffect(() => { if (!selectedPersona && firstId) setSelectedPersona(firstId); }, [selectedPersona, firstId]); // eslint-disable-line react-hooks/exhaustive-deps
  const arc = memory?.arcs?.[selectedStage as SimStage] ?? [];
  // ── SECTION: Pre-meeting card ───────────────────────────────────────────────
  if (showBrief && selectedPersona) {
    const persona = list.find((p: any) => p.id === selectedPersona);
    const partner = personas.find((p: any) => p.id === panelPersona);
    return (
      <OverlayPanel title={`Meeting ${persona?.name || "the investor"}`} onClose={onCloseBrief}>
        <div className="bg-card border border-border rounded-[8px] max-w-md w-full p-5 sm:p-7 space-y-5 shadow-none animate-fade-in max-h-[90vh] overflow-y-auto">
          <div className="space-y-1">
            <p className="text-xs font-black uppercase tracking-widest text-emerald-500">Before you go in</p>
            <h2 className="font-sans text-xl sm:text-2xl font-black">
              Meeting {persona?.name || "the investor"}{partner ? ` & ${partner.name}` : ""}
            </h2>
          </div>
          <div className="p-4 rounded-[8px] bg-emerald-500/5 border border-emerald-500/20 space-y-2 text-sm">
            {briefMode === "read" ? (
              <p className="text-foreground">
                They've read your founder profile and your latest deck review, so they'll ask about <i>your</i> company — and notice if your answers don't match it.
              </p>
            ) : (
              <p className="text-foreground">They know nothing about you. You'll have to explain the company from scratch, like a cold intro.</p>
            )}
            <p className="text-muted-foreground leading-relaxed">
              It starts like a real meeting: "tell me what you do". Then they go through what matters at {stageOptions.find((o) => o.value === selectedStage)?.label ?? "your stage"}
              {arc.length ? <> — {arc.join(" → ")}</> : null}. About 12–15 questions, then a decision.
            </p>
          </div>
          {!!memory?.target_investor && (
            <div className="space-y-1.5" data-testid="sim-target-investor">
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Practising for {memory.target_investor.name} — they'll likely ask</p>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {memory.target_investor.questions.slice(0, 3).map((q, i) => (
                  <li key={i} className="flex gap-2"><span className="text-primary font-bold shrink-0">→</span><span>{q}</span></li>
                ))}
              </ul>
            </div>
          )}
          {!!memory?.dna_questions?.length && (
            <div className="space-y-1.5" data-testid="sim-dna-questions">
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">From your Founder DNA — the investor will ask</p>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {memory.dna_questions.slice(0, 3).map((q, i) => (
                  <li key={i} className="flex gap-2"><span className="text-primary font-bold shrink-0">→</span><span>{q}</span></li>
                ))}
              </ul>
            </div>
          )}
          {memory?.focus && memory.focus.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">From your last meetings — expect these</p>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {memory.focus.slice(0, 3).map((q, i) => (
                  <li key={i} className="flex gap-2"><span className="text-emerald-500 font-bold shrink-0">→</span><span>{q}</span></li>
                ))}
              </ul>
            </div>
          )}
          <ul className="space-y-2 text-sm text-muted-foreground">
            {[
              "Answer the question in your first sentence, then add context",
              "Use real numbers — \"about $50K\" is not a number",
              "If you don't know, say so and say when you will",
              mode === "coach" ? "Coach mode: no clock, and a tip after every answer" : "Real meeting: a clock on every answer, no tips until the debrief",
            ].map((tip, i) => (
              <li key={i} className="flex gap-2 items-start">
                <span className="text-emerald-500 font-bold shrink-0">✓</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={onCloseBrief}
              disabled={loading}
              className="flex-1 px-4 py-2.5 rounded-[8px] border border-border text-sm font-semibold hover:bg-muted transition-colors"
            >
              Back
            </button>
            <button
              onClick={onConfirm}
              disabled={loading}
              className="flex-1 px-4 py-2.5 rounded-[8px] bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Opening the room…
                </>
              ) : (
                <>Enter the room →</>
              )}
            </button>
          </div>
        </div>
      </OverlayPanel>
    );
  }

  // ── SECTION: Lobby Render ───────────────────────────────────────────────────
  const first = !memory?.last;
  const stage = stageOptions.find((s) => s.value === selectedStage) ?? stageOptions[0];
  const preset = PRESETS.find((p) => p.mode === mode && p.difficulty === selectedDifficulty);
  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in py-6 pb-12">
      {/* What it is, with an example. Open for first-timers, folded once they've had a meeting. */}
      <div className={cn("grid gap-6", first && "md:grid-cols-2 md:items-center md:gap-10")}>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">Pitch Simulator</h1>
            <HowToButton agentId="simulation" size="sm" />
          </div>
          <p className="mt-2 text-base sm:text-lg font-semibold leading-snug">Meet a tough practice investor, and see exactly which answers would lose a real one.</p>
          <ol className="mt-4 space-y-2 text-sm sm:text-base">
            {["You say what you do, as in any first meeting.", "They ask about what matters at your stage, and follow up when an answer is thin.", "They decide: pass, second meeting, or let's talk terms.", "You get your score, a stronger version of your weak answers, and what to practise next."].map((s, i) => (
              <li key={s} className="flex gap-3"><span aria-hidden className="font-black text-accent tabular-nums">{i + 1}</span><span>{s}</span></li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-muted-foreground">The investors are fictional. Questions are about your own company.</p>
        </div>
        {first && <PitchExample key={selectedStage} initial={selectedStage as SimStage} />}
      </div>

      {/* Last meeting */}
      {memory?.last && (
        <Card className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 sm:items-center">
          <div className="flex items-center gap-3 shrink-0">
            <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center">
              <History className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Your last meeting</p>
              <p className="text-sm font-bold">
                {memory.last.score}/100 · {OUTCOME_LABEL[memory.last.outcome] ?? memory.last.outcome}
                <span className="font-normal text-muted-foreground"> with {memory.last.persona?.name}</span>
              </p>
            </div>
          </div>
          {memory.last.practice_focus && (
            <p className="text-sm text-muted-foreground sm:border-l sm:pl-4 leading-relaxed">
              <span className="font-semibold text-foreground">Practise next: </span>{memory.last.practice_focus}
            </p>
          )}
        </Card>
      )}

      {/* 1. Stage, and what gets asked there */}
      <section className="space-y-4" aria-labelledby="sim-stage">
        <h2 id="sim-stage" className="font-bold text-xl"><StepNo n={1} />Your stage</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3" role="group" aria-labelledby="sim-stage">
          {stageOptions.map((opt) => (
            <button key={opt.value} type="button" aria-pressed={selectedStage === opt.value}
              onClick={() => { setSelectedStage(opt.value); setStageFilter(opt.value); setSelectedPersona(""); }}
              className={cn(CHOICE, "text-center", selectedStage === opt.value ? CHOSEN : UNCHOSEN)}>
              <span className="block font-bold">{opt.label}</span>
              <span className="block text-xs text-muted-foreground mt-1 leading-snug">{opt.description}</span>
            </button>
          ))}
        </div>
        <WhatYoullBeAsked key={selectedStage} guide={memory?.guide?.[selectedStage as SimStage]} stageLabel={stage.label} />
      </section>

      {/* 2. How to practise */}
      <section className="space-y-4" aria-labelledby="sim-mode">
        <h2 id="sim-mode" className="font-bold text-xl"><StepNo n={2} />How do you want to practise?</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="group" aria-labelledby="sim-mode">
          {PRESETS.map((p) => (
            <button key={p.key} type="button" aria-pressed={preset?.key === p.key} data-testid={`sim-preset-${p.key}`}
              onClick={() => { setMode(p.mode); setSelectedDifficulty(p.difficulty); }}
              className={cn(CHOICE, "text-left", preset?.key === p.key ? CHOSEN : UNCHOSEN)}>
              <span className="flex items-center gap-2 font-bold"><p.icon className="h-5 w-5 text-accent shrink-0" />{p.title}</span>
              <span className="block text-sm text-muted-foreground mt-1.5 leading-snug">{p.what}</span>
              <span className="block text-sm mt-1.5 leading-snug"><b>Best for:</b> {p.best}</span>
            </button>
          ))}
        </div>
        <details className="group rounded-[8px] border bg-card" data-testid="sim-more">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold">
            More choices: pressure, what they know, a second partner
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-4 p-4 pt-0">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2" role="group" aria-label="Pressure">
              {difficultyOptions.map((opt) => (
                <button key={opt.value} type="button" aria-pressed={selectedDifficulty === opt.value} onClick={() => setSelectedDifficulty(opt.value)}
                  className={cn(CHOICE, "p-3 text-center", selectedDifficulty === opt.value ? CHOSEN : UNCHOSEN)}>
                  <opt.icon className={cn("h-6 w-6 mx-auto mb-1.5", opt.color)} />
                  <span className="block font-bold text-sm">{opt.label}</span>
                  <span className="block text-xs text-muted-foreground mt-1 leading-snug">{opt.description}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Card className="p-4 space-y-2">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">What the investor knows</p>
            {([
              { v: "read", icon: BookOpen, t: "Read my materials", d: "Your profile and deck review. Questions about your company." },
              { v: "cold", icon: EyeOff, t: "Cold intro", d: "Knows nothing. You explain everything from scratch." },
            ] as const).map((o) => (
              <button key={o.v} onClick={() => setBriefMode(o.v)} aria-pressed={briefMode === o.v}
                className={cn("w-full text-left flex gap-2.5 p-2.5 rounded-[8px] border-2 transition-all", briefMode === o.v ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted")}>
                <o.icon className={cn("h-4 w-4 mt-0.5 shrink-0", briefMode === o.v ? "text-primary" : "text-muted-foreground")} />
                <span><span className="block text-sm font-bold">{o.t}</span><span className="block text-xs text-muted-foreground">{o.d}</span></span>
              </button>
            ))}
          </Card>
          <Card className="p-4 space-y-2">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> Add a second partner</p>
            <p className="text-xs text-muted-foreground">Optional. Two partners take turns asking, like a partner meeting.</p>
            <select
              value={panelPersona}
              onChange={(e) => setPanelPersona(e.target.value)}
              aria-label="Second partner"
              className="w-full h-9 rounded-[8px] border bg-background px-2 text-sm"
            >
              <option value="">Just one investor</option>
              {personas.filter((p: any) => p.id !== selectedPersona).map((p: any) => (
                <option key={p.id} value={p.id}>{p.name}{p.firm && p.firm !== p.name ? ` — ${p.firm}` : ""}</option>
              ))}
            </select>
          </Card>
            </div>
          </div>
        </details>
      </section>

      {/* 3. Investor: one is picked already, so Start always works */}
      <section className="space-y-4" aria-labelledby="sim-investor">
        <div className="flex items-end justify-between flex-wrap gap-x-3">
          <div>
            <h2 id="sim-investor" className="font-bold text-xl"><StepNo n={3} />Your investor</h2>
            <p className="text-sm text-muted-foreground mt-1">We picked one for your stage. Tap another to change.</p>
          </div>
          <button type="button" onClick={() => setStageFilter(stageFilter === "all" ? selectedStage : "all")} className="min-h-[44px] text-sm font-bold text-accent">
            {stageFilter === "all" ? `Only ${stage.label} investors` : "Show every stage"}
          </button>
        </div>
        {isPersonasError && <p className="text-sm text-muted-foreground" role="status">The full list didn't load, so here are three investors you can practise with now.</p>}
        {isLoadingPersonas ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => <Card key={i} className="p-5 animate-pulse h-44"><div className="h-4 bg-muted rounded w-2/3 mb-3" /><div className="h-3 bg-muted rounded w-full" /></Card>)}
          </div>
        ) : (
          <div className="flex md:grid md:grid-cols-3 gap-3 md:gap-4 overflow-x-auto md:overflow-visible snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0 pb-2 md:pb-0" data-testid="persona-list" tabIndex={0} role="group" aria-label="Investors">
            {(allPersonas ? list : list.slice(0, 6)).map((persona: any) => (
              <button key={persona.id} type="button" aria-pressed={selectedPersona === persona.id} onClick={() => setSelectedPersona(persona.id)}
                className={cn(CHOICE, "p-5 text-left align-top snap-start shrink-0 w-[80%] sm:w-[45%] md:w-auto flex flex-col justify-start", selectedPersona === persona.id ? CHOSEN : UNCHOSEN)}>
                <div className="flex items-center gap-3 mb-4">
                  <div
                    className={cn(
                      "h-12 w-12 rounded-full flex items-center justify-center text-lg font-black shrink-0",
                      selectedPersona === persona.id
                        ? "bg-primary text-primary-foreground"
                        : "bg-gradient-to-br from-zinc-500 to-zinc-600 text-white"
                    )}
                  >
                    {persona.name
                      .split(" ")
                      .map((n: string) => n[0])
                      .join("")
                      .slice(0, 2)}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">{persona.name}</h3>
                    <p className="text-xs text-muted-foreground">{persona.firm}</p>
                  </div>
                  {selectedPersona === persona.id && (
                    <CheckCircle2 className="h-5 w-5 text-primary ml-auto shrink-0" />
                  )}
                </div>
                <div className="space-y-2">
                  {persona.sector_focus && persona.sector_focus.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {persona.sector_focus.slice(0, 3).map((s: string) => (
                        <span
                          key={s}
                          className="text-xs font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                  {persona.geography && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="h-3 w-3 shrink-0" /> {persona.geography}
                    </div>
                  )}
                  {persona.ticket_size && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <DollarSign className="h-3 w-3 shrink-0" /> {persona.ticket_size}
                    </div>
                  )}
                  {persona.stage_focus && persona.stage_focus.length > 0 && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <TrendingUp className="h-3 w-3 shrink-0" />{" "}
                      {persona.stage_focus.slice(0, 2).map((x: string) => stageOptions.find((o) => o.value === x)?.label ?? x).join(" · ")}
                    </div>
                  )}
                  {persona.modelled_on && (
                    <p className="text-xs text-muted-foreground leading-snug">
                      Fictional investor · thesis modelled on the public focus of <span className="font-medium text-foreground/80">{persona.modelled_on}</span>
                    </p>
                  )}
                  {persona.last_investments && persona.last_investments.length > 0 && (
                    <div className="pt-1 border-t border-border/50 mt-1">
                      <div className="flex items-center gap-1 text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                        <Briefcase className="h-2.5 w-2.5 shrink-0" /> Last backed
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {persona.last_investments.map((inv: string) => (
                          <span
                            key={inv}
                            className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/60"
                          >
                            {inv}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
        {!isLoadingPersonas && list.length > 6 && !allPersonas && (
          <button type="button" onClick={() => setAllPersonas(true)} className="min-h-[44px] text-sm font-bold text-accent">Show {list.length - 6} more investors</button>
        )}
      </section>

      <HowYoureScored defaultOpen={first && !isMobile} />

      <CreditCostBadge feature="simulation" className="px-1" />

      {/* CTA — opens the pre-meeting card. Phones: stays in reach above the tab bar. */}
      <div className="sticky z-30 md:static bottom-[calc(64px+env(safe-area-inset-bottom,0px))] -mx-3 px-3 py-2 md:m-0 md:p-0 bg-background/95 backdrop-blur md:bg-transparent">
      <Button
        size="lg"
        onClick={onShowBrief}
        disabled={loading || !selectedPersona}
        className="w-full gap-2 h-14 text-base"
        data-testid="sim-enter"
      >
        {loading ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" /> Entering the room...
          </>
        ) : (
          <>
            <Target className="h-5 w-5" /> Start the meeting <ArrowRight className="h-5 w-5" />
          </>
        )}
      </Button>
      </div>

      {/* Objection Practice Desk — a separate quick drill, folded away */}
      <details className="group rounded-[8px] border bg-card">
        <summary className="cursor-pointer list-none flex items-center justify-between px-4 min-h-[52px] text-sm font-semibold">
          Quick drill: answer one tough investor objection
          <span className="text-muted-foreground group-open:rotate-180 transition-transform">⌄</span>
        </summary>
        <div className="p-2 sm:p-4 pt-0"><ObjectionPracticeDesk /></div>
      </details>
    </div>
  );
}
