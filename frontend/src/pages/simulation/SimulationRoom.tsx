// ═══════════════════════════════════════════════════════════════════
// FILE: simulation/SimulationRoom.tsx
// PURPOSE: Live meeting — messages (with coach cards in coach mode), input bar,
//          answer timer (real mode), and a sidebar showing the meeting arc:
//          which areas the investor has covered, how much each weighs at this
//          stage, and how convinced they are so far.
// KEY SECTIONS:
//   • Props
//   • Header (investor / panel, elapsed, hear-investor, End & get debrief)
//   • Message list + CoachCard + retry
//   • Input bar + timer
//   • Sidebar: MeetingArc, room temperature, investor card
// ═══════════════════════════════════════════════════════════════════

import React, { useState } from "react";
import { Send, Loader2, Clock, Mic, MicOff, Volume2, VolumeX, RotateCcw, Lightbulb, ChevronDown, CheckCircle2, AlertTriangle, Circle } from "@/components/icons";
import { EmojiIcon } from "@/components/icons/emoji-icon";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { SimCoach, SimMessage, SimProgress, SimStartResult } from "@/lib/sim-room";
import { difficultyOptions, getTempLabel, formatTime } from "./simulationConstants";

// ── SECTION: Props ────────────────────────────────────────────────────────────
interface SimulationRoomProps {
  session: SimStartResult;
  messages: SimMessage[];
  progress: SimProgress | null;
  temperature: string;
  chatInput: string;
  setChatInput: (v: string) => void;
  sending: boolean;
  isRecording: boolean;
  isTranscribing: boolean;
  hearInvestor: boolean;
  onToggleHearInvestor: () => void;
  /** Phone screen: voice controls only show here. */
  phone: boolean;
  /** Phones: the investor speaks and answers are spoken and sent on stop. */
  talkMode: boolean;
  onToggleTalk: () => void;
  questionTimer: number | null;
  autoEndPending: boolean;
  elapsedSeconds: number;
  onSend: () => void;
  onRetry: (index: number) => void;
  onEnd: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  chatEndRef: React.RefObject<HTMLDivElement>;
}

const initials = (name: string) => name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();
const QUALITY = ["No answer", "Weak", "Thin", "OK", "Good", "Excellent"];
const qualityTone = (q: number) => (q >= 4 ? "text-emerald-600 dark:text-emerald-400" : q >= 3 ? "text-brand-600 dark:text-brand-400" : "text-red-600 dark:text-red-400");

// ── SECTION: Coach card (coach mode) ─────────────────────────────────────────
function CoachCard({ coach, quality }: { coach: SimCoach; quality: number | null | undefined }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="w-full rounded-[8px] border border-amber-500/30 bg-amber-500/5 text-left text-xs">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center gap-2 px-3 py-2" aria-expanded={open}>
        <Lightbulb className="h-3.5 w-3.5 text-amber-500 shrink-0" />
        <span className="font-semibold text-foreground/80">Coach</span>
        {quality !== null && quality !== undefined && (
          <span className={cn("font-bold", qualityTone(quality))}>{QUALITY[Math.max(0, Math.min(5, Math.round(quality)))]}</span>
        )}
        <span className="text-muted-foreground truncate flex-1">{coach.heard}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-2 border-t border-amber-500/20 pt-2">
          {coach.strong_answer?.length > 0 && (
            <div>
              <p className="font-semibold text-foreground/80 mb-1">A strong answer covers</p>
              <ul className="space-y-0.5 text-muted-foreground">
                {coach.strong_answer.map((s, i) => <li key={i} className="flex gap-1.5"><span className="text-amber-500">•</span>{s}</li>)}
              </ul>
            </div>
          )}
          {coach.better_answer && (
            <div>
              <p className="font-semibold text-foreground/80 mb-1">Try it like this</p>
              <p className="text-muted-foreground italic leading-relaxed">"{coach.better_answer}"</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── SECTION: Meeting arc (weighted areas) ────────────────────────────────────
function MeetingArc({ progress }: { progress: SimProgress }) {
  const dims = progress.dims.filter((d) => d.weight > 0);
  return (
    <div className="space-y-2.5">
      {dims.map((d) => {
        const active = d.key === progress.current_dim;
        const Icon = d.status === "covered" ? CheckCircle2 : d.status === "gap" ? AlertTriangle : Circle;
        return (
          <div key={d.key} className={cn("space-y-1", active && "")}>
            <div className="flex items-center gap-1.5 text-xs">
              <Icon className={cn("h-3.5 w-3.5 shrink-0",
                d.status === "covered" ? "text-emerald-500" : d.status === "gap" ? "text-orange-500" : active ? "text-primary" : "text-muted-foreground")} />
              <span className={cn("flex-1 truncate", active ? "font-bold text-foreground" : "text-muted-foreground")}>{d.label}</span>
              <span className="text-xs text-muted-foreground tabular-nums" title="How much this weighs at your stage">{d.weight}%</span>
            </div>
            <div className="h-1 bg-muted rounded-full overflow-hidden ml-5" title={d.score === null ? "Not assessed yet" : `Conviction ${d.score}/100`}>
              <div
                className={cn("h-full rounded-full transition-all duration-700",
                  d.score === null ? "bg-transparent" : d.score >= 70 ? "bg-emerald-500" : d.score >= 50 ? "bg-brand-500" : "bg-red-500")}
                style={{ width: `${d.score ?? 0}%` }}
              />
            </div>
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground pt-1">
        Question {Math.min(progress.questions_asked, progress.budget)} of about {progress.budget} · bars show how convinced the investor is
      </p>
    </div>
  );
}

// ── SECTION: Room ─────────────────────────────────────────────────────────────
export default function SimulationRoom(p: SimulationRoomProps) {
  const { session, messages, progress, temperature } = p;
  const lead = session.persona;
  const panel = session.panel?.length ? session.panel : [{ name: lead.name, firm: lead.firm }];
  const difficulty = difficultyOptions.find((d) => d.value === session.difficulty);
  const temp = getTempLabel(temperature);
  const lastInvestor = [...messages].reverse().find((m) => m.role === "persona");
  const waitingName = panel.length > 1 ? "The investors" : lead.name.split(" ")[0];
  const coachMode = session.mode === "coach";
  const blocked = p.sending || p.isTranscribing || p.autoEndPending;

  return (
    <div className="max-w-6xl mx-auto w-full h-[calc(100vh-7rem)] sm:h-[calc(100vh-5.5rem)] flex gap-4 animate-fade-in">
      <div className="flex-1 flex flex-col bg-card border rounded-[8px] shadow-sm overflow-hidden min-w-0">
        {/* ── Header ── */}
        <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-2.5 sm:py-3 border-b bg-muted/30 shrink-0">
          <div className="flex -space-x-2 shrink-0">
            {panel.map((x, i) => (
              <div key={i} className={cn("h-8 w-8 sm:h-10 sm:w-10 rounded-full flex items-center justify-center border-2 border-card text-xs sm:text-sm font-bold text-primary-foreground",
                i === 0 ? "bg-primary" : "bg-violet-600")}>{initials(x.name)}</div>
            ))}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <h2 className="font-semibold text-xs sm:text-sm truncate">{panel.map((x) => x.name).join(" & ")}</h2>
              {difficulty && <Badge variant="outline" className={cn("text-xs px-1.5 py-0 shrink-0", difficulty.color)}>{difficulty.label}</Badge>}
              <Badge variant="outline" className="text-xs px-1.5 py-0 shrink-0 hidden sm:inline-flex">{coachMode ? "Coach mode" : "Real meeting"}</Badge>
            </div>
            <p className="text-xs text-muted-foreground truncate">{[...new Set(panel.map((x) => x.firm).filter(Boolean))].join(" · ")}</p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1 text-xs font-mono font-semibold bg-muted px-2.5 py-1 rounded-full text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />{formatTime(p.elapsedSeconds)}
            </div>
            {p.phone && !p.talkMode && <Button variant="ghost" size="icon" className="h-10 w-10" onClick={p.onToggleHearInvestor}
              title={p.hearInvestor ? "Stop reading the investor aloud" : "Hear the investor"} aria-label={p.hearInvestor ? "Mute investor voice" : "Hear the investor"}>
              {p.hearInvestor ? <Volume2 className="h-4 w-4 text-primary" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}
            </Button>}
            <Button variant="destructive" size="sm" className="h-7 sm:h-8 px-2 sm:px-3 text-xs" onClick={p.onEnd} disabled={p.sending}>
              <span className="hidden sm:inline">End &amp; get&nbsp;</span>debrief
            </Button>
          </div>
        </div>

        {/* Mobile arc strip */}
        {progress && (
          <div className="lg:hidden flex items-center gap-2 px-3 py-1.5 border-b text-xs text-muted-foreground overflow-x-auto">
            <span className={cn("font-bold shrink-0", temp.color)}><EmojiIcon emoji={temp.emoji} className="inline-block h-4 w-4 mr-1 -mt-0.5 align-middle" />{temp.label}</span>
            <span className="shrink-0">·</span>
            {progress.dims.filter((d) => d.weight > 0).map((d) => (
              <span key={d.key} className={cn("shrink-0 px-1.5 py-0.5 rounded-full border",
                d.key === progress.current_dim ? "border-primary text-primary font-bold" : d.status === "covered" ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400" : d.status === "gap" ? "border-orange-500/40 text-orange-600" : "border-border")}>
                {d.label}
              </span>
            ))}
          </div>
        )}

        {p.autoEndPending && (
          <div className="px-3 sm:px-5 py-2.5 bg-brand-500/10 border-b border-brand-500/20 text-xs font-bold text-brand-600 dark:text-brand-400 flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            The meeting is wrapping up. Your debrief is on its way…
          </div>
        )}

        {/* ── Messages ── */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-4 bg-zinc-50/50 dark:bg-zinc-950/30">
          {messages.map((m, i) => {
            const isFounder = m.role === "founder";
            const name = isFounder ? "You" : m.speaker_name || panel[m.speaker ?? 0]?.name || lead.name;
            return (
              <div key={i} className={cn("flex gap-2.5 sm:gap-3", isFounder ? "flex-row-reverse" : "flex-row")}>
                <div className={cn("h-8 w-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold",
                  isFounder ? "bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200" : (m.speaker ?? 0) === 1 ? "bg-violet-600 text-primary-foreground" : "bg-primary text-primary-foreground")}>
                  {isFounder ? "You" : initials(name)}
                </div>
                <div className={cn("flex flex-col gap-1 max-w-[82%] sm:max-w-[76%]", isFounder && "items-end")}>
                  <span className="text-xs font-semibold text-muted-foreground">{name}</span>
                  <div className={cn("rounded-[8px] px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
                    isFounder ? "bg-primary text-primary-foreground rounded-tr-sm" : "bg-card border shadow-sm rounded-tl-sm",
                    m.pending && "opacity-70", m.failed && "ring-2 ring-red-500/60")}>
                    {m.content}
                  </div>
                  {m.failed && (
                    <button onClick={() => p.onRetry(i)} disabled={p.sending} className="flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline">
                      <RotateCcw className="h-3 w-3" /> Didn't go through — Retry
                    </button>
                  )}
                  {isFounder && m.coach && <CoachCard coach={m.coach} quality={m.quality} />}
                </div>
              </div>
            );
          })}
          {p.sending && (
            <div className="flex gap-3">
              <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center shrink-0 text-primary-foreground text-xs font-bold">{initials(lead.name)}</div>
              <div className="bg-card border shadow-sm rounded-[8px] rounded-tl-sm px-4 py-3 flex gap-1 items-center h-10" aria-label={`${waitingName} is thinking`}>
                <span className="h-2 w-2 bg-muted-foreground/40 rounded-full animate-bounce [animation-delay:0ms]" />
                <span className="h-2 w-2 bg-muted-foreground/40 rounded-full animate-bounce [animation-delay:150ms]" />
                <span className="h-2 w-2 bg-muted-foreground/40 rounded-full animate-bounce [animation-delay:300ms]" />
              </div>
            </div>
          )}
          <div ref={p.chatEndRef} />
        </div>

        {/* ── Input ── */}
        <div className="p-3 sm:p-4 bg-card border-t shrink-0">
          {p.questionTimer !== null && (
            <div className={cn("mb-2 flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold",
              p.questionTimer <= 15 ? "bg-red-500/10 text-red-600 dark:text-red-400" : "bg-muted text-muted-foreground")}>
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>{p.questionTimer}s to answer</span>
              <div className="flex-1 h-1 bg-muted-foreground/20 rounded-full overflow-hidden ml-1">
                <div className={cn("h-full rounded-full transition-all", p.questionTimer <= 15 ? "bg-red-500" : "bg-primary")} style={{ width: `${Math.min(100, (p.questionTimer / 90) * 100)}%` }} />
              </div>
            </div>
          )}
          {p.talkMode ? (
            <div className="flex flex-col items-center gap-2 py-1">
              <button type="button"
                onClick={p.isRecording ? p.onStopRecording : p.onStartRecording}
                disabled={p.sending || p.isTranscribing || p.autoEndPending}
                aria-label={p.isRecording ? "Stop and send your answer" : "Tap to answer aloud"}
                className={cn("h-16 w-16 rounded-full flex items-center justify-center shadow-md transition-colors disabled:opacity-50",
                  p.isRecording ? "bg-red-600 text-primary-foreground animate-pulse" : "bg-primary text-primary-foreground")}>
                {p.isTranscribing || p.sending ? <Loader2 className="h-6 w-6 animate-spin" /> : p.isRecording ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
              </button>
              <p className="text-xs text-muted-foreground text-center" aria-live="polite">
                {p.isRecording ? <span className="text-red-600 font-bold">Listening. Tap again when you're done and your answer is sent.</span>
                  : p.isTranscribing ? "Writing down your answer…"
                  : p.sending ? `${waitingName} is thinking…`
                  : "Tap the mic and answer out loud, as you would in the room."}
              </p>
              <button type="button" onClick={p.onToggleTalk} className="min-h-10 text-xs font-semibold text-primary hover:underline">
                Type instead
              </button>
            </div>
          ) : (<>
          <div className="flex gap-2 items-end">
            <div className="relative flex-1">
              <Textarea
                autoFocus
                disabled={blocked}
                value={p.chatInput}
                onChange={(e) => p.setChatInput(e.target.value)}
                onKeyDown={p.onKeyDown}
                aria-label="Your answer"
                placeholder={p.isTranscribing ? "Transcribing your answer…" : lastInvestor ? "Answer as you would in the room…" : "Type your answer…"}
                className={cn("min-h-[64px] max-h-[160px] rounded-[8px] text-sm resize-none", p.phone && "pr-12", p.isRecording && "border-red-500")}
                rows={3}
              />
              {p.phone && <Button size="icon" variant="ghost"
                className={cn("absolute right-1 bottom-1 h-10 w-10 rounded-lg", p.isRecording ? "text-red-600 bg-red-100 hover:bg-red-200 dark:bg-red-500/20" : "text-muted-foreground hover:text-primary")}
                onClick={p.isRecording ? p.onStopRecording : p.onStartRecording}
                disabled={p.sending || p.isTranscribing || p.autoEndPending}
                aria-label={p.isRecording ? "Stop recording" : "Answer by voice"}>
                {p.isTranscribing ? <Loader2 className="h-4 w-4 animate-spin" /> : p.isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </Button>}
            </div>
            <Button size="icon" disabled={blocked || !p.chatInput.trim()} className="h-11 w-11 rounded-[8px] shrink-0 mb-0.5" onClick={p.onSend} aria-label="Send answer">
              {p.sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            {p.isRecording ? <span className="text-red-600 font-bold">Recording — tap the mic again when you're done</span>
              : p.phone ? (coachMode ? "Coach mode: no clock, and a tip after each answer." : "Real meeting: answer before the clock runs out.")
              : coachMode ? "Coach mode: no clock, and a tip after each answer. Enter to send · Shift+Enter for a new line."
              : "Real meeting: answer before the clock runs out. Enter to send · Shift+Enter for a new line."}
          </p>
          {p.phone && (
            <button type="button" onClick={p.onToggleTalk} className="mt-1 min-h-10 text-xs font-semibold text-primary hover:underline">
              Talk mode: hear the investor and answer aloud
            </button>
          )}
          </>)}
        </div>
      </div>

      {/* ── Sidebar ── */}
      <div className="hidden lg:flex w-72 flex-col gap-3 shrink-0 overflow-y-auto">
        {progress && (
          <Card className="p-4">
            <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">The meeting</h4>
            <MeetingArc progress={progress} />
          </Card>
        )}
        <Card className="p-4">
          <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">Room temperature</h4>
          <p className={cn("text-sm font-bold", temp.color)}><EmojiIcon emoji={temp.emoji} className="inline-block h-4 w-4 mr-1 -mt-0.5 align-middle" />{temp.label}</p>
          <div className="flex justify-between text-xs text-muted-foreground mt-3">
            <span>Elapsed</span><span className="font-mono font-bold text-foreground">{formatTime(p.elapsedSeconds)}</span>
          </div>
        </Card>
        <Card className="p-4">
          {panel.map((x, i) => (
            <div key={i} className={cn("flex items-center gap-3", i > 0 && "mt-3 pt-3 border-t")}>
              <div className={cn("h-10 w-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0", i === 0 ? "bg-primary text-primary-foreground" : "bg-violet-600 text-primary-foreground")}>{initials(x.name)}</div>
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{x.name}</p>
                <p className="text-xs text-muted-foreground truncate">{x.firm}</p>
              </div>
            </div>
          ))}
          {session.briefing?.read && (
            <p className="text-xs text-muted-foreground mt-3 pt-3 border-t">
              Read before the meeting: {session.briefing.used.length ? session.briefing.used.join(", ") : "your founder profile"}.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
