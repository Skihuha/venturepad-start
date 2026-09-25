import { useState, useRef, useEffect } from "react";
import {
  Video, VideoOff, Loader2, Play, Square, CheckCircle, ArrowRight,
  ChevronRight, AlertTriangle, TrendingUp, MessageSquare, Lightbulb,
  Target, RefreshCw, Eye, Activity,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";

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
  has_slides: boolean;
  main_message: string;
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
    eye_contact: number;
    body_language: number;
    confidence: number;
  };
  content: {
    problem_clarity: number;
    solution_fit: number;
    market_credibility: number;
    traction_signal: number;
    ask_clarity: number;
    team_story: number;
  };
  confidence_gaps: Array<{ timestamp_approx: string; quote: string; issue: string }>;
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
    pct >= 45 ? "bg-amber-500" :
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

function ReadinessBadge({ value }: { value: string }) {
  const cfg: Record<string, { label: string; className: string }> = {
    "ready":        { label: "Investor Ready", className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30" },
    "almost ready": { label: "Almost Ready",   className: "bg-amber-500/10 text-amber-600 border-amber-500/30" },
    "not ready":    { label: "Not Ready Yet",  className: "bg-rose-500/10 text-rose-600 border-rose-500/30" },
  };
  const c = cfg[value?.toLowerCase()] ?? cfg["almost ready"];
  return (
    <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border ${c.className}`}>
      {c.label}
    </span>
  );
}

// ─── Selectors ────────────────────────────────────────────────────────────────

const SECTORS  = ["Fintech","Healthtech","Agritech","Edtech","Cleantech","Logistics","E-commerce","SaaS","Media","Other"];
const STAGES   = ["Pre-seed","Seed","Series A","Series B","Growth"];
const PERSONAS = ["VC (institutional)","Angel investor","Impact fund","DFI / Development finance","Accelerator","Family office","Other"];
const TONES    = [
  { value: "balanced", label: "Balanced" },
  { value: "coaching", label: "Coaching" },
  { value: "brutal",   label: "Brutal" },
];

type Step = "context" | "record" | "processing" | "report";

// ─── Main Page ────────────────────────────────────────────────────────────────

// ─── Coming Soon gate ─────────────────────────────────────────────────────────
// Video Review is intentionally gated: the previous version scored transcripts
// that were never actually extracted from the video (the upload endpoint
// discarded the file), so its feedback was not grounded in the recording.
// Rather than ship analysis we can't stand behind, the feature is paused until
// the real pipeline (stored upload → audio extraction → transcription → visual
// analysis) is built. The full page component below is preserved for that work.
const VIDEO_REVIEW_ENABLED = false;

function VideoComingSoon() {
  return (
    <div className="max-w-2xl mx-auto py-16 px-4 text-center space-y-6">
      <div className="mx-auto w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
        <Video className="h-8 w-8 text-primary" />
      </div>
      <div className="space-y-2">
        <div className="inline-block text-[11px] font-bold uppercase tracking-widest text-primary bg-primary/10 px-3 py-1 rounded-full">
          Coming Soon
        </div>
        <h1 className="text-2xl font-bold">Video Pitch Review</h1>
        <p className="text-muted-foreground leading-relaxed max-w-md mx-auto">
          We're rebuilding video analysis from the ground up — real delivery scoring
          from your actual recording, including presence, pacing, and on-camera
          confidence. It will be worth the wait.
        </p>
      </div>
      <div className="rounded-xl border bg-card p-4 max-w-md mx-auto text-left space-y-2">
        <p className="text-sm font-semibold">In the meantime, sharpen your delivery with:</p>
        <a href="/pitch?tab=voice" className="flex items-center gap-2 text-sm text-primary hover:underline">
          <ArrowRight className="h-4 w-4" /> Voice Coach — practice your pitch audio
        </a>
        <a href="/simulation" className="flex items-center gap-2 text-sm text-primary hover:underline">
          <ArrowRight className="h-4 w-4" /> Investor Simulation — live Q&amp;A under pressure
        </a>
      </div>
    </div>
  );
}

export default function VideoPage() {
  if (!VIDEO_REVIEW_ENABLED) return <VideoComingSoon />;
  return <VideoPageInner />;
}

function VideoPageInner() {
  const { user } = useAuthStore();
  const { toast } = useToast();

  const [step, setStep]         = useState<Step>("context");
  const [recording, setRecording]     = useState(false);
  const [loading, setLoading]         = useState(false);
  const [pollAttempts, setPollAttempts] = useState(0);
  const [deepReport, setDeepReport]   = useState<DeepReport | null>(null);

  const videoRef          = useRef<HTMLVideoElement>(null);
  const mediaRecorderRef  = useRef<MediaRecorder | null>(null);
  const videoChunksRef    = useRef<BlobPart[]>([]);
  const streamRef         = useRef<MediaStream | null>(null);
  const startTimeRef      = useRef<number>(0);
  const sessionIdRef      = useRef<string>("");
  const pollTimerRef      = useRef<any>(null);
  const sseAbortRef       = useRef<AbortController | null>(null);

  // ── Context form state ────────────────────────────────────────────────────
  const [ctx, setCtx] = useState<PitchContext>({
    startup_name:      "",
    sector:            user?.sector || "",
    stage:             user?.stage || "",
    target_raise_usd:  user?.funding_target || "",
    traction_summary:  "",
    investor_persona:  "",
    hardest_objection: "",
    feedback_tone:     "balanced",
    has_slides:        false,
    main_message:      "",
  });

  useEffect(() => {
    setCtx((c) => ({
      ...c,
      sector: user?.sector || c.sector,
      stage:  user?.stage  || c.stage,
      target_raise_usd: user?.funding_target || c.target_raise_usd,
    }));
  }, [user]);

  const updateCtx = (field: keyof PitchContext, value: any) =>
    setCtx((c) => ({ ...c, [field]: value }));

  // ── Start recording ───────────────────────────────────────────────────────
  const handleStartRecording = async () => {
    try {
      setLoading(true);

      const sessionRes = await apiClient.post<any>("/video/start", {});
      sessionIdRef.current = sessionRes.id;

      await apiClient.post("/video/context", {
        session_id: sessionRes.id,
        ...ctx,
      });

      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;

      const VIDEO_TYPES = ["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm","video/mp4"];
      const mimeType = VIDEO_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = mediaRecorder;
      videoChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) videoChunksRef.current.push(e.data);
      };

      mediaRecorder.start(500);
      setRecording(true);
      startTimeRef.current = Date.now();

    } catch (err: any) {
      if (err.name === "NotAllowedError") {
        toast({ title: "Camera Access Denied", description: "Allow camera access in your browser settings.", variant: "destructive" });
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

    mediaRecorderRef.current.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;

    setTimeout(async () => {
      const videoBlob    = new Blob(videoChunksRef.current, { type: "video/webm" });
      const durationSecs = (Date.now() - startTimeRef.current) / 1000;

      const formData = new FormData();
      formData.append("file", videoBlob, "pitch.webm");

      try {
        toast({ title: "Processing video...", description: "Uploading and starting analysis.", duration: 4000 });

        const uploadRes = await apiClient.upload<any>("/video/upload", formData);
        const url = uploadRes.file_url || "local://pitch.webm";

        await apiClient.post(`/video/${sessionIdRef.current}/end`, {
          video_url: url,
          duration_seconds: durationSecs,
          transcript: "",
          provider: "gemini",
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

  // ── Wait for report ────────────────────────────────────────────────────────
  // SSE first, falls back to the original polling loop if the stream itself
  // fails to open -- see the matching comment in VoicePage.tsx for the
  // reasoning, this is the identical pattern.
  const startPolling = (sid: string) => {
    let attempts = 0;
    const poll = async () => {
      try {
        const res = await apiClient.get<any>(`/video/${sid}/report`);
        if (res.status === "completed" && res.deep_analysis) {
          setDeepReport(res.deep_analysis);
          setStep("report");
          setLoading(false);
        } else {
          attempts++;
          setPollAttempts(attempts);
          if (attempts < 60) pollTimerRef.current = setTimeout(poll, 3000);
          else {
            toast({ title: "Still processing", description: "Refresh in a minute.", variant: "destructive" });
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
      `/video/${sid}/stream`,
      (eventType, data) => {
        if (eventType === "error") {
          toast({ title: "Analysis Failed", description: data.detail, variant: "destructive" });
          setLoading(false);
        } else if (eventType === "timeout") {
          toast({ title: "Still processing", description: "Refresh in a minute.", variant: "destructive" });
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
      poll();
    });
  };

  useEffect(() => () => {
    clearTimeout(pollTimerRef.current);
    sseAbortRef.current?.abort();
  }, []);

  const handleReset = () => {
    setStep("context");
    setRecording(false);
    setLoading(false);
    setDeepReport(null);
    setPollAttempts(0);
    videoChunksRef.current = [];
    sessionIdRef.current = "";
  };

  // ─── STEP 1: CONTEXT FORM ─────────────────────────────────────────────────
  if (step === "context") {
    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">Video Pitch Coach</h1>
          <p className="text-muted-foreground mt-1">Help the AI understand your pitch so it can evaluate content, presence, and investor signals.</p>
        </div>

        <Card className="p-6 bg-gradient-to-br from-primary/5 to-transparent border-primary/20 space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 bg-primary/10 rounded-lg flex items-center justify-center">
              <Video className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="font-bold text-lg">What the AI is Grading</h2>
              <p className="text-xs text-muted-foreground">Look into the camera. We analyze your presence, delivery, and pitch content.</p>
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
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1.5"><Eye className="h-3 w-3" /> Presence & Delivery</p>
              <ul className="text-xs text-foreground/80 space-y-1.5 pl-1">
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Eye Contact & Body Language</li>
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Pacing & Confidence Signals</li>
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Energy & Engagement</li>
                <li className="flex items-start gap-1.5"><span className="text-primary font-bold">→</span> Clarity of Articulation</li>
              </ul>
            </div>
          </div>
        </Card>

        <Card className="p-6 space-y-5">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Step 1 of 3 — Pitch Context</p>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Startup name</label>
            <Input placeholder="e.g. Paystack, M-KOPA" value={ctx.startup_name} onChange={(e) => updateCtx("startup_name", e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Sector</label>
              <select value={ctx.sector} onChange={(e) => updateCtx("sector", e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <option value="">Select sector</option>
                {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Stage</label>
              <select value={ctx.stage} onChange={(e) => updateCtx("stage", e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <option value="">Select stage</option>
                {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Funding ask (USD)</label>
              <Input placeholder="e.g. $500k, $2M" value={ctx.target_raise_usd} onChange={(e) => updateCtx("target_raise_usd", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Target investor</label>
              <select value={ctx.investor_persona} onChange={(e) => updateCtx("investor_persona", e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <option value="">Select type</option>
                {PERSONAS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Key traction / proof points</label>
            <Textarea
              placeholder="e.g. $40k MRR, 1,200 active users, 3 enterprise pilots signed"
              value={ctx.traction_summary}
              onChange={(e) => updateCtx("traction_summary", e.target.value)}
              rows={2}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Main message goal</label>
            <Input placeholder="e.g. 'Get them to agree to a second meeting'" value={ctx.main_message} onChange={(e) => updateCtx("main_message", e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Hardest objection you face</label>
            <Input placeholder="e.g. 'Market is too small'" value={ctx.hardest_objection} onChange={(e) => updateCtx("hardest_objection", e.target.value)} />
          </div>

          {/* Slides toggle */}
          <div className="flex items-center justify-between py-2 border-t border-border">
            <div>
              <p className="text-sm font-medium">Presenting with slides?</p>
              <p className="text-xs text-muted-foreground">We'll factor slide usage into the analysis.</p>
            </div>
            <button
              type="button"
              onClick={() => updateCtx("has_slides", !ctx.has_slides)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${ctx.has_slides ? "bg-primary" : "bg-muted"}`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${ctx.has_slides ? "translate-x-6" : "translate-x-1"}`} />
            </button>
          </div>

          {/* Feedback tone */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Feedback tone</label>
            <div className="grid grid-cols-3 gap-2">
              {TONES.map((t) => (
                <button key={t.value} type="button" onClick={() => updateCtx("feedback_tone", t.value)}
                  className={`p-3 rounded-lg border text-xs font-medium transition-all ${
                    ctx.feedback_tone === t.value
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:border-foreground/30"
                  }`}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <Button size="lg" className="w-full gap-2" onClick={() => setStep("record")}>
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
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">Video Pitch Analysis</h1>
          <p className="text-muted-foreground mt-1">
            {ctx.startup_name ? `${ctx.startup_name} · ${ctx.stage}` : "Look into the camera and pitch naturally."}
          </p>
        </div>

        <Card className="overflow-hidden border rounded-[8px] bg-zinc-950 shadow-none">
          <div className="aspect-video w-full relative flex items-center justify-center bg-black">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-cover transition-opacity duration-300 ${recording ? "opacity-100" : "opacity-0 absolute"}`}
            />
            {!recording && !loading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-500 gap-4">
                <VideoOff className="h-16 w-16 opacity-40" />
                <p className="text-sm">Camera feed will appear here</p>
              </div>
            )}
            {recording && (
              <div className="absolute top-4 right-4 flex items-center gap-2 bg-red-500/20 px-3 py-1.5 rounded-full border border-red-500/50 backdrop-blur-sm">
                <div className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                <span className="text-red-400 text-xs font-bold tracking-widest uppercase">Recording</span>
              </div>
            )}
          </div>

          <div className="p-6 bg-card border-t flex items-center justify-between gap-4">
            <div>
              <h3 className="font-semibold">{recording ? "Recording..." : "Ready"}</h3>
              <p className="text-sm text-muted-foreground">Ensure your face is well-lit and centred in frame.</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {!recording ? (
                <>
                  <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setStep("context")} disabled={loading}>
                    ← Edit context
                  </Button>
                  <Button size="lg" className="gap-2" onClick={handleStartRecording} disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4 fill-current" />}
                    {loading ? "Initialising..." : "Enable Camera"}
                  </Button>
                </>
              ) : (
                <Button size="lg" variant="destructive" className="gap-2" onClick={handleStopRecording} disabled={loading}>
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4 fill-current" />}
                  {loading ? "Analysing..." : "Stop & Analyse"}
                </Button>
              )}
            </div>
          </div>
        </Card>

        {ctx.startup_name && (
          <div className="flex flex-wrap gap-2">
            {[ctx.startup_name, ctx.sector, ctx.stage, ctx.has_slides ? "With slides" : "No slides", ctx.feedback_tone].filter(Boolean).map((v) => (
              <span key={String(v)} className="px-3 py-1 rounded-full text-xs font-medium bg-secondary text-secondary-foreground border border-border">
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
      { done: pollAttempts >= 1,  label: "Processing video and audio..." },
      { done: pollAttempts >= 4,  label: "Evaluating pitch content..." },
      { done: pollAttempts >= 7,  label: "Analysing confidence signals..." },
      { done: pollAttempts >= 10, label: "Measuring investor readiness..." },
      { done: pollAttempts >= 13, label: "Finalising your report..." },
    ];

    return (
      <div className="max-w-md mx-auto py-16 animate-fade-in text-center space-y-8">
        <div className="space-y-4">
          <div className="h-20 w-20 rounded-[8px] bg-primary/10 flex items-center justify-center mx-auto">
            <Video className="h-10 w-10 text-primary animate-pulse" />
          </div>
          <h1 className="font-sans text-3xl font-black">Analysing your video...</h1>
          <p className="text-muted-foreground leading-relaxed max-w-sm mx-auto">
            Claude is evaluating content quality, confidence signals, and investor readiness.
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
      overall >= 5 ? "text-amber-500" :
      "text-rose-500";

    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in pb-12">

        <div className="flex items-start justify-between">
          <div>
            <h1 className="font-sans text-2xl lg:text-3xl font-bold">Video Analysis Report</h1>
            {ctx.startup_name && (
              <p className="text-muted-foreground mt-0.5">{ctx.startup_name} · {ctx.sector} · {ctx.stage}</p>
            )}
          </div>
          <Button variant="ghost" size="sm" className="gap-1 shrink-0" onClick={handleReset}>
            <RefreshCw className="h-3.5 w-3.5" />
            New video
          </Button>
        </div>

        {/* Score header */}
        <Card className="p-6 flex items-center justify-between">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Overall Score</p>
            <p className={`text-5xl font-black ${overallColor}`}>{overall.toFixed(1)}<span className="text-lg font-normal text-muted-foreground">/10</span></p>
          </div>
          <div className="text-right space-y-2">
            <ReadinessBadge value={deepReport.investor_readiness} />
            {ctx.has_slides && <p className="text-xs text-muted-foreground">Presented with slides</p>}
          </div>
        </Card>

        {/* Verdict */}
        <Card className="p-5 border-l-4 border-l-primary">
          <p className="text-xs font-bold uppercase tracking-widest text-primary mb-2">Honest Assessment</p>
          <p className="text-sm leading-relaxed text-foreground">{deepReport.honest_verdict}</p>
        </Card>

        {/* Presence scores (video-specific) */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-primary" />
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Presence & Delivery</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScoreBar label="Eye Contact"    score={deepReport.delivery.eye_contact} />
            <ScoreBar label="Body Language"  score={deepReport.delivery.body_language} />
            <ScoreBar label="Confidence"     score={deepReport.delivery.confidence} />
            <ScoreBar label="Energy"         score={deepReport.delivery.energy} />
            <ScoreBar label="Pacing"         score={deepReport.delivery.pacing} />
            <ScoreBar label="Clarity"        score={deepReport.delivery.clarity} />
          </div>
        </Card>

        {/* Content scores */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Content Quality</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScoreBar label="Problem Clarity"    score={deepReport.content.problem_clarity} />
            <ScoreBar label="Solution Fit"       score={deepReport.content.solution_fit} />
            <ScoreBar label="Market Credibility" score={deepReport.content.market_credibility} />
            <ScoreBar label="Traction Signal"    score={deepReport.content.traction_signal} />
            <ScoreBar label="Ask Clarity"        score={deepReport.content.ask_clarity} />
            <ScoreBar label="Team Story"         score={deepReport.content.team_story} />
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

        {/* Confidence gaps */}
        {deepReport.confidence_gaps?.length > 0 && (
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Confidence Gaps</p>
            </div>
            <div className="space-y-3">
              {deepReport.confidence_gaps.map((g, i) => (
                <div key={i} className="border border-border rounded-lg p-4 space-y-1.5">
                  <span className="text-xs font-bold text-muted-foreground bg-muted px-2 py-0.5 rounded">{g.timestamp_approx}</span>
                  <p className="text-sm italic text-foreground">"{g.quote}"</p>
                  <p className="text-xs text-amber-600 dark:text-amber-400">{g.issue}</p>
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

        {/* Actions */}
        <div className="flex gap-3">
          <Button size="lg" className="flex-1 gap-2" onClick={() => window.location.href = "/dashboard"}>
            <ArrowRight className="h-4 w-4" />
            Dashboard
          </Button>
          <Button variant="outline" size="lg" className="gap-2" onClick={handleReset}>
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
