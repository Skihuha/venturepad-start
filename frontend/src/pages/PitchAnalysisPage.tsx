import { useState, useRef, useEffect } from "react";
import {
  Mic, MicOff, Video, VideoOff, Loader2, Play, Square,
  CheckCircle, ArrowRight, AudioWaveform, Brain, TrendingUp,
  Zap, MessageSquare, Eye, Activity, RotateCcw, AlignLeft, CheckCircle2, Clock, Flame, Volume2
} from "lucide-react";
import pitchAnalysisVisual from "@/assets/pitch-analysis-visual.png";
const visualImg = pitchAnalysisVisual;
const pitchListener = pitchAnalysisVisual; // backward compat with JSX
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { HowToButton } from "@/components/ui/HowToButton";

// ── Voice Analysis Tab ──────────────────────────────────────────────────────
function ProviderSelector({ value, onChange, options }: {
  value: string;
  onChange: (v: string) => void;
  options: { id: string, label: string }[];
}) {
  return (
    <div className="flex items-center gap-2 flex-wrap bg-background border rounded-full px-1.5 py-1.5 shadow-sm">
      <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground ml-2 mr-1">Engine</span>
      {options.map((opt) => (
        <button
          key={opt.id}
          onClick={() => onChange(opt.id)}
          className={cn(
            "px-3 py-1 rounded-full text-xs font-semibold transition-all duration-200",
            value === opt.id
              ? "bg-primary text-primary-foreground shadow shadow-primary/20 scale-105"
              : "text-muted-foreground hover:bg-muted"
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function VoiceTab() {
  const [session, setSession] = useState<any>(null);
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [analyzerData, setAnalyzerData] = useState<number[]>(new Array(30).fill(10));
  const [report, setReport] = useState<any>(null);
  const [deepAnalysis, setDeepAnalysis] = useState<any>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [fillerInstances, setFillerInstances] = useState<{ word: string; count: number }[]>([]);
  const [sessionHistory, setSessionHistory] = useState<any[]>([]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const startTimeRef = useRef<number>(0);
  const intervalRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  const { toast } = useToast();

  // Load session history on mount
  useEffect(() => {
    apiClient.get<any[]>("/voice/sessions")
      .then(data => { if (Array.isArray(data)) setSessionHistory(data); })
      .catch(() => {});
  }, []);

  const handleStartRecording = async () => {
    try {
      setLoading(true);
      const sessionRes = await apiClient.post<any>("/voice/start", {});
      setSession(sessionRes);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mediaRecorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.start(250);
      setRecording(true);
      startTimeRef.current = Date.now();

      audioContextRef.current = new window.AudioContext();
      const source = audioContextRef.current.createMediaStreamSource(stream);
      const analyser = audioContextRef.current.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      intervalRef.current = setInterval(() => {
        analyser.getByteFrequencyData(dataArray);
        const newArr = Array.from(dataArray).slice(0, 30).map((v) => Math.max(10, v));
        setAnalyzerData(newArr);
      }, 100);
    } catch (err: any) {
      if (err.name === "NotAllowedError" || err.message?.includes("permission")) {
        toast({ title: "Microphone Access Denied", description: "Allow microphone access in your browser settings.", variant: "destructive" });
      } else {
        toast({ title: "Failed to start", description: err.message || "Ensure you are logged in.", variant: "destructive" });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStopRecording = async () => {
    if (!mediaRecorderRef.current) return;
    setLoading(true);
    setRecording(false);
    clearInterval(intervalRef.current);
    mediaRecorderRef.current.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioContextRef.current?.close();

    setTimeout(async () => {
      const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
      const durationSeconds = (Date.now() - startTimeRef.current) / 1000;
      const formData = new FormData();
      formData.append("file", audioBlob, "pitch.webm");

      try {
        toast({ title: "Analyzing Delivery...", description: "Processing your audio.", duration: 3000 });
        const uploadRes = await apiClient.upload<any>("/voice/upload", formData);
        const transcriptText = uploadRes.transcript;
        await apiClient.post(`/voice/${session.id}/end`, { transcript: transcriptText, duration_seconds: durationSeconds, provider: "claude" }, undefined, 45_000);
        toast({ title: "Analysis Complete", description: "Generating your full report." });

        const fetchReport = async (attempt = 0) => {
          try {
            const res = await apiClient.get<any>(`/voice/${session.id}/report`);
            if (res.status === "completed" && res.report) {
              setReport(res.report);
              setDeepAnalysis(res.deep_analysis || null);
              setTranscript(res.transcript || null);
              setFillerInstances(res.filler_instances || []);
              setLoading(false);
              // Refresh history
              apiClient.get<any[]>("/voice/sessions").then(d => { if (Array.isArray(d)) setSessionHistory(d); }).catch(() => {});
              return;
            }
          } catch {
            // transient — fall through to retry below
          }
          if (attempt >= 59) {
            toast({ title: "Analysis is taking longer than expected", description: "Please check back in a few minutes or try again.", variant: "destructive" });
            setLoading(false);
            return;
          }
          setTimeout(() => fetchReport(attempt + 1), 2000);
        };
        fetchReport();
      } catch (err: any) {
        toast({ title: "Analysis Failed", description: err.message, variant: "destructive" });
        setLoading(false);
      }
    }, 500);
  };

  const handleReset = () => {
    setReport(null);
    setDeepAnalysis(null);
    setTranscript(null);
    setFillerInstances([]);
    setSession(null);
    setRecording(false);
  };

  if (report) {
    return (
      <div className="max-w-2xl mx-auto space-y-6 py-6 animate-fade-in">
        <div className="text-center space-y-2">
          <div className="h-14 w-14 rounded-full bg-green-500/10 flex items-center justify-center mx-auto">
            <CheckCircle className="h-7 w-7 text-green-500" />
          </div>
          <h2 className="font-sans text-2xl font-bold">Pitch Analysis Report</h2>
          {deepAnalysis?.investor_readiness && (
            <span className={cn(
              "inline-block text-xs font-bold uppercase tracking-widest px-3 py-1 rounded-full",
              deepAnalysis.investor_readiness === "ready" ? "bg-green-500/10 text-green-600 dark:text-green-400" :
              deepAnalysis.investor_readiness === "almost ready" ? "bg-amber-500/10 text-amber-600 dark:text-amber-400" :
              "bg-rose-500/10 text-rose-600 dark:text-rose-400"
            )}>
              {deepAnalysis.investor_readiness}
            </span>
          )}
        </div>

        {/* Delivery scores */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Pacing", value: report.pacing },
            { label: "Filler Words", value: report.filler_words },
            { label: "Clarity", value: report.clarity },
            { label: "Energy", value: report.energy },
          ].map((metric) => (
            <Card key={metric.label} className="p-4 bg-primary/5 border-primary/20 text-center">
              <p className="text-xs font-semibold uppercase text-muted-foreground">{metric.label}</p>
              <p className="text-2xl font-bold mt-1">{metric.value}<span className="text-sm text-muted-foreground">/10</span></p>
            </Card>
          ))}
        </div>

        {/* Transcript with filler highlights */}
        {transcript && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <AlignLeft className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Your Pitch Transcript</span>
              {fillerInstances.length > 0 && (
                <span className="text-xs text-rose-500 font-semibold ml-auto">
                  {fillerInstances.reduce((acc, f) => acc + f.count, 0)} filler words detected
                </span>
              )}
            </div>
            <div className="bg-muted/40 rounded-[8px] p-4 text-sm leading-relaxed text-foreground border border-border/50 max-h-52 overflow-y-auto">
              {(() => {
                const fillerWords = fillerInstances.map(f => f.word.toLowerCase());
                if (fillerWords.length === 0) return <span>{transcript}</span>;
                const pattern = new RegExp(`\\b(${fillerWords.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');
                const parts = transcript.split(pattern);
                return parts.map((part, i) =>
                  fillerWords.includes(part.toLowerCase())
                    ? <mark key={i} className="bg-rose-500/20 text-rose-700 dark:text-rose-400 rounded px-0.5 font-semibold">{part}</mark>
                    : <span key={i}>{part}</span>
                );
              })()}
            </div>
            {fillerInstances.length > 0 && (
              <div className="flex gap-2 flex-wrap">
                {fillerInstances.map((f, i) => (
                  <span key={i} className="text-xs bg-rose-500/10 text-rose-600 dark:text-rose-400 px-2 py-0.5 rounded-full font-bold">
                    "{f.word}" × {f.count}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Deep analysis */}
        {deepAnalysis && (
          <div className="space-y-4">
            {/* Content scores */}
            {deepAnalysis.content && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Brain className="h-4 w-4 text-blue-500" />
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Content Analysis</span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {Object.entries(deepAnalysis.content).map(([key, val]) => (
                    <div key={key} className="bg-muted/40 rounded-lg p-3 border border-border/40">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                        {key.replace(/_/g, ' ')}
                      </p>
                      <p className="text-lg font-black">{String(val)}<span className="text-xs text-muted-foreground">/10</span></p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Honest verdict */}
            {deepAnalysis.honest_verdict && (
              <div className="bg-primary/5 border border-primary/20 rounded-[8px] p-4">
                <p className="text-xs font-bold uppercase tracking-widest text-primary mb-2">Investor Verdict</p>
                <p className="text-sm leading-relaxed">{deepAnalysis.honest_verdict}</p>
              </div>
            )}

            {/* Critical fix */}
            {deepAnalysis.critical_fix && (
              <div className="bg-amber-500/5 border border-amber-500/20 rounded-[8px] p-4">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400 mb-2">Critical Fix</p>
                <p className="text-sm leading-relaxed">{deepAnalysis.critical_fix}</p>
              </div>
            )}

            {/* Improved opener */}
            {deepAnalysis.improved_opener && (
              <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-[8px] p-4">
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400 mb-2">Rewritten Opener</p>
                <p className="text-sm leading-relaxed italic">"{deepAnalysis.improved_opener}"</p>
              </div>
            )}

            {/* Red Flags */}
            {deepAnalysis.red_flags?.length > 0 && (
              <div className="bg-rose-500/5 border border-rose-500/30 rounded-[8px] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Flame className="h-5 w-5 text-rose-600" />
                  <p className="text-sm font-bold uppercase tracking-widest text-rose-600 dark:text-rose-400">Critical Red Flags</p>
                </div>
                <div className="space-y-3">
                  {deepAnalysis.red_flags.map((rf: any, i: number) => (
                    <div key={i} className="space-y-1 bg-rose-500/10 p-3 rounded-md">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-rose-700 dark:text-rose-300 text-sm">{rf.flag || "Red Flag"}</span>
                        <span className={cn(
                          "text-[10px] uppercase font-black px-2 py-0.5 rounded",
                          rf.severity === "fatal" ? "bg-rose-600 text-white" : "bg-rose-500/20 text-rose-700"
                        )}>{rf.severity}</span>
                      </div>
                      <p className="text-sm italic text-foreground">"{rf.quote}"</p>
                      <p className="text-xs text-rose-600/80 dark:text-rose-400/80 font-medium">Investor reaction: {rf.investor_reaction}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Avoidance Cost */}
            {deepAnalysis.avoidance_cost && (
              <div className="bg-orange-500/5 border border-orange-500/20 rounded-[8px] p-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-orange-600 dark:text-orange-400">Avoidance Cost Calculator</p>
                <p className="text-sm font-bold">You dodged: {deepAnalysis.avoidance_cost.what_is_avoided}</p>
                <p className="text-sm text-muted-foreground">{deepAnalysis.avoidance_cost.why_it_matters_to_investors}</p>
                <div className="bg-orange-500/10 p-2 rounded mt-2">
                  <span className="text-xs font-bold text-orange-700">Cost: </span>
                  <span className="text-sm">{deepAnalysis.avoidance_cost.estimated_cost}</span>
                </div>
                <p className="text-sm italic text-orange-600 mt-2">Fix: {deepAnalysis.avoidance_cost.fix}</p>
              </div>
            )}

            {/* Expert Gap */}
            {deepAnalysis.expert_gap && (
              <div className="bg-blue-500/5 border border-blue-500/20 rounded-[8px] p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-widest text-blue-600 dark:text-blue-400">The Expert Gap</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase text-muted-foreground font-bold">What you said</p>
                    <p className="text-sm italic text-muted-foreground">"{deepAnalysis.expert_gap.what_founder_said}"</p>
                  </div>
                  <div className="space-y-1 border-l-2 border-blue-500/30 pl-4">
                    <p className="text-[10px] uppercase text-blue-600 font-bold">What an expert would say</p>
                    <p className="text-sm font-medium text-foreground">"{deepAnalysis.expert_gap.what_expert_would_say}"</p>
                  </div>
                </div>
                <p className="text-xs bg-blue-500/10 p-2 rounded text-blue-700">Insight: {deepAnalysis.expert_gap.the_difference}</p>
              </div>
            )}

            {/* Investor Persona Mirror */}
            {deepAnalysis.investor_perspective && typeof deepAnalysis.investor_perspective === 'object' && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-[8px] p-4 space-y-3 text-zinc-100">
                <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Investor Persona Mirror</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                  <div>
                    <p className="text-[10px] text-zinc-500 uppercase font-bold mb-1">Likely First Question</p>
                    <p>{deepAnalysis.investor_perspective.likely_first_question}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-rose-400 uppercase font-bold mb-1">Deal Breaker</p>
                    <p>{deepAnalysis.investor_perspective.deal_breaker}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-amber-400 uppercase font-bold mb-1">Watch Carefully</p>
                    <p>{deepAnalysis.investor_perspective.watch_carefully}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Brutal check */}
            {deepAnalysis.brutal_check && (
              <div className="space-y-3 border-t border-border/40 pt-4">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-rose-500" />
                  <span className="text-xs font-bold uppercase tracking-widest text-rose-600 dark:text-rose-400">Brutal Check — Argument Analysis</span>
                </div>
                <p className="text-xs text-muted-foreground">Beyond delivery — is your actual argument investor-grade?</p>

                {deepAnalysis.brutal_check.unsupported_claims?.length > 0 && (
                  <div className="rounded-[8px] border border-orange-500/30 bg-orange-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-orange-600 dark:text-orange-400">Unsupported Claims</p>
                    <ul className="space-y-1.5">
                      {deepAnalysis.brutal_check.unsupported_claims.map((c: string, i: number) => (
                        <li key={i} className="text-sm flex gap-2"><span className="text-orange-500 shrink-0 font-bold">·</span><span>{c}</span></li>
                      ))}
                    </ul>
                  </div>
                )}

                {deepAnalysis.brutal_check.logic_fractures?.length > 0 && (
                  <div className="rounded-[8px] border border-rose-500/30 bg-rose-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-rose-600 dark:text-rose-400">Logic Fractures</p>
                    <ul className="space-y-1.5">
                      {deepAnalysis.brutal_check.logic_fractures.map((f: string, i: number) => (
                        <li key={i} className="text-sm flex gap-2"><span className="text-rose-500 shrink-0 font-bold">·</span><span>{f}</span></li>
                      ))}
                    </ul>
                  </div>
                )}

                {deepAnalysis.brutal_check.missing_proof_points?.length > 0 && (
                  <div className="rounded-[8px] border border-purple-500/30 bg-purple-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-purple-600 dark:text-purple-400">Missing Proof Points</p>
                    <ul className="space-y-1.5">
                      {deepAnalysis.brutal_check.missing_proof_points.map((m: string, i: number) => (
                        <li key={i} className="text-sm flex gap-2"><span className="text-purple-500 shrink-0 font-bold">·</span><span>{m}</span></li>
                      ))}
                    </ul>
                  </div>
                )}

                {deepAnalysis.objection_gaps?.length > 0 && (
                  <div className="rounded-[8px] border border-blue-500/30 bg-blue-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-blue-600 dark:text-blue-400">Objection Gaps</p>
                    <ul className="space-y-1.5">
                      {deepAnalysis.objection_gaps.map((g: string, i: number) => (
                        <li key={i} className="text-sm flex gap-2"><span className="text-blue-500 shrink-0 font-bold">·</span><span>{g}</span></li>
                      ))}
                    </ul>
                  </div>
                )}

                {deepAnalysis.contradictions?.length > 0 && (
                  <div className="rounded-[8px] border border-amber-500/30 bg-amber-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">Contradictions Found</p>
                    <ul className="space-y-3">
                      {deepAnalysis.contradictions.map((c: any, i: number) => (
                        <li key={i} className="text-sm space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {c.timestamp_approx && <span className="text-[10px] font-bold bg-amber-500/10 px-1.5 py-0.5 rounded text-amber-600">{c.timestamp_approx}</span>}
                            {c.quote && <span className="italic text-foreground">"{c.quote}"</span>}
                          </div>
                          {c.issue && <p className="text-xs text-muted-foreground ml-4">{c.issue}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-center pt-2">
          <Button onClick={handleReset} className="gap-2">
            <ArrowRight className="h-4 w-4" /> Analyze Another Pitch
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-4">
      <p className="text-muted-foreground text-sm">
        Record a 30–60 second pitch. Get scored on delivery, content coherence, and argument quality.
      </p>

      {/* VC Listener Avatar */}
      <div className="relative flex items-center justify-center">
        <div
          className={cn(
            "relative w-full rounded-[8px] overflow-hidden bg-zinc-950 transition-all duration-300",
            recording ? "ring-4 ring-red-500/40" : ""
          )}
          style={{ aspectRatio: "16/7" }}
        >
          <img
            src={pitchListener}
            alt="Investor listening"
            className={cn(
              "absolute inset-0 w-full h-full object-cover object-top",
              recording ? "animate-vc-listen" : ""
            )}
            style={{
              animationDuration: recording ? "3s" : undefined,
              animationIterationCount: recording ? "infinite" : undefined,
              animationTimingFunction: "ease-in-out",
              transform: recording ? undefined : "scale(1.02)",
              filter: recording ? "none" : "brightness(0.7) saturate(0.8)",
              transition: "filter 0.5s ease",
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between">
            <div>
              <p className="text-white font-bold text-sm">Marcus Okafor</p>
              <p className="text-white/60 text-xs">Series A Partner · East Africa Growth Fund</p>
            </div>
            {recording && (
              <div className="flex items-center gap-2 bg-red-500/20 border border-red-500/50 px-3 py-1.5 rounded-full backdrop-blur-sm">
                <div className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                <span className="text-red-400 text-xs font-bold tracking-widest uppercase">Recording</span>
              </div>
            )}
            {!recording && !loading && (
              <div className="text-white/50 text-xs italic">Waiting for your pitch...</div>
            )}
          </div>
          {recording && (
            <div className="absolute top-4 right-4 flex items-end gap-0.5 h-8">
              {analyzerData.slice(0, 12).map((val, i) => (
                <div key={i} className="w-1.5 bg-red-400 rounded-full opacity-80"
                  style={{ height: `${Math.max(15, (val / 255) * 100)}%`, transition: "height 0.1s ease-out" }} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="flex justify-center">
        {!recording ? (
          <Button size="lg" className="gap-2 h-12 px-10" onClick={handleStartRecording} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
            {loading ? "Connecting..." : "Start Pitch"}
          </Button>
        ) : (
          <Button size="lg" variant="destructive" className="gap-2 h-12 px-10" onClick={handleStopRecording} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4 fill-current" />}
            {loading ? "Analyzing..." : "Stop & Analyze"}
          </Button>
        )}
      </div>

      <p className="text-xs text-muted-foreground text-center">
        {recording
          ? "Speak your pitch clearly. Transcribing and analyzing in real-time."
          : "Click 'Start Pitch' to begin. Microphone access required."}
      </p>

      {/* Session history */}
      {sessionHistory.length > 0 && !recording && !loading && (
        <div className="space-y-3 border-t border-border/40 pt-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Previous Sessions</span>
          </div>
          <div className="space-y-2">
            {sessionHistory.slice(0, 5).map((s) => {
              const date = s.created_at ? new Date(s.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
              const score = s.overall_score ? Math.round(s.overall_score * 10) : null;
              const scoreColor = score && score >= 70 ? "text-emerald-500" : score && score >= 50 ? "text-amber-500" : "text-rose-500";
              return (
                <div key={s.id} className="flex items-center gap-3 p-3 rounded-[8px] bg-muted/30 border border-border/40">
                  <div className="shrink-0 text-center w-10">
                    {score !== null ? (
                      <p className={`text-base font-black ${scoreColor}`}>{score}</p>
                    ) : <p className="text-xs text-muted-foreground">—</p>}
                    <p className="text-[9px] text-muted-foreground uppercase font-bold">/100</p>
                  </div>
                  <div className="flex-1 grid grid-cols-4 gap-2">
                    {[
                      { label: "Pace", val: s.pacing },
                      { label: "Fillers", val: s.filler_words },
                      { label: "Clarity", val: s.clarity },
                      { label: "Energy", val: s.energy },
                    ].map(m => (
                      <div key={m.label} className="text-center">
                        <p className="text-xs font-bold">{m.val ?? "—"}<span className="text-[9px] text-muted-foreground">/10</span></p>
                        <p className="text-[9px] text-muted-foreground uppercase">{m.label}</p>
                      </div>
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">{date}</span>
                </div>
              );
            })}
          </div>
          {sessionHistory.length > 1 && (() => {
            const scores = sessionHistory.filter(s => s.overall_score).map(s => s.overall_score * 10);
            if (scores.length < 2) return null;
            const diff = Math.round(scores[0] - scores[scores.length - 1]);
            return (
              <p className={`text-xs font-bold ${diff >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}>
                {diff >= 0 ? `↑ +${diff}` : `↓ ${diff}`} points across your last {scores.length} sessions
              </p>
            );
          })()}
        </div>
      )}
    </div>
  );
}

// ── Video Analysis Tab ──────────────────────────────────────────────────────
function VideoTab() {
  const [session, setSession] = useState<any>(null);
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<any>(null);
  const [deepAnalysis, setDeepAnalysis] = useState<any>(null);
  const [provider, setProvider] = useState<string>("gemini");  // Gemini default for video

  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const startTimeRef = useRef<number>(0);

  const { toast } = useToast();

  const handleStartRecording = async () => {
    try {
      setLoading(true);
      const sessionRes = await apiClient.post<any>("/video/start", {});
      setSession(sessionRes);

      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;

      const mediaRecorder = new MediaRecorder(stream, { mimeType: "video/webm" });
      mediaRecorderRef.current = mediaRecorder;
      videoChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) videoChunksRef.current.push(event.data);
      };

      mediaRecorder.start(500);
      setRecording(true);
      startTimeRef.current = Date.now();
    } catch (err: any) {
      if (err.name === "NotAllowedError" || err.message?.includes("permission")) {
        toast({ title: "Camera Access Denied", description: "Allow camera access in your browser settings.", variant: "destructive" });
      } else {
        toast({ title: "Failed to start", description: err.message || "Ensure you are logged in.", variant: "destructive" });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStopRecording = async () => {
    if (!mediaRecorderRef.current) return;
    setLoading(true);
    setRecording(false);
    mediaRecorderRef.current.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;

    setTimeout(async () => {
      const videoBlob = new Blob(videoChunksRef.current, { type: "video/webm" });
      const durationSeconds = (Date.now() - startTimeRef.current) / 1000;
      const formData = new FormData();
      formData.append("file", videoBlob, "pitch.webm");

      try {
        toast({ title: "Analyzing Video...", description: "Scanning your visual presence.", duration: 3000 });
        const uploadRes = await apiClient.upload<any>("/video/upload", formData);
        const url = uploadRes.file_url || "local_mock_video.webm";
        await apiClient.post(`/video/${session.id}/end`, { video_url: url, duration_seconds: durationSeconds, provider, transcript: "" }, undefined, 45_000);

        const fetchReport = async (attempt = 0) => {
          try {
            const res = await apiClient.get<any>(`/video/${session.id}/report`);
            if (res.status === "completed" && res.report) {
              setReport(res.report);
              setDeepAnalysis(res.deep_analysis || null);
              setLoading(false);
              return;
            }
          } catch {
            // transient — fall through to retry below
          }
          if (attempt >= 59) {
            toast({ title: "Analysis is taking longer than expected", description: "Please check back in a few minutes or try again.", variant: "destructive" });
            setLoading(false);
            return;
          }
          setTimeout(() => fetchReport(attempt + 1), 2000);
        };
        fetchReport();
      } catch (err: any) {
        toast({ title: "Analysis Failed", description: err.message, variant: "destructive" });
        setLoading(false);
      }
    }, 500);
  };

  if (report) {
    return (
      <div className="max-w-2xl mx-auto space-y-6 py-6 text-center animate-fade-in">
        <div className="h-16 w-16 rounded-full bg-green-500/10 flex items-center justify-center mx-auto">
          <CheckCircle className="h-8 w-8 text-green-500" />
        </div>
        <h2 className="font-sans text-2xl font-bold">Video Analysis Results</h2>
        <p className="text-muted-foreground">{report.overall_verdict}</p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-left">
          {[
            { label: "Eye Contact", value: report.eye_contact },
            { label: "Body Language", value: report.body_language },
            { label: "Expressions", value: report.facial_expressions },
          ].map((metric) => (
            <Card key={metric.label} className="p-6 bg-primary/5 border-primary/20 text-center">
              <p className="text-xs font-semibold uppercase text-muted-foreground">{metric.label}</p>
              <p className="text-4xl font-bold text-primary mt-2">{metric.value}<span className="text-lg text-muted-foreground">/10</span></p>
            </Card>
          ))}
        </div>

        

        {/* Deep analysis */}
        {deepAnalysis && (
          <div className="space-y-4">
            {/* Content scores */}
            {deepAnalysis.content && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Brain className="h-4 w-4 text-blue-500" />
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Content Analysis</span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {Object.entries(deepAnalysis.content).map(([key, val]) => (
                    <div key={key} className="bg-muted/40 rounded-lg p-3 border border-border/40">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                        {key.replace(/_/g, ' ')}
                      </p>
                      <p className="text-lg font-black">{String(val)}<span className="text-xs text-muted-foreground">/10</span></p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Honest verdict */}
            {deepAnalysis.honest_verdict && (
              <div className="bg-primary/5 border border-primary/20 rounded-[8px] p-4">
                <p className="text-xs font-bold uppercase tracking-widest text-primary mb-2">Investor Verdict</p>
                <p className="text-sm leading-relaxed">{deepAnalysis.honest_verdict}</p>
              </div>
            )}

            {/* Critical fix */}
            {deepAnalysis.critical_fix && (
              <div className="bg-amber-500/5 border border-amber-500/20 rounded-[8px] p-4">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400 mb-2">Critical Fix</p>
                <p className="text-sm leading-relaxed">{deepAnalysis.critical_fix}</p>
              </div>
            )}

            {/* Improved opener */}
            {deepAnalysis.improved_opener && (
              <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-[8px] p-4">
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400 mb-2">Rewritten Opener</p>
                <p className="text-sm leading-relaxed italic">"{deepAnalysis.improved_opener}"</p>
              </div>
            )}

            {/* Red Flags */}
            {deepAnalysis.red_flags?.length > 0 && (
              <div className="bg-rose-500/5 border border-rose-500/30 rounded-[8px] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Flame className="h-5 w-5 text-rose-600" />
                  <p className="text-sm font-bold uppercase tracking-widest text-rose-600 dark:text-rose-400">Critical Red Flags</p>
                </div>
                <div className="space-y-3">
                  {deepAnalysis.red_flags.map((rf: any, i: number) => (
                    <div key={i} className="space-y-1 bg-rose-500/10 p-3 rounded-md">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-rose-700 dark:text-rose-300 text-sm">{rf.flag || "Red Flag"}</span>
                        <span className={cn(
                          "text-[10px] uppercase font-black px-2 py-0.5 rounded",
                          rf.severity === "fatal" ? "bg-rose-600 text-white" : "bg-rose-500/20 text-rose-700"
                        )}>{rf.severity}</span>
                      </div>
                      <p className="text-sm italic text-foreground">"{rf.quote}"</p>
                      <p className="text-xs text-rose-600/80 dark:text-rose-400/80 font-medium">Investor reaction: {rf.investor_reaction}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Avoidance Cost */}
            {deepAnalysis.avoidance_cost && (
              <div className="bg-orange-500/5 border border-orange-500/20 rounded-[8px] p-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-orange-600 dark:text-orange-400">Avoidance Cost Calculator</p>
                <p className="text-sm font-bold">You dodged: {deepAnalysis.avoidance_cost.what_is_avoided}</p>
                <p className="text-sm text-muted-foreground">{deepAnalysis.avoidance_cost.why_it_matters_to_investors}</p>
                <div className="bg-orange-500/10 p-2 rounded mt-2">
                  <span className="text-xs font-bold text-orange-700">Cost: </span>
                  <span className="text-sm">{deepAnalysis.avoidance_cost.estimated_cost}</span>
                </div>
                <p className="text-sm italic text-orange-600 mt-2">Fix: {deepAnalysis.avoidance_cost.fix}</p>
              </div>
            )}

            {/* Expert Gap */}
            {deepAnalysis.expert_gap && (
              <div className="bg-blue-500/5 border border-blue-500/20 rounded-[8px] p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-widest text-blue-600 dark:text-blue-400">The Expert Gap</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase text-muted-foreground font-bold">What you said</p>
                    <p className="text-sm italic text-muted-foreground">"{deepAnalysis.expert_gap.what_founder_said}"</p>
                  </div>
                  <div className="space-y-1 border-l-2 border-blue-500/30 pl-4">
                    <p className="text-[10px] uppercase text-blue-600 font-bold">What an expert would say</p>
                    <p className="text-sm font-medium text-foreground">"{deepAnalysis.expert_gap.what_expert_would_say}"</p>
                  </div>
                </div>
                <p className="text-xs bg-blue-500/10 p-2 rounded text-blue-700">Insight: {deepAnalysis.expert_gap.the_difference}</p>
              </div>
            )}

            {/* Investor Persona Mirror */}
            {deepAnalysis.investor_perspective && typeof deepAnalysis.investor_perspective === 'object' && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-[8px] p-4 space-y-3 text-zinc-100">
                <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Investor Persona Mirror</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                  <div>
                    <p className="text-[10px] text-zinc-500 uppercase font-bold mb-1">Likely First Question</p>
                    <p>{deepAnalysis.investor_perspective.likely_first_question}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-rose-400 uppercase font-bold mb-1">Deal Breaker</p>
                    <p>{deepAnalysis.investor_perspective.deal_breaker}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-amber-400 uppercase font-bold mb-1">Watch Carefully</p>
                    <p>{deepAnalysis.investor_perspective.watch_carefully}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Brutal check */}
            {deepAnalysis.brutal_check && (
              <div className="space-y-3 border-t border-border/40 pt-4">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-rose-500" />
                  <span className="text-xs font-bold uppercase tracking-widest text-rose-600 dark:text-rose-400">Brutal Check — Argument Analysis</span>
                </div>
                <p className="text-xs text-muted-foreground">Beyond delivery — is your actual argument investor-grade?</p>

                {deepAnalysis.brutal_check.unsupported_claims?.length > 0 && (
                  <div className="rounded-[8px] border border-orange-500/30 bg-orange-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-orange-600 dark:text-orange-400">Unsupported Claims</p>
                    <ul className="space-y-1.5">
                      {deepAnalysis.brutal_check.unsupported_claims.map((c: string, i: number) => (
                        <li key={i} className="text-sm flex gap-2"><span className="text-orange-500 shrink-0 font-bold">·</span><span>{c}</span></li>
                      ))}
                    </ul>
                  </div>
                )}

                {deepAnalysis.brutal_check.logic_fractures?.length > 0 && (
                  <div className="rounded-[8px] border border-rose-500/30 bg-rose-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-rose-600 dark:text-rose-400">Logic Fractures</p>
                    <ul className="space-y-1.5">
                      {deepAnalysis.brutal_check.logic_fractures.map((f: string, i: number) => (
                        <li key={i} className="text-sm flex gap-2"><span className="text-rose-500 shrink-0 font-bold">·</span><span>{f}</span></li>
                      ))}
                    </ul>
                  </div>
                )}

                {deepAnalysis.brutal_check.missing_proof_points?.length > 0 && (
                  <div className="rounded-[8px] border border-purple-500/30 bg-purple-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-purple-600 dark:text-purple-400">Missing Proof Points</p>
                    <ul className="space-y-1.5">
                      {deepAnalysis.brutal_check.missing_proof_points.map((m: string, i: number) => (
                        <li key={i} className="text-sm flex gap-2"><span className="text-purple-500 shrink-0 font-bold">·</span><span>{m}</span></li>
                      ))}
                    </ul>
                  </div>
                )}

                {deepAnalysis.objection_gaps?.length > 0 && (
                  <div className="rounded-[8px] border border-blue-500/30 bg-blue-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-blue-600 dark:text-blue-400">Objection Gaps</p>
                    <ul className="space-y-1.5">
                      {deepAnalysis.objection_gaps.map((g: string, i: number) => (
                        <li key={i} className="text-sm flex gap-2"><span className="text-blue-500 shrink-0 font-bold">·</span><span>{g}</span></li>
                      ))}
                    </ul>
                  </div>
                )}

                {deepAnalysis.contradictions?.length > 0 && (
                  <div className="rounded-[8px] border border-amber-500/30 bg-amber-500/5 p-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">Contradictions Found</p>
                    <ul className="space-y-3">
                      {deepAnalysis.contradictions.map((c: any, i: number) => (
                        <li key={i} className="text-sm space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {c.timestamp_approx && <span className="text-[10px] font-bold bg-amber-500/10 px-1.5 py-0.5 rounded text-amber-600">{c.timestamp_approx}</span>}
                            {c.quote && <span className="italic text-foreground">"{c.quote}"</span>}
                          </div>
                          {c.issue && <p className="text-xs text-muted-foreground ml-4">{c.issue}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <Button
          onClick={() => { setReport(null); setSession(null); setRecording(false); }}
          className="gap-2"
        >
          <ArrowRight className="h-4 w-4" /> Analyze Again
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4 py-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <p className="text-muted-foreground text-sm">
          Record your pitch on camera. AI analyzes eye contact, body language, and facial expressions.
        </p>
        <ProviderSelector 
          value={provider} 
          onChange={setProvider} 
          options={[
            { id: "claude", label: "⚡ Claude" },
            { id: "gemini", label: "♊ Gemini" },
            { id: "groq", label: "⚡ Groq (Llama 3)" },
          ]} 
        />
      </div>
      <Card className="overflow-hidden border-2 rounded-[8px] bg-zinc-950 shadow-none">
        <div className="aspect-video w-full bg-black relative flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={cn(
              "w-full h-full object-cover transition-opacity duration-300",
              recording ? "opacity-100" : "opacity-0 absolute"
            )}
          />
          {!recording && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-500 gap-3">
              <VideoOff className="h-12 w-12 opacity-40" />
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
        <div className="p-5 bg-card border-t flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-sm">{recording ? "Pitching live..." : "Ready to start"}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Ensure your face is well lit and visible.</p>
          </div>
          {!recording ? (
            <Button className="gap-2" onClick={handleStartRecording} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
              {loading ? "Initializing..." : "Enable Camera"}
            </Button>
          ) : (
            <Button variant="destructive" className="gap-2" onClick={handleStopRecording} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4 fill-current" />}
              {loading ? "Analyzing..." : "Stop Recording"}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}

// ── Main Page ───────────────────────────────────────────────────────────────
export default function PitchAnalysisPage() {
  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-fade-in py-2 pb-12">

      {/* ── Agent header ── */}
      <div className="rounded-[8px] border bg-gradient-to-br from-card to-muted/30 flex flex-col md:flex-row overflow-hidden shadow-sm">
        <div className="flex-1 p-6 space-y-4">
          <div className="flex items-start gap-4">
            <div className="h-12 w-12 rounded-[8px] bg-amber-500/10 flex items-center justify-center shrink-0">
              <AudioWaveform className="h-6 w-6 text-amber-500" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-sans text-2xl font-black">Pitch Master</h1>
                <span className="text-xs font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400">Agent 3</span>
                <span className="text-xs font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500">Coach</span>
                <HowToButton agentId="pitch" size="sm" />
              </div>
              <p className="text-sm font-semibold mt-0.5 text-amber-600 dark:text-amber-400">
                Real-time voice & video feedback — pitch to a simulated investor who catches everything
              </p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
            Record your pitch and get scored on delivery, content coherence, and argument quality. Beyond pacing and filler words — the brutal check layer flags unsupported claims, logic gaps, and missing proof points your investor will catch. Video mode adds eye contact and body language.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            {[
              { icon: Activity, label: "Pacing Score", color: "text-amber-500" },
              { icon: MessageSquare, label: "Filler Words", color: "text-rose-500" },
              { icon: Brain, label: "Argument Quality", color: "text-blue-500" },
              { icon: Flame, label: "Brutal Check", color: "text-rose-500" },
            ].map(item => (
              <div key={item.label} className="flex items-center gap-2 text-sm">
                <item.icon className={cn("h-4 w-4 shrink-0", item.color)} />
                <span className="text-foreground/80">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden md:flex w-[35%] bg-[#F5F5F0] border-l border-border/50 items-center justify-center p-4 relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-white/20 to-transparent pointer-events-none z-10" />
          <img 
            src={visualImg} 
            alt="Pitch Analysis Visual" 
            className="w-full h-full object-contain filter drop-shadow-none group-hover:scale-105 transition-transform duration-700 mix-blend-multiply" 
          />
        </div>
      </div>

      <Tabs defaultValue="voice" className="w-full">
        <TabsList className="w-full grid grid-cols-2 mb-2">
          <TabsTrigger value="voice" className="gap-2">
            <Mic className="h-4 w-4" /> Voice Analysis
          </TabsTrigger>
          <TabsTrigger value="video" className="gap-2">
            <Video className="h-4 w-4" /> Video Analysis
          </TabsTrigger>
        </TabsList>
        <TabsContent value="voice">
          <VoiceTab />
        </TabsContent>
        <TabsContent value="video">
          <VideoTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
