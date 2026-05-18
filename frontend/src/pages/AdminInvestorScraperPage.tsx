import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import {
  Building2, RefreshCw, CheckCircle2, Gem, BarChart3,
  Zap, Globe, Users, TrendingUp, AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface InvestorStats {
  total: number;
  open: number;
  hidden_gems: number;
  ai_verified: number;
  by_category: Record<string, number>;
}

const CATEGORY_LABELS: Record<string, string> = {
  vcs: "Venture Capital",
  accelerators: "Accelerators",
  angels: "Angel Investors",
  grants: "Grants & Funds",
  unknown: "Other",
};

const CATEGORY_COLORS: Record<string, string> = {
  vcs: "bg-blue-500/10 text-blue-600 border-blue-500/20",
  accelerators: "bg-violet-500/10 text-violet-600 border-violet-500/20",
  angels: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  grants: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  unknown: "bg-muted text-muted-foreground border-border",
};

export default function AdminInvestorScraperPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [runLog, setRunLog] = useState<string[]>([]);

  const { data: stats, isLoading } = useQuery<InvestorStats>({
    queryKey: ["adminInvestorStats"],
    queryFn: () => apiClient.get("/admin/stats/investors"),
    staleTime: 60_000,
  });

  const scrape = useMutation({
    mutationFn: () => apiClient.post("/admin/triggers/investors", {}),
    onMutate: () => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] Starting investor database refresh...`]);
    },
    onSuccess: (data: any) => {
      const r = data?.result || {};
      setRunLog((l) => [
        ...l,
        `[${new Date().toLocaleTimeString()}] ✅ Complete — seeded: ${r.seeded ?? 0}, added: ${r.added ?? 0}, expired: ${r.expired ?? 0}`,
      ]);
      queryClient.invalidateQueries({ queryKey: ["adminInvestorStats"] });
      toast({ title: "Investor database refreshed ✅" });
    },
    onError: (err: any) => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] ❌ Error: ${err.detail || err.message}`]);
      toast({ title: "Refresh failed", variant: "destructive" });
    },
  });

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-sans text-3xl font-bold tracking-tight">Investor Database</h1>
          <p className="text-muted-foreground mt-1">Scrape, validate, and manage the live investor directory</p>
        </div>
        <button
          onClick={() => scrape.mutate()}
          disabled={scrape.isPending}
          className={cn(
            "flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white transition-all",
            scrape.isPending
              ? "bg-primary/60 cursor-not-allowed"
              : "bg-primary hover:bg-primary/90 shadow-sm"
          )}
        >
          <RefreshCw className={cn("h-4 w-4", scrape.isPending && "animate-spin")} />
          {scrape.isPending ? "Refreshing..." : "Run Refresh Now"}
        </button>
      </div>

      {/* Stats grid */}
      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-card border rounded-[8px] p-5 animate-pulse h-28" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "Total Listings", value: stats?.total ?? 0, icon: Building2, color: "text-primary" },
            { label: "Open / Active", value: stats?.open ?? 0, icon: CheckCircle2, color: "text-emerald-600" },
            { label: "Hidden Gems", value: stats?.hidden_gems ?? 0, icon: Gem, color: "text-violet-600" },
            { label: "AI Verified", value: stats?.ai_verified ?? 0, icon: Zap, color: "text-amber-500" },
          ].map((stat) => (
            <div key={stat.label} className="bg-card border rounded-[8px] p-5 shadow-sm">
              <div className="flex items-center gap-3 mb-3">
                <stat.icon className={cn("h-5 w-5", stat.color)} />
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{stat.label}</span>
              </div>
              <p className="font-sans text-3xl font-bold">{stat.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* By category */}
      {stats?.by_category && Object.keys(stats.by_category).length > 0 && (
        <div className="bg-card border rounded-[8px] p-6 shadow-sm">
          <h2 className="font-sans font-bold text-lg mb-4 flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" />
            By Category
          </h2>
          <div className="flex flex-wrap gap-3">
            {Object.entries(stats.by_category).map(([cat, count]) => (
              <div
                key={cat}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 rounded-[8px] border text-sm font-semibold",
                  CATEGORY_COLORS[cat] || CATEGORY_COLORS.unknown
                )}
              >
                {CATEGORY_LABELS[cat] || cat}
                <span className="ml-1 opacity-60">{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Workflow info */}
      <div className="bg-card border rounded-[8px] p-6 shadow-sm">
        <h2 className="font-sans font-bold text-lg mb-4 flex items-center gap-2">
          <Globe className="h-5 w-5 text-primary" />
          Scraping Workflow
        </h2>
        <div className="space-y-3 text-sm">
          {[
            { step: "1", label: "Expire outdated listings", desc: "Marks listings whose deadline has passed as 'closed'" },
            { step: "2", label: "AI generation", desc: "Uses Claude Haiku to generate 5 new investor listings with realistic deadlines" },
            { step: "3", label: "Deduplication", desc: "Checks existing names — updates closed listings, skips active duplicates" },
            { step: "4", label: "Auto-seed fallback", desc: "If fewer than 5 listings exist, seeds from the 42-investor curated static list" },
          ].map((item) => (
            <div key={item.step} className="flex items-start gap-4 p-3 rounded-[8px] bg-muted/50">
              <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                {item.step}
              </span>
              <div>
                <p className="font-semibold text-foreground">{item.label}</p>
                <p className="text-muted-foreground text-xs mt-0.5">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-4 flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5" />
          Scheduled automatically every day at 06:00 UTC
        </p>
      </div>

      {/* Run log */}
      {runLog.length > 0 && (
        <div className="bg-card border rounded-[8px] p-6 shadow-sm">
          <h2 className="font-sans font-bold text-lg mb-3">Run Log</h2>
          <div className="bg-muted/60 rounded-[8px] p-4 font-mono text-xs space-y-1.5">
            {runLog.map((line, i) => (
              <p key={i} className={cn(
                line.includes("✅") ? "text-emerald-600" :
                line.includes("❌") ? "text-destructive" :
                "text-muted-foreground"
              )}>
                {line}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
