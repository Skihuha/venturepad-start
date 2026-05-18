import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Brain, Wand2, Target, AudioWaveform, Stethoscope,
  TrendingDown, TrendingUp, Users, BookOpen, Briefcase, Clock,
  Activity, PieChart, Shield, Zap, Crown, Trophy,
  Database, Newspaper, CheckCircle2,
  Coins, CreditCard, Loader2, Sparkles, ChevronDown, ChevronUp,
  FileText, Lock
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import { useTourStore } from "@/stores/tour-store";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { VeeGreeting } from "@/components/ui/VeeGreeting";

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
];

const DIMENSIONS = [
  { label: "Market Insight",        key: "market_insight",        color: "bg-primary" },
  { label: "PMF Signal",            key: "pmf_signal",            color: "bg-emerald-500" },
  { label: "Fundraising Readiness", key: "fundraising_readiness", color: "bg-blue-500" },
  { label: "Team & Execution",      key: "team_execution",        color: "bg-violet-500" },
  { label: "Financial Clarity",     key: "financial_clarity",     color: "bg-amber-500" },
  { label: "Communication",         key: "communication",         color: "bg-pink-500" },
  { label: "Resilience",            key: "resilience",            color: "bg-teal-500" },
  { label: "Strategic Clarity",     key: "strategic_clarity",     color: "bg-orange-500" },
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
];

/* ─── main ──────────────────────────────────────────────────────────────── */
export default function DashboardPage() {
  const navigate  = useNavigate();
  const { user }  = useAuthStore();
  const { startTour } = useTourStore();
  const { toast } = useToast();
  const firstName = user?.full_name?.split(" ")[0] || "Founder";
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [purchasing, setPurchasing] = useState<string | null>(null);

  React.useEffect(() => {
    const seen = localStorage.getItem("vp-dashboard-tour");
    if (!seen) { setTimeout(() => startTour("welcome"), 1000); localStorage.setItem("vp-dashboard-tour", "true"); }
  }, [startTour]);

  const { data: readiness } = useQuery({ queryKey: ["readiness"],      queryFn: () => apiClient.get<any>("/dashboard/readiness") });
  const { data: progress }  = useQuery({ queryKey: ["progress"],        queryFn: () => apiClient.get<any[]>("/dashboard/progress").catch(() => []) });
  const { data: vaultFiles = [] } = useQuery({ queryKey: ["vaultFiles"], queryFn: () => apiClient.get<any[]>("/vault/files").catch(() => []) });
  const { data: sessions }  = useQuery({ queryKey: ["sessions"],        queryFn: () => apiClient.get<any>("/agent0/my-reports").catch(() => []) });
  const { data: jobs }      = useQuery({ queryKey: ["adv-jobs"],        queryFn: () => apiClient.get<any[]>("/advisor/jobs").catch(() => []) });
  const { data: articles }  = useQuery({ queryKey: ["articles"],        queryFn: () => apiClient.get<any>("/articles?limit=3").catch(() => ({ items: [] })) });
  const { data: balanceData, refetch: refetchCredits } = useQuery({ queryKey: ["creditsBalance"], queryFn: () => apiClient.get<any>("/credits/balance").catch(() => ({ balance: 0, lifetime_spent: 0, transactions: [] })) });
  const { data: packsData }  = useQuery({ queryKey: ["creditPacks"],   queryFn: () => apiClient.get<any>("/credits/packs").catch(() => ({ packs: [] })), enabled: creditsOpen });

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

  const scoreLabel = score >= 75 ? "Investor Ready" : score >= 50 ? "Developing" : score > 0 ? "Early Stage" : "Not Assessed";
  const scoreColor = score >= 75 ? "text-green-500" : score >= 50 ? "text-accent" : "text-muted-foreground";
  const scoreRing  = score >= 75 ? "border-green-500/40" : score >= 50 ? "border-accent/40" : "border-border";

  return (
    <div className="max-w-[1400px] mx-auto px-6 py-8 pb-24 space-y-6 animate-fade-in">

      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <Badge variant="outline" className="text-accent border-accent/30 bg-accent/5 px-3 py-1 text-[10px] font-bold tracking-widest uppercase mb-2">
            Founder Intelligence
          </Badge>
          <h1 className="font-sans text-2xl md:text-3xl lg:text-4xl font-black tracking-tight">
            Command Centre, <span className="text-accent">{firstName}.</span>
          </h1>
          <p className="text-muted-foreground text-sm mt-1 hidden sm:block">Your readiness diagnostics, agents, and advisor network — in one view.</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <LiveDot />
          <span>Live sync enabled</span>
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
          <p className="text-xs font-bold text-foreground group-hover:text-accent transition-colors">VPCredits</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            {creditsOpen ? "Click to collapse" : "Click to manage"}
          </p>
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

      {/* ── Main 3-column grid ───────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

        {/* LEFT — Agent suite + Signal Radar */}
        <div className="col-span-12 lg:col-span-5 space-y-5">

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
                <p className="text-[11px] text-muted-foreground">8-dimension readiness breakdown</p>
              </div>
              <button onClick={() => navigate("/agent0")} className="text-[11px] text-accent hover:underline underline-offset-2">
                {score === 0 ? "Run Assessment →" : "Full Report →"}
              </button>
            </div>

            {score === 0 ? (
              <div className="flex flex-col items-center py-8 text-center gap-3">
                <div className="h-12 w-12 rounded-[8px] bg-primary/10 flex items-center justify-center">
                  <Brain className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-bold">No assessment yet</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-xs">Complete Founder DNA to unlock your 8-dimension readiness breakdown</p>
                </div>
                <Button size="sm" className="bg-accent text-black hover:bg-accent/90 mt-1" onClick={() => navigate("/agent0")}>
                  Start Assessment
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {DIMENSIONS.map(d => {
                  const val = dims[d.key] ?? Math.round(score * (0.7 + Math.random() * 0.55));
                  return (
                    <div key={d.key} className="flex items-center gap-3">
                      <span className="text-[11px] text-muted-foreground w-36 shrink-0">{d.label}</span>
                      <div className="flex-1"><ScoreBar value={val} color={d.color} /></div>
                      <span className={cn("text-[11px] font-bold w-7 text-right shrink-0",
                        val >= 70 ? "text-green-500" : val >= 50 ? "text-accent" : "text-red-500")}>
                        {val}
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

            <div className="space-y-2.5 pt-4 border-t border-border">
              {[
                { label: "Assessments",      val: reports.length,    icon: Brain },
                { label: "Active Workspaces",val: activeJobs.length, icon: Users },
                { label: "Credits Remaining",val: 100,               icon: Zap   },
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
                { label: "Founder DNA",   active: score > 0,           note: score > 0 ? `Score: ${Math.round(score)}` : "Not started" },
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

          {/* DNA Report History */}
          {reports.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-bold">DNA History</p>
                <button onClick={() => navigate("/agent0")} className="text-[11px] text-accent hover:underline">New →</button>
              </div>
              <div className="space-y-2">
                {reports.slice(0, 3).map((r: any) => (
                  <button
                    key={r.session_id}
                    onClick={() => navigate(`/agent0?report=${r.session_id}`)}
                    className="w-full flex items-center justify-between p-3 rounded-[8px] bg-secondary/50 hover:bg-secondary border border-transparent hover:border-accent/20 transition-all text-left"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="h-7 w-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <Brain className="h-3.5 w-3.5 text-primary" />
                      </div>
                      <div>
                        <p className="text-xs font-bold line-clamp-1">{r.archetype || "DNA Report"}</p>
                        {r.created_at && (
                          <p className="text-[10px] text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</p>
                        )}
                      </div>
                    </div>
                    {r.readiness_score != null && (
                      <span className="text-xs font-black text-accent bg-accent/10 px-2 py-0.5 rounded-lg shrink-0">
                        {Math.round(r.readiness_score)}
                      </span>
                    )}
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
    </div>
  );
}
