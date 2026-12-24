// ═══════════════════════════════════════════════════════════════════
// FILE: SimulationPage.tsx
// PURPOSE: Orchestrator for the Pitch Simulator (v2, `sim-room` Edge Function).
//          Owns meeting state and handlers; rendering lives in ./simulation/*.
// KEY SECTIONS:
//   • State
//   • Personas + memory queries
//   • Resume an unfinished meeting (sessionStorage)
//   • Timer (real mode only)
//   • Voice: record → transcribe; hear the investor (speechSynthesis)
//   • Handlers: start, send (with retry), end (debrief), reset
//   • Render — Lobby / Room / Debrief
// ═══════════════════════════════════════════════════════════════════

import { useState, useRef, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  simRoom, SimError, speakLine, stopSpeaking,
  type SimMessage, type SimProgress, type SimReport, type SimStartResult, type SimStage, type SimDifficulty, type SimMode,
} from "@/lib/sim-room";
import { stageOptions, difficultyOptions } from "./simulation/simulationConstants";
import { trackFirstResult } from "@/lib/funnel";
import { BuySheet } from "@/components/billing/BuySheet";
import SimulationDebrief from "./simulation/SimulationDebrief";
import SimulationRoom from "./simulation/SimulationRoom";
import CheckpointCard from "./simulation/CheckpointCard";
import SimulationLobby from "./simulation/SimulationLobby";

type Screen = "lobby" | "room" | "debrief";
const ACTIVE_KEY = "vp_sim_active";
const VOICE_KEY = "vp_sim_voice";
// Voice is for phones only: on a computer typing is faster, so the mic and
// "hear the investor" stay hidden there. Talk mode (phones): the investor speaks,
// you tap to answer aloud, and your answer is sent when you stop.
const TALK_KEY = "vp_sim_talk";
const store = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* private mode */ } },
  getLocal: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  setLocal: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// ── SECTION: State ────────────────────────────────────────────────────────────
export default function SimulationPage() {
  // A programme's pitch: opened from My programme with its id (pages/simulation/CheckpointCard.tsx).
  const checkpointId = useSearchParams()[0].get("checkpoint");
  const [screen, setScreen] = useState<Screen>("lobby");
  const [session, setSession] = useState<SimStartResult | null>(null);
  const [messages, setMessages] = useState<SimMessage[]>([]);
  const [progress, setProgress] = useState<SimProgress | null>(null);
  const [temperature, setTemperature] = useState("neutral");
  const [report, setReport] = useState<SimReport | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);
  const [starting, setStarting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);
  const [autoEndPending, setAutoEndPending] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [questionTimer, setQuestionTimer] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [hearInvestor, setHearInvestor] = useState(() => store.getLocal(VOICE_KEY) === "1");
  const phone = useIsMobile();
  const [talkPref, setTalkPref] = useState(() => store.getLocal(TALK_KEY) === "1");
  const talkMode = phone && talkPref;
  const talkRef = useRef(talkMode);
  talkRef.current = talkMode;

  // lobby choices
  const [selectedPersona, setSelectedPersona] = useState("");
  const [panelPersona, setPanelPersona] = useState("");
  const [selectedDifficulty, setSelectedDifficulty] = useState<SimDifficulty>("medium");
  const [selectedStage, setSelectedStage] = useState<SimStage>("seed");
  const [stageFilter, setStageFilter] = useState("seed");
  const [mode, setMode] = useState<SimMode>("coach");
  const [briefMode, setBriefMode] = useState<"read" | "cold">("read");
  const [showBrief, setShowBrief] = useState(false);

  const { toast } = useToast();
  const queryClient = useQueryClient();
  const chatEndRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval>>();
  const questionTimerRef = useRef<ReturnType<typeof setInterval>>();
  const startedAtRef = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timedOutRef = useRef<() => void>(() => {});
  const sendRef = useRef<(text: string) => void>(() => {});
  const endingRef = useRef(false);

  // ── SECTION: Personas + memory ──────────────────────────────────────────────
  const { data: personasData, isLoading: isLoadingPersonas, isError: isPersonasError } = useQuery({
    queryKey: ["simulationPersonas", stageFilter],
    queryFn: () => apiClient.get<any>(`/simulation/personas${stageFilter !== "all" ? `?stage=${stageFilter}` : ""}`, undefined, undefined, 30_000),
    retry: 2,
    staleTime: 5 * 60 * 1000,
  });
  const personas: any[] = personasData?.personas || [];
  const { data: memory } = useQuery({ queryKey: ["simMemory"], queryFn: () => simRoom.memory(), retry: 1, staleTime: 60_000 });

  // Start from what we know: the last meeting's stage, else the profile's. First-timers get the warm-up.
  const prefilled = useRef(false);
  useEffect(() => {
    if (!memory || prefilled.current) return;
    prefilled.current = true;
    const stage = memory.last?.stage ?? memory.profile_stage;
    if (stage) { setSelectedStage(stage); setSelectedPersona(""); }
    setStageFilter(stage ?? "seed");
    if (!memory.last) setSelectedDifficulty("easy");
  }, [memory]);

  // ── SECTION: Resume an unfinished meeting ───────────────────────────────────
  useEffect(() => {
    const raw = store.get(ACTIVE_KEY);
    if (!raw) return;
    let saved: SimStartResult;
    try { saved = JSON.parse(raw); } catch { store.set(ACTIVE_KEY, null); return; }
    simRoom.history(saved.id).then((h) => {
      if (h.status !== "active") { store.set(ACTIVE_KEY, null); return; }
      setSession(saved);
      setMessages(h.messages);
      setProgress(h.progress);
      setTemperature(h.temperature);
      setScreen("room");
    }).catch(() => store.set(ACTIVE_KEY, null));
  }, []);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, sending]);

  useEffect(() => {
    if (screen !== "room") return;
    startedAtRef.current = Date.now() - elapsedSeconds * 1000;
    timerRef.current = setInterval(() => setElapsedSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000)), 1000);
    return () => clearInterval(timerRef.current);
  }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { clearInterval(questionTimerRef.current); stopSpeaking(); }, []);

  // ── SECTION: Timer (real mode only — coach mode lets you think) ─────────────
  const stopQuestionTimer = useCallback(() => { clearInterval(questionTimerRef.current); setQuestionTimer(null); }, []);
  const startQuestionTimer = useCallback((m: SimMode, d: SimDifficulty) => {
    clearInterval(questionTimerRef.current);
    if (m !== "real") { setQuestionTimer(null); return; }
    setQuestionTimer(d === "brutal" ? 60 : d === "hard" ? 75 : 90);
    questionTimerRef.current = setInterval(() => {
      setQuestionTimer((prev) => {
        if (prev === null) return null;
        if (prev <= 1) { clearInterval(questionTimerRef.current); setTimeout(() => timedOutRef.current(), 0); return null; }
        return prev - 1;
      });
    }, 1000);
  }, []);

  const investorSays = useCallback((m: SimMessage) => {
    if (phone && (hearInvestor || talkMode)) speakLine(m.content, m.speaker ?? 0);
  }, [phone, hearInvestor, talkMode]);

  // ── SECTION: Voice ──────────────────────────────────────────────────────────
  const startRecording = async () => {
    try {
      stopSpeaking();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 2000) return;
        setIsTranscribing(true);
        try {
          const { text } = await simRoom.transcribe(blob);
          if (text && talkRef.current) sendRef.current(text);
          else if (text) setChatInput((prev) => (prev ? `${prev} ${text}` : text));
          else toast({ title: "Didn't catch that", description: "Try again a little closer to the mic, or type your answer." });
        } catch (e) {
          toast({ title: "Couldn't transcribe", description: e instanceof SimError ? e.message : "Try typing your answer instead.", variant: "destructive" });
        } finally {
          setIsTranscribing(false);
        }
      };
      rec.start();
      setIsRecording(true);
    } catch {
      toast({ title: "Microphone blocked", description: "Allow microphone access in your browser to answer by voice.", variant: "destructive" });
    }
  };
  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) { mediaRecorderRef.current.stop(); setIsRecording(false); }
  };
  const toggleTalk = () => {
    setTalkPref((v) => {
      store.setLocal(TALK_KEY, v ? "0" : "1");
      if (v) stopSpeaking();
      return !v;
    });
  };
  const toggleHearInvestor = () => {
    setHearInvestor((v) => {
      store.setLocal(VOICE_KEY, v ? "0" : "1");
      if (v) stopSpeaking();
      return !v;
    });
  };

  // ── SECTION: Handlers ───────────────────────────────────────────────────────
  const [buyOpen, setBuyOpen] = useState(false);
  const handleStart = async () => {
    if (!selectedPersona && !checkpointId) {
      toast({ title: "Choose an investor", description: "Pick who you're meeting first.", variant: "destructive" });
      return;
    }
    setStarting(true);
    try {
      const res = checkpointId ? await simRoom.startCheckpoint(checkpointId) : await simRoom.start({
        persona_id: selectedPersona, panel_persona_id: panelPersona || undefined,
        stage: selectedStage, difficulty: selectedDifficulty, mode, brief_mode: briefMode,
      });
      setSession(res);
      setMessages(res.messages);
      setProgress(res.progress);
      setTemperature(res.temperature);
      setElapsedSeconds(0);
      setShowBrief(false);
      setScreen("room");
      store.set(ACTIVE_KEY, JSON.stringify(res));
      queryClient.invalidateQueries({ queryKey: ["credits"] });
      startQuestionTimer(res.mode, res.difficulty);
      if (res.messages[0]) investorSays(res.messages[0]);
    } catch (e) {
      const err = e instanceof SimError ? e : new SimError("Couldn't open the meeting room.", "unavailable");
      // Nothing left: buy in place, then the same meeting starts.
      if (err.code === "insufficient_credits") setBuyOpen(true);
      else toast({
        title: err.code === "ai_unavailable" ? "The investor isn't available right now" : "Couldn't start the meeting",
        description: err.code === "ai_unavailable" ? "Nothing was used from your package. Try again in a minute." : err.message,
        variant: "destructive",
      });
    } finally {
      setStarting(false);
    }
  };

  const handleEnd = useCallback(async () => {
    if (!session || endingRef.current) return;
    endingRef.current = true;
    stopQuestionTimer();
    stopSpeaking();
    clearInterval(timerRef.current);
    setEnding(true);
    setEndError(null);
    try {
      const rep = await simRoom.end(session.id);
      setReport(rep);
      trackFirstResult("simulator");
      setScreen("debrief");
      store.set(ACTIVE_KEY, null);
      queryClient.invalidateQueries({ queryKey: ["simMemory"] });
      if (checkpointId) queryClient.invalidateQueries({ queryKey: ["cohort"] });
    } catch (e) {
      const err = e instanceof SimError ? e : null;
      if (err?.code === "empty") {
        toast({ title: "Nothing to assess yet", description: err.message });
        store.set(ACTIVE_KEY, null);
        resetToLobby();
        return;
      }
      setEndError(err?.message ?? "Couldn't write your debrief.");
    } finally {
      setEnding(false);
      endingRef.current = false;
    }
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Send an answer. `retryIndex` re-sends a founder message that failed. */
  const sendAnswer = async (text: string, opts: { timedOut?: boolean; retryIndex?: number } = {}) => {
    if (!session || sending) return;
    stopQuestionTimer();
    stopSpeaking();
    setSending(true);
    // Only one answer is in flight at a time, so the rendered list is current here.
    const idx = opts.retryIndex ?? messages.length;
    if (opts.retryIndex !== undefined) {
      setMessages((prev) => prev.map((m, i) => (i === idx ? { ...m, failed: false, pending: true } : m)));
    } else {
      setMessages((prev) => [...prev, { role: "founder", content: opts.timedOut ? "(No answer — time ran out)" : text, pending: true }]);
    }
    try {
      const res = await simRoom.turn(session.id, opts.timedOut ? "" : text, !!opts.timedOut);
      setMessages((prev) => {
        const next = prev.map((m, i) => (i === idx ? { ...m, pending: false, coach: res.coach, quality: res.answer_quality } : m));
        return [...next, res.reply];
      });
      setProgress(res.progress);
      setTemperature(res.temperature);
      investorSays(res.reply);
      if (res.auto_end) {
        setAutoEndPending(true);
        setTimeout(() => handleEnd(), 4500);
      } else {
        startQuestionTimer(session.mode, session.difficulty);
      }
    } catch (e) {
      const err = e instanceof SimError ? e : new SimError("Couldn't reach the meeting room.", "unavailable");
      if (err.code === "ended") {
        setMessages((prev) => prev.filter((_, i) => i !== idx));
        toast({ title: "This meeting has ended", description: "Writing your debrief now." });
        handleEnd();
        return;
      }
      setMessages((prev) => prev.map((m, i) => (i === idx ? { ...m, pending: false, failed: true } : m)));
      toast({ title: err.code === "ai_unavailable" ? "The investor stepped out for a moment" : "Your answer didn't go through", description: "Your answer is saved here — tap Retry.", variant: "destructive" });
    } finally {
      setSending(false);
    }
  };
  timedOutRef.current = () => sendAnswer("", { timedOut: true });
  sendRef.current = (text: string) => { setChatInput(""); void sendAnswer(text); };

  const handleSend = () => {
    const text = chatInput.trim();
    if (!text || sending) return;
    if (messages.some((m) => m.failed)) {
      toast({ title: "Retry your last answer first", description: "Tap Retry on the answer that didn't go through." });
      return;
    }
    setChatInput("");
    sendAnswer(text);
  };
  const handleRetry = (index: number) => sendAnswer(messages[index].content, { retryIndex: index, timedOut: messages[index].content.startsWith("(No answer") });

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const resetToLobby = () => {
    stopQuestionTimer();
    stopSpeaking();
    clearInterval(timerRef.current);
    setAutoEndPending(false);
    setEndError(null);
    setTemperature("neutral");
    setProgress(null);
    setSession(null);
    setMessages([]);
    setReport(null);
    setElapsedSeconds(0);
    setChatInput("");
    setScreen("lobby");
  };

  // ── SECTION: Render ─────────────────────────────────────────────────────────
  if (screen === "debrief" && report) {
    return <SimulationDebrief programme={!!checkpointId} report={report} onReset={resetToLobby} sessionId={session?.id ?? null} />;
  }

  if (ending || endError) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-5 px-4 text-center">
        {ending ? (
          <>
            <div className="w-12 h-12 rounded-full border-4 border-primary border-t-transparent animate-spin" />
            <p className="text-lg font-semibold">{session?.persona.name.split(" ")[0] ?? "The investor"} is writing up the meeting…</p>
            <p className="text-sm text-muted-foreground max-w-sm">Your score, the IC memo they'd send their partners, and what to fix before the next one. Usually 15–40 seconds.</p>
          </>
        ) : (
          <>
            <p className="text-lg font-semibold">The debrief didn't come through</p>
            <p className="text-sm text-muted-foreground max-w-sm">{endError} Your meeting is saved.</p>
            <div className="flex gap-3">
              <button onClick={() => { setEndError(null); setScreen("room"); }} className="px-4 py-2 rounded-[8px] border text-sm font-semibold hover:bg-muted">Back to the meeting</button>
              <button onClick={handleEnd} className="px-4 py-2 rounded-[8px] bg-primary text-primary-foreground text-sm font-bold">Try again</button>
            </div>
          </>
        )}
      </div>
    );
  }

  if (screen === "room" && session) {
    return (
      <SimulationRoom
        session={session}
        messages={messages}
        progress={progress}
        temperature={temperature}
        chatInput={chatInput}
        setChatInput={setChatInput}
        sending={sending}
        isRecording={isRecording}
        isTranscribing={isTranscribing}
        hearInvestor={hearInvestor}
        onToggleHearInvestor={toggleHearInvestor}
        phone={phone}
        talkMode={talkMode}
        onToggleTalk={toggleTalk}
        questionTimer={questionTimer}
        autoEndPending={autoEndPending}
        elapsedSeconds={elapsedSeconds}
        onSend={handleSend}
        onRetry={handleRetry}
        onEnd={handleEnd}
        onKeyDown={handleKeyDown}
        onStartRecording={startRecording}
        onStopRecording={stopRecording}
        chatEndRef={chatEndRef}
      />
    );
  }

  return (
    <>
    <BuySheet open={buyOpen} need="meeting" onClose={() => setBuyOpen(false)} onPaid={() => void handleStart()} />
    {checkpointId ? <CheckpointCard id={checkpointId} starting={starting} onStart={handleStart} /> : <SimulationLobby
      stageOptions={stageOptions}
      difficultyOptions={difficultyOptions}
      personas={personas}
      isLoadingPersonas={isLoadingPersonas}
      isPersonasError={isPersonasError}
      memory={memory ?? null}
      selectedStage={selectedStage}
      setSelectedStage={(v) => { prefilled.current = true; setSelectedStage(v as SimStage); }}
      selectedPersona={selectedPersona}
      setSelectedPersona={(v) => { setSelectedPersona(v); if (v === panelPersona) setPanelPersona(""); }}
      panelPersona={panelPersona}
      setPanelPersona={setPanelPersona}
      selectedDifficulty={selectedDifficulty}
      setSelectedDifficulty={(v) => { prefilled.current = true; setSelectedDifficulty(v as SimDifficulty); }}
      stageFilter={stageFilter}
      setStageFilter={setStageFilter}
      mode={mode}
      setMode={setMode}
      briefMode={briefMode}
      setBriefMode={setBriefMode}
      loading={starting}
      showBrief={showBrief}
      onShowBrief={() => {
        if (!selectedPersona) {
          toast({ title: "Choose an investor", description: "Pick who you're meeting first.", variant: "destructive" });
          return;
        }
        setShowBrief(true);
      }}
      onCloseBrief={() => setShowBrief(false)}
      onConfirm={handleStart}
    />}
    </>
  );
}
