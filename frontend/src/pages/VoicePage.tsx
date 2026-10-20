import { useState, useRef, useEffect } from "react";
import {
  Mic, MicOff, Loader2, Play, Square, CheckCircle, ArrowRight,
  ChevronRight, AlertTriangle, TrendingUp, MessageSquare, Lightbulb,
  Target, RefreshCw, Download, AudioWaveform,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import AdvisorCrossSell from "@/components/advisor/AdvisorCrossSell";
import CreditCostBadge from "@/components/credits/CreditCostBadge";

// ─── Types ────────────────────────────────────────────────────────────────────

interface PitchContext {
  startup_name: string;
  sector: string;
  stage: string;
  target_raise_usd: string;
  traction_summary: string;
  investor_persona: string;
  hardest_objection: string;
  feedback_tone: "balanced" | "coaching" | "brutal";
  pitch_duration_target: string;
}

interface DeepReport {
  overall_score: number;
  investor_readiness: string;
  honest_verdict: string;
  delivery: {
    pacing: number;
    filler_words: number;
    clarity: number;
    energy: number;
  };
  content: {
    problem_clarity: number;
    solution_fit: number;
    market_credibility: number;
    traction_signal: number;
    ask_clarity: number;
    team_story: number;
  };
  contradictions: Array<{ timestamp_approx: string; quote: string; issue: string }>;
  objection_gaps: string[];
  top_strength: string;
  critical_fix: string;
  improved_opener: string;
  investor_perspective: string;
}

// ─── Score Bar ────────────────────────────────────────────────────────────────

function ScoreBar({ label, score, max = 10 }: { label: string; score: number; max?: number }) {
  const pct = Math.round((score / max) * 100);
  const color =
    pct >= 70 ? "bg-emerald-500" :
    pct >= 45 ? "bg-brand-500" :
    "bg-rose-500";
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs font-medium">
        <span className="text-foreground">{label}</span>
        <span className="text-muted-foreground">{score}/{max}</span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-700 ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── Readiness Badge ──────────────────────────────────────────────────────────

function ReadinessBadge({ value }: { value: string }) {
  const cfg: Record<string, { label: string; className: string }> = {
    "ready":        { label: "Investor Ready", className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30" },
    "almost ready": { label: "Almost Ready",   className: "bg-brand-500/10 text-brand-600 border-brand-500/30" },
    "not ready":    { label: "Not Ready Yet",  className: "bg-rose-500/10 text-rose-600 border-rose-500/30" },
  };
  const c = cfg[value?.toLowerCase()] ?? cfg["almost ready"];
  return (
    <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border ${c.className}`}>
      {c.label}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type Step = "context" | "record" | "processing" | "report";

const SECTORS = ["Fintech","Healthtech","Agritech","Edtech","Cleantech","Logistics","E-commerce","SaaS","Media","Other"];
const STAGES  = ["Pre-seed","Seed","Series A","Series B","Growth"];
const PERSONAS = ["VC (institutional)","Angel investor","Impact fund","DFI / Development finance","Accelerator","Family office","Other"];
const TONES   = [
  { value: "balanced", label: "Balanced — honest + constructive" },
  { value: "coaching", label: "Coaching — growth-focused" },
  { value: "brutal",   label: "Brutal — no sugar-coating" },
];
const DURATIONS = ["30 seconds","60 seconds","2 minutes","5 minutes","10 minutes"];

export default function VoicePage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user } = useAuthStore();
  const { toast } = useToast();

  const [step, setStep]       = useState<Step>("context");
  const [session, setSession] = useState<any>(null);
  const [recording, setRecording]     = useState(false);
  const [loading, setLoading]         = useState(false);
  const [analyzerData, setAnalyzerData] = useState<number[]>(new Array(30).fill(10));
  const [pollAttempts, setPollAttempts] = useState(0);
  const [deepReport, setDeepReport]   = useState<DeepReport | null>(null);

  const mediaRecorderRef  = useRef<MediaRecorder | null>(null);
  const audioChunksRef    = useRef<BlobPart[]>([]);
  const streamRef         = useRef<MediaStream | null>(null);
  const startTimeRef      = useRef<number>(0);
  const intervalRef       = useRef<any>(null);
  const audioContextRef   = useRef<AudioContext | null>(null);
  const pollTimerRef      = useRef<any>(null);
  const sseAbortRef       = useRef<AbortController | null>(null);
  const sessionIdRef      = useRef<string>("");

  // ── Context form state ────────────────────────────────────────────────────
  const [ctx, setCtx] = useState<PitchContext>({
    startup_name:        "",
    sector:              user?.sector || "",
    stage:               user?.stage || "",
    target_raise_usd:    user?.funding_target || "",
    traction_summary:    "",
    investor_persona:    "",
    hardest_objection:   "",
    feedback_tone:       "balanced",
    pitch_duration_target: "60 seconds",
  });

  // Pre-fill from user profile
  useEffect(() => {
    setCtx((c) => ({
      ...c,
      sector: user?.sector || c.sector,
      stage:  user?.stage  || c.stage,
      target_raise_usd: user?.funding_target || c.target_raise_usd,
    }));
  }, [user]);

  const updateCtx = (field: keyof PitchContext, value: string) =>
    setCtx((c) => ({ ...c, [field]: value }));

  // ── Start recording ───────────────────────────────────────────────────────
  const handleStartRecording = async () => {
    try {
      setLoading(true);

      // Create session + save context
      const sessionRes = await apiClient.post<any>("/voice/start", {});
      setSession(sessionRes);
      sessionIdRef.current = sessionRes.id;

      await apiClient.post("/voice/context", {
        session_id: sessionRes.id,
        ...ctx,
      });

      // Request mic
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const AUDIO_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
      const mimeType = AUDIO_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.start(250);
      setRecording(true);
      startTimeRef.current = Date.now();

      // Audio visualizer
      audioContextRef.current = new window.AudioContext();
      const source   = audioContextRef.current.createMediaStreamSource(stream);
      const analyser = audioContextRef.current.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      intervalRef.current = setInterval(() => {
        analyser.getByteFrequencyData(dataArray);
        setAnalyzerData(Array.from(dataArray).slice(0, 30).map((v) => Math.max(10, v)));
      }, 100);

    } catch (err: any) {
      if (err.name === "NotAllowedError") {
        toast({ title: "Microphone Access Denied", description: "Allow microphone access in browser settings.", variant: "destructive" });
      } else {
        toast({ title: "Failed to start", description: err.message || "Check your connection.", variant: "destructive" });
      }
    } finally {
      setLoading(false);
    }
  };

  // ── Stop recording ────────────────────────────────────────────────────────
  const handleStopRecording = async () => {
    if (!mediaRecorderRef.current) return;
    setLoading(true);
    setRecording(false);
    clearInterval(intervalRef.current);

    mediaRecorderRef.current.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioContextRef.current?.close();

    setTimeout(async () => {
      const audioBlob     = new Blob(audioChunksRef.current, { type: "audio/webm" });
      const durationSecs  = (Date.now() - startTimeRef.current) / 1000;

      const formData = new FormData();
      formData.append("file", audioBlob, "pitch.webm");

      try {
        toast({ title: "Transcribing audio...", description: "Deepgram is processing your pitch.", duration: 4000 });

        const uploadRes  = await apiClient.upload<any>("/voice/upload", formData);
        const transcript = uploadRes.transcript || `Voice pitch recorded for ${Math.round(durationSecs)}s`;

        await apiClient.post(`/voice/${sessionIdRef.current}/end`, {
          transcript,
          duration_seconds: durationSecs,
          provider: "claude",
        });

        setStep("processing");
        setPollAttempts(0);
        startPolling(sessionIdRef.current);

      } catch (err: any) {
        toast({ title: "Analysis Failed", description: err.message, variant: "destructive" });
        setLoading(false);
      }
    }, 500);
  };

  // ── Wait for deep report ──────────────────────────────────────────────────
  // SSE first (one push when ready, instead of a request every 3s); falls
  // back to the original polling loop if the stream itself fails to open
  // (network hiccup, proxy that buffers/strips SSE, etc.) so this degrades
  // to the exact previous behavior rather than a dead screen.
  const startPolling = (sid: string) => {
    let attempts = 0;
    const poll = async () => {
      try {
        const res = await apiClient.get<any>(`/voice/${sid}/report`);
        if (res.status === "completed" && res.deep_analysis) {
          setDeepReport(res.deep_analysis);
          setStep("report");
          setLoading(false);
        } else {
          attempts++;
          setPollAttempts(attempts);
          if (attempts < 60) {
            pollTimerRef.current = setTimeout(poll, 3000);
          } else {
            toast({ title: "Taking longer than expected", description: "Refresh in a minute to see your report.", variant: "destructive" });
            setLoading(false);
          }
        }
      } catch {
        attempts++;
        setPollAttempts(attempts);
        if (attempts < 60) pollTimerRef.current = setTimeout(poll, 3000);
      }
    };

    const controller = new AbortController();
    sseAbortRef.current = controller;
    apiClient.streamSSE(
      `/voice/${sid}/stream`,
      (eventType, data) => {
        if (eventType === "error") {
          toast({ title: "Analysis Failed", description: data.detail, variant: "destructive" });
          setLoading(false);
        } else if (eventType === "timeout") {
          toast({ title: "Taking longer than expected", description: "Refresh in a minute to see your report.", variant: "destructive" });
          setLoading(false);
        } else if (data.status === "completed" && data.deep_analysis) {
          setDeepReport(data.deep_analysis);
          setStep("report");
          setLoading(false);
        }
      },
      controller.signal,
    ).catch((err) => {
      if (err?.name === "AbortError") return;
      poll(); // stream never opened -- fall back to the proven polling path
    });
  };

  useEffect(() => () => {
    clearTimeout(pollTimerRef.current);
    sseAbortRef.current?.abort();
  }, []);

  // ── Reset ─────────────────────────────────────────────────────────────────
  const handleReset = () => {
    setStep("context");
    setSession(null);
    setRecording(false);
    setLoading(false);
    setDeepReport(null);
    setPollAttempts(0);
    audioChunksRef.current = [];
    sessionIdRef.current = "";
  };

  // ─── STEP 1: CONTEXT FORM ─────────────────────────────────────────────────
  if (step === "context") {
    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        {!embedded && (
          <div>
            <h1 className="font-sans text-2xl lg:text-3xl font-bold">Voice Pitch Coach</h1>
            <p className="text-muted-foreground mt-1">Get brutally honest AI feedback on your vocal delivery and pitch content.</p>
          </div>
        )}

        <Card className="p-6 bg-gradient-to-br from-primary/5 to-transparent border-primary/20 space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 bg-primary/10 rounded-lg flex items-center justify-center">
              <AudioWaveform className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-bold text-lg">What the AI is Grading</h2>
              <p className="text-xs text-muted-foreground">Speak naturally. We analyze both what you say and how you say it.</p>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            <div className="bg-background rounded-lg p-3 border">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1.5"><MessageSquare className="h-3 w-3" /> Content Integrity</p>
              <ul className="text-xs text-foreground/80 space-y-1.5 pl-1">
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Problem & Solution Clarity</li>
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Market Size Credibility</li>
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Traction & Proof Signals</li>
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Addressing Key Objections</li>
              </ul>
            </div>
            <div className="bg-background rounded-lg p-3 border">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1.5"><Mic className="h-3 w-3" /> Vocal Delivery</p>
              <ul className="text-xs text-foreground/80 space-y-1.5 pl-1">
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Pacing & Confidence</li>
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Filler Word Usage (ums, ahs)</li>
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Energy & Engagement</li>
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Hesitations & Contradictions</li>
              </ul>
            </div>
          </div>
        </Card>

        <Card className="p-6 space-y-5">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Step 1 of 3 — Pitch Context</p>

          {/* Startup name */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Startup name</label>
            <Input
              placeholder="e.g. Paystack, M-KOPA, Andela"
              value={ctx.startup_name}
              onChange={(e) => updateCtx("startup_name", e.target.value)}
            />
          </div>

          {/* Sector + Stage */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Sector</label>
              <select
                value={ctx.sector}
                onChange={(e) => updateCtx("sector", e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Select sector</option>
                {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Stage</label>
              <select
                value={ctx.stage}
                onChange={(e) => updateCtx("stage", e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Select stage</option>
                {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          {/* Funding ask + Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Funding ask (USD)</label>
              <Input
                placeholder="e.g. $500k, $2M"
                value={ctx.target_raise_usd}
                onChange={(e) => updateCtx("target_raise_usd", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Pitch duration target</label>
              <select
                value={ctx.pitch_duration_target}
                onChange={(e) => updateCtx("pitch_duration_target", e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {DURATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>

          {/* Traction */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Key traction / proof points</label>
            <Textarea
              placeholder="e.g. $40k MRR, 1,200 active users, signed 3 enterprise pilots, growing 25% MoM"
              value={ctx.traction_summary}
              onChange={(e) => updateCtx("traction_summary", e.target.value)}
              rows={2}
            />
          </div>

          {/* Investor persona */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Target investor type</label>
            <select
              value={ctx.investor_persona}
              onChange={(e) => updateCtx("investor_persona", e.target.value)}
              className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Who are you pitching to?</option>
              {PERSONAS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          {/* Hardest objection */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Hardest objection you face</label>
            <Input
              placeholder="e.g. 'The market is too small' / 'You're too early'"
              value={ctx.hardest_objection}
              onChange={(e) => updateCtx("hardest_objection", e.target.value)}
            />
          </div>

          {/* Feedback tone */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Feedback tone</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {TONES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => updateCtx("feedback_tone", t.value)}
                  className={`p-3 rounded-lg border text-xs font-medium text-left transition-all ${
                    ctx.feedback_tone === t.value
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:border-foreground/30"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <Button
            size="lg"
            className="w-full gap-2"
            onClick={() => setStep("record")}
          >
            Continue to Record
            <ChevronRight className="h-4 w-4" />
          </Button>
        </Card>
      </div>
    );
  }

  // ─── STEP 2: RECORD ───────────────────────────────────────────────────────
  if (step === "record") {
    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">Voice Pitch Analysis</h1>
          <p className="text-muted-foreground mt-1">
            {ctx.startup_name
              ? `Recording for ${ctx.startup_name} · ${ctx.pitch_duration_target} target`
              : "Record your pitch — speak naturally."}
          </p>
        </div>

        {!recording && <CreditCostBadge feature="voice" />}

        <Card className="p-10 flex flex-col items-center justify-center text-center relative overflow-hidden min-h-[320px]">
          {/* Waveform visualizer */}
          {recording && (
            <div className="absolute inset-x-0 bottom-0 h-28 opacity-20 flex items-end justify-center gap-[2px]">
              {analyzerData.map((val, i) => (
                <div
                  key={i}
                  className="w-[5px] bg-primary rounded-t"
                  style={{ height: `${(val / 255) * 100}%`, transition: "height 0.1s ease-out" }}
                />
              ))}
            </div>
          )}

          <div className={`h-24 w-24 rounded-full flex items-center justify-center mb-6 z-10 transition-colors ${
            recording ? "bg-red-500/20 text-red-500 animate-pulse" : "bg-primary/10 text-primary"
          }`}>
            {recording ? <Mic className="h-12 w-12" /> : <MicOff className="h-10 w-10 opacity-50" />}
          </div>

          <h2 className="font-sans font-semibold text-2xl mb-3 z-10">
            {loading && !recording ? "Analyzing..." : recording ? "Recording in progress..." : "Ready to record"}
          </h2>
          <p className="text-muted-foreground max-w-sm mb-8 z-10 text-sm">
            {recording
              ? "Speak your pitch clearly. The AI captures every word — content, delivery, and intent."
              : "Click Start Pitch to begin. Aim for your target duration for the most accurate analysis."}
          </p>

          <div className="z-10 flex gap-3">
            {!recording ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1 text-muted-foreground"
                  onClick={() => setStep("context")}
                  disabled={loading}
                >
                  ← Edit context
                </Button>
                <Button
                  size="lg"
                  className="gap-2 h-14 text-base px-8 shadow-none"
                  onClick={handleStartRecording}
                  disabled={loading}
                >
                  {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5 fill-current" />}
                  {loading ? "Connecting..." : "Start Pitch"}
                </Button>
              </>
            ) : (
              <Button
                size="lg"
                variant="destructive"
                className="gap-2 h-14 text-base px-8 shadow-none"
                onClick={handleStopRecording}
                disabled={loading}
              >
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Square className="h-5 w-5 fill-current" />}
                {loading ? "Analyzing..." : "Stop & Analyze"}
              </Button>
            )}
          </div>
        </Card>

        {/* Context summary chip */}
        {ctx.startup_name && (
          <div className="flex flex-wrap gap-2">
            {[ctx.startup_name, ctx.sector, ctx.stage, ctx.target_raise_usd, ctx.feedback_tone].filter(Boolean).map((v) => (
              <span key={v} className="px-3 py-1 rounded-full text-xs font-medium bg-secondary text-secondary-foreground border border-border">
                {v}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ─── STEP 3: PROCESSING ───────────────────────────────────────────────────
  if (step === "processing") {
    const processingSteps = [
      { done: pollAttempts >= 1,  label: "Transcribing your pitch..." },
      { done: pollAttempts >= 4,  label: "Analysing content quality..." },
      { done: pollAttempts >= 7,  label: "Detecting contradictions & gaps..." },
      { done: pollAttempts >= 10, label: "Writing investor perspective..." },
      { done: pollAttempts >= 13, label: "Finalising your report..." },
    ];

    return (
      <div className="max-w-md mx-auto py-16 animate-fade-in text-center space-y-8">
        <div className="space-y-4">
          <div className="h-20 w-20 rounded-[8px] bg-primary/10 flex items-center justify-center mx-auto">
            <Mic className="h-10 w-10 text-primary animate-pulse" />
          </div>
          <h1 className="font-sans text-3xl font-black">Analysing your pitch...</h1>
          <p className="text-muted-foreground leading-relaxed max-w-sm mx-auto">
            Claude is reviewing every word — content, contradictions, investor signals, and delivery quality.
          </p>
        </div>

        <div className="space-y-3 text-left">
          {processingSteps.map((s, i) => (
            <div key={i} className="flex items-center gap-3 text-sm">
              {s.done ? (
                <CheckCircle className="h-4 w-4 text-emerald-500 shrink-0" />
              ) : i === Math.min(Math.floor(pollAttempts / 3), 4) ? (
                <Loader2 className="h-4 w-4 text-primary animate-spin shrink-0" />
              ) : (
                <div className="h-4 w-4 rounded-full border-2 border-muted shrink-0" />
              )}
              <span className={s.done ? "text-foreground" : "text-muted-foreground"}>{s.label}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ─── STEP 4: DEEP REPORT ──────────────────────────────────────────────────
  if (step === "report" && deepReport) {
    const overall = deepReport.overall_score ?? 0;
    const overallColor =
      overall >= 7 ? "text-emerald-500" :
      overall >= 5 ? "text-brand-500" :
      "text-rose-500";

    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in pb-12">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h1 className="font-sans text-2xl lg:text-3xl font-bold">Pitch Analysis Report</h1>
            {ctx.startup_name && (
              <p className="text-muted-foreground mt-0.5">{ctx.startup_name} · {ctx.sector} · {ctx.stage}</p>
            )}
          </div>
          <Button variant="ghost" size="sm" className="gap-1 shrink-0 w-fit" onClick={handleReset}>
            <RefreshCw className="h-3.5 w-3.5" />
            New pitch
          </Button>
        </div>

        {/* Overall score */}
        <Card className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Overall Score</p>
            <p className={`text-4xl sm:text-5xl font-black ${overallColor}`}>{overall.toFixed(1)}<span className="text-lg font-normal text-muted-foreground">/10</span></p>
          </div>
          <div className="sm:text-right space-y-2">
            <ReadinessBadge value={deepReport.investor_readiness} />
            {ctx.feedback_tone && (
              <p className="text-xs text-muted-foreground capitalize">{ctx.feedback_tone} feedback</p>
            )}
          </div>
        </Card>

        {/* Honest verdict */}
        <Card className="p-5 border-l-4 border-l-primary">
          <p className="text-xs font-bold uppercase tracking-widest text-primary mb-2">Investor Verdict</p>
          <p className="text-sm leading-relaxed text-foreground">{deepReport.honest_verdict}</p>
        </Card>

        {/* Content scores */}
        <Card className="p-5 space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Content Quality</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScoreBar label="Problem Clarity"      score={deepReport.content.problem_clarity} />
            <ScoreBar label="Solution Fit"         score={deepReport.content.solution_fit} />
            <ScoreBar label="Market Credibility"   score={deepReport.content.market_credibility} />
            <ScoreBar label="Traction Signal"      score={deepReport.content.traction_signal} />
            <ScoreBar label="Ask Clarity"          score={deepReport.content.ask_clarity} />
            <ScoreBar label="Team Story"           score={deepReport.content.team_story} />
          </div>
        </Card>

        {/* Delivery scores */}
        <Card className="p-5 space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Delivery Quality</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScoreBar label="Pacing"       score={deepReport.delivery.pacing} />
            <ScoreBar label="Filler Words" score={deepReport.delivery.filler_words} />
            <ScoreBar label="Clarity"      score={deepReport.delivery.clarity} />
            <ScoreBar label="Energy"       score={deepReport.delivery.energy} />
          </div>
        </Card>

        {/* Top Strength */}
        {deepReport.top_strength && (
          <Card className="p-5 border-t-4 border-t-emerald-500 space-y-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-500" />
              <span className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">Top Strength</span>
            </div>
            <p className="text-sm leading-relaxed text-foreground">{deepReport.top_strength}</p>
          </Card>
        )}

        {/* Critical Fix */}
        {deepReport.critical_fix && (
          <Card className="p-5 border-t-4 border-t-rose-500 space-y-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-500" />
              <span className="text-xs font-bold uppercase tracking-widest text-rose-600 dark:text-rose-400">Critical Fix</span>
            </div>
            <p className="text-sm leading-relaxed text-foreground">{deepReport.critical_fix}</p>
          </Card>
        )}

        {/* Contradictions */}
        {deepReport.contradictions?.length > 0 && (
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-brand-500" />
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Contradictions & Weak Signals
              </p>
            </div>
            <div className="space-y-3">
              {deepReport.contradictions.map((c, i) => (
                <div key={i} className="border border-border rounded-lg p-4 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-muted-foreground bg-muted px-2 py-0.5 rounded">
                      {c.timestamp_approx}
                    </span>
                  </div>
                  <p className="text-sm italic text-foreground">"{c.quote}"</p>
                  <p className="text-xs text-brand-600 dark:text-brand-400">{c.issue}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Objection gaps */}
        {deepReport.objection_gaps?.length > 0 && (
          <Card className="p-5 space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Objections Not Addressed</p>
            <ul className="space-y-2">
              {deepReport.objection_gaps.map((gap, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                  <Target className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  {gap}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* Improved opener */}
        {deepReport.improved_opener && (
          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-primary" />
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Rewritten Opener</p>
            </div>
            <p className="text-sm leading-relaxed text-foreground bg-primary/5 p-4 rounded-lg border border-primary/20 italic">
              "{deepReport.improved_opener}"
            </p>
          </Card>
        )}

        {/* Investor perspective */}
        {deepReport.investor_perspective && (
          <Card className="p-5 bg-foreground text-background rounded-[8px] space-y-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 opacity-60" />
              <p className="text-xs font-bold uppercase tracking-widest opacity-60">
                {ctx.investor_persona ? `${ctx.investor_persona} Perspective` : "Investor Perspective"}
              </p>
            </div>
            <p className="text-sm leading-relaxed font-medium">{deepReport.investor_perspective}</p>
          </Card>
        )}

        <AdvisorCrossSell context="voice" />

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3">
          <Button size="lg" className="flex-1 gap-2" onClick={() => window.location.href = "/dashboard"}>
            <ArrowRight className="h-4 w-4" />
            Dashboard
          </Button>
          <Button variant="outline" size="lg" className="gap-2 sm:shrink-0" onClick={handleReset}>
            <RefreshCw className="h-4 w-4" />
            Record Again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto py-16 text-center">
      <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
    </div>
  );
}
