/**
 * Deck Architect — Gamma AI-style pitch deck builder.
 *
 * Flow:
 *   1. Template selection   — pick the narrative style
 *   2. Smart form           — pre-filled from auth store, context-aware
 *   3. Generating screen    — animated steps while Claude builds
 *   4. Slide editor         — side-by-side preview + edit per slide
 *   5. Export               — PPTX download
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { ChevronRight, ChevronLeft, Check, X, PenTool, Loader2, Download, RefreshCw, TrendingUp, Users, BarChart3, Heart, Monitor, ArrowRight, FileDown, CheckCircle2, XCircle, Circle, Eye, EyeOff, Layers, Star, Database, PlusCircle, Presentation, AlertTriangle } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import { cn } from "@/lib/utils";
import CreditCostBadge from "@/components/credits/CreditCostBadge";

// ─── Types ────────────────────────────────────────────────────────────────────

type Screen = "template" | "form" | "generating" | "review";
type TemplateId = "classic_vc" | "story_first" | "traction_led" | "impact_first" | "product_demo";

interface SlideData {
  slide_number: number;
  title: string;
  content_draft: string;
  headline: string;
  bullets: string[];
  visual_direction?: string;
  slide_job?: string;
  quality_check?: string;
  slide_type?: string;
  status: "draft" | "accepted" | "rejected";
  ai_unavailable?: boolean;
  generation_source?: string;
}

interface BuildSessionMeta {
  build_progress?: number;
  phase?: string;
  generation_mode?: string;
  provider_warning?: string;
  template_fallback_reason?: string;
  export_theme?: string;
}

interface BuildSession {
  id: string;
  deck_mode: string;
  business_type: string;
  investor_type: string;
  slides: SlideData[];
  created_at: string;
  status: string;
  export_url: string | null;
  meta?: BuildSessionMeta;
}

interface FormState {
  business_type: string;
  investor_type: string;
  funding_stage: string;
  one_liner: string;
  geography: string;
  traction_reality: string;
  biggest_risk: string;
  market_size: string;
  revenue_model: string;
  team_background: string;
  ask_amount: string;
}

// ─── Template Config ──────────────────────────────────────────────────────────

interface Template {
  id: TemplateId;
  name: string;
  tagline: string;
  description: string;
  bestFor: string[];
  structure: string[];
  icon: React.ElementType;
  gradient: string;
  accent: string;
  badge?: string;
  founderTypes: ("for_profit" | "nonprofit")[];
}

const TEMPLATES: Template[] = [
  {
    id: "classic_vc",
    name: "Classic VC",
    tagline: "The deck that gets funded",
    description: "The gold standard. Opens with the sharpest version of your problem. Every claim backed by evidence. Built for skeptical investors.",
    bestFor: ["Seed", "Series A", "All sectors"],
    structure: ["Problem", "Solution", "Market", "Why Us", "Traction", "Business Model", "Competition", "Team", "Financials", "Ask"],
    icon: TrendingUp,
    gradient: "from-blue-600 to-indigo-700",
    accent: "border-blue-500/40 bg-blue-500/5",
    badge: "Most Popular",
    founderTypes: ["for_profit"],
  },
  {
    id: "story_first",
    name: "Story-First",
    tagline: "Make them feel it before they fund it",
    description: "Opens with a single person whose life is broken by the problem. The founder is the protagonist. Metrics arrive in the second half.",
    bestFor: ["Pre-seed", "B2C", "Consumer apps"],
    structure: ["Founder Story", "The Broken World", "Our Fix", "Who Else Hurts", "Market", "Traction", "Team", "Ask"],
    icon: Heart,
    gradient: "from-rose-500 to-pink-600",
    accent: "border-rose-500/40 bg-rose-500/5",
    founderTypes: ["for_profit", "nonprofit"],
  },
  {
    id: "traction_led",
    name: "Traction-Led",
    tagline: "Let the numbers open the room",
    description: "Opens with your headline metric — the number that makes investors lean forward. Built for founders who have something to show.",
    bestFor: ["Series A/B", "High-growth", "SaaS"],
    structure: ["Traction Hook", "What We Built", "Why It Works", "Market We Own", "Business Model", "Unit Economics", "Team", "Ask"],
    icon: BarChart3,
    gradient: "from-emerald-500 to-teal-600",
    accent: "border-emerald-500/40 bg-emerald-500/5",
    founderTypes: ["for_profit"],
  },
  {
    id: "impact_first",
    name: "Impact-First",
    tagline: "For founders changing systems, not just markets",
    description: "Opens with the systemic failure and the people it is failing. Social return is the first promise. Built for impact investors and DFIs.",
    bestFor: ["NGOs", "Social enterprises", "Impact investors"],
    structure: ["Broken System", "Theory of Change", "Intervention", "Evidence of Impact", "Scale Model", "Financial Sustainability", "Team", "Funding Ask"],
    icon: Users,
    gradient: "from-violet-500 to-purple-700",
    accent: "border-violet-500/40 bg-violet-500/5",
    founderTypes: ["nonprofit", "for_profit"],
  },
  {
    id: "product_demo",
    name: "Product Demo",
    tagline: "Show, don't tell",
    description: "Opens with before/after: life without vs life with your product. The slides feel like a guided product tour. Visual-first narrative.",
    bestFor: ["SaaS", "B2B tools", "Product-led growth"],
    structure: ["Before State", "Product Tour", "Key Features", "Why It Wins", "Market", "Business Model", "Traction", "Team", "Ask"],
    icon: Monitor,
    gradient: "from-brand-500 to-orange-600",
    accent: "border-brand-500/40 bg-brand-500/5",
    founderTypes: ["for_profit"],
  },
];

const BUSINESS_TYPES = [
  "Fintech", "Healthtech", "Edtech", "Agritech", "Logistics",
  "E-commerce", "SaaS", "Cleantech", "Proptech", "Legaltech",
  "Insurtech", "Social Enterprise", "Marketplace", "Hardware", "Deeptech",
];

const INVESTOR_TYPES = [
  "VC Fund", "Angel Investor", "Impact Investor",
  "Accelerator", "DFI", "Corporate VC", "Family Office",
];

const FUNDING_STAGES = ["Pre-seed", "Seed", "Series A", "Series B", "Bridge"];

const GEOGRAPHIES = [
  "Sub-Saharan Africa", "West Africa", "East Africa", "Southern Africa",
  "MENA", "Southeast Asia", "Latin America", "Global",
];

const GENERATING_STEPS = [
  { label: "Analysing your business context", pct: 15 },
  { label: "Mapping investor expectations", pct: 30 },
  { label: "Applying template narrative arc", pct: 48 },
  { label: "Writing headlines & evidence points", pct: 65 },
  { label: "Calibrating investor-grade language", pct: 82 },
  { label: "Quality-checking each slide", pct: 95 },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StatusIcon({ status }: { status: string }) {
  if (status === "accepted") return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />;
  if (status === "rejected") return <XCircle className="h-3.5 w-3.5 text-rose-500" />;
  return <Circle className="h-3.5 w-3.5 text-muted-foreground/30" />;
}

function Pill({
  label, selected, onClick,
}: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button aria-pressed={!!selected}
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all duration-150 ${
        selected
          ? "bg-primary text-primary-foreground border-primary shadow-sm scale-[1.03]"
          : "border-border hover:border-primary/50 hover:bg-primary/5"
      }`}
    >
      {label}
    </button>
  );
}

function ProviderSelector({ value, onChange, options }: {
  value: string;
  onChange: (v: string) => void;
  options: { id: string, label: string }[];
}) {
  return (
    <div className="flex items-center gap-2 flex-wrap bg-background border rounded-full px-1.5 py-1.5 shadow-sm">
      <span className="text-xs uppercase font-bold tracking-widest text-muted-foreground ml-2 mr-1">Engine</span>
      {options.map((opt) => (
        <button aria-pressed={value === opt.id}
          key={opt.id}
          type="button"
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

// ─── Main Component ───────────────────────────────────────────────────────────

export default function DeckBuildPage() {
  const { toast } = useToast();
  const user = useAuthStore((s) => s.user);

  const [screen, setScreen] = useState<Screen>("template");
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>("classic_vc");
  const [session, setSession] = useState<BuildSession | null>(null);
  const [currentSlideIdx, setCurrentSlideIdx] = useState(0);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [rewriteSlide, setRewriteSlide] = useState<number | null>(null);
  const [rewriteInstructions, setRewriteInstructions] = useState("");
  const [generatingStep, setGeneratingStep] = useState(0);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showVisualDir, setShowVisualDir] = useState(false);
  const [provider, setProvider] = useState<string>("claude");
  type ExportThemeId =
    | "ventureprep"
    | "midnight"
    | "minimal"
    | "presenton_general"
    | "presenton_modern"
    | "presenton_swift";
  const [exportTheme, setExportTheme] = useState<ExportThemeId>("ventureprep");
  const [presentonPacks, setPresentonPacks] = useState<{ id: string; label: string }[]>([]);
  const [presentonEnabled, setPresentonEnabled] = useState(false);
  const [liveBuildMeta, setLiveBuildMeta] = useState<BuildSessionMeta | null>(null);
  const warnedProviderRef = useRef(false);
  // Session ID stored right after the /build/start call so polling can start
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Pre-fill form from auth store
  const [form, setForm] = useState<FormState>({
    business_type: user?.sector || "",
    investor_type: user?.founder_type === "non_profit" ? "Impact Investor" : "VC Fund",
    funding_stage: user?.stage || "Seed",
    one_liner: "",
    geography: "Sub-Saharan Africa",
    traction_reality: "",
    biggest_risk: "",
    market_size: "",
    revenue_model: "",
    team_background: "",
    ask_amount: "",
  });

  const setField = useCallback(
    (key: keyof FormState, value: string) =>
      setForm((p) => ({ ...p, [key]: value })),
    []
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const o = await apiClient.get<{
          enabled: boolean;
          packs: { id: string; label: string }[];
          docs_url?: string;
        }>("/decks/presenton/options");
        if (cancelled) return;
        setPresentonEnabled(!!o.enabled);
        setPresentonPacks(o.packs || []);
      } catch {
        if (!cancelled) {
          setPresentonEnabled(false);
          setPresentonPacks([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Animate generating steps (visual only — cycles while polling)
  useEffect(() => {
    if (screen !== "generating") return;
    setGeneratingStep(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    GENERATING_STEPS.forEach((_, i) => {
      timers.push(setTimeout(() => setGeneratingStep(i), i * 1800));
    });
    return () => timers.forEach(clearTimeout);
  }, [screen]);

  // Poll GET /decks/build/{id} while on the generating screen
  useEffect(() => {
    if (screen !== "generating" || !pendingSessionId) return;

    let attempts = 0;

    pollRef.current = setInterval(async () => {
      attempts++;
      try {
        const result = await apiClient.get<BuildSession>(`/decks/build/${pendingSessionId}`);
        if (result.meta) setLiveBuildMeta(result.meta);

        if (result.status === "reviewing" && result.slides?.length > 0) {
          clearInterval(pollRef.current!);
          pollRef.current = null;
          setSession(result);
          setCurrentSlideIdx(0);
          setScreen("review");
          setPendingSessionId(null);
          setLiveBuildMeta(null);
          if (result.meta?.provider_warning && !warnedProviderRef.current) {
            warnedProviderRef.current = true;
            toast({
              title: "Model output note",
              description: result.meta.provider_warning,
              variant: "destructive",
            });
          }
        } else if (result.status === "failed") {
          clearInterval(pollRef.current!);
          pollRef.current = null;
          setPendingSessionId(null);
          setLiveBuildMeta(null);
          toast({
            title: "Generation failed",
            description: "Claude could not build the deck. Please try again.",
            variant: "destructive",
          });
          setScreen("form");
        }
      } catch {
        // network blip — keep polling
      }

      if (attempts > 60) {
        // 60 * 3s = 3 minutes max wait
        clearInterval(pollRef.current!);
        pollRef.current = null;
        setPendingSessionId(null);
        setLiveBuildMeta(null);
        toast({
          title: "Timed out",
          description: "Deck generation is taking too long. Try again.",
          variant: "destructive",
        });
        setScreen("form");
      }
    }, 3000);

    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [screen, pendingSessionId]);

  const canSubmit =
    form.business_type &&
    form.investor_type &&
    form.funding_stage &&
    form.one_liner.trim().length >= 10;

  // ── Generate deck ────────────────────────────────────────────────────────

  const handleGenerate = async () => {
    if (!canSubmit) return;
    setIsSubmitting(true);
    warnedProviderRef.current = false;

    try {
      const payload = {
        deck_mode: "intense",
        template: selectedTemplate,
        business_type: form.business_type,
        investor_type: form.investor_type,
        funding_stage: form.funding_stage,
        one_liner: form.one_liner,
        geography: form.geography || "Sub-Saharan Africa",
        traction_reality: form.traction_reality || "None yet",
        biggest_risk: form.biggest_risk || "Execution risk",
        market_size: form.market_size || "",
        revenue_model: form.revenue_model || "",
        team_background: form.team_background || "",
        ask_amount: form.ask_amount || "",
        model: provider,
      };

      // /build/start now returns immediately with status="generating"
      // Store the session ID and start polling before switching screen
      const res = await apiClient.post<BuildSession>("/decks/build/start", payload);
      setPendingSessionId(res.id);
      setLiveBuildMeta({});
      setScreen("generating");
    } catch (e: any) {
      toast({
        title: "Could not start generation",
        description: e?.detail ?? e?.message ?? "Server error. Try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Slide actions ────────────────────────────────────────────────────────

  const handleSlideAction = async (
    slideNumber: number,
    action: "accept" | "reject" | "rewrite",
    instructions?: string
  ) => {
    if (!session) return;
    setActionLoading(slideNumber);
    try {
      const updated = await apiClient.post<SlideData>(
        `/decks/build/${session.id}/slides/${slideNumber}/action`,
        { action, instructions }
      );
      setSession((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          slides: prev.slides.map((s) =>
            s.slide_number === slideNumber ? { ...s, ...updated } : s
          ),
        };
      });
      if (action === "rewrite") {
        setRewriteSlide(null);
        setRewriteInstructions("");
      }
    } catch (e: any) {
      toast({ title: "Action failed", description: e?.detail ?? e?.message, variant: "destructive" });
    } finally {
      setActionLoading(null);
    }
  };

  // ── Export ───────────────────────────────────────────────────────────────

  const handleExport = async () => {
    if (!session) return;
    setExportLoading(true);
    try {
      await apiClient.post(
        `/decks/build/${session.id}/export?theme=${encodeURIComponent(exportTheme)}`
      );
      let attempts = 0;
      const poll = setInterval(async () => {
        attempts++;
        try {
          const status = await apiClient.get<{
            ready?: boolean;
            export_url?: string | null;
            presenton_export_error?: string | null;
          }>(`/decks/build/${session.id}/export-status`);
          if (status.presenton_export_error) {
            clearInterval(poll);
            setExportLoading(false);
            toast({
              title: "Presenton export failed",
              description: String(status.presenton_export_error).slice(0, 280),
              variant: "destructive",
            });
            return;
          }
          if (status.ready && status.export_url) {
            clearInterval(poll);
            setExportUrl(status.export_url);
            setExportLoading(false);
          }
        } catch {}
        if (attempts > 30) {
          clearInterval(poll);
          setExportLoading(false);
          toast({ title: "Export timed out", description: "Try again.", variant: "destructive" });
        }
      }, 2000);
    } catch (e: any) {
      toast({ title: "Export failed", description: e?.detail ?? e?.message, variant: "destructive" });
      setExportLoading(false);
    }
  };

  const currentSlide = session?.slides?.[currentSlideIdx];
  const completedCount = session?.slides?.filter((s) => s.status !== "draft").length ?? 0;
  const templateConfig = TEMPLATES.find((t) => t.id === selectedTemplate)!;

  // ────────────────────────────────────────────────────────────────────────────
  // SCREEN 1: TEMPLATE SELECTION
  // ────────────────────────────────────────────────────────────────────────────

  if (screen === "template") {
    return (
      <div className="max-w-5xl mx-auto py-8 px-4 animate-fade-in">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center">
              <Layers className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="font-sans text-2xl font-black">Deck Architect</h1>
              <p className="text-sm text-muted-foreground">AI builds your investor-grade pitch deck</p>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-4">
            <div className="h-1.5 w-8 rounded-full bg-primary" />
            <div className="h-1.5 w-8 rounded-full bg-muted" />
            <div className="h-1.5 w-8 rounded-full bg-muted" />
            <span className="text-xs text-muted-foreground ml-2">Step 1 of 3 — Choose your narrative style</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          {TEMPLATES.map((t) => {
            const Icon = t.icon;
            const active = selectedTemplate === t.id;
            return (
              <button aria-pressed={!!active}
                key={t.id}
                type="button"
                onClick={() => setSelectedTemplate(t.id)}
                className={`text-left rounded-[8px] border-2 p-5 transition-all duration-200 hover:shadow-none group relative ${
                  active
                    ? "border-primary shadow-none bg-primary/3"
                    : "border-border hover:border-primary/40"
                }`}
              >
                {t.badge && (
                  <span className="absolute top-3 right-3 text-xs font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                    {t.badge}
                  </span>
                )}

                {/* Icon */}
                <div className={`h-12 w-12 rounded-[8px] bg-gradient-to-br ${t.gradient} flex items-center justify-center mb-4 shadow-sm`}>
                  <Icon className="h-6 w-6 text-white" />
                </div>

                {/* Name + tagline */}
                <p className="font-bold text-base mb-0.5">{t.name}</p>
                <p className="text-xs text-primary font-medium mb-2">{t.tagline}</p>
                <p className="text-xs text-muted-foreground leading-relaxed mb-4">{t.description}</p>

                {/* Slide structure preview */}
                <div className="flex flex-wrap gap-1 mb-3">
                  {t.structure.slice(0, 5).map((s) => (
                    <span key={s} className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {s}
                    </span>
                  ))}
                  {t.structure.length > 5 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      +{t.structure.length - 5} more
                    </span>
                  )}
                </div>

                {/* Best for */}
                <div className="flex flex-wrap gap-1">
                  {t.bestFor.map((b) => (
                    <span key={b} className={`text-xs px-2 py-0.5 rounded-full border font-medium ${t.accent}`}>
                      {b}
                    </span>
                  ))}
                </div>

                {active && (
                  <div className="absolute top-3 left-3 h-5 w-5 rounded-full bg-primary flex items-center justify-center">
                    <Check className="h-3 w-3 text-white" />
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex justify-end">
          <Button size="lg" onClick={() => setScreen("form")} className="gap-2 px-8 rounded-[8px]">
            Continue with {TEMPLATES.find((t) => t.id === selectedTemplate)?.name}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  // ────────────────────────────────────────────────────────────────────────────
  // SCREEN 2: SMART FORM
  // ────────────────────────────────────────────────────────────────────────────

  if (screen === "form") {
    const TemplateIcon = templateConfig.icon;
    return (
      <div className="max-w-2xl mx-auto py-8 px-4 animate-fade-in">
        {/* Header */}
        <button
          type="button"
          onClick={() => setScreen("template")}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
          Back to templates
        </button>

        <div className="flex items-center gap-4 mb-6">
          <div className={`h-12 w-12 rounded-[8px] bg-gradient-to-br ${templateConfig.gradient} flex items-center justify-center shadow-sm`}>
            <TemplateIcon className="h-6 w-6 text-white" />
          </div>
          <div>
            <h2 className="font-sans text-xl font-black">{templateConfig.name} Deck</h2>
            <p className="text-sm text-muted-foreground">{templateConfig.tagline}</p>
          </div>
        </div>

        {/* ── Vault Context Alert ── */}
        <Card className="border-accent/20 bg-primary/5 dark:bg-accent/5 overflow-hidden mb-8 animate-slide-up">
          <div className="flex flex-col sm:flex-row items-center gap-4 p-4 text-center sm:text-left">
            <div className="h-10 w-10 rounded-[8px] bg-accent/20 flex items-center justify-center shrink-0">
              <Database className="h-5 w-5 text-accent" />
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-bold leading-tight">Extracting from Founder Vault</h3>
              <p className="text-xs text-muted-foreground mt-0.5">The Architect will automatically incorporate your latest metrics and Founder Persona from the Vault.</p>
            </div>
            <Button 
              variant="outline" 
              size="sm" 
              className="border-accent/30 text-accent hover:bg-accent hover:text-black h-8 text-xs font-semibold" 
              onClick={() => window.location.href='/project'}
            >
              Open Vault
            </Button>
          </div>
        </Card>

        <div className="flex items-center gap-2 mb-8">
          <div className="h-1.5 w-8 rounded-full bg-primary/40" />
          <div className="h-1.5 w-8 rounded-full bg-primary" />
          <div className="h-1.5 w-8 rounded-full bg-muted" />
          <span className="text-xs text-muted-foreground ml-2">Step 2 of 3 — Tell us about your startup</span>
        </div>

        <div className="space-y-8">
          {/* Sector */}
          <div role="group" aria-label="What sector are you in?">
            <p className="text-sm font-semibold mb-3 block">What sector are you in? *</p>
            <div className="flex flex-wrap gap-2">
              {BUSINESS_TYPES.map((b) => (
                <Pill key={b} label={b} selected={form.business_type === b} onClick={() => setField("business_type", b)} />
              ))}
            </div>
          </div>

          {/* Investor type */}
          <div role="group" aria-label="Who are you pitching to?">
            <p className="text-sm font-semibold mb-3 block">Who are you pitching to? *</p>
            <div className="flex flex-wrap gap-2">
              {INVESTOR_TYPES.map((t) => (
                <Pill key={t} label={t} selected={form.investor_type === t} onClick={() => setField("investor_type", t)} />
              ))}
            </div>
          </div>

          {/* Stage + Geography */}
          <div className="grid grid-cols-2 gap-4">
            <div role="group" aria-label="Funding stage">
              <p className="text-sm font-semibold mb-3 block">Funding stage *</p>
              <div className="flex flex-wrap gap-2">
                {FUNDING_STAGES.map((s) => (
                  <Pill key={s} label={s} selected={form.funding_stage === s} onClick={() => setField("funding_stage", s)} />
                ))}
              </div>
            </div>
            <div role="group" aria-label="Geography">
              <p className="text-sm font-semibold mb-3 block">Geography</p>
              <div className="flex flex-wrap gap-2">
                {GEOGRAPHIES.slice(0, 5).map((g) => (
                  <Pill key={g} label={g} selected={form.geography === g} onClick={() => setField("geography", g)} />
                ))}
              </div>
            </div>
          </div>

          {/* One-liner */}
          <div>
            <label htmlFor="deck-build-what-does-your-company-do" className="text-sm font-semibold mb-1.5 block">
              What does your company do? *
              <span className="text-muted-foreground font-normal ml-2">One honest sentence.</span>
            </label>
            <Textarea id="deck-build-what-does-your-company-do"
              value={form.one_liner}
              onChange={(e) => setField("one_liner", e.target.value)}
              placeholder={
                selectedTemplate === "story_first"
                  ? "e.g. We help smallholder farmers in Kenya access quality seeds at fair prices through mobile payments"
                  : "e.g. We build embedded insurance for African fintechs — their customers get covered in 2 taps"
              }
              className="min-h-[80px] resize-none text-sm"
            />
            <p className="text-xs text-muted-foreground mt-1">{form.one_liner.length} chars · aim for 60–120</p>
          </div>

          {/* Traction */}
          <div>
            <label htmlFor="deck-build-real-traction-numbers" className="text-sm font-semibold mb-1.5 block">
              Real traction numbers
              <span className="text-muted-foreground font-normal ml-2">Even small ones. Be honest.</span>
            </label>
            <Input id="deck-build-real-traction-numbers"
              value={form.traction_reality}
              onChange={(e) => setField("traction_reality", e.target.value)}
              placeholder="e.g. $12K MRR, 340 paying customers, 22% MoM growth — or 'none yet, 3 LOIs'"
              className="text-sm"
            />
          </div>

          {/* Biggest risk */}
          <div>
            <label htmlFor="deck-build-what-s-the-thing-a-smart-inv" className="text-sm font-semibold mb-1.5 block">
              What's the thing a smart investor will immediately question?
            </label>
            <Input id="deck-build-what-s-the-thing-a-smart-inv"
              value={form.biggest_risk}
              onChange={(e) => setField("biggest_risk", e.target.value)}
              placeholder="e.g. Regulation hasn't approved our model yet / CAC is high before partnerships scale"
              className="text-sm"
            />
          </div>

          {/* Optional extras */}
          <details className="group">
            <summary className="text-sm font-semibold cursor-pointer flex items-center gap-2 select-none hover:text-primary transition-colors">
              <PlusCircle className="h-4 w-4 text-brand-500" />
              Add more context (optional — improves output quality)
              <ChevronRight className="h-4 w-4 ml-auto group-open:rotate-90 transition-transform" />
            </summary>
            <div className="mt-4 space-y-4 pl-6 border-l-2 border-border">
              <div>
                <label htmlFor="deck-build-market-size" className="text-xs font-semibold mb-1 block text-muted-foreground uppercase tracking-wide">Market size</label>
                <Input id="deck-build-market-size" value={form.market_size} onChange={(e) => setField("market_size", e.target.value)}
                  placeholder="e.g. $2.4B SAM in East Africa — sourced from GSMA 2024" className="text-sm" />
              </div>
              <div>
                <label htmlFor="deck-build-revenue-model" className="text-xs font-semibold mb-1 block text-muted-foreground uppercase tracking-wide">Revenue model</label>
                <Input id="deck-build-revenue-model" value={form.revenue_model} onChange={(e) => setField("revenue_model", e.target.value)}
                  placeholder="e.g. 2% transaction fee + $8/month SaaS per enterprise client" className="text-sm" />
              </div>
              <div>
                <label htmlFor="deck-build-team-background" className="text-xs font-semibold mb-1 block text-muted-foreground uppercase tracking-wide">Team background</label>
                <Input id="deck-build-team-background" value={form.team_background} onChange={(e) => setField("team_background", e.target.value)}
                  placeholder="e.g. Ex-Safaricom CPO, 2× founder with exits, Stanford MBA" className="text-sm" />
              </div>
              <div>
                <label htmlFor="deck-build-funding-ask" className="text-xs font-semibold mb-1 block text-muted-foreground uppercase tracking-wide">Funding ask</label>
                <Input id="deck-build-funding-ask" value={form.ask_amount} onChange={(e) => setField("ask_amount", e.target.value)}
                  placeholder="e.g. $1.5M pre-seed" className="text-sm" />
              </div>
            </div>
          </details>
        </div>

        <CreditCostBadge feature="deck_architect" className="mt-6" />

        <div className="flex flex-col sm:flex-row justify-between items-center mt-4 gap-4">
          <Button variant="outline" onClick={() => setScreen("template")} className="gap-2 shrink-0">
            <ChevronLeft className="h-4 w-4" /> Back
          </Button>

          <div className="flex items-center gap-4 flex-wrap justify-end">
            <ProviderSelector 
              value={provider} 
              onChange={setProvider} 
              options={[
                { id: "claude", label: " Claude" },
                { id: "gemini", label: " Gemini" },
                { id: "deepseek", label: " DeepSeek" },
              ]} 
            />
            <Button
              size="lg"
              disabled={!canSubmit || isSubmitting}
              onClick={handleGenerate}
              className="gap-2 px-8 rounded-[8px] shrink-0"
            >
              {isSubmitting ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Building…</>
              ) : (
                <><Presentation className="h-4 w-4" /> Build My Deck</>
              )}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ────────────────────────────────────────────────────────────────────────────
  // SCREEN 3: GENERATING
  // ────────────────────────────────────────────────────────────────────────────

  if (screen === "generating") {
    const TemplateIcon = templateConfig.icon;
    const step = GENERATING_STEPS[generatingStep];
    const serverPct = liveBuildMeta?.build_progress;
    const barPct = typeof serverPct === "number" ? Math.min(100, Math.max(0, serverPct)) : step?.pct ?? 0;
    const phaseLabel =
      liveBuildMeta?.phase === "llm_call"
        ? "Calling AI model…"
        : liveBuildMeta?.phase === "parsed"
          ? "Saving slides…"
          : liveBuildMeta?.phase === "template_fallback"
            ? "Using structured template (AI output unavailable)…"
            : step?.label;
    return (
      <div className="max-w-sm mx-auto py-24 animate-fade-in flex flex-col items-center gap-8 text-center">
        <div className={`h-20 w-20 rounded-[8px] bg-gradient-to-br ${templateConfig.gradient} flex items-center justify-center shadow-none`}>
          <TemplateIcon className="h-10 w-10 text-white" />
        </div>
        <div>
          <h2 className="font-sans text-2xl font-black mb-1">Building your deck</h2>
          <p className="text-sm text-muted-foreground">{templateConfig.name} · {form.funding_stage}</p>
        </div>
        <div className="w-full space-y-3">
          <Progress value={barPct} className="h-2" />
          <p className="text-sm text-foreground font-medium">{phaseLabel}</p>
        </div>
        <div className="space-y-1.5 w-full text-left">
          {GENERATING_STEPS.map((s, i) => (
            <div key={i} className={`flex items-center gap-2 text-xs transition-opacity duration-300 ${i <= generatingStep ? "opacity-100" : "opacity-25"}`}>
              {i < generatingStep ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              ) : i === generatingStep ? (
                <Loader2 className="h-3.5 w-3.5 text-primary animate-spin shrink-0" />
              ) : (
                <Circle className="h-3.5 w-3.5 text-muted-foreground/30 shrink-0" />
              )}
              <span className={i === generatingStep ? "text-foreground font-medium" : "text-muted-foreground"}>
                {s.label}
              </span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Claude is crafting {templateConfig.structure.length} slides — usually takes 20–40 seconds</p>
      </div>
    );
  }

  // ────────────────────────────────────────────────────────────────────────────
  // SCREEN 4: SLIDE EDITOR
  // ────────────────────────────────────────────────────────────────────────────

  if (!session) return null;
  const slides = session.slides;
  const slide = currentSlide;
  const TemplateIconReview = templateConfig.icon;
  const isCreditsTemplate = slides.some((s) => s.ai_unavailable);
  const isFallbackTemplate =
    session?.meta?.generation_mode === "template_fallback" ||
    slides.some((s) => (s as SlideData & { generation_source?: string }).generation_source === "template_fallback");

  return (
    <div className="flex flex-col h-full animate-fade-in">
      {isCreditsTemplate && (
        <div className="bg-brand-500/10 border-b border-brand-500/30 px-6 py-2.5 flex items-center gap-3">
          <span className="text-brand-600 dark:text-brand-400 text-sm"><AlertTriangle className="h-4 w-4" /></span>
          <p className="text-sm text-brand-700 dark:text-brand-300 flex-1">
            <span className="font-semibold">API credits exhausted</span> — This deck was filled from your form as a starting point.
            {" "}<a href="https://console.anthropic.com" target="_blank" rel="noopener noreferrer" className="underline font-medium hover:text-brand-900 dark:hover:text-brand-100">Add Anthropic credits</a>{" "}
            then run Build again for a full AI draft.
          </p>
        </div>
      )}
      {isFallbackTemplate && !isCreditsTemplate && (
        <div className="bg-sky-500/10 border-b border-sky-500/30 px-6 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
          <span className="text-sky-600 dark:text-sky-400 text-sm font-semibold shrink-0">Template fallback mode</span>
          <p className="text-sm text-sky-900 dark:text-sky-100 flex-1">
            The model response could not be parsed as slide JSON, so we generated a structured outline from your inputs.
            Try <strong>Claude</strong> as the model, shorten your one-liner, or run Build again.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0 border-sky-500/40"
            onClick={() => {
              setSession(null);
              setScreen("form");
            }}
          >
            Adjust & rebuild
          </Button>
        </div>
      )}
      {/* Top bar */}
      <div className="flex items-center justify-between px-6 py-3 border-b bg-background/95 backdrop-blur sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setScreen("template")}
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> New deck
          </button>
          <div className="h-4 w-px bg-border" />
          <div className={`h-6 w-6 rounded-md bg-gradient-to-br ${templateConfig.gradient} flex items-center justify-center`}>
            <TemplateIconReview className="h-3.5 w-3.5 text-white" />
          </div>
          <span className="text-sm font-semibold">{templateConfig.name}</span>
          <Badge variant="outline" className="text-xs">{form.funding_stage}</Badge>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">{completedCount}/{slides.length} reviewed</span>
          <Progress value={(completedCount / slides.length) * 100} className="w-24 h-1.5" />
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <select
              className="text-xs border rounded-md px-2 py-1.5 bg-background max-w-[220px]"
              value={exportTheme}
              onChange={(e) => setExportTheme(e.target.value as ExportThemeId)}
              title="Export theme"
              aria-label="Export theme"
            >
              <optgroup label="Built-in (python-pptx)">
                <option value="ventureprep">VenturePrep</option>
                <option value="midnight">Midnight</option>
                <option value="minimal">Minimal</option>
              </optgroup>
              {presentonEnabled && presentonPacks.length > 0 && (
                <optgroup label="Presenton (designed layouts)">
                  {presentonPacks.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {presentonEnabled ? (
              <a
                href="https://github.com/presenton/presenton"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted-foreground hover:text-primary underline whitespace-nowrap"
              >
                Presenton docs
              </a>
            ) : (
              <span
                className="text-xs text-muted-foreground max-w-[140px] leading-tight"
                title="Set PRESENTON_BASE_URL in backend .env and run Presenton (Docker) to enable designed exports."
              >
                Presenton off
              </span>
            )}
            {exportUrl ? (
              <a href={exportUrl} download>
                <Button size="sm" className="gap-2">
                  <FileDown className="h-3.5 w-3.5" /> Download PPTX
                </Button>
              </a>
            ) : (
              <Button size="sm" variant="outline" onClick={handleExport} disabled={exportLoading} className="gap-2">
                {exportLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                Export PPTX
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Slide list sidebar */}
        <div className="w-52 border-r flex-shrink-0 overflow-y-auto py-3 space-y-0.5 px-2">
          {slides.map((s, i) => (
            <button aria-current={i === currentSlideIdx ? "true" : undefined}
              key={s.slide_number}
              type="button"
              onClick={() => setCurrentSlideIdx(i)}
              className={`w-full text-left px-3 py-2.5 rounded-lg transition-all flex items-center gap-2.5 group ${
                i === currentSlideIdx
                  ? "bg-primary/8 border border-primary/20"
                  : "hover:bg-muted/50"
              }`}
            >
              <StatusIcon status={s.status} />
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-medium truncate ${i === currentSlideIdx ? "text-foreground" : "text-muted-foreground"}`}>
                  {s.title || `Slide ${s.slide_number}`}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5 capitalize">{s.slide_type || ""}</p>
              </div>
              <span className="text-xs text-muted-foreground shrink-0">{s.slide_number}</span>
            </button>
          ))}
        </div>

        {/* Main content area */}
        {slide && (
          <div className="flex-1 overflow-y-auto p-6 lg:p-8">
            <div className="max-w-3xl mx-auto space-y-6">

              {/* Slide preview card */}
              <Card className="overflow-hidden">
                {/* Slide header strip */}
                <div className={`h-1.5 w-full bg-gradient-to-r ${templateConfig.gradient}`} />
                <div className="p-6 lg:p-8">
                  {/* Slide number + type */}
                  <div className="flex items-center justify-between mb-5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest">
                        Slide {slide.slide_number} / {slides.length}
                      </span>
                      {slide.slide_type && (
                        <Badge variant="secondary" className="text-xs capitalize">{slide.slide_type}</Badge>
                      )}
                    </div>
                    <StatusIcon status={slide.status} />
                  </div>

                  {/* Title */}
                  <h2 className="font-sans text-xl lg:text-2xl font-black leading-tight mb-3 text-foreground">
                    {slide.title}
                  </h2>

                  {/* Headline */}
                  {slide.headline && (
                    <p className="text-base font-semibold text-primary mb-5 leading-snug">
                      {slide.headline}
                    </p>
                  )}

                  {/* Bullets */}
                  {slide.bullets && slide.bullets.length > 0 && (
                    <ul className="space-y-2.5 mb-5">
                      {slide.bullets.map((b, i) => (
                        <li key={i} className="flex items-start gap-3 text-sm text-foreground/80 leading-relaxed">
                          <span className="h-1.5 w-1.5 rounded-full bg-primary mt-2 shrink-0" />
                          {b}
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Fallback to content_draft if no bullets */}
                  {(!slide.bullets || slide.bullets.length === 0) && slide.content_draft && (
                    <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-line mb-5">
                      {slide.content_draft}
                    </p>
                  )}

                  {/* Visual direction */}
                  {slide.visual_direction && (
                    <button
                      type="button"
                      onClick={() => setShowVisualDir((v) => !v)}
                      className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showVisualDir ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {showVisualDir ? "Hide" : "Show"} visual direction for designer
                    </button>
                  )}
                  {showVisualDir && slide.visual_direction && (
                    <div className="mt-3 p-3 rounded-lg bg-muted/50 border border-dashed border-border">
                      <p className="text-xs text-muted-foreground font-medium mb-1 uppercase tracking-wide">Visual direction</p>
                      <p className="text-xs text-foreground/70 leading-relaxed">{slide.visual_direction}</p>
                    </div>
                  )}

                  {/* Slide job */}
                  {slide.slide_job && (
                    <div className="mt-4 p-3 rounded-lg bg-brand-500/5 border border-brand-500/20">
                      <p className="text-xs text-brand-700 dark:text-brand-400 font-medium mb-0.5">Investor goal for this slide</p>
                      <p className="text-xs text-foreground/70">{slide.slide_job}</p>
                    </div>
                  )}
                </div>
              </Card>

              {/* Actions */}
              {rewriteSlide === slide.slide_number ? (
                <Card className="p-5">
                  <p className="text-sm font-semibold mb-3 flex items-center gap-2">
                    <PenTool className="h-4 w-4 text-primary" /> Rewrite instructions
                  </p>
                  <Textarea
                    value={rewriteInstructions}
                    onChange={(e) => setRewriteInstructions(e.target.value)}
                    placeholder="e.g. Make this more data-driven — add specific numbers and remove vague claims"
                    className="mb-3 min-h-[80px] text-sm resize-none"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={!rewriteInstructions.trim() || actionLoading === slide.slide_number}
                      onClick={() => handleSlideAction(slide.slide_number, "rewrite", rewriteInstructions)}
                      className="gap-2"
                    >
                      {actionLoading === slide.slide_number ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Rewrite slide
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setRewriteSlide(null); setRewriteInstructions(""); }}>
                      Cancel
                    </Button>
                  </div>
                </Card>
              ) : (
                <div className="flex items-center gap-3">
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/5"
                    disabled={actionLoading === slide.slide_number}
                    onClick={() => handleSlideAction(slide.slide_number, "accept")}
                  >
                    {actionLoading === slide.slide_number ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    {slide.status === "accepted" ? "Accepted" : "Accept slide"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2"
                    disabled={actionLoading === slide.slide_number}
                    onClick={() => { setRewriteSlide(slide.slide_number); setRewriteInstructions(""); }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Rewrite
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-2 text-muted-foreground hover:text-rose-500"
                    disabled={actionLoading === slide.slide_number}
                    onClick={() => handleSlideAction(slide.slide_number, "reject")}
                  >
                    <X className="h-3.5 w-3.5" />
                    Skip
                  </Button>

                  <div className="flex-1" />

                  <Button aria-label="Previous slide"
                    size="sm"
                    variant="ghost"
                    disabled={currentSlideIdx === 0}
                    onClick={() => setCurrentSlideIdx((i) => i - 1)}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="text-xs text-muted-foreground w-12 text-center">
                    {currentSlideIdx + 1} / {slides.length}
                  </span>
                  <Button aria-label="Next slide"
                    size="sm"
                    variant="ghost"
                    disabled={currentSlideIdx >= slides.length - 1}
                    onClick={() => setCurrentSlideIdx((i) => i + 1)}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {/* Quality check warning */}
              {slide.quality_check && (
                <div className="flex items-start gap-3 p-3 rounded-lg bg-rose-500/5 border border-rose-500/20">
                  <Star className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-semibold text-rose-700 dark:text-rose-400 mb-0.5">Watch out</p>
                    <p className="text-xs text-foreground/70">{slide.quality_check}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
