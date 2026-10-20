// ═══════════════════════════════════════════════════════════════════
// FILE: simulation/SimulationRoom.tsx
// PURPOSE: Live chat room screen — messages, input bar, question timer,
//          sidebar with investor card, session stats, and room temperature
// KEY SECTIONS:
//   • SimulationRoomProps interface
//   • Room header (persona info, elapsed timer, End & Assess button)
//   • Auto-end / silence overlays
//   • Message list + typing indicator
//   • Input bar (Textarea, mic button, send button)
//   • Question timer bar
//   • Sidebar (investor card, session stats, room temperature, tips)
// EXTERNAL DEPS: lucide-react, Card, Button, Badge, Textarea, cn,
//               difficultyOptions + getTempLabel + formatTime (./simulationConstants)
// ═══════════════════════════════════════════════════════════════════

import React from "react";
import {
  Send, Loader2, Clock, MapPin, DollarSign,
  Mic, MicOff, MessageSquare, ChevronRight,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { difficultyOptions, getTempLabel, formatTime } from "./simulationConstants";

// ── SECTION: Props Interface ──────────────────────────────────────────────────
interface SimulationRoomProps {
  session: any;
  messages: any[];
  chatInput: string;
  setChatInput: (v: string) => void;
  sending: boolean;
  loading: boolean;
  isTyping: boolean;
  isRecording: boolean;
  isTranscribing: boolean;
  temperature: string;
  topicProgress: { covered: number; total: number; phase: number };
  questionTimer: number | null;
  silenceActive: boolean;
  autoEndPending: boolean;
  elapsedSeconds: number;
  selectedDifficulty: string;
  onSend: () => void;
  onEnd: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  chatEndRef: React.RefObject<HTMLDivElement>;
}

// ── SECTION: Room Render ──────────────────────────────────────────────────────
export default function SimulationRoom({
  session,
  messages,
  chatInput,
  setChatInput,
  sending,
  loading,
  isTyping,
  isRecording,
  isTranscribing,
  temperature,
  topicProgress,
  questionTimer,
  silenceActive,
  autoEndPending,
  elapsedSeconds,
  selectedDifficulty,
  onSend,
  onEnd,
  onKeyDown,
  onStartRecording,
  onStopRecording,
  chatEndRef,
}: SimulationRoomProps) {
  const personaName = session.persona?.name || "Investor";
  const personaFirm = session.persona?.firm || "";
  const difficulty = difficultyOptions.find((d) => d.value === selectedDifficulty);

  return (
    <div className="max-w-5xl mx-auto w-full h-[calc(100vh-7rem)] sm:h-[calc(100vh-5.5rem)] flex gap-4 animate-fade-in mt-0">
      {/* Chat area */}
      <div className="flex-1 flex flex-col bg-card border rounded-[8px] shadow-sm overflow-hidden min-w-0">
        {/* ── SECTION: Room Header ─────────────────────────────────────────────── */}
        <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-2.5 sm:py-3.5 border-b bg-muted/30 shrink-0">
          <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-full bg-gradient-to-br from-primary to-primary/60 flex items-center justify-center shadow-sm shrink-0">
            <span className="text-primary-foreground font-bold text-xs sm:text-sm">
              {personaName.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <h2 className="font-sans font-semibold text-xs sm:text-sm truncate">{personaName}</h2>
              {difficulty && (
                <Badge variant="outline" className={cn("text-[9px] sm:text-xs px-1.5 py-0 shrink-0", difficulty.color)}>
                  {difficulty.label}
                </Badge>
              )}
            </div>
            <p className="text-[10px] sm:text-xs text-muted-foreground truncate">{personaFirm}</p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3 text-muted-foreground shrink-0">
            <div className="flex items-center gap-1 text-[10px] sm:text-xs font-mono font-semibold bg-muted px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full">
              <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              {formatTime(elapsedSeconds)}
            </div>
            <Button
              variant="destructive"
              size="sm"
              className="text-xs h-7 sm:h-8 px-2 sm:px-3 text-[11px] sm:text-xs"
              onClick={onEnd}
              disabled={loading}
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
              <span className="hidden sm:inline">End & </span>Assess
            </Button>
          </div>
        </div>

        {/* ── SECTION: Auto-End / Silence Overlays ─────────────────────────────── */}
        {autoEndPending && (
          <div className="px-3 sm:px-5 py-2.5 sm:py-3 bg-brand-500/10 border-b border-brand-500/20 text-xs font-bold text-brand-600 dark:text-brand-400 flex items-center gap-2 animate-pulse">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            {session?.persona?.name?.split(" ")[0] || "The investor"} has reached a decision. Generating your debrief in 4 seconds...
          </div>
        )}

        {/* ── SECTION: Message List ────────────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-3 sm:py-5 space-y-3 sm:space-y-5 bg-zinc-50/50 dark:bg-zinc-950/30">
          {messages.map((msg: any, i: number) => {
            const isFounder = msg.role === "founder";
            const timeLabel = msg.timestamp
              ? new Date(msg.timestamp).toLocaleTimeString("en-US", {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : null;
            return (
              <div
                key={i}
                className={cn("flex gap-3", isFounder ? "flex-row-reverse" : "flex-row")}
              >
                {/* Avatar */}
                <div
                  className={cn(
                    "h-8 w-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-xs font-black",
                    isFounder
                      ? "bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300"
                      : "bg-primary text-primary-foreground shadow-sm"
                  )}
                >
                  {isFounder
                    ? "You"
                    : personaName.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                </div>

                {/* Bubble + meta */}
                <div className={cn("flex flex-col gap-1 max-w-[76%]", isFounder && "items-end")}>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">
                      {isFounder ? "You" : personaName}
                    </span>
                    {timeLabel && (
                      <span className="text-[10px] text-muted-foreground/60">{timeLabel}</span>
                    )}
                  </div>
                  <div
                    className={cn(
                      "rounded-[8px] px-4 py-3 text-sm leading-relaxed",
                      isFounder
                        ? "bg-primary text-primary-foreground rounded-tr-sm shadow-sm"
                        : "bg-card text-card-foreground border shadow-sm rounded-tl-sm"
                    )}
                  >
                    {msg.content}
                  </div>
                </div>
              </div>
            );
          })}

          {isTyping && (
            <div className="flex gap-3">
              <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center shrink-0 text-primary-foreground text-xs font-black shadow-sm">
                {personaName.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-muted-foreground">{personaName}</span>
                <div className="bg-card border shadow-sm rounded-[8px] rounded-tl-sm px-4 py-3">
                  <div className="flex gap-1 items-center h-4">
                    <span className="h-2 w-2 bg-muted-foreground/40 rounded-full animate-bounce [animation-delay:0ms]" />
                    <span className="h-2 w-2 bg-muted-foreground/40 rounded-full animate-bounce [animation-delay:150ms]" />
                    <span className="h-2 w-2 bg-muted-foreground/40 rounded-full animate-bounce [animation-delay:300ms]" />
                  </div>
                </div>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* ── SECTION: Input Bar ───────────────────────────────────────────────── */}
        <div className="p-4 bg-card border-t shrink-0">
          <div className="flex gap-2 items-end">
            <div className="relative flex-1">
              <Textarea
                autoFocus
                disabled={sending || loading || isTranscribing || silenceActive}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={
                  isTranscribing
                    ? "AI is transcribing your voice..."
                    : "Type your response or use the mic..."
                }
                className={cn(
                  "min-h-[72px] max-h-[160px] rounded-[8px] text-sm resize-none pr-12",
                  isRecording && "border-red-500 bg-red-50/10 animate-pulse"
                )}
                rows={3}
              />
              {silenceActive && (
                <div className="absolute inset-0 rounded-[8px] bg-background/80 flex items-center justify-center text-xs font-bold text-muted-foreground gap-2 animate-pulse">
                  <span className="h-2 w-2 rounded-full bg-primary animate-ping" />
                  {session?.persona?.name?.split(" ")[0] || "Investor"} is watching you... hold your composure.
                </div>
              )}
              <Button
                size="icon"
                variant="ghost"
                className={cn(
                  "absolute right-2 bottom-2 h-8 w-8 rounded-lg transition-all",
                  isRecording
                    ? "text-red-600 bg-red-100 hover:bg-red-200"
                    : "text-muted-foreground hover:text-primary hover:bg-primary/5"
                )}
                onClick={isRecording ? onStopRecording : onStartRecording}
                disabled={sending || loading || isTranscribing}
              >
                {isTranscribing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isRecording ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </Button>
            </div>
            <Button
              size="icon"
              disabled={sending || loading || !chatInput.trim() || isTranscribing}
              className="h-11 w-11 rounded-[8px] shrink-0 mb-0.5 shadow-none shadow-primary/20"
              onClick={onSend}
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </div>

          {/* ── SECTION: Question Timer Bar ──────────────────────────────────────── */}
          {questionTimer !== null && (
            <div
              className={cn(
                "w-full mb-2 flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all mt-2",
                questionTimer <= 15
                  ? "bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 animate-pulse"
                  : questionTimer <= 30
                  ? "bg-brand-500/10 border border-brand-500/20 text-brand-600 dark:text-brand-400"
                  : "bg-muted border border-border/30 text-muted-foreground"
              )}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Respond within {questionTimer}s</span>
              <div className="flex-1 h-1 bg-muted-foreground/20 rounded-full overflow-hidden ml-2">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    questionTimer <= 15
                      ? "bg-red-500"
                      : questionTimer <= 30
                      ? "bg-brand-500"
                      : "bg-primary"
                  )}
                  style={{ width: `${(questionTimer / 90) * 100}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mt-2">
            <p className="text-[10px] text-muted-foreground font-medium flex items-center gap-1.5 font-sans tracking-tight opacity-70">
              {isRecording ? (
                <span className="flex items-center gap-1.5 text-red-600 dark:text-red-400 font-bold animate-pulse">
                  <span className="h-1.5 w-1.5 bg-red-600 rounded-full" />
                  RECORDING LIVE...
                </span>
              ) : isTranscribing ? (
                <span className="text-primary font-bold animate-pulse">TRANSCRIBING...</span>
              ) : (
                <>
                  <kbd className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono border border-border/40 shadow-sm">
                    Enter
                  </kbd>{" "}
                  send ·{" "}
                  <kbd className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono border border-border/40 shadow-sm">
                    Shift+Enter
                  </kbd>{" "}
                  newline
                </>
              )}
            </p>
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest opacity-60">
              <MessageSquare className="h-2.5 w-2.5 inline mr-1 -mt-0.5 text-accent" />
              {messages.filter((m: any) => m.role === "founder").length} rounds
            </p>
          </div>
        </div>
      </div>

      {/* ── SECTION: Sidebar ─────────────────────────────────────────────────── */}
      <div className="hidden lg:flex w-64 flex-col gap-3 shrink-0">
        {/* Investor card */}
        <Card className="p-5">
          <div className="flex flex-col items-center text-center gap-3">
            <div className="h-16 w-16 rounded-full bg-gradient-to-br from-primary to-primary/40 flex items-center justify-center shadow">
              <span className="text-primary-foreground font-black text-xl">
                {personaName.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
              </span>
            </div>
            <div>
              <h3 className="font-bold text-sm">{personaName}</h3>
              <p className="text-xs text-muted-foreground">{personaFirm}</p>
            </div>
          </div>
          <div className="mt-4 pt-4 border-t space-y-2">
            {session.persona?.geography && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>{session.persona.geography}</span>
              </div>
            )}
            {session.persona?.ticket_size && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <DollarSign className="h-3.5 w-3.5 shrink-0" />
                <span>{session.persona.ticket_size}</span>
              </div>
            )}
          </div>
        </Card>

        {/* Session stats */}
        <Card className="p-5">
          <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">
            Session
          </h4>
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs text-muted-foreground">Elapsed</span>
              <span className="text-sm font-mono font-bold">{formatTime(elapsedSeconds)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-muted-foreground">Exchanges</span>
              <span className="text-sm font-bold">
                {Math.floor(messages.filter((m) => m.role === "founder").length)}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-muted-foreground">Difficulty</span>
              <span className={cn("text-xs font-bold capitalize", difficulty?.color)}>
                {difficulty?.label}
              </span>
            </div>
          </div>
        </Card>

        {/* Room Temperature */}
        <Card className="p-5">
          <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">
            Room Temperature
          </h4>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className={cn("text-sm font-bold", getTempLabel(temperature).color)}>
                {getTempLabel(temperature).emoji} {getTempLabel(temperature).label}
              </span>
            </div>
            <div className="flex gap-1">
              {["engaged", "curious", "neutral", "skeptical", "checking_out"].map((t, i) => (
                <div
                  key={t}
                  className={cn(
                    "h-2 flex-1 rounded-full transition-all duration-700",
                    ["engaged", "curious", "neutral", "skeptical", "checking_out"].indexOf(
                      temperature
                    ) >= i
                      ? temperature === "engaged"
                        ? "bg-emerald-500"
                        : temperature === "curious"
                        ? "bg-blue-500"
                        : temperature === "neutral"
                        ? "bg-brand-500"
                        : temperature === "skeptical"
                        ? "bg-orange-500"
                        : "bg-red-500"
                      : "bg-muted"
                  )}
                />
              ))}
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Phase {topicProgress.phase}/3</span>
                <span>
                  {topicProgress.covered}/{topicProgress.total} topics
                </span>
              </div>
              <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-500"
                  style={{
                    width: `${(topicProgress.covered / Math.max(topicProgress.total, 1)) * 100}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </Card>

        {/* Tips */}
        <Card className="p-5 bg-primary/5 border-primary/20">
          <h4 className="text-xs font-bold text-primary/70 uppercase tracking-wider mb-3">Tips</h4>
          <ul className="space-y-2 text-xs text-muted-foreground">
            <li className="flex gap-2">
              <ChevronRight className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
              Lead with traction, not vision
            </li>
            <li className="flex gap-2">
              <ChevronRight className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
              Cite specific numbers from memory
            </li>
            <li className="flex gap-2">
              <ChevronRight className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
              Answer directly, then expand
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
