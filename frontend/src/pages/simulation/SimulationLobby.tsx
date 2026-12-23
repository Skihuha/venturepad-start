// ═══════════════════════════════════════════════════════════════════
// FILE: simulation/SimulationLobby.tsx
// PURPOSE: Lobby screen — stage picker, investor persona grid, difficulty picker,
//          and the vault-brief modal that shows before entering the room
// KEY SECTIONS:
//   • SimulationLobbyProps interface
//   • Pre-meeting card (what the investor knows, the arc, focus from past meetings)
//   • Lobby render (agent header, stage picker, persona grid, difficulty picker, CTA)
// EXTERNAL DEPS: @/components/icons, Card, Button, Badge, cn, HowToButton,
//               stageOptions + difficultyOptions (./simulationConstants),
//               vcSimulatorVisual image
// ═══════════════════════════════════════════════════════════════════

import { OverlayPanel } from "@/components/ui/overlay-panel";
import {
  Target, Loader2, ArrowRight, MapPin, DollarSign,
  TrendingUp, CheckCircle2, Briefcase, GraduationCap, Swords, BookOpen, EyeOff, Users, History,
} from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HowToButton } from "@/components/ui/HowToButton";
import vcSimulatorVisual from "@/assets/vc-simulator-visual.png";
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
  const arc = memory?.arcs?.[selectedStage as SimStage] ?? [];
  // ── SECTION: Pre-meeting card ───────────────────────────────────────────────
  if (showBrief && selectedPersona) {
    const persona = personas.find((p: any) => p.id === selectedPersona);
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
  return (
    <div className="max-w-5xl mx-auto w-full space-y-10 animate-fade-in py-6 pb-12">
      {/* Agent header */}
      <div className="rounded-[8px] border bg-gradient-to-br from-card to-muted/30 flex flex-col md:flex-row overflow-hidden shadow-sm">
        <div className="flex-1 p-4 sm:p-6 space-y-4">
          <div className="flex items-start gap-4">
            <div className="h-12 w-12 rounded-[8px] bg-cyan-500/10 flex items-center justify-center shrink-0">
              <Target className="h-6 w-6 text-cyan-500" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-sans text-xl sm:text-2xl font-black">Pitch Simulator</h1>
                <span className="text-xs font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400">
                  Agent 2
                </span>
                <span className="text-xs font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-500">
                  Practice meeting
                </span>
                <HowToButton agentId="simulation" size="sm" />
              </div>
              <p className="text-sm font-semibold mt-0.5 text-cyan-600 dark:text-cyan-400">
                A real first meeting with an investor — then the feedback they'd never give you
              </p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
            The investor opens like they do in real life — "tell me what you do" — then works through
            what matters at your stage, weighted the way investors weigh it: the team at pre-seed,
            traction at seed, unit economics at Series A. One follow-up if an answer is unclear, then
            they move on. You leave with a score, the memo they'd write for their partners, and the
            questions to prepare for next time.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            {[
              "Asks about your company, not generic questions",
              "Never asks the same question twice",
              "Coach mode shows a stronger answer after each reply",
              "Remembers your weak spots for the next meeting",
            ].map((a, i) => (
              <div key={i} className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <span className="text-foreground/80 leading-snug">{a}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden md:flex w-[35%] bg-[#F5F5F0] border-l border-border/50 items-center justify-center p-4 relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-white/20 to-transparent pointer-events-none z-10" />
          <img
            src={vcSimulatorVisual}
            alt="VC Simulator Visual"
            className="w-full h-full object-contain filter drop-shadow-none group-hover:scale-105 transition-transform duration-700 mix-blend-multiply"
          />
        </div>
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

      {/* Stage picker */}
      <div className="space-y-4">
        <div>
          <h2 className="font-sans font-bold text-xl">Your Startup Stage</h2>
          <p className="text-sm text-muted-foreground mt-1">
            The conversation will be tailored to what investors actually care about at your stage.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {stageOptions.map((opt) => (
            <Card
              key={opt.value}
              onClick={() => {
                setSelectedStage(opt.value);
                setStageFilter(opt.value);
                setSelectedPersona("");
              }}
              className={cn(
                "p-4 cursor-pointer border-2 transition-all text-center hover:shadow-none",
                selectedStage === opt.value ? opt.activeBg : "hover:border-primary/30"
              )}
            >
              <h3 className={cn("font-black text-base", opt.color)}>{opt.label}</h3>
              <p className="text-xs text-muted-foreground mt-1 leading-snug">{opt.description}</p>
            </Card>
          ))}
        </div>
        {arc.length > 0 && (
          <p className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">How this meeting runs: </span>
            What you do → {arc.join(" → ")} → their decision.
          </p>
        )}
      </div>

      {/* Persona selection */}
      <div className="space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="font-sans font-bold text-xl">Choose Your Investor</h2>
          {/* Stage filter chips */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button aria-pressed={stageFilter === "all"}
              onClick={() => setStageFilter("all")}
              className={cn(
                "text-xs font-bold px-3 py-1 rounded-full border transition-all",
                stageFilter === "all"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:border-primary/40"
              )}
            >
              All Stages
            </button>
            {stageOptions.map((s) => (
              <button
                key={s.value}
                onClick={() => setStageFilter(s.value)}
                className={cn(
                  "text-xs font-bold px-3 py-1 rounded-full border transition-all",
                  stageFilter === s.value
                    ? `${s.bg} ${s.color} border-current`
                    : "border-border text-muted-foreground hover:border-primary/40"
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {isLoadingPersonas ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <Card key={i} className="p-5 animate-pulse h-44">
                <div className="h-4 bg-muted rounded w-2/3 mb-3" />
                <div className="h-3 bg-muted rounded w-full mb-2" />
                <div className="h-3 bg-muted rounded w-4/5" />
              </Card>
            ))}
          </div>
        ) : isPersonasError ? (
          <div className="rounded-[8px] border border-destructive/30 bg-destructive/5 p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-destructive">
              Could not load investor personas from the server.
            </p>
            <p className="text-xs text-muted-foreground">
              The backend may be starting up. Using default personas below — or refresh to retry.
            </p>
          </div>
        ) : (
          <div className="flex md:grid md:grid-cols-3 gap-3 md:gap-4 overflow-x-auto md:overflow-visible snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0 pb-2 md:pb-0" data-testid="persona-list" tabIndex={0} role="group" aria-label="Investors to practise with">
            {(personas.length > 0
              ? personas
              : [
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
                ]
            ).map((persona: any) => (
              <Card
                key={persona.id}
                onClick={() => setSelectedPersona(persona.id)}
                className={cn(
                  "p-5 cursor-pointer border-2 transition-all duration-200 hover:shadow-none snap-start shrink-0 w-[80%] sm:w-[45%] md:w-auto",
                  selectedPersona === persona.id
                    ? "border-primary bg-primary/5 shadow-none"
                    : "hover:border-primary/40"
                )}
              >
                <div className="flex items-center gap-3 mb-4">
                  <div
                    className={cn(
                      "h-12 w-12 rounded-full flex items-center justify-center text-lg font-black text-white shrink-0",
                      selectedPersona === persona.id
                        ? "bg-primary"
                        : "bg-gradient-to-br from-zinc-400 to-zinc-600"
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
                      {persona.stage_focus.slice(0, 2).join(" · ")}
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
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Difficulty selection */}
      <div className="space-y-4">
        <h2 className="font-sans font-bold text-xl">Set the Pressure</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {difficultyOptions.map((opt) => (
            <Card
              key={opt.value}
              onClick={() => setSelectedDifficulty(opt.value)}
              className={cn(
                "p-4 cursor-pointer border-2 transition-all text-center hover:shadow-none",
                selectedDifficulty === opt.value ? opt.activeBg : "hover:border-primary/30"
              )}
            >
              <opt.icon className={cn("h-7 w-7 mx-auto mb-2.5", opt.color)} />
              <h3 className="font-bold text-sm">{opt.label}</h3>
              <p className="text-xs text-muted-foreground mt-1 leading-snug">{opt.description}</p>
            </Card>
          ))}
        </div>
      </div>

      {/* Meeting setup */}
      <div className="space-y-4">
        <h2 className="font-sans font-bold text-xl">Meeting Setup</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Card className="p-4 space-y-2">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">How you want to practise</p>
            {([
              { v: "coach", icon: GraduationCap, t: "Coach mode", d: "No clock. A tip and a stronger answer after each reply." },
              { v: "real", icon: Swords, t: "Real meeting", d: "Clock on every answer. Feedback only at the end." },
            ] as const).map((o) => (
              <button key={o.v} onClick={() => setMode(o.v)} aria-pressed={mode === o.v}
                className={cn("w-full text-left flex gap-2.5 p-2.5 rounded-[8px] border-2 transition-all", mode === o.v ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted")}>
                <o.icon className={cn("h-4 w-4 mt-0.5 shrink-0", mode === o.v ? "text-primary" : "text-muted-foreground")} />
                <span><span className="block text-sm font-bold">{o.t}</span><span className="block text-xs text-muted-foreground">{o.d}</span></span>
              </button>
            ))}
          </Card>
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
            <Target className="h-5 w-5" /> Enter the Room <ArrowRight className="h-5 w-5" />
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
