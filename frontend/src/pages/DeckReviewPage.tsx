/**
 * Deck Doctor — Progressive slide-by-slide AI review.
 *
 * Layout:
 *  LEFT  — Slide image + extracted content + investor concerns/fixes
 *  RIGHT — Investor Reaction → Brutal Check (4 steps) → AI Rebuilt Slide
 */

import { useState, useRef, useCallback, useEffect } from "react";
import { pythonApiBase } from "@/lib/backend-config";
import { Upload, FileText, Loader2, CheckCircle, XCircle, AlertTriangle, ChevronLeft, ChevronRight, ArrowLeft, RotateCcw, Eye, TrendingUp, Target, Flame, CheckCircle2, PenLine, MessageCircle, ShieldAlert, Star, RefreshCw, FileDown, MessageSquare } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import AdvisorCrossSell from "@/components/advisor/AdvisorCrossSell";
import CreditCostBadge from "@/components/credits/CreditCostBadge";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Fix {
  id: string;
  description: string;
  resolved: boolean;
}

interface BrutalCheck {
  what_you_think_you_said?: string;
  broken_reasoning?: string;
  what_youre_avoiding?: string;
  expert_version?: string;
}

interface SlideAnalysis {
  slide_number: number;
  slide_title: string;
  verdict: "pass" | "concern" | "fail";
  reaction: string;
  fixes: Fix[];
  thumbnail_url?: string;
  extracted_text?: string;
  layout_description?: string;
  suggested_rewrite?: string;
  brutal_check?: BrutalCheck;
  rewritten_content?: string; // returned from the rewrite API
}

interface DeckSummary {
  overall_score: number;
  investor_verdict: string;
  key_strengths: string[];
  critical_gaps: string[];
  fundability: "pass" | "concern" | "fail";
  recommendation: string;
}

interface DeckSpine {
  spine_score?: number;
  narrative_verdict?: string;
  story_order_issues?: string[];
  repetition_and_clarity?: string;
  ask_slide_alignment?: string;
}

interface ScoreHistory {
  previous_overall_score?: number;
  previous_deck_id?: string;
  delta_vs_last_deck?: number;
}

interface DeckAnalysis {
  deck_id: string;
  overall_score: number;
  slides: SlideAnalysis[];
  total_slides: number;
  deck_summary?: DeckSummary;
  deck_spine?: DeckSpine;
  score_history?: ScoreHistory;
  version: number;
  analyzed_at: string;
}

type Screen = "upload" | "processing" | "review";

// ─── Verdict config ───────────────────────────────────────────────────────────

const VERDICT = {
  pass: {
    label: "Pass",
    pill: "bg-emerald-500",
    badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
    border: "border-emerald-500/40",
    bg: "bg-emerald-500/5",
    icon: CheckCircle,
    iconColor: "text-emerald-500",
  },
  concern: {
    label: "Concern",
    pill: "bg-brand-500",
    badge: "bg-brand-500/10 text-brand-700 dark:text-brand-400 border-brand-500/30",
    border: "border-brand-500/40",
    bg: "bg-brand-500/5",
    icon: AlertTriangle,
    iconColor: "text-brand-500",
  },
  fail: {
    label: "Fail",
    pill: "bg-rose-500",
    badge: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30",
    border: "border-rose-500/40",
    bg: "bg-rose-500/5",
    icon: XCircle,
    iconColor: "text-rose-500",
  },
} as const;

// ─── Brutal Check step config ─────────────────────────────────────────────────

const BRUTAL_STEPS = [
  {
    key: "what_you_think_you_said" as keyof BrutalCheck,
    icon: MessageSquare,
    color: "text-violet-500",
    bg: "bg-violet-500/10",
    border: "border-violet-500/20",
    label: "What you actually said",
    subtitle: "vs. what you think you said",
  },
  {
    key: "broken_reasoning" as keyof BrutalCheck,
    icon: ShieldAlert,
    color: "text-rose-500",
    bg: "bg-rose-500/10",
    border: "border-rose-500/20",
    label: "Where your reasoning breaks",
    subtitle: "the assumption that collapses",
  },
  {
    key: "what_youre_avoiding" as keyof BrutalCheck,
    icon: AlertTriangle,
    color: "text-brand-500",
    bg: "bg-brand-500/10",
    border: "border-brand-500/20",
    label: "What you're avoiding",
    subtitle: "and what it's costing you",
  },
  {
    key: "expert_version" as keyof BrutalCheck,
    icon: Star,
    color: "text-sky-500",
    bg: "bg-sky-500/10",
    border: "border-sky-500/20",
    label: "What the A-player does instead",
    subtitle: "concrete, specific, investor-grade",
  },
];

const API_BASE = pythonApiBase;

// ─── Component ────────────────────────────────────────────────────────────────

export default function DeckReviewPage() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [screen, setScreen] = useState<Screen>("upload");
  const [deckId, setDeckId] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<DeckAnalysis | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [pollAttempts, setPollAttempts] = useState(0);
  const [filename, setFilename] = useState("");

  // Fix toggle loading
  const [togglingFix, setTogglingFix] = useState<string | null>(null);

  // Per-slide rewrite state
  const [rewriteLoading, setRewriteLoading] = useState(false);
  const [rewriteInstructions, setRewriteInstructions] = useState("");

  // Thumbnail load errors
  const [thumbErrors, setThumbErrors] = useState<Set<number>>(new Set());

  const currentIdxRef = useRef(0);
  useEffect(() => { currentIdxRef.current = currentIdx; }, [currentIdx]);

  const prevSlideCountRef = useRef(0);

  const downloadPartnerMemo = useCallback(async () => {
    if (!deckId) return;
    try {
      const text = await apiClient.getText(`/decks/analysis/${deckId}/partner-memo`);
      const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `partner-memo-${deckId.slice(0, 8)}.md`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "Partner memo downloaded", description: "Markdown file for accelerators / mentors." });
    } catch (e: unknown) {
      const err = e as { detail?: string };
      toast({ title: "Download failed", description: err?.detail ?? "Try again.", variant: "destructive" });
    }
  }, [deckId, toast]);

  // ── Keyboard navigation ──────────────────────────────────────────────────
  useEffect(() => {
    if (screen !== "review") return;
    const completedSlides = analysis?.slides?.length ?? 0;
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowRight" && currentIdx < completedSlides - 1) setCurrentIdx(i => i + 1);
      if (e.key === "ArrowLeft" && currentIdx > 0) setCurrentIdx(i => i - 1);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [screen, currentIdx, analysis]);

  // ── Wait for analysis ──────────────────────────────────────────────────────
  // SSE first (server pushes an event each time the completed-slide count
  // changes, instead of the client re-asking every 3s); falls back to the
  // original polling loop if the stream itself fails to open.
  const sseAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!deckId || screen === "upload") return;

    // Shared per-update handler -- both the SSE event callback and the
    // polling fallback funnel through this so the state-transition logic
    // (screen/currentIdx/prevSlideCount bookkeeping) only lives once.
    const handleResult = (result: any, onDone: () => void) => {
      if (result.status === "completed" && result.analysis) {
        onDone();
        setAnalysis(result.analysis);
        setScreen("review");
        return true;
      }
      if (result.status === "in_progress" && result.analysis?.slides?.length > 0) {
        const newSlides: SlideAnalysis[] = result.analysis.slides;
        const prevCount = prevSlideCountRef.current;
        const newCount = newSlides.length;
        setAnalysis(result.analysis);
        if (screen !== "review") {
          setCurrentIdx(0);
          prevSlideCountRef.current = newCount;
          setScreen("review");
        } else if (newCount > prevCount) {
          if (currentIdxRef.current >= prevCount - 1) setCurrentIdx(newCount - 1);
          prevSlideCountRef.current = newCount;
        }
        return false;
      }
      if (result.status === "failed") {
        onDone();
        toast({ title: "Analysis failed", description: "Check backend logs and try again.", variant: "destructive" });
        setScreen("upload");
        return true;
      }
      return false;
    };

    let interval: ReturnType<typeof setInterval> | null = null;
    let pollTimeout: ReturnType<typeof setTimeout> | null = null;

    const startPollingFallback = () => {
      interval = setInterval(async () => {
        try {
          const result = await apiClient.get<any>(`/decks/poll/${deckId}`);
          if (!handleResult(result, () => { if (interval) clearInterval(interval); })) {
            setPollAttempts(a => a + 1);
          }
        } catch {
          setPollAttempts(a => a + 1);
        }
      }, 3000);

      pollTimeout = setTimeout(() => {
        if (interval) clearInterval(interval);
        if (screen === "processing") toast({ title: "Still working…", description: "Taking longer than expected. Refresh in a moment." });
      }, 300_000);
    };

    const controller = new AbortController();
    sseAbortRef.current = controller;
    apiClient.streamSSE(
      `/decks/poll/${deckId}/stream`,
      (eventType, data) => {
        if (eventType === "error") {
          toast({ title: "Analysis failed", description: data.detail || "Check backend logs and try again.", variant: "destructive" });
          setScreen("upload");
        } else if (eventType === "timeout") {
          if (screen === "processing") toast({ title: "Still working…", description: "Taking longer than expected. Refresh in a moment." });
        } else {
          handleResult(data, () => {});
        }
      },
      controller.signal,
    ).catch((err) => {
      if (err?.name === "AbortError") return;
      startPollingFallback();
    });

    return () => {
      controller.abort();
      if (interval) clearInterval(interval);
      if (pollTimeout) clearTimeout(pollTimeout);
    };
  }, [deckId, screen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Upload handler ────────────────────────────────────────────────────────
  const handleFile = useCallback(async (file: File) => {
    if (file.type !== "application/pdf") {
      toast({ title: "PDF only", description: "Please upload a PDF file.", variant: "destructive" });
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 50 MB.", variant: "destructive" });
      return;
    }
    setFilename(file.name);
    setAnalysis(null);
    setCurrentIdx(0);
    prevSlideCountRef.current = 0;
    setThumbErrors(new Set());
    setScreen("processing");
    setPollAttempts(0);

    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await apiClient.upload<any>("/decks/upload", formData);
      setDeckId(res.id);
    } catch (err: any) {
      toast({ title: "Upload failed", description: err?.detail ?? err?.message, variant: "destructive" });
      setScreen("upload");
    }
  }, [toast]);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handleFile(file);
  }, [handleFile]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  // ── Fix toggle ────────────────────────────────────────────────────────────
  const toggleFix = async (fixId: string) => {
    if (!deckId || !currentSlide || togglingFix) return;
    setTogglingFix(fixId);
    try {
      await apiClient.patch(`/decks/slides/${deckId}/slide/${currentSlide.slide_number}/fix/${fixId}`, {});
      setAnalysis(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          slides: prev.slides.map(s =>
            s.slide_number === currentSlide.slide_number
              ? { ...s, fixes: s.fixes.map(f => f.id === fixId ? { ...f, resolved: !f.resolved } : f) }
              : s
          ),
        };
      });
    } catch {
      toast({ title: "Couldn't update fix", description: "Please try again.", variant: "destructive" });
    }
    finally { setTogglingFix(null); }
  };

  // ── Request AI Rebuild ────────────────────────────────────────────────────
  const handleRequestRewrite = async () => {
    if (!deckId || !currentSlide || rewriteLoading) return;
    setRewriteLoading(true);
    try {
      const res = await apiClient.post<{ rewritten_content: string }>(
        `/decks/slides/${deckId}/slide/${currentSlide.slide_number}/rewrite`,
        {
          instructions: rewriteInstructions.trim() ||
            "Make this slide sharper, more specific, and more compelling for investors. Apply all the brutal check feedback.",
        }
      );
      setAnalysis(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          slides: prev.slides.map(s =>
            s.slide_number === currentSlide.slide_number
              ? { ...s, rewritten_content: res.rewritten_content }
              : s
          ),
        };
      });
      setRewriteInstructions("");
      toast({ title: "Slide rebuilt", description: "AI has rewritten this slide based on the brutal check feedback." });
    } catch (err: any) {
      toast({ title: "Rebuild failed", description: err?.detail ?? err?.message, variant: "destructive" });
    } finally {
      setRewriteLoading(false);
    }
  };

  // ── Derived state ─────────────────────────────────────────────────────────
  const slides = analysis?.slides ?? [];
  const totalExpected = analysis?.total_slides ?? slides.length;
  const isAnalyzing = totalExpected > slides.length;
  const currentSlide = slides[currentIdx];

  const resolvedFixes = slides.flatMap(s => s.fixes).filter(f => f.resolved).length;
  const totalFixes = slides.flatMap(s => s.fixes).length;
  const pendingFixes = currentSlide?.fixes?.filter(f => !f.resolved).length ?? 0;

  const creditsExhausted = slides.length > 0 &&
    slides.every(s => s.reaction?.includes("console.anthropic.com"));

  // ──────────────────────────────────────────────────────────────────────────
  // UPLOAD SCREEN
  // ──────────────────────────────────────────────────────────────────────────
  if (screen === "upload") {
    return (
      <div className="max-w-3xl mx-auto py-8 animate-fade-in space-y-8">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center">
            <Flame className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="font-sans text-2xl font-black">Deck Doctor</h1>
            <p className="text-sm text-muted-foreground">Brutal, slide-by-slide AI investor review + rebuild</p>
          </div>
        </div>

        <CreditCostBadge feature="deck_doctor" />

        <div
          className="border-2 border-dashed border-border rounded-[8px] p-8 md:p-12 text-center cursor-pointer
            hover:border-primary/60 hover:bg-primary/3 transition-all duration-200 group"
          onClick={() => fileInputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={e => e.preventDefault()}
        >
          <input ref={fileInputRef} type="file" accept="application/pdf" className="hidden" onChange={handleFileChange} />
          <div className="h-16 w-16 rounded-[8px] bg-primary/10 flex items-center justify-center mx-auto mb-5 group-hover:scale-110 transition-transform duration-200">
            <Upload className="h-8 w-8 text-primary" />
          </div>
          <h3 className="font-sans text-xl font-bold mb-2">Drop your pitch deck here</h3>
          <p className="text-muted-foreground text-sm mb-5">or click to browse · PDF · up to 50 MB</p>
          <Button variant="outline" size="sm" className="px-6">Select PDF</Button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { icon: Eye, color: "text-blue-500", bg: "bg-blue-500/10", title: "Visual Preview", desc: "Actual slide images with layout analysis" },
            { icon: Target, color: "text-primary", bg: "bg-primary/10", title: "Investor Reaction", desc: "Claude reacts as a VC — direct and brutal" },
            { icon: AlertTriangle, color: "text-rose-500", bg: "bg-rose-500/10", title: "Brutal Check", desc: "4-step breakdown of what's broken and why" },
            { icon: PenLine, color: "text-violet-500", bg: "bg-violet-500/10", title: "AI Rebuild", desc: "Full AI rewrite of every weak slide" },
          ].map(item => (
            <Card key={item.title} className="p-5 space-y-3 hover:shadow-none transition-shadow">
              <div className={`h-10 w-10 rounded-lg ${item.bg} flex items-center justify-center`}>
                <item.icon className={`h-5 w-5 ${item.color}`} />
              </div>
              <div>
                <p className="font-semibold text-sm">{item.title}</p>
                <p className="text-xs text-muted-foreground mt-1">{item.desc}</p>
              </div>
            </Card>
          ))}
        </div>

        <div className="rounded-[8px] border border-dashed border-border/60 bg-muted/20 p-6 space-y-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Example outcomes (illustrative — not real founders)
          </p>
          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-bold text-foreground">Pre-seed SaaS</p>
              <p className="text-muted-foreground">Deck Doctor surfaced vague TAM + weak ask. After rewrites: clearer bottom-up market + use of funds.</p>
            </div>
            <div className="space-y-1">
              <p className="font-bold text-foreground">Impact nonprofit</p>
              <p className="text-muted-foreground">Narrative spine pass flagged story vs metrics mismatch. Partner memo used in accelerator selection.</p>
            </div>
            <div className="space-y-1">
              <p className="font-bold text-foreground">Series A traction</p>
              <p className="text-muted-foreground">Spine score tracked vs prior upload (+11 pts) after tightening competition + retention slides.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // PROCESSING SCREEN
  // ──────────────────────────────────────────────────────────────────────────
  if (screen === "processing") {
    return (
      <div className="max-w-sm mx-auto py-24 animate-fade-in flex flex-col items-center gap-6 text-center">
        <div className="h-20 w-20 rounded-[8px] bg-primary/10 flex items-center justify-center">
          <Loader2 className="h-10 w-10 text-primary animate-spin" />
        </div>
        <div>
          <h1 className="font-sans text-2xl font-black mb-1">Preparing your deck</h1>
          <p className="text-muted-foreground text-sm truncate max-w-[280px]">{filename}</p>
        </div>
        <div className="space-y-1 text-sm text-muted-foreground">
          <p className={pollAttempts < 3 ? "text-foreground font-medium" : "opacity-50 line-through"}>
            Extracting slide content…
          </p>
          <p className={pollAttempts >= 3 ? "text-foreground font-medium animate-pulse" : "opacity-30"}>
            Starting brutal investor review…
          </p>
        </div>
        <p className="text-xs text-muted-foreground">The review screen opens as soon as slide 1 is ready</p>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // REVIEW SCREEN
  // ──────────────────────────────────────────────────────────────────────────
  if (screen === "review") {
    const vc = currentSlide ? (VERDICT[currentSlide.verdict] ?? VERDICT.concern) : VERDICT.concern;
    const VerdictIcon = vc.icon;
    const passCount = slides.filter(s => s.verdict === "pass").length;
    const failCount = slides.filter(s => s.verdict === "fail").length;
    const concernCount = slides.filter(s => s.verdict === "concern").length;
    const hasBrutal = currentSlide?.brutal_check &&
      Object.values(currentSlide.brutal_check).some(v => v && v.length > 10);
    const rebuildContent = currentSlide?.rewritten_content || currentSlide?.suggested_rewrite;

    return (
      <div className="max-w-7xl mx-auto animate-fade-in space-y-4">

        {/* ── Credits exhausted banner ───────────────────────────────────── */}
        {creditsExhausted && (
          <div className="flex items-start gap-3 px-5 py-3 rounded-[8px] bg-brand-500/10 border border-brand-500/30">
            <span className="text-brand-500 text-base mt-0.5 shrink-0"><AlertTriangle className="h-4 w-4" /></span>
            <div className="text-sm">
              <span className="font-semibold text-brand-700 dark:text-brand-300">Anthropic API credits exhausted</span>
              <span className="text-brand-600 dark:text-brand-400">
                {" "}— AI analysis unavailable. Restart backend after topping up credits, then re-upload.{" "}
                <a href="https://console.anthropic.com" target="_blank" rel="noopener noreferrer"
                  className="underline font-medium hover:text-brand-900 dark:hover:text-brand-100">
                  console.anthropic.com
                </a>
              </span>
            </div>
          </div>
        )}

        {/* ── Top bar ────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm"
              onClick={() => { setScreen("upload"); setAnalysis(null); setDeckId(null); }}
              className="gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" /> New Upload
            </Button>
            <div className="h-4 w-px bg-border" />
            <span className="text-sm text-muted-foreground truncate max-w-[200px]">{filename}</span>
          </div>

          <div className="flex items-center gap-4">
            {slides.length > 0 && (
              <div className="flex items-center gap-3 text-xs font-medium">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">{passCount}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-brand-500" />
                  <span className="text-brand-600 dark:text-brand-400">{concernCount}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  <span className="text-rose-600 dark:text-rose-400">{failCount}</span>
                </span>
              </div>
            )}
            {analysis && !isAnalyzing && (
              <div className="text-right flex flex-col items-end gap-1">
                <div className={`text-2xl font-black leading-none ${
                  analysis.overall_score >= 70 ? "text-emerald-500" :
                  analysis.overall_score >= 50 ? "text-brand-500" : "text-rose-500"
                }`}>{Math.round(analysis.overall_score)}</div>
                <div className="text-xs text-muted-foreground">/ 100</div>
                {analysis.score_history?.delta_vs_last_deck != null && (
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    analysis.score_history.delta_vs_last_deck >= 0
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      : "bg-rose-500/15 text-rose-700 dark:text-rose-400"
                  }`}>
                    vs last deck: {analysis.score_history.delta_vs_last_deck > 0 ? "+" : ""}
                    {analysis.score_history.delta_vs_last_deck} pts
                  </span>
                )}
              </div>
            )}
            {analysis && !isAnalyzing && analysis.deck_summary && (
              <Button type="button" size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={downloadPartnerMemo}>
                <FileDown className="h-3.5 w-3.5" /> Partner memo
              </Button>
            )}
          </div>
        </div>

        {/* ── In-progress banner ─────────────────────────────────────────── */}
        {isAnalyzing && (
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-[8px] bg-primary/8 border border-primary/20">
            <Loader2 className="h-4 w-4 text-primary animate-spin shrink-0" />
            <span className="text-sm font-medium flex-1">
              Analysing slide {slides.length + 1} of {totalExpected}…
            </span>
            <Progress value={Math.round((slides.length / totalExpected) * 100)} className="w-24 h-1.5 shrink-0" />
            <span className="text-xs text-muted-foreground tabular-nums shrink-0">
              {slides.length}/{totalExpected}
            </span>
          </div>
        )}

        {/* ── Final Deck Summary ──────────────────────────────────────────── */}
        {analysis?.deck_summary && !isAnalyzing && (
          <details className="group" open>
            <summary className="list-none cursor-pointer select-none">
              <div className={`flex items-center gap-3 px-5 py-3.5 rounded-[8px] border-2 transition-all ${
                analysis.deck_summary.fundability === "pass" ? "border-emerald-500/40 bg-emerald-500/5" :
                analysis.deck_summary.fundability === "fail" ? "border-rose-500/40 bg-rose-500/5" :
                "border-brand-500/40 bg-brand-500/5"
              }`}>
                <div className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 text-sm font-black ${
                  analysis.deck_summary.fundability === "pass" ? "bg-emerald-500 text-white" :
                  analysis.deck_summary.fundability === "fail" ? "bg-rose-500 text-white" :
                  "bg-brand-500 text-white"
                }`}>
                  {Math.round(analysis.overall_score)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">Final Investor Verdict</span>
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                      analysis.deck_summary.fundability === "pass" ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-400" :
                      analysis.deck_summary.fundability === "fail" ? "bg-rose-500/20 text-rose-700 dark:text-rose-400" :
                      "bg-brand-500/20 text-brand-700 dark:text-brand-400"
                    }`}>{analysis.deck_summary.fundability}</span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {analysis.deck_summary.investor_verdict}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground shrink-0 group-open:hidden">▼ expand</span>
                <span className="text-xs text-muted-foreground shrink-0 hidden group-open:inline">▲ collapse</span>
              </div>
            </summary>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-3 px-5 py-4 rounded-[8px] border bg-card">
                <div className="flex items-start gap-2 mb-1">
                  <MessageCircle className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                  <p className="text-sm leading-relaxed">{analysis.deck_summary.investor_verdict}</p>
                </div>
                {analysis.deck_summary.recommendation && (
                  <div className="mt-3 pt-3 border-t flex items-start gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-primary shrink-0 mt-0.5">#1 Fix:</span>
                    <p className="text-sm text-foreground/90">{analysis.deck_summary.recommendation}</p>
                  </div>
                )}
              </div>
              {(analysis.deck_summary.key_strengths?.length ?? 0) > 0 && (
                <div className="px-4 py-3 rounded-[8px] border bg-emerald-500/5 border-emerald-500/20">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2">✓ Key Strengths</p>
                  <ul className="space-y-1.5">
                    {analysis.deck_summary.key_strengths.map((s, i) => (
                      <li key={i} className="text-xs text-foreground/80 flex items-start gap-1.5">
                        <span className="text-emerald-500 shrink-0">→</span>{s}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(analysis.deck_summary.critical_gaps?.length ?? 0) > 0 && (
                <div className="px-4 py-3 rounded-[8px] border bg-rose-500/5 border-rose-500/20">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-2">✗ Critical Gaps</p>
                  <ul className="space-y-1.5">
                    {analysis.deck_summary.critical_gaps.map((g, i) => (
                      <li key={i} className="text-xs text-foreground/80 flex items-start gap-1.5">
                        <span className="text-rose-500 shrink-0">→</span>{g}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="px-4 py-3 rounded-[8px] border bg-muted/30">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-2">Slide breakdown</p>
                <div className="space-y-1.5">
                  {[
                    { label: "Pass", count: passCount, color: "text-emerald-500" },
                    { label: "Concern", count: concernCount, color: "text-brand-500" },
                    { label: "Fail", count: failCount, color: "text-rose-500" },
                  ].map(r => (
                    <div key={r.label} className="flex justify-between text-xs">
                      <span className={`font-medium ${r.color}`}>{r.label}</span>
                      <span className="font-bold tabular-nums">{r.count}</span>
                    </div>
                  ))}
                  <div className="pt-1 border-t flex justify-between text-xs">
                    <span className="text-muted-foreground">Score</span>
                    <span className="font-black">{Math.round(analysis.overall_score)} / 100</span>
                  </div>
                </div>
              </div>
            </div>
          </details>
        )}

        {analysis?.deck_spine &&
          (analysis.deck_spine.narrative_verdict ||
            (analysis.deck_spine.story_order_issues?.length ?? 0) > 0) &&
          !isAnalyzing && (
          <Card className="p-5 border-violet-500/25 bg-violet-500/5">
            <p className="text-[10px] font-black uppercase tracking-widest text-violet-600 dark:text-violet-300 mb-2">
              Narrative spine (full deck)
            </p>
            <div className="flex flex-wrap items-baseline gap-2 mb-2">
              <span className="text-2xl font-black text-violet-600 dark:text-violet-300">
                {Math.round(analysis.deck_spine.spine_score ?? analysis.overall_score)}
              </span>
              <span className="text-xs text-muted-foreground">spine score / 100</span>
            </div>
            {analysis.deck_spine.narrative_verdict && (
              <p className="text-sm text-foreground/90 leading-relaxed mb-3">{analysis.deck_spine.narrative_verdict}</p>
            )}
            {(analysis.deck_spine.story_order_issues?.length ?? 0) > 0 && (
              <ul className="text-xs space-y-1 text-muted-foreground mb-2">
                {analysis.deck_spine.story_order_issues!.map((x, i) => (
                  <li key={i} className="flex gap-2"><span className="text-violet-500">-</span>{x}</li>
                ))}
              </ul>
            )}
            {analysis.deck_spine.repetition_and_clarity && (
              <p className="text-xs text-muted-foreground mb-1">
                <span className="font-semibold text-foreground/80">Clarity: </span>
                {analysis.deck_spine.repetition_and_clarity}
              </p>
            )}
            {analysis.deck_spine.ask_slide_alignment && (
              <p className="text-xs text-muted-foreground">
                <span className="font-semibold text-foreground/80">Ask alignment: </span>
                {analysis.deck_spine.ask_slide_alignment}
              </p>
            )}
          </Card>
        )}

        {analysis && !isAnalyzing && <AdvisorCrossSell context="deck" />}

        {/* ── Fix progress bar ────────────────────────────────────────────── */}
        {totalFixes > 0 && (
          <div>
            <div className="flex justify-between text-xs text-muted-foreground mb-1">
              <span className="flex items-center gap-1.5">
                <TrendingUp className="h-3 w-3" /> Fix progress
              </span>
              <span>{resolvedFixes} / {totalFixes} resolved</span>
            </div>
            <Progress value={(resolvedFixes / totalFixes) * 100} className="h-1.5" />
          </div>
        )}

        {/* ── Slide navigation pills ──────────────────────────────────────── */}
        <div className="flex gap-1.5 flex-wrap items-center">
          {Array.from({ length: totalExpected }, (_, i) => {
            const slide = slides.find(s => s.slide_number === i + 1);
            const isActive = currentIdx === i;
            const isCurrentlyAnalysing = !slide && i === slides.length;

            if (slide) {
              const v = VERDICT[slide.verdict] ?? VERDICT.concern;
              return (
                <button key={i} onClick={() => setCurrentIdx(i)} title={slide.slide_title}
                  className={`h-8 w-8 rounded-full text-xs font-bold transition-all duration-150 flex items-center justify-center text-white
                    ${v.pill} ${isActive
                      ? "ring-2 ring-offset-2 ring-foreground/40 scale-110 shadow-none"
                      : "opacity-60 hover:opacity-100 hover:scale-105"
                    }`}
                >
                  {i + 1}
                </button>
              );
            }
            if (isCurrentlyAnalysing) {
              return (
                <div key={i} className={`h-8 w-8 rounded-full border-2 border-primary/50 bg-primary/10 flex items-center justify-center
                  ${isActive ? "ring-2 ring-offset-1 ring-primary/40 scale-110" : ""}`}>
                  <Loader2 className="h-3.5 w-3.5 text-primary animate-spin" />
                </div>
              );
            }
            return (
              <div key={i} className="h-8 w-8 rounded-full border-2 border-dashed border-muted-foreground/20 bg-muted/20 flex items-center justify-center">
                <span className="text-[10px] text-muted-foreground/40">{i + 1}</span>
              </div>
            );
          })}
          <span className="ml-1 self-center text-xs text-muted-foreground hidden sm:block">
            ← → keyboard · {slides.length} of {totalExpected} analysed
          </span>
        </div>

        {/* ── MAIN SIDE-BY-SIDE PANEL ─────────────────────────────────────── */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">

          {/* ═══════════════════════════════════════════════════════════════
              LEFT: Original Slide + Concerns
          ════════════════════════════════════════════════════════════════ */}
          <Card className={`flex flex-col border-2 overflow-hidden transition-colors duration-300 ${
            currentSlide ? vc.border : "border-border"
          }`}>
            {/* Header */}
            <div className={`px-5 py-4 border-b flex items-center justify-between ${
              currentSlide ? vc.bg : "bg-muted/20"
            }`}>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-0.5">
                  Slide {currentIdx + 1} of {totalExpected}
                </p>
                <h2 className="font-sans text-lg font-bold leading-tight">
                  {currentSlide?.slide_title ?? `Slide ${currentIdx + 1}`}
                </h2>
              </div>
              {currentSlide ? (
                <Badge className={`${vc.badge} border text-xs font-bold uppercase shrink-0`}>
                  <VerdictIcon className={`h-3 w-3 mr-1 ${vc.iconColor}`} />
                  {vc.label}
                </Badge>
              ) : (
                <Badge variant="outline" className="text-xs shrink-0">
                  <Loader2 className="h-3 w-3 mr-1 animate-spin" /> Analysing
                </Badge>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-auto">
              {!currentSlide ? (
                <div className="flex flex-col items-center justify-center h-full min-h-[280px] text-center space-y-4 p-8">
                  <div className="h-16 w-16 rounded-[8px] bg-primary/10 flex items-center justify-center">
                    <Loader2 className="h-8 w-8 text-primary animate-spin" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Claude is reviewing this slide…</p>
                    <p className="text-xs text-muted-foreground mt-1">Investor reaction and brutal check coming shortly</p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Slide image */}
                  {currentSlide.thumbnail_url && !thumbErrors.has(currentSlide.slide_number) && (
                    <div className="bg-zinc-950 border-b">
                      <img
                        src={`${API_BASE}${currentSlide.thumbnail_url}`}
                        alt={`Slide ${currentSlide.slide_number}`}
                        className="w-full object-contain max-h-[300px] select-none"
                        onError={() => setThumbErrors(prev => new Set(prev).add(currentSlide.slide_number))}
                      />
                    </div>
                  )}

                  {/* Investor reaction (brief, on left) */}
                  <div className={`px-5 py-4 border-b ${vc.bg}`}>
                    <div className="flex items-center gap-2 mb-2">
                      <MessageCircle className={`h-3.5 w-3.5 ${vc.iconColor}`} />
                      <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Investor's Reaction</span>
                    </div>
                    <p className="text-sm leading-relaxed">{currentSlide.reaction || "See investor concerns below."}</p>
                  </div>

                  {/* Slide content (collapsible) */}
                  <div className="p-5">
                    {(() => {
                      const hasText = currentSlide.extracted_text &&
                        currentSlide.extracted_text !== "[Visual slide — no extractable text]";
                      const hasLayout = currentSlide.layout_description &&
                        currentSlide.layout_description !== "[Visual slide — no extractable text]";

                      if (!hasText && !hasLayout) {
                        if (!currentSlide.thumbnail_url || thumbErrors.has(currentSlide.slide_number)) {
                          return (
                            <div className="flex flex-col items-center py-8 text-center space-y-2 text-muted-foreground">
                              <FileText className="h-8 w-8 opacity-30" />
                              <p className="text-xs">Image-based slide — no extractable text</p>
                            </div>
                          );
                        }
                        return null;
                      }

                      return (
                        <details open={!currentSlide.thumbnail_url || thumbErrors.has(currentSlide.slide_number)} className="group">
                          <summary className="flex items-center gap-2 cursor-pointer select-none list-none hover:opacity-80">
                            <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground flex-1">Slide content</span>
                            <span className="text-[10px] text-muted-foreground/50 group-open:hidden">▼ show</span>
                            <span className="text-[10px] text-muted-foreground/50 hidden group-open:inline">▲ hide</span>
                          </summary>
                          <div className="mt-3 bg-muted/20 rounded-[8px] border p-4">
                            {hasLayout ? (
                              <div className="space-y-1">
                                {currentSlide.layout_description!.split("\n").filter(Boolean).map((line, idx) => {
                                  const isVisual = line.startsWith("[");
                                  const isTitle = line.includes("TITLE");
                                  const isHeadline = line.includes("HEADLINE");
                                  const isSubhead = line.includes("SUBHEADING");
                                  return (
                                    <div key={idx} className={`text-xs leading-relaxed ${
                                      isVisual ? "text-blue-500 font-medium" :
                                      isTitle ? "font-bold text-foreground" :
                                      isHeadline ? "font-semibold text-foreground/90" :
                                      isSubhead ? "font-medium text-foreground/80" :
                                      "text-muted-foreground"
                                    }`}>{line.trim()}</div>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/80">
                                {currentSlide.extracted_text}
                              </p>
                            )}
                          </div>
                        </details>
                      );
                    })()}
                  </div>

                  {/* Investor concerns / fixes */}
                  {currentSlide.fixes.length > 0 && (
                    <div className="px-5 pb-5">
                      <div className="rounded-[8px] border overflow-hidden">
                        <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
                          <Target className="h-4 w-4 text-muted-foreground" />
                          <h3 className="font-semibold text-sm flex-1">Investor's Concerns</h3>
                          <Badge variant="outline" className="text-xs">
                            {pendingFixes}/{currentSlide.fixes.length} open
                          </Badge>
                        </div>
                        <div className="p-3 space-y-2">
                          {currentSlide.fixes.map((fix, i) => (
                            <button
                              key={fix.id}
                              onClick={() => toggleFix(fix.id)}
                              disabled={togglingFix === fix.id}
                              className={`w-full text-left flex items-start gap-3 px-3 py-2.5 rounded-[8px] border transition-all duration-150 group ${
                                fix.resolved
                                  ? "bg-emerald-500/5 border-emerald-500/20 opacity-50"
                                  : "hover:bg-muted/40 hover:border-muted-foreground/30"
                              }`}
                            >
                              <div className={`h-5 w-5 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center text-[10px] font-bold transition-colors ${
                                fix.resolved
                                  ? "bg-emerald-500 border-emerald-500 text-white"
                                  : "border-muted-foreground/40 text-muted-foreground group-hover:border-primary/60"
                              }`}>
                                {togglingFix === fix.id
                                  ? <Loader2 className="h-3 w-3 animate-spin" />
                                  : fix.resolved ? <CheckCircle2 className="h-3 w-3" /> : i + 1}
                              </div>
                              <p className={`text-sm leading-snug ${fix.resolved ? "line-through text-muted-foreground" : ""}`}>
                                {fix.description}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </Card>

          {/* ═══════════════════════════════════════════════════════════════
              RIGHT: Brutal Check + AI Rebuilt Slide
          ════════════════════════════════════════════════════════════════ */}
          <div className="flex flex-col gap-4">
            {!currentSlide ? (
              /* Skeleton while analysing */
              <Card className="p-5 border space-y-4">
                <div className="h-4 w-32 bg-muted/60 rounded animate-pulse" />
                <div className="space-y-2">
                  <div className="h-3 w-full bg-muted/40 rounded animate-pulse" />
                  <div className="h-3 w-4/5 bg-muted/40 rounded animate-pulse" />
                </div>
                <div className="h-32 bg-muted/20 rounded-[8px] animate-pulse" />
                <div className="h-32 bg-muted/20 rounded-[8px] animate-pulse" />
              </Card>
            ) : (
              <>
                {/* ── BRUTAL CHECK ────────────────────────────────────── */}
                {hasBrutal ? (
                  <Card className="overflow-hidden border-2 border-rose-500/30">
                    <div className="px-5 py-3.5 border-b bg-rose-500/5 flex items-center gap-2.5">
                      <div className="h-8 w-8 rounded-lg bg-rose-500/15 flex items-center justify-center">
                        <AlertTriangle className="h-4 w-4 text-rose-500" />
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-rose-700 dark:text-rose-400 leading-tight">Brutal Check</h3>
                        <p className="text-[10px] text-muted-foreground">What your VC really thinks</p>
                      </div>
                    </div>
                    <div className="divide-y">
                      {BRUTAL_STEPS.map((step, idx) => {
                        const StepIcon = step.icon;
                        const content = currentSlide.brutal_check?.[step.key];
                        if (!content || content.length < 10) return null;
                        return (
                          <div key={step.key} className="p-5">
                            <div className="flex items-center gap-2.5 mb-3">
                              <div className={`h-7 w-7 rounded-lg ${step.bg} flex items-center justify-center shrink-0`}>
                                <StepIcon className={`h-3.5 w-3.5 ${step.color}`} />
                              </div>
                              <div>
                                <p className={`text-xs font-bold ${step.color}`}>Step {idx + 1}: {step.label}</p>
                                <p className="text-[10px] text-muted-foreground">{step.subtitle}</p>
                              </div>
                            </div>
                            <p className="text-sm leading-relaxed text-foreground/85 pl-9">{content}</p>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                ) : currentSlide.verdict === "pass" ? (
                  <Card className="p-5 border border-emerald-500/30 bg-emerald-500/5 flex items-center gap-3">
                    <CheckCircle className="h-6 w-6 text-emerald-500 shrink-0" />
                    <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                      Brutal check not needed — this slide passes investor scrutiny.
                    </p>
                  </Card>
                ) : (
                  <Card className="p-5 border bg-muted/20 text-center text-muted-foreground text-sm">
                    Brutal check will appear here after AI analysis completes.
                  </Card>
                )}

                {/* ── AI REBUILT SLIDE ─────────────────────────────────── */}
                <Card className="overflow-hidden border-2 border-brand-400/40">
                  <div className="px-5 py-3.5 border-b bg-gradient-to-r from-brand-500/10 to-yellow-500/5 flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-lg bg-brand-500/20 flex items-center justify-center">
                      <PenLine className="h-4 w-4 text-brand-600" />
                    </div>
                    <div className="flex-1">
                      <h3 className="font-bold text-sm text-brand-700 dark:text-brand-400 leading-tight">AI Rebuilt Slide</h3>
                      <p className="text-[10px] text-muted-foreground">What this slide should look like</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleRequestRewrite}
                      disabled={rewriteLoading}
                      className="h-7 text-xs border-brand-400/40 text-brand-700 hover:bg-brand-500/10 gap-1.5 shrink-0"
                    >
                      {rewriteLoading ? (
                        <><Loader2 className="h-3 w-3 animate-spin" /> Rebuilding…</>
                      ) : (
                        <><RefreshCw className="h-3 w-3" /> Rebuild</>
                      )}
                    </Button>
                  </div>

                  {rebuildContent ? (
                    <div className="p-5">
                      <div className="text-3xl leading-none text-brand-400/30 font-serif mb-1 select-none">"</div>
                      <p className="text-sm leading-relaxed whitespace-pre-line pl-1 text-foreground/85">
                        {rebuildContent}
                      </p>
                    </div>
                  ) : (
                    <div className="p-5 space-y-3">
                      <p className="text-xs text-muted-foreground">
                        {currentSlide.verdict === "pass"
                          ? "This slide is investor-ready — no rebuild needed."
                          : "Add optional instructions then click Rebuild to get a full AI rewrite based on the brutal check feedback."}
                      </p>
                      {currentSlide.verdict !== "pass" && (
                        <>
                          <textarea
                            value={rewriteInstructions}
                            onChange={e => setRewriteInstructions(e.target.value)}
                            placeholder="Optional: specific instructions (e.g. 'focus on traction metrics, keep it under 5 bullets')"
                            className="w-full text-xs p-3 rounded-lg border bg-muted/30 resize-none min-h-[72px] focus:outline-none focus:ring-1 focus:ring-brand-400/60 placeholder:text-muted-foreground/50"
                          />
                          <Button
                            size="sm"
                            onClick={handleRequestRewrite}
                            disabled={rewriteLoading}
                            className="w-full gap-2 bg-brand-500 hover:bg-brand-600 text-white"
                          >
                            {rewriteLoading ? (
                              <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Rebuilding slide…</>
                            ) : (
                              <><PenLine className="h-3.5 w-3.5" /> Rebuild This Slide with AI</>
                            )}
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </Card>
              </>
            )}
          </div>
        </div>

        {/* ── Navigation bar ─────────────────────────────────────────────── */}
        <div className="flex items-center justify-between pt-1">
          <Button variant="outline" size="sm" disabled={currentIdx === 0}
            onClick={() => setCurrentIdx(i => i - 1)} className="gap-2">
            <ChevronLeft className="h-4 w-4" /> Previous
          </Button>

          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">{currentIdx + 1} / {totalExpected}</span>
            <Button variant="ghost" size="sm"
              onClick={() => { setScreen("upload"); setAnalysis(null); setDeckId(null); }}
              className="gap-1.5 text-muted-foreground text-xs hidden sm:flex">
              <RotateCcw className="h-3 w-3" /> Upload new deck
            </Button>
          </div>

          <Button variant="outline" size="sm" disabled={currentIdx >= slides.length - 1}
            onClick={() => setCurrentIdx(i => i + 1)} className="gap-2">
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
