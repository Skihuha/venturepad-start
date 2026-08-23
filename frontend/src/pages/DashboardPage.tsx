import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Brain, Wand2, Target, AudioWaveform, Stethoscope,
  TrendingDown, TrendingUp, Users, BookOpen, Briefcase, Clock,
  Activity, PieChart, Shield, Zap, Crown, Trophy,
  Database, Newspaper, CheckCircle2,
  Coins, CreditCard, Loader2, Sparkles, ChevronDown, ChevronUp,
  FileText, Lock, Scale, ArrowRight, AlertTriangle, ListChecks
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { VeeGreeting } from "@/components/ui/VeeGreeting";
import { FeaturePicker } from "@/components/onboarding/FeaturePicker";
import { DEFAULT_ENABLED_KEYS } from "@/lib/feature-registry";

/* ─── helpers ──────────────────────────────────────────────────────────── */
function ScoreBar({ value, max = 100, color = "bg-primary" }: { value: number; max?: number; color?: string }) {
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div className="h-1.5 w-full rounded-full bg-border">
      <div className={cn("h-full rounded-full transition-all duration-700", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

function LiveDot({ active = true }: { active?: boolean }) {
  return (
    <span className={cn(
      "inline-flex h-2 w-2 rounded-full shrink-0",
      active ? "bg-green-500 animate-pulse" : "bg-muted-foreground/30"
    )} />
  );
}

function StatusChip({ status }: { status: string }) {
  if (status === "completed") return <Badge className="gap-1 bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20 text-[10px]"><CheckCircle2 className="h-2.5 w-2.5" />Done</Badge>;
  if (status === "accepted" || status === "in_progress") return <Badge className="gap-1 bg-primary/10 text-primary border-primary/20 text-[10px]"><Clock className="h-2.5 w-2.5" />Active</Badge>;
  return <Badge variant="outline" className="text-[10px] text-muted-foreground">Pending</Badge>;
}

/* ─── constants ─────────────────────────────────────────────────────────── */
const AGENTS = [
  { id: "a0",  label: "Founder DNA",   sub: "Readiness audit",    href: "/agent0",      icon: Brain,         col: "text-primary",    bg: "bg-primary/10" },
  { id: "a1b", label: "Deck Master",   sub: "Build pitch deck",   href: "/deck/build",  icon: Wand2,         col: "text-violet-500", bg: "bg-violet-500/10" },
  { id: "a1r", label: "Deck Doctor",   sub: "Slide critique",     href: "/deck/review", icon: Stethoscope,   col: "text-blue-500",   bg: "bg-blue-500/10" },
  { id: "a2",  label: "Investor Sim",  sub: "AI VC pressure test",href: "/simulation",  icon: Target,        col: "text-emerald-500",bg: "bg-emerald-500/10" },
  { id: "a3",  label: "Pitch Master",  sub: "Voice & video coach",href: "/pitch",       icon: AudioWaveform, col: "text-amber-500",  bg: "bg-amber-500/10" },
  { id: "a4",  label: "DIY King",      sub: "Self-guided modules",href: "/diy",         icon: Crown,         col: "text-orange-500", bg: "bg-orange-500/10" },
  { id: "a5",  label: "Deal Interrogator", sub: "Term sheet & dilution",href: "/term-sheet", icon: Scale,         col: "text-rose-500",   bg: "bg-rose-500/10" },
];

// Matches the exact dimension_scores keys Agent 0's report generates
// (backend/app/tasks/agent0_tasks.py) -- this used to be 8 invented labels
// with no real data behind any of them, silently filled with Math.random()
// on every render. These 4 are what the assessment actually measures.
const DIMENSIONS = [
  { label: "Vision",     key: "vision",     color: "bg-primary" },
  { label: "Execution",  key: "execution",  color: "bg-violet-500" },
  { label: "Traction",   key: "traction",   color: "bg-emerald-500" },
  { label: "Governance", key: "governance", color: "bg-amber-500" },
];

const QUICK_TOOLS = [
  { label: "Runway",      href: "/runway",    icon: TrendingDown, col: "text-red-500"    },
  { label: "Cap Table",   href: "/cap-table", icon: PieChart,     col: "text-blue-500"   },
  { label: "Vault",       href: "/project",   icon: Database,     col: "text-violet-500" },
  { label: "Investors",   href: "/investors", icon: Briefcase,    col: "text-sky-500"    },
  { label: "Advisors",    href: "/advisors",  icon: Trophy,       col: "text-yellow-500" },
  { label: "Insights",    href: "/insights",  icon: Newspaper,    col: "text-teal-500"   },
];

const FEATURE_COSTS = [
  { feature: "Agent 0 — Founder DNA", cost: 5,  icon: "🧠", note: "FREE for first run" },
  { feature: "Investor Simulation",   cost: 10, icon: "🎯" },
  { feature: "Deck Doctor",           cost: 8,  icon: "🔬" },
  { feature: "Deck Architect",        cost: 15, icon: "✨" },
  { feature: "Voice Analysis",        cost: 3,  icon: "🎙️" },
  { feature: "Video Analysis",        cost: 3,  icon: "🎬" },
  { feature: "Deal Interrogator",     cost: 8,  icon: "⚖️" },
];

/* ─── main ──────────────────────────────────────────────────────────────── */
export default function DashboardPage() {
  const navigate  = useNavigate();
  const { user }  = useAuthStore();
  const { toast } = useToast();
  const firstName = user?.full_name?.split(" ")[0] || "Founder";
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [purchasing, setPurchasing] = useState<string | null>(null);

  // Several dashboard queries below swallow fetch errors into empty defaults so the
  // page still renders instead of crashing — but that means a real backend outage
  // looks identical to "you just have no data yet." Track which ones actually failed
  // so we can say so, instead of silently pretending nothing's wrong.
  const [failedQueries, setFailedQueries] = useState<Set<string>>(new Set());
  const markFailed = (label: string) => setFailedQueries((prev) => new Set(prev).add(label));
  
  // Accelerator Portal Onboarding States
  const [tokenInput, setTokenInput] = useState("");
  const [redeeming, setRedeeming] = useState(false);

  // Accelerator Portal Dropdown states
  const [portalOpen, setPortalOpen] = useState(false);
  const portalRef = React.useRef<HTMLDivElement>(null);

  // Feature picker -- the "Build Your Dashboard" card (shown while
  // enabled_features is null) and the header's "Add Features" button both open
  // this same dialog. featuresCardDismissed is local-only UI state, never
  // persisted -- the card is driven purely by the real account state below, so
  // dismissing it here just hides it for this page view, not forever.
  const queryClient = useQueryClient();
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [featuresCardDismissed, setFeaturesCardDismissed] = useState(false);
  const [draftFeatures, setDraftFeatures] = useState<string[]>(DEFAULT_ENABLED_KEYS);
  const { data: accountSettings } = useQuery({
    queryKey: ["accountSettings"],
    queryFn: () => apiClient.get<{ enabled_features?: string[] | null }>("/account/settings"),
    staleTime: 60_000,
  });
  const openFeaturesPicker = () => {
    setDraftFeatures(accountSettings?.enabled_features ?? DEFAULT_ENABLED_KEYS);
    setFeaturesOpen(true);
  };
  const saveFeaturesMutation = useMutation({
    mutationFn: (features: string[]) => apiClient.put("/account/settings", { enabled_features: features }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accountSettings"] });
      toast({ title: "Features updated", description: "Your navigation has been updated." });
      setFeaturesOpen(false);
    },
    onError: (err: any) => {
      toast({ title: "Couldn't save", description: err?.detail || err?.message, variant: "destructive" });
    },
  });

  // Tour is managed by AppLayout — no duplicate trigger needed here.

  // Click outside to close portal dropdown
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (portalRef.current && !portalRef.current.contains(event.target as Node)) {
        setPortalOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const { data: readiness } = useQuery({ queryKey: ["readiness"],      queryFn: () => apiClient.get<any>("/dashboard/readiness"), staleTime: 60_000, refetchOnWindowFocus: true });
  const { data: progress }  = useQuery({ queryKey: ["progress"],        queryFn: () => apiClient.get<any[]>("/dashboard/progress").catch(() => { markFailed("progress"); return []; }) });
  const { data: vaultFiles = [] } = useQuery({ queryKey: ["vaultFiles"], queryFn: () => apiClient.get<any[]>("/vault/files").catch(() => { markFailed("vault files"); return []; }) });
  const { data: sessions }  = useQuery({ queryKey: ["sessions"],        queryFn: () => apiClient.get<any>("/agent0/my-reports").catch(() => { markFailed("Founder DNA reports"); return []; }), staleTime: 30_000, refetchOnWindowFocus: true });
  const { data: jobs }      = useQuery({ queryKey: ["adv-jobs"],        queryFn: () => apiClient.get<any[]>("/advisor/jobs").catch(() => { markFailed("advisor jobs"); return []; }) });
  const { data: articles }  = useQuery({ queryKey: ["articles"],        queryFn: () => apiClient.get<any>("/articles?limit=3").catch(() => { markFailed("insights"); return { items: [] }; }) });
  const { data: fundingArticles } = useQuery({ queryKey: ["ecosystem-feed"], queryFn: () => apiClient.get<any>("/articles?category=funding&limit=5").catch(() => { markFailed("ecosystem feed"); return { items: [] }; }) });
  const { data: balanceData, refetch: refetchCredits } = useQuery({ queryKey: ["creditsBalance"], queryFn: () => apiClient.get<any>("/credits/balance").catch(() => { markFailed("credits balance"); return { balance: 0, lifetime_spent: 0, transactions: [] }; }) });
  const { data: packsData }  = useQuery({ queryKey: ["creditPacks"],   queryFn: () => apiClient.get<any>("/credits/packs").catch(() => ({ packs: [] })), enabled: creditsOpen });
  
  // Accelerator Portal auto-discovery query
  const { data: cohortData, refetch: refetchCohort } = useQuery({
    queryKey: ["myCohort"],
    queryFn: () => apiClient.get<{ cohort_id: string; role: string; cohort_name: string; org_name: string }>("/accelerator/my-cohort").catch(() => null)
  });

  // Fetch my-cohort dashboard details (founder-safe matrix and directory)
  const { data: myCohortDashboard, refetch: refetchCohortDashboard } = useQuery({
    queryKey: ["myCohortDashboard"],
    queryFn: () => apiClient.get<any>("/accelerator/my-cohort/dashboard").catch(() => null),
    enabled: !!user
  });

  // Onboard / Link Accelerator Program
  const handleRedeemInvite = async () => {
    if (!tokenInput.trim()) return;
    setRedeeming(true);
    try {
      const cleanToken = tokenInput.trim();
      const token = cleanToken.includes("token=") ? cleanToken.split("token=")[1].split("&")[0] : cleanToken;
      
      const res = await apiClient.post<{ ok: boolean; cohort_id: string; role: string }>("/accelerator/invite/accept", {
        token
      });
      
      if (res.ok) {
        toast({
          title: "Welcome Aboard! 🎉",
          description: `Successfully linked your accelerator cohort as a ${res.role}.`,
        });
        setTokenInput("");
        await refetchCohort();
        await refetchCohortDashboard();
      }
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Linking Failed",
        description: err.detail || "Invite token has expired or is invalid.",
      });
    } finally {
      setRedeeming(false);
    }
  };

  const creditBalance   = balanceData?.balance ?? 0;
  const lifetimeSpent   = balanceData?.lifetime_spent ?? 0;
  const transactions: any[] = balanceData?.transactions ?? [];
  const packs: any[]        = packsData?.packs ?? [];

  const handlePurchase = async (packId: string) => {
    setPurchasing(packId);
    try {
      const res = await apiClient.post<any>("/credits/purchase", { pack_id: packId });
      if (res.checkout_url) window.location.href = res.checkout_url;
    } catch (e: any) {
      toast({ title: "Purchase failed", description: e.detail || e.message, variant: "destructive" });
    } finally {
      setPurchasing(null);
    }
  };

  const score      = readiness?.overall ?? 0;
  const dims       = readiness?.dimensions ?? {};
  const reports: any[]    = Array.isArray(sessions) ? sessions : [];
  const activeJobs: any[] = Array.isArray(jobs) ? jobs.filter((j: any) => ["accepted", "in_progress"].includes(j.status)) : [];
  const feedItems: any[]  = articles?.items ?? [];
  const ecosystemFeedItems: any[] = fundingArticles?.items ?? [];

  const scoreLabel = score >= 75 ? "Investor Ready" : score >= 50 ? "Developing" : score > 0 ? "Early Stage" : "Not Assessed";
  const scoreColor = score >= 75 ? "text-green-500" : score >= 50 ? "text-accent" : "text-muted-foreground";
  const scoreRing  = score >= 75 ? "border-green-500/40" : score >= 50 ? "border-accent/40" : "border-border";

  return (
    <div className="max-w-[1400px] mx-auto px-6 py-8 pb-24 space-y-6 animate-fade-in">

      {/* ── Fetch failure banner — distinguishes "backend is having trouble" from
          "you genuinely have no data yet" instead of silently looking the same ── */}
      {failedQueries.size > 0 && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-[8px] border border-amber-500/20 bg-amber-500/5 text-amber-700 dark:text-amber-400 text-sm">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Some data couldn't load right now ({Array.from(failedQueries).join(", ")}) — this section may look empty because of a connection issue, not because there's nothing there. Try refreshing in a moment.
          </span>
        </div>
      )}

      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/10 pb-4 shrink-0">
        <div>
          <Badge variant="outline" className="text-accent border-accent/30 bg-accent/5 px-3 py-1 text-[10px] font-bold tracking-widest uppercase mb-2">
            Founder Intelligence
          </Badge>
          <h1 className="font-sans text-2xl md:text-3xl lg:text-4xl font-black tracking-tight">
            Command Centre, <span className="text-accent">{firstName}.</span>
          </h1>
          <p className="text-muted-foreground text-sm mt-1 hidden sm:block">Your readiness diagnostics, agents, and advisor network — in one view.</p>
        </div>
        
        <div className="flex flex-col sm:items-end gap-2 shrink-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <LiveDot />
            <span>Live sync enabled</span>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="gap-2 h-9 text-xs font-bold"
            onClick={openFeaturesPicker}
          >
            <ListChecks className="h-3.5 w-3.5" /> Add Features
          </Button>

          {/* Accelerator Portal Dropdown Selector */}
          <div className="relative z-40" ref={portalRef}>
            <button
              onClick={() => setPortalOpen(!portalOpen)}
              className={cn(
                "flex items-center gap-2.5 px-4 py-2 rounded-[8px] border transition-all text-xs font-bold shadow-sm",
                portalOpen
                  ? "bg-secondary border-primary text-foreground"
                  : "bg-card hover:bg-secondary/40 border-border/60 text-muted-foreground hover:text-foreground"
              )}
            >
              <Shield className="h-4 w-4 text-primary shrink-0" />
              <span>{cohortData ? cohortData.cohort_name : "Accelerator Portal"}</span>
              <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform duration-200", portalOpen && "rotate-180")} />
            </button>

            {portalOpen && (
              <div className="absolute right-0 mt-2 w-72 p-4 rounded-[12px] bg-card border-2 border-border/70 shadow-2xl space-y-3.5 animate-in fade-in slide-in-from-top-2 duration-200">
                {cohortData ? (
                  <>
                    <div className="space-y-1">
                      <p className="text-[10px] font-black uppercase tracking-widest text-primary leading-none">
                        {cohortData.org_name}
                      </p>
                      <p className="text-sm font-black text-foreground leading-tight">
                        {cohortData.cohort_name}
                      </p>
                      <span className="inline-flex items-center text-[9px] font-bold tracking-wider uppercase text-muted-foreground bg-secondary px-2 py-0.5 rounded">
                        Role: {cohortData.role}
                      </span>
                    </div>

                    <hr className="border-border/30" />

                    <div className="space-y-2">
                      <button
                        onClick={() => { setPortalOpen(false); navigate("/portal"); }}
                        className="w-full flex items-center justify-between p-2.5 rounded-[8px] bg-secondary/80 hover:bg-primary/10 text-xs font-black text-foreground transition-all group"
                      >
                        <span className="group-hover:text-primary transition-colors">Open Cohort Dashboard</span>
                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-all group-hover:translate-x-0.5" />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <p className="text-xs font-black text-foreground">Accelerator Portal</p>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Redeem a cryptographic invite token from your incubator manager to link your cohort and share credits.
                      </p>
                    </div>

                    <hr className="border-border/30" />

                    <button
                      onClick={() => { setPortalOpen(false); navigate("/portal"); }}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[8px] bg-primary text-white hover:bg-primary/95 text-xs font-black transition-all shadow-md group"
                    >
                      <span>Join Portal Onboarding</span>
                      <ArrowRight className="h-4 w-4 text-white transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Top metric strip ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Readiness Index",  val: score > 0 ? Math.round(score) : "—", sub: scoreLabel,        col: scoreColor,        action: () => navigate("/agent0") },
          { label: "Reports Completed",val: reports.length,                        sub: "DNA assessments", col: "text-foreground",  action: () => navigate("/agent0") },
          { label: "Active Workspaces",val: activeJobs.length,                     sub: "Advisor sessions",col: "text-foreground",  action: () => navigate("/advisors") },
        ].map(card => (
          <Card
            key={card.label}
            onClick={card.action}
            className="p-5 cursor-pointer hover:border-accent/30 hover:shadow-none transition-all group"
          >
            <p className={cn("text-3xl font-black tracking-tight mb-1", card.col)}>{card.val}</p>
            <p className="text-xs font-bold text-foreground group-hover:text-accent transition-colors">{card.label}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{card.sub}</p>
          </Card>
        ))}

        {/* Platform Credits — click to expand Credits Centre */}
        <Card
          onClick={() => setCreditsOpen(o => !o)}
          className={cn(
            "p-5 cursor-pointer hover:shadow-none transition-all group border-2",
            creditsOpen ? "border-primary/50 bg-primary/5" : "border-border hover:border-primary/30"
          )}
        >
          <div className="flex items-start justify-between">
            <p className="text-3xl font-black tracking-tight mb-1 text-accent tabular-nums">
              {creditBalance.toLocaleString()}
            </p>
            <div className={cn(
              "h-5 w-5 rounded-full flex items-center justify-center transition-all mt-0.5",
              creditsOpen ? "bg-primary/20 rotate-180" : "bg-muted"
            )}>
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </div>
          </div>
          <div className="flex items-center justify-between mt-1">
            <div className="min-w-0">
              <p className="text-xs font-bold text-foreground group-hover:text-accent transition-colors">VPCredits</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {creditsOpen ? "Click to collapse" : "Click to manage"}
              </p>
            </div>
            {myCohortDashboard && (
              <Badge variant="outline" className="text-[9px] font-bold text-primary border-primary/20 bg-primary/5 flex items-center gap-1 shrink-0">
                <Shield className="h-2.5 w-2.5" />
                <span>Pool: {myCohortDashboard.credit_pool - myCohortDashboard.my_credits_consumed}</span>
              </Badge>
            )}
          </div>
        </Card>
      </div>

      {/* ── Credits Centre (inline, below metric strip) ───────────────────── */}
      {creditsOpen && (
        <div className="rounded-[8px] border border-primary/20 bg-gradient-to-br from-primary/[0.03] to-transparent p-6 space-y-6 animate-fade-in">

          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-[8px] bg-primary/10 flex items-center justify-center">
                <Coins className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="font-bold text-sm">VPCredits Centre</p>
                <p className="text-[11px] text-muted-foreground">One unified currency · Claude, Gemini & GPT</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-2xl font-black text-primary tabular-nums">{creditBalance.toLocaleString()}</p>
                <p className="text-[10px] text-muted-foreground">credits remaining · {lifetimeSpent} used lifetime</p>
              </div>
              <button onClick={() => navigate("/credits")} className="text-[11px] text-accent hover:underline underline-offset-2 shrink-0">
                Full page →
              </button>
            </div>
          </div>

          {/* How it works + AI providers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-4 bg-gradient-to-br from-amber-500/5 to-transparent border-amber-500/20">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">How VPCredits Work</p>
              </div>
              <ul className="space-y-1.5 text-xs text-muted-foreground">
                {[
                  "One credit price — same cost across Claude, Gemini, and GPT",
                  "Credits deduct when AI starts processing, not on upload",
                  "No subscription — buy a pack, use at your own pace, never expire",
                  "Prompts library is free — credits only for live AI sessions",
                ].map(line => (
                  <li key={line} className="flex gap-2 items-start">
                    <span className="text-amber-500 font-bold shrink-0">→</span>{line}
                  </li>
                ))}
              </ul>
            </Card>

            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">AI Providers</p>
              {[
                { name: "Claude",  company: "Anthropic", emoji: "⚡", note: "Structured analysis & pitch coaching" },
                { name: "Gemini",  company: "Google",    emoji: "♊", note: "Video presence & multimodal feedback" },
                { name: "GPT-4o", company: "OpenAI",    emoji: "🤖", note: "Voice & text analysis" },
              ].map(p => (
                <div key={p.name} className="flex items-center gap-3 p-3 rounded-[8px] border bg-card">
                  <span className="text-lg">{p.emoji}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold">{p.name} <span className="text-[10px] text-muted-foreground font-normal">· {p.company}</span></p>
                    <p className="text-[10px] text-muted-foreground truncate">{p.note}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Feature pricing */}
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Feature Pricing</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {FEATURE_COSTS.map(item => (
                <div key={item.feature} className="flex items-center justify-between p-3 rounded-[8px] border bg-card hover:bg-muted/30 transition-colors gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{item.feature}</p>
                      {item.note && <p className="text-[10px] text-green-600 dark:text-green-400 font-medium">{item.note}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-primary/10 px-2 py-0.5 rounded-full shrink-0">
                    <Zap className="h-2.5 w-2.5 text-primary" />
                    <span className="text-xs font-bold text-primary tabular-nums">{item.cost}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Credit packs */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Buy Credits</p>
              <p className="text-[10px] text-muted-foreground">Secure checkout via Paystack · No recurring charges</p>
            </div>
            {packs.length === 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[1,2,3,4].map(i => <Card key={i} className="p-5 animate-pulse h-36" />)}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {packs.map((pack: any) => (
                  <Card
                    key={pack.id}
                    className={cn(
                      "p-4 relative flex flex-col gap-2 border-2 transition-all hover:shadow-none",
                      pack.popular ? "border-primary bg-primary/5" : "hover:border-primary/40"
                    )}
                  >
                    {pack.popular && (
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                        <Badge className="bg-primary text-primary-foreground text-[10px] px-2.5 py-0.5">Popular</Badge>
                      </div>
                    )}
                    <div>
                      <p className="text-[10px] font-bold text-muted-foreground">{pack.name}</p>
                      <p className="text-2xl font-black text-primary tabular-nums">
                        {pack.credits >= 1000 ? `${pack.credits / 1000}k` : pack.credits}
                      </p>
                      <p className="text-[10px] text-muted-foreground">VPCredits</p>
                    </div>
                    <div className="mt-auto">
                      <p className="text-base font-bold">${pack.price_usd.toFixed(2)}</p>
                      <p className="text-[10px] text-muted-foreground mb-2">${(pack.price_usd / pack.credits * 100).toFixed(1)}¢/credit</p>
                      <Button
                        size="sm"
                        className="w-full gap-1.5"
                        variant={pack.popular ? "default" : "outline"}
                        onClick={() => handlePurchase(pack.id)}
                        disabled={!!purchasing}
                      >
                        {purchasing === pack.id
                          ? <Loader2 className="h-3 w-3 animate-spin" />
                          : <CreditCard className="h-3 w-3" />
                        }
                        {purchasing === pack.id ? "Opening..." : "Buy"}
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Transaction history */}
          {transactions.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-2">
                <Clock className="h-3.5 w-3.5" /> Recent Transactions
              </p>
              <div className="space-y-1.5">
                {transactions.slice(0, 6).map((tx: any) => (
                  <div key={tx.id} className="flex items-center justify-between p-3 rounded-[8px] border bg-card">
                    <div className="flex items-center gap-3">
                      {tx.amount > 0
                        ? <TrendingUp className="h-3.5 w-3.5 text-green-500 shrink-0" />
                        : <TrendingDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      }
                      <div>
                        <p className="text-xs font-medium">{tx.description}</p>
                        {tx.created_at && (
                          <p className="text-[10px] text-muted-foreground">
                            {new Date(tx.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className={cn("text-xs font-bold tabular-nums", tx.amount > 0 ? "text-green-600 dark:text-green-400" : "text-muted-foreground")}>
                      {tx.amount > 0 ? "+" : ""}{tx.amount}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Choose Your Features (first sign-in) ────────────────────────────
          Shown whenever the account has never chosen its feature set --
          driven entirely by real backend state (enabled_features === null),
          not a fragile chain of localStorage timing flags. This is what a
          brand-new founder sees the very first time they land here; it stays
          up on every visit until they act, since dismissing it here is only
          ever local UI state, never persisted. */}
      {accountSettings !== undefined && accountSettings?.enabled_features == null && !featuresCardDismissed && (
        <Card className="p-5 border-2 border-accent/30 bg-gradient-to-br from-accent/10 to-transparent relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-accent/10 rounded-full blur-xl -mr-6 -mt-6" />
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="h-10 w-10 rounded-[8px] bg-accent/15 flex items-center justify-center shrink-0">
              <ListChecks className="h-5 w-5 text-accent" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold">Build Your Dashboard</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Choose which tools show up in your navigation — start with what you need now, add the rest anytime.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button size="sm" className="gap-1.5 text-xs font-bold" onClick={openFeaturesPicker}>
                <ListChecks className="h-3.5 w-3.5" /> Choose Features
              </Button>
              <Button size="sm" variant="ghost" className="text-xs text-muted-foreground" onClick={() => setFeaturesCardDismissed(true)}>
                Maybe later
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* ── Main 3-column grid ───────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

        {/* LEFT — Agent suite + Signal Radar */}
        <div className="col-span-12 lg:col-span-5 space-y-5">

          {/* Accelerator Portal Onboarding or Benefits */}
          {!myCohortDashboard ? (
            <Card className="p-5 border-2 border-primary/20 bg-gradient-to-br from-primary/5 to-transparent relative overflow-hidden">
              <div className="absolute top-0 right-0 w-20 h-20 bg-primary/5 rounded-full blur-xl -mr-5 -mt-5" />
              <div className="flex items-center gap-3 mb-4">
                <div className="h-9 w-9 rounded-[8px] bg-primary/10 flex items-center justify-center">
                  <Shield className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-bold">Link Accelerator Program</p>
                  <p className="text-[11px] text-muted-foreground">Unlock credits, directories, and classes</p>
                </div>
              </div>
              
              <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
                If your startup is part of a partner incubator, VC, or accelerator, paste your cryptographic invite token below to link your account.
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Enter invite token..."
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  className="flex-1 bg-secondary/80 border border-border/80 rounded-[8px] px-3 py-1.5 text-xs focus:outline-none focus:border-primary placeholder:text-muted-foreground/50 text-foreground"
                  disabled={redeeming}
                />
                <Button
                  size="sm"
                  className="bg-primary hover:bg-primary/90 text-white shrink-0 text-xs font-bold"
                  onClick={handleRedeemInvite}
                  disabled={redeeming}
                >
                  {redeeming ? <Loader2 className="h-3 w-3 animate-spin" /> : "Link"}
                </Button>
              </div>
            </Card>
          ) : (
            <Card className="p-5 border-2 border-primary/20 bg-gradient-to-br from-primary/[0.02] to-transparent space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-[8px] bg-primary/10 flex items-center justify-center">
                    <Shield className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">{myCohortDashboard.cohort_name}</p>
                    <p className="text-[11px] text-muted-foreground">{myCohortDashboard.org_name} · Founder Tier</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-[9px] font-bold text-primary border-primary/20 bg-primary/5 capitalize">
                  {myCohortDashboard.role}
                </Badge>
              </div>

              {/* Credits Allocation Bar */}
              <div className="bg-muted/30 rounded-lg p-3.5 border space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-medium">Cohort Credit Allocation</span>
                  <span className="font-bold tabular-nums">
                    {myCohortDashboard.my_credits_consumed} / {myCohortDashboard.credit_limit_per_founder} consumed
                  </span>
                </div>
                <ScoreBar value={myCohortDashboard.my_credits_consumed} max={myCohortDashboard.credit_limit_per_founder} color="bg-primary" />
                
                <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-1">
                  <span>Batch central pool: <strong className="text-foreground font-bold tabular-nums">{myCohortDashboard.credit_pool}</strong> credits</span>
                  <button 
                    onClick={() => navigate("/credits")}
                    className="text-accent font-bold hover:underline"
                  >
                    View Usage →
                  </button>
                </div>
              </div>

              {/* Upcoming Cohort Sessions */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Upcoming Cohort Sessions</p>
                  <span className="text-[10px] text-muted-foreground">
                    {myCohortDashboard.sessions?.length || 0} scheduled
                  </span>
                </div>

                {(!myCohortDashboard.sessions || myCohortDashboard.sessions.length === 0) ? (
                  <div className="text-center py-6 border border-dashed rounded-lg bg-card">
                    <Clock className="h-6 w-6 text-muted-foreground/40 mx-auto mb-1.5" />
                    <p className="text-xs text-muted-foreground">No sessions scheduled at the moment.</p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                    {myCohortDashboard.sessions.map((s: any) => {
                      const dateObj = s.scheduled_at ? new Date(s.scheduled_at) : null;
                      const formattedDate = dateObj 
                        ? dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + " at " + dateObj.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
                        : "TBD";
                        
                      return (
                        <div key={s.id} className="p-3 rounded-lg border bg-card flex flex-col gap-2 hover:border-border transition-all">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate text-foreground leading-tight">{s.title}</p>
                              <p className="text-[10px] text-muted-foreground mt-0.5">{formattedDate}</p>
                            </div>
                            {s.session_type && (
                              <Badge variant="outline" className="text-[9px] font-semibold text-muted-foreground uppercase border-border/80 shrink-0 px-1.5 py-0.5 leading-none">
                                {s.session_type}
                              </Badge>
                            )}
                          </div>
                          
                          {s.description && (
                            <p className="text-[10px] text-muted-foreground line-clamp-2 leading-relaxed">{s.description}</p>
                          )}

                          {s.meeting_link && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full mt-1 h-7 text-[10px] font-bold border-primary/20 text-primary hover:bg-primary/5 hover:text-primary gap-1"
                              onClick={() => window.open(s.meeting_link, "_blank")}
                            >
                              <Users className="h-3 w-3 shrink-0" />
                              Join Live Session
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* Agent cards (like bureau cards in reference) */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm font-bold">Agent Suite</p>
                <p className="text-[11px] text-muted-foreground">Tap any agent to launch</p>
              </div>
              <Badge variant="outline" className="text-[10px]">6 Agents</Badge>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {AGENTS.map(a => (
                <button
                  key={a.id}
                  onClick={() => navigate(a.href)}
                  className="flex items-start gap-3 p-3 rounded-[8px] bg-secondary/50 hover:bg-secondary border border-transparent hover:border-border transition-all group text-left"
                >
                  <div className={cn("h-8 w-8 rounded-lg flex items-center justify-center shrink-0", a.bg)}>
                    <a.icon className={cn("h-4 w-4", a.col)} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-tight group-hover:text-accent transition-colors truncate">{a.label}</p>
                    <p className="text-[10px] text-muted-foreground leading-tight mt-0.5 truncate">{a.sub}</p>
                  </div>
                </button>
              ))}
            </div>
          </Card>

          {/* Founder Signal Radar */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm font-bold">Founder Signal Radar</p>
                <p className="text-[11px] text-muted-foreground">4-dimension readiness breakdown</p>
              </div>
              <button onClick={() => navigate("/agent0")} className="text-[11px] text-accent hover:underline underline-offset-2">
                {Object.keys(dims).length === 0 ? "Run Assessment →" : "Full Report →"}
              </button>
            </div>

            {Object.keys(dims).length === 0 ? (
              <div className="flex flex-col items-center py-8 text-center gap-3">
                <div className="h-12 w-12 rounded-[8px] bg-primary/10 flex items-center justify-center">
                  <Brain className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-bold">No assessment yet</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-xs">Complete Founder DNA to unlock your 4-dimension readiness breakdown</p>
                </div>
                <Button size="sm" className="bg-accent text-black hover:bg-accent/90 mt-1" onClick={() => navigate("/agent0")}>
                  Start Assessment
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {DIMENSIONS.map(d => {
                  const raw = dims[d.key];
                  const val = typeof raw === "number" ? Math.round(raw) : null;
                  return (
                    <div key={d.key} className="flex items-center gap-3">
                      <span className="text-[11px] text-muted-foreground w-36 shrink-0">{d.label}</span>
                      <div className="flex-1"><ScoreBar value={val ?? 0} color={d.color} /></div>
                      <span className={cn("text-[11px] font-bold w-7 text-right shrink-0",
                        val === null ? "text-muted-foreground" : val >= 70 ? "text-green-500" : val >= 50 ? "text-accent" : "text-red-500")}>
                        {val ?? "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* CENTRE — Platform Score + Signal Monitor */}
        <div className="col-span-12 lg:col-span-4 space-y-5">

          {/* Platform Score — hero card */}
          <Card className={cn("p-6 border-2 transition-all", scoreRing)}>
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">Platform Score</p>
                <p className="text-[10px] text-muted-foreground">Calculated from all agent outputs</p>
              </div>
              <div className="h-8 w-8 rounded-[8px] bg-primary/10 flex items-center justify-center">
                <Brain className="h-4 w-4 text-primary" />
              </div>
            </div>

            <div className="my-4">
              <p className={cn("text-6xl font-black tracking-tight font-sans", scoreColor)}>
                {score > 0 ? Math.round(score) : "—"}
              </p>
              <p className={cn("text-sm font-bold mt-1", scoreColor)}>{scoreLabel}</p>
            </div>

            <div className="bg-muted/30 rounded-lg p-3 mb-4 border">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
                <Target className="h-3 w-3" /> Global Benchmark Comparison
              </p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-medium">Top 5% Funded (Seed)</span>
                  <span className="font-bold">88+</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-medium">Average Term Sheet</span>
                  <span className="font-bold">75</span>
                </div>
                <div className="flex items-center justify-between text-xs border-t border-border/50 pt-1.5 mt-1.5">
                  <span className="font-bold">Your Readiness</span>
                  <span className={cn("font-black", scoreColor)}>{score > 0 ? Math.round(score) : "—"}</span>
                </div>
              </div>
            </div>

            {readiness?.breakdown && readiness.breakdown.length > 0 && (
              <div className="bg-secondary/15 rounded-lg p-3.5 mb-4 border border-border/40 space-y-2.5 animate-fade-in">
                <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-accent" /> Score Breakdown & Actions
                </p>
                <div className="space-y-1.5">
                  {readiness.breakdown.map((item: string, i: number) => {
                    const isCompleted = item.includes("Completed") || item.includes("practiced") || item.includes("completed");
                    const hasPoints = item.includes("(");
                    return (
                      <div key={i} className="flex items-start justify-between gap-3 text-[10px] leading-normal">
                        <span className={cn("flex-1", isCompleted ? "text-foreground/90 font-medium" : "text-muted-foreground")}>
                          {isCompleted ? "✓ " : "○ "}
                          {hasPoints ? item.substring(0, item.indexOf("(")).trim() : item}
                        </span>
                        {hasPoints && (
                          <span className="font-black text-accent shrink-0 tabular-nums">
                            {item.substring(item.indexOf("(") + 1, item.indexOf(")"))}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2.5 pt-4 border-t border-border">
              {[
                { label: "Assessments",      val: reports.length,    icon: Brain },
                { label: "Active Workspaces",val: activeJobs.length, icon: Users },
                { label: "Credits Remaining",val: creditBalance,     icon: Zap   },
              ].map(row => (
                <div key={row.label} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <row.icon className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">{row.label}</span>
                  </div>
                  <span className="text-xs font-bold">{row.val}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* VenturePrep Startup Dossier Checklist (Choice 4) */}
          <Card className="p-5 border bg-gradient-to-br from-background via-background to-primary/[0.02] shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 w-20 h-20 bg-primary/5 rounded-full blur-xl -mr-5 -mt-5" />
            
            <div className="flex items-center justify-between mb-4 relative">
              <div>
                <p className="text-sm font-bold text-foreground">Verified Startup Dossier</p>
                <p className="text-[10px] text-muted-foreground">Core milestones to attract premium investors</p>
              </div>
              <Badge variant="outline" className="text-[10px] font-bold px-2 py-0.5 border-primary/20 bg-primary/5 text-primary">
                {Math.round((( (score > 0 ? 1 : 0) + (vaultFiles.length > 0 ? 1 : 0) + (progress?.some?.((m: any) => m.status === "completed") || vaultFiles.some?.((f: any) => f.filename.toLowerCase().includes("model") || f.filename.toLowerCase().includes("financial") || f.filename.toLowerCase().includes("cap")) ? 1 : 0) + (score >= 80 ? 1 : 0) ) / 4) * 100)}% Done
              </Badge>
            </div>

            <div className="space-y-2.5 relative">
              {[
                {
                  id: "dna",
                  label: "Founder DNA Diagnostic",
                  desc: "Complete the initial readiness audit to map your team & business archetype.",
                  done: score > 0,
                  href: "/agent0",
                  cta: score > 0 ? "Retake DNA" : "Run Diagnostic",
                  icon: Brain,
                  col: "text-primary bg-primary/10",
                },
                {
                  id: "deck",
                  label: "Core Pitch Deck Uploaded",
                  desc: "Add your slide deck to the secure Vault for AI and Advisor verification.",
                  done: vaultFiles.length > 0,
                  href: "/deck/review",
                  cta: vaultFiles.length > 0 ? "Review Deck" : "Upload Slides",
                  icon: FileText,
                  col: "text-violet-500 bg-violet-500/10",
                },
                {
                  id: "finance",
                  label: "Financial Projection Model",
                  desc: "Build verified models (Runway, Cap Table, or SAFE) in the Toolbox.",
                  done: progress?.some?.((m: any) => m.status === "completed") || vaultFiles.some?.((f: any) => f.filename.toLowerCase().includes("model") || f.filename.toLowerCase().includes("financial") || f.filename.toLowerCase().includes("cap")),
                  href: "/runway",
                  cta: "Open Toolbox",
                  icon: PieChart,
                  col: "text-amber-500 bg-amber-500/10",
                },
                {
                  id: "sim",
                  label: "Simulator Passed (80+ Score)",
                  desc: "Survive a grueling, skeptical AI VC simulator grilling.",
                  done: score >= 80,
                  href: "/simulation",
                  cta: score >= 80 ? "Re-enter Sim" : "Pass Challenge",
                  icon: Target,
                  col: "text-emerald-500 bg-emerald-500/10",
                },
              ].map((item, idx) => {
                const Icon = item.icon;
                return (
                  <div 
                    key={item.id} 
                    className={cn(
                      "p-3 rounded-xl border flex gap-3 transition-all",
                      item.done 
                        ? "bg-emerald-500/[0.02] border-emerald-500/25 dark:border-emerald-500/15" 
                        : "bg-card border-border hover:border-primary/20"
                    )}
                  >
                    <div className="flex flex-col items-center pt-0.5">
                      {item.done ? (
                        <div className="h-5 w-5 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3 fill-emerald-500/10" />
                        </div>
                      ) : (
                        <div className="h-5 w-5 rounded-full bg-muted border border-border flex items-center justify-center text-[10px] font-bold text-muted-foreground">
                          {idx + 1}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 space-y-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn("text-xs font-bold truncate leading-none", item.done ? "text-emerald-600 dark:text-emerald-400" : "text-foreground")}>
                          {item.label}
                        </p>
                        <button 
                          onClick={() => navigate(item.href)}
                          className={cn(
                            "text-[10px] font-black uppercase tracking-wider underline underline-offset-2 hover:text-accent transition-colors shrink-0",
                            item.done ? "text-emerald-600 dark:text-emerald-400" : "text-primary"
                          )}
                        >
                          {item.cta}
                        </button>
                      </div>
                      <p className="text-[10px] text-muted-foreground leading-normal">{item.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 pt-3.5 border-t flex items-center justify-between text-xs">
              <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                {score >= 80 && vaultFiles.length > 0 ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-emerald-500 animate-pulse" />
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">Dossier Verified 💎</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>Dossier Gated</span>
                  </>
                )}
              </span>
              <span className="text-[10px] text-muted-foreground">Complete all for elite advisor unlocks</span>
            </div>
          </Card>

          {/* Active Advisor Jobs */}
          {activeJobs.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-bold">Active Workspaces</p>
                <button onClick={() => navigate("/advisors")} className="text-[11px] text-accent hover:underline">View all →</button>
              </div>
              <div className="space-y-2">
                {activeJobs.slice(0, 3).map((j: any) => (
                  <button
                    key={j.id}
                    onClick={() => navigate("/advisors")}
                    className="w-full flex items-center justify-between p-3 rounded-[8px] bg-secondary/50 hover:bg-secondary border border-transparent hover:border-border transition-all"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="h-7 w-7 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0">
                        <Users className="h-3.5 w-3.5 text-emerald-500" />
                      </div>
                      <div className="text-left">
                        <p className="text-xs font-bold">{j.service_type || "Advisory Session"}</p>
                      </div>
                    </div>
                    <StatusChip status={j.status} />
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* RIGHT — Signal Monitor + Tools + DNA History */}
        <div className="col-span-12 lg:col-span-3 space-y-5">

          {/* Cohort Directory Widget */}
          {myCohortDashboard && myCohortDashboard.startups && (
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold">Cohort Startups</p>
                  <p className="text-[11px] text-muted-foreground">{myCohortDashboard.startups.length} founders in batch</p>
                </div>
                <Badge variant="outline" className="text-[9px] font-bold text-accent border-accent/20 bg-accent/5">
                  Batch Directory
                </Badge>
              </div>

              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {myCohortDashboard.startups.map((s: any) => {
                  const hasScore = s.readiness_score > 0;
                  
                  return (
                    <div key={s.user_id} className="p-3 rounded-lg border bg-card flex items-start justify-between gap-3 hover:border-border transition-all">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-xs font-bold truncate text-foreground leading-tight">{s.startup_name}</p>
                          {s.user_id === user?.id && (
                            <span className="text-[8px] font-black uppercase text-accent bg-accent/10 px-1 rounded">You</span>
                          )}
                        </div>
                        
                        <div className="flex flex-col text-[10px] text-muted-foreground leading-snug">
                          <span>Founder: <strong className="text-foreground font-normal">{s.founder_name}</strong></span>
                          <span className="truncate">{s.sector} · {s.stage}</span>
                          {s.dna_archetype && s.dna_archetype !== "Gated" && s.dna_archetype !== "Not Assessed" && (
                            <span className="text-[9px] text-primary/80 font-semibold mt-0.5">{s.dna_archetype}</span>
                          )}
                        </div>
                      </div>

                      {hasScore ? (
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="text-xs font-black text-green-500 bg-green-500/10 px-2 py-0.5 rounded-lg leading-none">
                            {Math.round(s.readiness_score)}
                          </span>
                          <span className="text-[8px] text-muted-foreground">Ready</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="text-[9px] font-semibold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-lg leading-none">
                            {s.dna_archetype === "Gated" ? "Private" : "—"}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Signal Monitor (Thread Radar equivalent) */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm font-bold">Signal Monitor</p>
              <div className="flex items-center gap-1.5">
                <LiveDot />
                <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">Live</span>
              </div>
            </div>
            <div className="space-y-2">
              {[
                { label: "Founder DNA",   active: score > 0,           note: score > 0 ? (reports[0]?.archetype || `Score: ${Math.round(score)}`) : "Not started" },
                { label: "Deck Analysis", active: false,                note: "Awaiting upload" },
                { label: "Pitch Coach",   active: false,                note: "No sessions yet" },
                { label: "Investor Sim",  active: false,                note: "Ready to launch" },
                { label: "Advisor Match", active: activeJobs.length > 0,note: activeJobs.length > 0 ? `${activeJobs.length} active` : "Browse advisors" },
              ].map(s => (
                <div key={s.label} className="flex items-center justify-between p-2.5 rounded-lg bg-secondary/50">
                  <div className="flex items-center gap-2">
                    <Shield className={cn("h-3.5 w-3.5 shrink-0", s.active ? "text-green-500" : "text-muted-foreground/40")} />
                    <span className="text-xs">{s.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-muted-foreground">{s.note}</span>
                    <LiveDot active={s.active} />
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-muted-foreground mt-3 text-center">Monitoring 5 signal sources</p>
          </Card>

          {/* Quick Tools */}
          <Card className="p-5">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Quick Access</p>
            <div className="grid grid-cols-3 gap-2">
              {QUICK_TOOLS.map(t => (
                <button
                  key={t.label}
                  onClick={() => navigate(t.href)}
                  className="flex flex-col items-center gap-1.5 p-2.5 rounded-[8px] bg-secondary/50 hover:bg-secondary hover:border-border border border-transparent transition-all"
                >
                  <t.icon className={cn("h-4 w-4", t.col)} />
                  <span className="text-[9px] text-muted-foreground text-center leading-tight">{t.label}</span>
                </button>
              ))}
            </div>
          </Card>

          {/* DNA Report — latest archetype hero card */}
          {reports.length > 0 && reports[0]?.archetype && (
            <Card className="p-5 border-2 border-primary/20 bg-gradient-to-br from-primary/[0.04] to-transparent">
              <div className="flex items-center justify-between mb-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-primary/70">Founder DNA</p>
                <button onClick={() => navigate("/agent0")} className="text-[11px] text-accent hover:underline">Retake →</button>
              </div>
              <button
                onClick={() => navigate(`/agent0?report=${reports[0].session_id}`)}
                className="w-full text-left group"
              >
                <p className="text-xl font-black text-foreground group-hover:text-primary transition-colors leading-tight">
                  {reports[0].archetype}
                </p>
                {reports[0].archetype_tag && (
                  <p className="text-xs text-muted-foreground italic mt-1 line-clamp-2">{reports[0].archetype_tag}</p>
                )}
                <div className="flex items-center justify-between mt-3">
                  {reports[0].readiness_score != null && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Readiness</span>
                      <span className="text-sm font-black text-accent">{Math.round(reports[0].readiness_score)}</span>
                    </div>
                  )}
                  <span className="text-[11px] text-primary font-bold group-hover:underline">View full report →</span>
                </div>
              </button>
              {reports.length > 1 && (
                <div className="mt-3 pt-3 border-t border-border/20 space-y-1">
                  {reports.slice(1, 3).map((r: any) => (
                    <button key={r.session_id} onClick={() => navigate(`/agent0?report=${r.session_id}`)}
                      className="w-full flex items-center justify-between text-xs text-muted-foreground hover:text-foreground transition-colors py-0.5">
                      <span className="truncate">{r.archetype}</span>
                      <span className="text-[10px] shrink-0 ml-2">{r.created_at ? new Date(r.created_at).toLocaleDateString() : ""}</span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* Ecosystem Feed — recent funding news (Market Intelligence) */}
          {ecosystemFeedItems.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-bold">Ecosystem Feed</p>
                <button onClick={() => navigate("/market-intelligence?tab=reports")} className="text-[11px] text-accent hover:underline">See all →</button>
              </div>
              <div className="space-y-2">
                {ecosystemFeedItems.slice(0, 5).map((a: any) => (
                  <button
                    key={a.id}
                    onClick={() => a.url ? window.open(a.url, "_blank") : navigate("/market-intelligence?tab=reports")}
                    className="w-full flex items-start gap-2.5 p-3 rounded-[8px] bg-secondary/50 hover:bg-secondary border border-transparent hover:border-border transition-all text-left"
                  >
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <p className="text-xs line-clamp-2 font-medium">{a.title}</p>
                  </button>
                ))}
              </div>
            </Card>
          )}

          {/* Insights feed snippet */}
          {feedItems.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-bold">Insights</p>
                <button onClick={() => navigate("/insights")} className="text-[11px] text-accent hover:underline">See all →</button>
              </div>
              <div className="space-y-2">
                {feedItems.slice(0, 3).map((a: any) => (
                  <button
                    key={a.id}
                    onClick={() => a.url ? window.open(a.url, "_blank") : navigate("/insights")}
                    className="w-full flex items-start gap-2.5 p-3 rounded-[8px] bg-secondary/50 hover:bg-secondary border border-transparent hover:border-border transition-all text-left"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-violet-500 shrink-0 mt-0.5" />
                    <p className="text-xs line-clamp-2 font-medium">{a.title}</p>
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
      {/* ── Personalization: Vee ─────────────────────────────────────────── */}
      <VeeGreeting
        message={score > 0
          ? `Great to see you, ${firstName}. Your readiness score is ${score}/100 — let's push that higher today.`
          : `Hi ${firstName}! I'm Vee. Start by running your Founder DNA diagnostic so we can build your roadmap.`
        }
      />

      {/* ── Add Features (reopens the onboarding feature picker) ──────────── */}
      <Dialog open={featuresOpen} onOpenChange={setFeaturesOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-accent" /> Choose Your Features
            </DialogTitle>
            <DialogDescription>
              Add or remove what shows up in your navigation. You can change this anytime.
            </DialogDescription>
          </DialogHeader>
          <FeaturePicker value={draftFeatures} onChange={setDraftFeatures} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setFeaturesOpen(false)} disabled={saveFeaturesMutation.isPending}>
              Cancel
            </Button>
            <Button onClick={() => saveFeaturesMutation.mutate(draftFeatures)} disabled={saveFeaturesMutation.isPending}>
              {saveFeaturesMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
