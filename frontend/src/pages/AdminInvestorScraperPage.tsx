import { useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { Building2, RefreshCw, CheckCircle2, Gem, BarChart3, Globe, Users, TrendingUp, AlertCircle, Search, Upload, Check, X, ListChecks, BadgeCheck } from "@/components/icons";
import { cn } from "@/lib/utils";

interface InvestorStats {
  total: number;
  open: number;
  hidden_gems: number;
  ai_verified: number;
  by_category: Record<string, number>;
}

interface ScrapeJobRow {
  id: string;
  source: string;
  status: string;
  items_found: number;
  created_at: string;
}

interface ListingQueueRow {
  id: string;
  status: string;
  raw_data: { url?: string; name_guess?: string; description_guess?: string; source?: string };
  created_at: string;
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
  angels: "bg-brand-500/10 text-brand-600 border-brand-500/20",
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
        `[${new Date().toLocaleTimeString()}] ✓ Complete — seeded: ${r.seeded ?? 0}, added: ${r.added ?? 0}, expired: ${r.expired ?? 0}`,
      ]);
      queryClient.invalidateQueries({ queryKey: ["adminInvestorStats"] });
      toast({ title: "Investor database refreshed" });
    },
    onError: (err: any) => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] ✗ Error: ${err.detail || err.message}`]);
      toast({ title: "Refresh failed", variant: "destructive" });
    },
  });

  const firecrawlScrape = useMutation({
    mutationFn: () => apiClient.post("/admin/triggers/investor-scrape", {}),
    onMutate: () => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] Starting Firecrawl real-data scrape...`]);
    },
    onSuccess: (data: any) => {
      const results = data?.result || [];
      const fieldsUpdated = results.reduce((sum: number, r: any) => sum + (r.fields_updated || 0), 0);
      setRunLog((l) => [
        ...l,
        `[${new Date().toLocaleTimeString()}] ✓ Complete — ${results.length} sources scraped, ${fieldsUpdated} fields backfilled`,
      ]);
      queryClient.invalidateQueries({ queryKey: ["adminInvestorStats"] });
      toast({ title: "Firecrawl scrape complete" });
    },
    onError: (err: any) => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] ✗ Error: ${err.detail || err.message}`]);
      toast({ title: "Firecrawl scrape failed", variant: "destructive" });
    },
  });

  // ── Scale-up: discovery + enrichment (Phase A / Phase B) ─────────────────
  const [batchSize, setBatchSize] = useState(50);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: jobs } = useQuery<ScrapeJobRow[]>({
    queryKey: ["adminScrapeJobs"],
    queryFn: () => apiClient.get("/admin/scrape-jobs"),
    refetchInterval: 4000,
  });
  const hasRunningJob = (jobs || []).some((j) => j.status === "running");

  const { data: pendingQueue, refetch: refetchQueue } = useQuery<ListingQueueRow[]>({
    queryKey: ["adminListingQueue", "pending"],
    queryFn: () => apiClient.get("/admin/listing-queue?status=pending"),
    refetchInterval: hasRunningJob ? 4000 : false,
  });

  const discovery = useMutation({
    mutationFn: () => apiClient.post("/admin/triggers/investor-discovery", {}),
    onMutate: () => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] Starting discovery (Firecrawl /map)...`]);
    },
    onSuccess: (data: any) => {
      const results = data?.result || [];
      const queued = results.reduce((sum: number, r: any) => sum + (r.queued || 0), 0);
      setRunLog((l) => [
        ...l,
        `[${new Date().toLocaleTimeString()}] ✓ Discovery complete — ${queued} new candidates queued (${results.map((r: any) => `${r.source}: ${r.queued}`).join(", ")})`,
      ]);
      queryClient.invalidateQueries({ queryKey: ["adminScrapeJobs"] });
      refetchQueue();
      toast({ title: "Discovery complete" });
    },
    onError: (err: any) => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] ✗ Discovery error: ${err.detail || err.message}`]);
      toast({ title: "Discovery failed", variant: "destructive" });
    },
  });

  const enrichment = useMutation({
    mutationFn: () => apiClient.post(`/admin/triggers/investor-enrichment?batch_size=${batchSize}`, {}),
    onMutate: () => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] Enrichment started in background (batch of ${batchSize})...`]);
    },
    onSuccess: () => {
      toast({ title: "Enrichment running in background", description: "Watch the job status table below for progress." });
      queryClient.invalidateQueries({ queryKey: ["adminScrapeJobs"] });
    },
    onError: (err: any) => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] ✗ Enrichment error: ${err.detail || err.message}`]);
      toast({ title: "Enrichment failed to start", variant: "destructive" });
    },
  });

  const approveItem = useMutation({
    mutationFn: (id: string) => apiClient.post(`/admin/listing-queue/${id}/approve`, {}),
    onSuccess: () => refetchQueue(),
  });
  const rejectItem = useMutation({
    mutationFn: (id: string) => apiClient.post(`/admin/listing-queue/${id}/reject`, {}),
    onSuccess: () => refetchQueue(),
  });

  const csvImport = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return apiClient.upload("/admin/investors/import-csv", form);
    },
    onMutate: () => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] Importing CSV...`]);
    },
    onSuccess: (data: any) => {
      const r = data?.result || {};
      setRunLog((l) => [
        ...l,
        `[${new Date().toLocaleTimeString()}] ✓ CSV import complete — ${r.created ?? 0} created, ${r.updated ?? 0} updated, ${r.skipped ?? 0} skipped (${r.rows_processed ?? 0} rows)`,
      ]);
      queryClient.invalidateQueries({ queryKey: ["adminInvestorStats"] });
      toast({ title: "CSV import complete" });
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: (err: any) => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] ✗ CSV import error: ${err.detail || err.message}`]);
      toast({ title: "CSV import failed", variant: "destructive" });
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
        <div className="flex items-center gap-3">
          <button
            onClick={() => firecrawlScrape.mutate()}
            disabled={firecrawlScrape.isPending}
            className={cn(
              "flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold border transition-all",
              firecrawlScrape.isPending
                ? "border-border text-muted-foreground cursor-not-allowed"
                : "border-primary/30 text-primary hover:bg-primary/5"
            )}
          >
            <Globe className={cn("h-4 w-4", firecrawlScrape.isPending && "animate-spin")} />
            {firecrawlScrape.isPending ? "Scraping..." : "Scrape Real Data (Firecrawl)"}
          </button>
          <button
            onClick={() => scrape.mutate()}
            disabled={scrape.isPending}
            className={cn(
              "flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-primary-foreground transition-all",
              scrape.isPending
                ? "bg-primary opacity-60 cursor-not-allowed"
                : "bg-primary hover:bg-primary/90 shadow-sm"
            )}
          >
            <RefreshCw className={cn("h-4 w-4", scrape.isPending && "animate-spin")} />
            {scrape.isPending ? "Refreshing..." : "Run Refresh Now"}
          </button>
        </div>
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
            { label: "AI Verified", value: stats?.ai_verified ?? 0, icon: BadgeCheck, color: "text-brand-500" },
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
                <span className="ml-1">{count}</span>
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

      {/* Discover & Enrich — scale-up pipeline */}
      <div className="bg-card border rounded-[8px] p-6 shadow-sm space-y-5">
        <div>
          <h2 className="font-sans font-bold text-lg flex items-center gap-2">
            <Search className="h-5 w-5 text-primary" />
            Discover &amp; Enrich (scale-up)
          </h2>
          <p className="text-muted-foreground text-xs mt-1">
            Phase A finds candidate investor URLs from free directory sites (cheap, ~1 credit each). Phase B fetches
            and structures each one, then promotes real results into the live list — every entry always gets a
            region, even if it's "Unspecified". Run enrichment in batches and check the results before scaling up
            further — each page costs Firecrawl credits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => discovery.mutate()}
            disabled={discovery.isPending}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border transition-all",
              discovery.isPending ? "border-border text-muted-foreground cursor-not-allowed" : "border-primary/30 text-primary hover:bg-primary/5"
            )}
          >
            <Search className={cn("h-4 w-4", discovery.isPending && "animate-spin")} />
            {discovery.isPending ? "Discovering..." : "Run Discovery (Phase A)"}
          </button>

          <div className="flex items-center gap-2">
            <input
              type="number" aria-label="How many to fetch"
              min={1}
              max={500}
              value={batchSize}
              onChange={(e) => setBatchSize(Math.max(1, Number(e.target.value) || 1))}
              className="w-20 px-2 py-2 rounded-lg border bg-background text-sm"
            />
            <button
              onClick={() => enrichment.mutate()}
              disabled={enrichment.isPending || hasRunningJob}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-primary-foreground transition-all",
                enrichment.isPending || hasRunningJob ? "bg-primary opacity-60 cursor-not-allowed" : "bg-primary hover:bg-primary/90 shadow-sm"
              )}
            >
              <RefreshCw className={cn("h-4 w-4", (enrichment.isPending || hasRunningJob) && "animate-pulse")} />
              {hasRunningJob ? "Enrichment running..." : "Run Enrichment (Phase B)"}
            </button>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) csvImport.mutate(file);
              }}
              className="hidden"
              id="csv-import-input"
            />
            <label
              htmlFor="csv-import-input"
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border cursor-pointer transition-all",
                csvImport.isPending ? "border-border text-muted-foreground" : "border-border hover:bg-muted/50"
              )}
            >
              <Upload className={cn("h-4 w-4", csvImport.isPending && "animate-pulse")} />
              {csvImport.isPending ? "Importing..." : "Import CSV (paid export)"}
            </label>
          </div>
        </div>

        {/* Job status */}
        {jobs && jobs.length > 0 && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Recent Jobs</p>
            <div className="border rounded-[8px] divide-y">
              {jobs.slice(0, 6).map((j) => (
                <div key={j.id} className="flex items-center justify-between px-4 py-2 text-sm">
                  <span className="font-medium">{j.source}</span>
                  <span className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{j.items_found} items</span>
                    <span className={cn(
                      "px-2 py-0.5 rounded-full font-semibold",
                      j.status === "completed" ? "bg-emerald-500/10 text-emerald-600" :
                      j.status === "running" ? "bg-brand-500/10 text-brand-600" :
                      "bg-destructive/10 text-destructive"
                    )}>
                      {j.status}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pending queue review */}
        {pendingQueue && pendingQueue.length > 0 && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
              <ListChecks className="h-3.5 w-3.5" /> Needs Review — {pendingQueue.length} pending
            </p>
            <div className="border rounded-[8px] divide-y max-h-64 overflow-y-auto">
              {pendingQueue.slice(0, 30).map((item) => (
                <div key={item.id} className="flex items-center justify-between px-4 py-2 text-sm gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{item.raw_data.name_guess || item.raw_data.url}</p>
                    <p className="text-xs text-muted-foreground truncate">{item.raw_data.url}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => approveItem.mutate(item.id)}
                      className="p-1.5 rounded-md hover:bg-emerald-500/10 text-emerald-600"
                      title="Mark handled"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => rejectItem.mutate(item.id)}
                      className="p-1.5 rounded-md hover:bg-destructive/10 text-destructive"
                      title="Discard"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Run log */}
      {runLog.length > 0 && (
        <div className="bg-card border rounded-[8px] p-6 shadow-sm">
          <h2 className="font-sans font-bold text-lg mb-3">Run Log</h2>
          <div className="bg-muted/60 rounded-[8px] p-4 font-mono text-xs space-y-1.5">
            {runLog.map((line, i) => (
              <p key={i} className={cn(
                line.includes("✓") ? "text-emerald-600" :
                line.includes("✗") ? "text-destructive" :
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
