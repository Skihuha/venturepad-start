// ═══════════════════════════════════════════════════════════════════
// FILE: SimulationPage.tsx
// PURPOSE: Thin orchestrator for the VC investor simulation feature.
//          Owns all state, refs, and API handlers; delegates rendering
//          entirely to focused sub-components.
// KEY SECTIONS:
//   • Imports + sub-component imports
//   • Types & Screen enum
//   • Component state declarations
//   • Audio / transcription handlers (startRecording, stopRecording, processAudio)
//   • useQuery for personas
//   • useEffects (auto-scroll, room timer)
//   • Timer logic (startQuestionTimer, stopQuestionTimer)
//   • Investor response handler (handleInvestorResponse)
//   • Timed-out / auto-submit handler (handleTimedOut)
//   • Core handlers (handleStart, handleSend, handleEnd, handleReset, handleKeyDown)
//   • Render — delegates to SimulationDebrief / SimulationRoom / SimulationLobby
// EXTERNAL DEPS: apiClient (/simulation/*), react-query personas, Whisper STT
// SUB-COMPONENTS: ./simulation/SimulationDebrief, SimulationRoom, SimulationLobby
// ═══════════════════════════════════════════════════════════════════

import { useState, useRef, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { stageOptions, difficultyOptions } from "./simulation/simulationConstants";
import SimulationDebrief from "./simulation/SimulationDebrief";
import SimulationRoom from "./simulation/SimulationRoom";
import SimulationLobby from "./simulation/SimulationLobby";

// ── SECTION: Types & Screen Enum ──────────────────────────────────────────────
type Screen = "lobby" | "room" | "debrief";

// ── SECTION: Component State Declarations ────────────────────────────────────
export default function SimulationPage() {
  const [screen, setScreen] = useState<Screen>("lobby");
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [messages, setMessages] = useState<any[]>([]);
  const [report, setReport] = useState<any>(null);
  const [sending, setSending] = useState(false);
  const [selectedPersona, setSelectedPersona] = useState<string>("");
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>("medium");
  const [selectedStage, setSelectedStage] = useState<string>("seed");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isTyping, setIsTyping] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [temperature, setTemperature] = useState<string>("neutral"); // engaged|curious|neutral|skeptical|checking_out
  const [topicProgress, setTopicProgress] = useState<{ covered: number; total: number; phase: number }>({
    covered: 0,
    total: 9,
    phase: 1,
  });
  const [questionTimer, setQuestionTimer] = useState<number | null>(null);
  const [silenceActive, setSilenceActive] = useState(false);
  const [autoEndPending, setAutoEndPending] = useState(false);
  const [vaultBriefSeen, setVaultBriefSeen] = useState(false);
  const [reportGenerating, setReportGenerating] = useState(false);

  const questionTimerRef = useRef<any>(null);
  const handleTimedOutRef = useRef<() => void>(() => {});
  const { toast } = useToast();
  const chatEndRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<any>(null);
  const sessionStartRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // ── SECTION: Audio / Transcription Handlers ──────────────────────────────────
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(chunksRef.current, { type: "audio/webm" });
        await processAudio(audioBlob);
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      toast({
        title: "Microphone Error",
        description: "Could not access microphone.",
        variant: "destructive",
      });
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const processAudio = async (blob: Blob) => {
    setIsTranscribing(true);
    try {
      const formData = new FormData();
      formData.append("file", blob, "recording.webm");
      const res = await apiClient.post<any>("/simulation/whisper-stt", formData);
      if (res.text) {
        setChatInput((prev) => (prev ? prev + " " + res.text : res.text));
      }
    } catch (err) {
      toast({
        title: "Transcription Failed",
        description: "AI could not process your voice. Try typing instead.",
        variant: "destructive",
      });
    } finally {
      setIsTranscribing(false);
    }
  };

  // ── SECTION: useQuery — Personas ─────────────────────────────────────────────
  const {
    data: personasData,
    isLoading: isLoadingPersonas,
    isError: isPersonasError,
  } = useQuery({
    queryKey: ["simulationPersonas", stageFilter],
    queryFn: () => {
      const params = stageFilter !== "all" ? `?stage=${stageFilter}` : "";
      return apiClient.get<any>(`/simulation/personas${params}`, undefined, undefined, 30_000);
    },
    retry: 2,
    staleTime: 5 * 60 * 1000,
  });

  const personas = personasData?.personas || [];

  // ── SECTION: useEffects ───────────────────────────────────────────────────────
  // Auto-scroll to latest message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  // Timer in the room
  useEffect(() => {
    if (screen === "room") {
      sessionStartRef.current = Date.now();
      timerRef.current = setInterval(() => {
        setElapsedSeconds(Math.floor((Date.now() - sessionStartRef.current) / 1000));
      }, 1000);
    }
    return () => clearInterval(timerRef.current);
  }, [screen]);

  // ── SECTION: Timer Logic (startQuestionTimer, stopQuestionTimer) ─────────────
  const startQuestionTimer = useCallback(
    (difficultyLevel: string) => {
      clearInterval(questionTimerRef.current);
      const duration = difficultyLevel === "brutal" ? 60 : difficultyLevel === "hard" ? 75 : 90;
      setQuestionTimer(duration);
      questionTimerRef.current = setInterval(() => {
        setQuestionTimer((prev) => {
          if (prev === null || prev <= 1) {
            clearInterval(questionTimerRef.current);
            if (prev === 1) {
              handleTimedOutRef.current();
            }
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    },
    [selectedDifficulty] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const stopQuestionTimer = useCallback(() => {
    clearInterval(questionTimerRef.current);
    setQuestionTimer(null);
  }, []);

  // ── SECTION: Investor Response Handler ───────────────────────────────────────
  const handleInvestorResponse = useCallback(
    (res: any) => {
      if (res.temperature) setTemperature(res.temperature);

      if (res.topics_covered !== undefined) {
        setTopicProgress({
          covered: res.topics_covered,
          total: res.topics_total || 9,
          phase: res.phase || 1,
        });
      }

      if (res.is_silence_move) {
        setSilenceActive(true);
        setTimeout(() => setSilenceActive(false), 5000);
      }

      if (res.auto_end) {
        setAutoEndPending(true);
        setTimeout(() => {
          handleEnd();
        }, 4000);
      }

      setMessages((prev) => [...prev, res]);
      startQuestionTimer(selectedDifficulty);
    },
    [startQuestionTimer, selectedDifficulty] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ── SECTION: Timed-Out / Auto-Submit Handler ──────────────────────────────────
  const handleTimedOut = useCallback(async () => {
    if (!session || sending) return;
    setSending(true);
    setIsTyping(true);
    setChatInput("");
    setMessages((prev) => [...prev, { role: "founder", content: "[No response — timer expired]" }]);
    try {
      const res = await apiClient.post<any>(
        `/simulation/${session.id}/message`,
        { content: "", timed_out: true },
        undefined,
        45_000
      );
      setIsTyping(false);
      handleInvestorResponse(res);
    } catch {
      setIsTyping(false);
    } finally {
      setSending(false);
    }
  }, [session, sending, handleInvestorResponse]);
  handleTimedOutRef.current = handleTimedOut;

  // ── SECTION: Core Handlers ────────────────────────────────────────────────────
  const handleStart = async () => {
    if (!selectedPersona) {
      toast({
        title: "Select an investor",
        description: "Choose an investor persona first.",
        variant: "destructive",
      });
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.post<any>(
        "/simulation/start",
        {
          persona_id: selectedPersona,
          difficulty: selectedDifficulty,
          geography: "Global",
          stage: selectedStage,
        },
        undefined,
        60_000
      );
      setSession(res);
      setMessages(res.messages || []);
      setVaultBriefSeen(true);
      setScreen("room");
      startQuestionTimer(selectedDifficulty);
    } catch (e: any) {
      toast({ title: "Failed to start", description: e.detail || e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!chatInput.trim() || !session || sending || silenceActive) return;
    const userMsg = chatInput.trim();
    setChatInput("");
    stopQuestionTimer();
    setMessages((prev) => [...prev, { role: "founder", content: userMsg }]);
    setSending(true);
    setIsTyping(true);

    let streamBuffer = "";
    let streamedMessageIndex: number | null = null;

    try {
      // 1. Attempt ultra-low-latency SSE streaming
      await apiClient.postSSE(
        `/simulation/${session.id}/stream`,
        { content: userMsg },
        (chunk) => {
          setIsTyping(false);
          if (chunk.token) {
            streamBuffer += chunk.token;
            setMessages((prev) => {
              if (streamedMessageIndex === null) {
                streamedMessageIndex = prev.length;
                return [...prev, { role: "persona", content: streamBuffer }];
              } else {
                const next = [...prev];
                next[streamedMessageIndex] = { role: "persona", content: streamBuffer };
                return next;
              }
            });
          } else if (chunk.done) {
            startQuestionTimer(selectedDifficulty);
          }
        }
      );
    } catch {
      // 2. Seamless fallback to standard endpoint if streaming fails
      try {
        const res = await apiClient.post<any>(
          `/simulation/${session.id}/message`,
          { content: userMsg },
          undefined,
          45_000
        );
        setIsTyping(false);
        handleInvestorResponse(res);
      } catch (err: any) {
        setIsTyping(false);
        toast({
          title: "Failed to send",
          description: err.detail || err.message,
          variant: "destructive",
        });
      }
    } finally {
      setIsTyping(false);
      setSending(false);
    }
  };

  const handleEnd = async () => {
    clearInterval(timerRef.current);
    setLoading(true);
    try {
      // Kick off async report generation — returns immediately
      await apiClient.post<any>(`/simulation/${session.id}/end`, {}, undefined, 10_000);
      setReportGenerating(true);

      // Poll for the report (up to 90s, checking immediately then every 2s)
      const MAX_ATTEMPTS = 30;
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, 2_000));
        }
        const res = await apiClient.get<any>(`/simulation/report/${session.id}`, undefined, undefined, 10_000);
        if (res?.status === "processing") continue;
        if (res?.score !== undefined) {
          setReport(res);
          setScreen("debrief");
          return;
        }
      }
      toast({ title: "Report is taking longer than usual", description: "Try refreshing in a moment.", variant: "destructive" });
    } catch (e: any) {
      toast({
        title: "Failed to end session",
        description: e.detail || e.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setReportGenerating(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleReset = () => {
    clearInterval(questionTimerRef.current);
    setQuestionTimer(null);
    setSilenceActive(false);
    setAutoEndPending(false);
    setTemperature("neutral");
    setTopicProgress({ covered: 0, total: 9, phase: 1 });
    setVaultBriefSeen(false);
    setScreen("lobby");
    setSession(null);
    setMessages([]);
    setReport(null);
    setElapsedSeconds(0);
    setSelectedPersona("");
    setSelectedStage("seed");
    setStageFilter("all");
    setReportGenerating(false);
  };

  // ── SECTION: Render — delegates to sub-components ────────────────────────────
  if (screen === "debrief" && report) {
    return <SimulationDebrief session={session} report={report} onReset={handleReset} />;
  }

  if (reportGenerating) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-6 bg-background">
        <div className="w-12 h-12 rounded-full border-4 border-primary border-t-transparent animate-spin" />
        <p className="text-lg font-semibold text-foreground">Generating your report…</p>
        <p className="text-sm text-muted-foreground max-w-xs text-center">
          Your brutal post-pitch analysis is being written. This usually takes 10–20 seconds.
        </p>
      </div>
    );
  }

  if (screen === "room" && session) {
    return (
      <SimulationRoom
        session={session}
        messages={messages}
        chatInput={chatInput}
        setChatInput={setChatInput}
        sending={sending}
        loading={loading}
        isTyping={isTyping}
        isRecording={isRecording}
        isTranscribing={isTranscribing}
        temperature={temperature}
        topicProgress={topicProgress}
        questionTimer={questionTimer}
        silenceActive={silenceActive}
        autoEndPending={autoEndPending}
        elapsedSeconds={elapsedSeconds}
        selectedDifficulty={selectedDifficulty}
        onSend={handleSend}
        onEnd={handleEnd}
        onKeyDown={handleKeyDown}
        onStartRecording={startRecording}
        onStopRecording={stopRecording}
        chatEndRef={chatEndRef}
      />
    );
  }

  // Lobby (includes vault brief modal logic inside SimulationLobby)
  return (
    <SimulationLobby
      stageOptions={stageOptions}
      difficultyOptions={difficultyOptions}
      personas={personas}
      isLoadingPersonas={isLoadingPersonas}
      isPersonasError={isPersonasError}
      selectedStage={selectedStage}
      setSelectedStage={setSelectedStage}
      selectedPersona={selectedPersona}
      setSelectedPersona={setSelectedPersona}
      selectedDifficulty={selectedDifficulty}
      setSelectedDifficulty={setSelectedDifficulty}
      stageFilter={stageFilter}
      setStageFilter={setStageFilter}
      loading={loading}
      vaultBriefSeen={vaultBriefSeen}
      onShowVaultBrief={() => {
        if (!selectedPersona) {
          toast({ title: "Select an investor", description: "Choose an investor persona first.", variant: "destructive" });
          return;
        }
        setVaultBriefSeen(false); // ensures vault brief modal shows
      }}
      onVaultBriefConfirm={() => {
        handleStart();
      }}
    />
  );
}
