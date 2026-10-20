// ═══════════════════════════════════════════════════════════════════
// FILE: simulation/SimulationLobby.tsx
// PURPOSE: Lobby screen — stage picker, investor persona grid, difficulty picker,
//          and the vault-brief modal that shows before entering the room
// KEY SECTIONS:
//   • SimulationLobbyProps interface
//   • Vault Brief Modal (shown when selectedPersona set and !vaultBriefSeen)
//   • Lobby render (agent header, stage picker, persona grid, difficulty picker, CTA)
// EXTERNAL DEPS: lucide-react, Card, Button, Badge, cn, HowToButton,
//               stageOptions + difficultyOptions (./simulationConstants),
//               vcSimulatorVisual image
// ═══════════════════════════════════════════════════════════════════

import {
  Target, Loader2, ArrowRight, MapPin, DollarSign,
  TrendingUp, CheckCircle2, Briefcase,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HowToButton } from "@/components/ui/HowToButton";
import vcSimulatorVisual from "@/assets/vc-simulator-visual.png";
import { stageOptions, difficultyOptions } from "./simulationConstants";
import ObjectionPracticeDesk from "./ObjectionPracticeDesk";
import CreditCostBadge from "@/components/credits/CreditCostBadge";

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
  loading: boolean;
  vaultBriefSeen: boolean;
  /** Called by vault-brief modal "Enter the Room →" button: sets vaultBriefSeen + starts session */
  onVaultBriefConfirm: () => void;
  /** Called by lobby CTA to show the vault brief (sets vaultBriefSeen=false in parent) */
  onShowVaultBrief: () => void;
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
  loading,
  vaultBriefSeen,
  onVaultBriefConfirm,
  onShowVaultBrief,
}: SimulationLobbyProps) {
  // ── SECTION: Vault Brief Modal ──────────────────────────────────────────────
  if (!vaultBriefSeen && selectedPersona) {
    const persona = personas.find((p: any) => p.id === selectedPersona);
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
        <div className="bg-card border border-border rounded-[8px] max-w-md w-full p-5 sm:p-7 space-y-5 shadow-none animate-fade-in max-h-[90vh] overflow-y-auto">
          <div className="space-y-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-500">
              Pre-Pitch Checklist
            </p>
            <h2 className="font-sans text-xl sm:text-2xl font-black">Warm up before you enter.</h2>
          </div>
          <div className="p-4 rounded-[8px] bg-emerald-500/5 border border-emerald-500/20 space-y-2">
            <p className="text-sm font-semibold text-foreground">
              {persona?.name || "This investor"} has reviewed your Founder Vault profile.
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Take a deep breath. They will ask questions based on your specific stage and sector. The goal here is practice, not perfection.
            </p>
          </div>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {[
              "Answer the investor's question directly — first sentence, not the third",
              "State numbers with precision — 'about $50K' is not a number",
              "If you don't know, say so — then explain why you will know by [date]",
              "Use this safe environment to test your answers and find your blind spots",
            ].map((tip, i) => (
              <li key={i} className="flex gap-2 items-start">
                <span className="text-emerald-500 font-bold shrink-0">→</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => setSelectedPersona("")}
              className="flex-1 px-4 py-2.5 rounded-[8px] border border-border text-sm font-semibold hover:bg-muted transition-colors"
            >
              Change Investor
            </button>
            <button
              onClick={onVaultBriefConfirm}
              disabled={loading}
              className="flex-1 px-4 py-2.5 rounded-[8px] bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Entering...
                </>
              ) : (
                <>Enter the Room →</>
              )}
            </button>
          </div>
        </div>
      </div>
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
                <h1 className="font-sans text-xl sm:text-2xl font-black">Investor Simulator</h1>
                <span className="text-xs font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400">
                  Agent 2
                </span>
                <span className="text-xs font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-500">
                  AI Agent
                </span>
                <HowToButton agentId="simulation" size="sm" />
              </div>
              <p className="text-sm font-semibold mt-0.5 text-cyan-600 dark:text-cyan-400">
                Survive a brutal Q&A session with an AI partner mapped to a real firm
              </p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
            Choose an investor persona and enter the hot seat. The AI plays the role of a partner —
            pushing back on your market size, challenging your traction, and interrogating your
            go-to-market. When the session ends, you receive a full post-pitch debrief scoring your
            composure, thesis clarity, and defense under pressure.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            {[
              "Tests your answers, not just your memorization",
              "Identifies the exact moments you lose their trust",
              "Provides safe, low-stakes reps before you pitch VCs",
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
      </div>

      {/* Persona selection */}
      <div className="space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="font-sans font-bold text-xl">Choose Your Investor</h2>
          {/* Stage filter chips */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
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
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                  "p-5 cursor-pointer border-2 transition-all duration-200 hover:shadow-none",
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
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20"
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
                  {persona.last_investments && persona.last_investments.length > 0 && (
                    <div className="pt-1 border-t border-border/50 mt-1">
                      <div className="flex items-center gap-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">
                        <Briefcase className="h-2.5 w-2.5 shrink-0" /> Last backed
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {persona.last_investments.map((inv: string) => (
                          <span
                            key={inv}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/60"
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

      <CreditCostBadge feature="simulation" className="px-1" />

      {/* CTA — shows vault brief modal (parent resets vaultBriefSeen to false) */}
      <Button
        size="lg"
        onClick={onShowVaultBrief}
        disabled={loading || !selectedPersona}
        className="w-full gap-2 h-14 text-base"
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

      {/* Objection Practice Desk */}
      <ObjectionPracticeDesk />
    </div>
  );
}
