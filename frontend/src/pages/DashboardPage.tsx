import { G_GUIDE } from "@/content/g-copy";
import { AskGButton } from "@/components/g/GGuidePanel";
import { PageHeader } from "@/components/layout/PageHeader";
import { openUrl } from "@/lib/safe-url";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AudioWaveform, TrendingUp, Users, BookOpen, Clock, Shield, Crown, CheckCircle2, Coins, CreditCard, Loader2, ChevronDown, ChevronUp, ArrowRight, AlertTriangle, ListChecks, Dna } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { FeaturePicker, countSelectedFeatures } from "@/components/onboarding/FeaturePicker";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { DEFAULT_ENABLED_KEYS } from "@/lib/feature-registry";
import { HomeTop } from "@/components/dashboard/HomeTop";

/* ─── helpers ──────────────────────────────────────────────────────────── */
function ScoreBar({ value, max = 100, color = "bg-primary" }: { value: number; max?: number; color?: string }) {
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div className="h-1.5 w-full rounded-full bg-border">
      <div className={cn("h-full rounded-full transition-all duration-700", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

function StatusChip({ status }: { status: string }) {
  if (status === "completed") return <Badge className="gap-1 bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20 text-xs"><CheckCircle2 className="h-2.5 w-2.5" />Done</Badge>;
  if (status === "accepted" || status === "in_progress") return <Badge className="gap-1 bg-primary/10 text-primary border-primary/20 text-xs"><Clock className="h-2.5 w-2.5" />Active</Badge>;
  return <Badge variant="outline" className="text-xs text-muted-foreground">Pending</Badge>;
}

/* ─── constants ─────────────────────────────────────────────────────────── */
// Matches the exact dimension_scores keys Agent 0's report generates
// (backend/app/tasks/agent0_tasks.py) -- this used to be 8 invented labels
// with no real data behind any of them, silently filled with Math.random()
// on every render. These 4 are what the assessment actually measures.
const DIMENSIONS = [
  { label: "Founder DNA",        key: "dna",       color: "bg-primary" },
  { label: "Deck Doctor",        key: "deck",      color: "bg-violet-500" },
  { label: "Pitch Simulator", key: "simulator", color: "bg-emerald-500" },
];

/* ─── main ──────────────────────────────────────────────────────────────── */
export default function DashboardPage() {
  const navigate  = useNavigate();
  const { user }  = useAuthStore();
  const { toast } = useToast();
  const firstName = user?.full_name?.split(" ")[0] || "Founder";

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
  const [moreOpen, setMoreOpen] = useState(false);
  const portalRef = React.useRef<HTMLDivElement>(null);

  // Feature picker -- first-login selection is now a mandatory gate in
  // AppLayout (first-run defaults), so by the time this page can render, enabled_features
  // is already set. This dialog is purely the ongoing add/remove entry point,
  // opened from the header's "Add Features" button.
  const queryClient = useQueryClient();
  const [featuresOpen, setFeaturesOpen] = useState(false);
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
  const { data: sessions }  = useQuery({ queryKey: ["sessions"],        queryFn: () => apiClient.get<any>("/agent0/my-reports").catch(() => { markFailed("Founder DNA reports"); return []; }), staleTime: 30_000, refetchOnWindowFocus: true });
  const { data: jobs }      = useQuery({ queryKey: ["adv-jobs"],        queryFn: () => apiClient.get<any[]>("/advisor/jobs").catch(() => { markFailed("advisor jobs"); return []; }) });
  const { data: articles }  = useQuery({ queryKey: ["articles"],        queryFn: () => apiClient.get<any>("/articles?limit=3").catch(() => { markFailed("insights"); return { items: [] }; }) });
  const { data: fundingArticles } = useQuery({ queryKey: ["ecosystem-feed"], queryFn: () => apiClient.get<any>("/articles?category=funding&limit=5").catch(() => { markFailed("ecosystem feed"); return { items: [] }; }) });
  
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
          title: "You're in",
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

  const dims       = readiness?.dimensions ?? {};
  const reports: any[]    = Array.isArray(sessions) ? sessions : [];
  const activeJobs: any[] = Array.isArray(jobs) ? jobs.filter((j: any) => ["accepted", "in_progress"].includes(j.status)) : [];
  const feedItems: any[]  = articles?.items ?? [];
  const ecosystemFeedItems: any[] = fundingArticles?.items ?? [];

  return (
    <div className="space-y-4 sm:space-y-6">

      {/* ── Fetch failure banner — distinguishes "backend is having trouble" from
          "you genuinely have no data yet" instead of silently looking the same ── */}
      {failedQueries.size > 0 && (
        <div className="flex items-start gap-2.5 px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg border border-brand-500/20 bg-brand-500/5 text-brand-700 dark:text-brand-400 text-xs sm:text-sm">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Some data couldn't load right now ({Array.from(failedQueries).join(", ")}), so some of this page may look empty. Refresh in a moment.
          </span>
        </div>
      )}

      {/* ── Page header ──────────────────────────────────────────────────── */}
      <PageHeader title={`Welcome back, ${firstName}`} actions={<>
          <Button variant="ghost" className="gap-2" onClick={openFeaturesPicker} data-tour="add-features-button">
            <ListChecks className="h-4 w-4" /> Customise menu
          </Button>
          <AskGButton guide={G_GUIDE.home} />

          {/* Accelerator Portal Dropdown Selector — only for founders in a cohort */}
          {myCohortDashboard && <div className="relative z-40 w-full sm:w-auto" ref={portalRef}>
            <button aria-expanded={!!portalOpen}
              onClick={() => setPortalOpen(!portalOpen)}
              className={cn(
                "flex items-center justify-between sm:justify-start gap-2.5 w-full sm:w-auto px-4 py-2 rounded-lg border transition-all text-xs font-semibold shadow-sm",
                portalOpen
                  ? "bg-secondary border-primary text-foreground"
                  : "bg-card hover:bg-secondary/40 border-border/60 text-muted-foreground hover:text-foreground"
              )}
            >
              <Shield className="h-4 w-4 text-primary shrink-0" />
              <span className="truncate">{cohortData ? cohortData.cohort_name : "Your accelerator"}</span>
              <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ml-auto sm:ml-0", portalOpen && "rotate-180")} />
            </button>

            {portalOpen && (
              <div className="absolute right-0 mt-2 w-full sm:w-72 p-4 rounded-lg bg-card border shadow-lg space-y-3.5 animate-in fade-in slide-in-from-top-2 duration-200 z-50">
                {cohortData ? (
                  <>
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-primary leading-none">
                        {cohortData.org_name}
                      </p>
                      <p className="text-sm font-semibold text-foreground leading-tight">
                        {cohortData.cohort_name}
                      </p>
                      <span className="inline-flex items-center text-xs font-semibold text-muted-foreground bg-secondary px-2 py-0.5 rounded">
                        Role: {cohortData.role}
                      </span>
                    </div>

                    <hr className="border-border/30" />

                    <div className="space-y-2">
                      <button
                        onClick={() => { setPortalOpen(false); navigate("/portal"); }}
                        className="w-full flex items-center justify-between p-2.5 rounded-lg bg-secondary/80 hover:bg-primary/10 text-xs font-semibold text-foreground transition-all group"
                      >
                        <span className="group-hover:text-primary transition-colors">Open your cohort</span>
                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-all group-hover:translate-x-0.5" />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-foreground">Accelerator Portal</p>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Got an invite code from your accelerator? Join with it to see your cohort and its sessions.
                      </p>
                    </div>

                    <hr className="border-border/30" />

                    <button
                      onClick={() => { setPortalOpen(false); navigate("/portal"); }}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/95 text-xs font-semibold transition-all"
                    >
                      <span>Join with an invite code</span>
                      <ArrowRight className="h-4 w-4 text-white transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>}
      </>} />

      {/* ── Next step, readiness score, path, package (Home's four blocks) ── */}
      <HomeTop readiness={readiness} />

      {/* ── Everything else lives in "More on Home", closed by default ───── */}
      <button
        type="button"
        onClick={() => setMoreOpen((v) => !v)}
        aria-expanded={moreOpen}
        className="w-full flex items-center justify-between gap-2 min-h-11 px-4 rounded-lg border border-border bg-card text-sm font-semibold hover:bg-secondary/40"
        data-testid="more-on-home"
      >
        <span>More on Home <span className="font-normal text-muted-foreground">· scores, reports, news</span></span>
        {moreOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {/* ── Main 3-column grid ───────────────────────────────────────────── */}
      {moreOpen && <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

        {/* LEFT — Agent suite + Signal Radar */}
        <div className="col-span-12 lg:col-span-5 space-y-5">

          {/* Accelerator Portal Onboarding or Benefits */}
          {myCohortDashboard && (
            <Card className="p-5 border space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Shield className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{myCohortDashboard.cohort_name}</p>
                    <p className="text-xs text-muted-foreground">{myCohortDashboard.org_name} · Founder Tier</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-xs font-semibold text-primary border-primary/20 bg-primary/5 capitalize">
                  {myCohortDashboard.role}
                </Badge>
              </div>

              {/* Credits Allocation Bar */}
              <div className="bg-muted/30 rounded-lg p-3.5 border space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-medium">Your cohort credits</span>
                  <span className="font-semibold tabular-nums">
                    {myCohortDashboard.my_credits_consumed} / {myCohortDashboard.credit_limit_per_founder} consumed
                  </span>
                </div>
                <ScoreBar value={myCohortDashboard.my_credits_consumed} max={myCohortDashboard.credit_limit_per_founder} color="bg-primary" />
                
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                  <span>Left in the cohort: <strong className="text-foreground font-semibold tabular-nums">{myCohortDashboard.credit_pool}</strong> credits</span>
                  <button 
                    onClick={() => navigate("/credits")}
                    className="text-accent font-semibold hover:underline"
                  >
                    See usage
                  </button>
                </div>
              </div>

              {/* Upcoming Cohort Sessions */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-muted-foreground">Upcoming Cohort Sessions</p>
                  <span className="text-xs text-muted-foreground">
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
                              <p className="text-xs font-semibold truncate text-foreground leading-tight">{s.title}</p>
                              <p className="text-xs text-muted-foreground mt-0.5">{formattedDate}</p>
                            </div>
                            {s.session_type && (
                              <Badge variant="outline" className="text-xs font-semibold text-muted-foreground border-border/80 shrink-0 px-1.5 py-0.5 leading-none">
                                {s.session_type}
                              </Badge>
                            )}
                          </div>
                          
                          {s.description && (
                            <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{s.description}</p>
                          )}

                          {s.meeting_link && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full mt-1 h-7 text-xs font-semibold border-primary/20 text-primary hover:bg-primary/5 hover:text-primary gap-1"
                              onClick={() => openUrl(s.meeting_link)}
                            >
                              <Users className="h-3 w-3 shrink-0" />
                              Join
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

          {/* Score by tool */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm font-semibold">Score by tool</p>
                <p className="text-xs text-muted-foreground">Out of 100</p>
              </div>
              <button onClick={() => navigate("/agent0")} className="text-xs text-accent hover:underline underline-offset-2">
                {Object.keys(dims).length === 0 ? "Start Founder DNA" : "Open the report"}
              </button>
            </div>

            {Object.keys(dims).length === 0 ? (
              <div className="flex flex-col items-center py-8 text-center gap-3">
                <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Dna className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold">No assessment yet</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-xs">Start with Founder DNA to see a score here.</p>
                </div>
                <Button size="sm" className="bg-accent text-black hover:bg-accent/90 mt-1" onClick={() => navigate("/agent0")}>
                  Start Founder DNA
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {DIMENSIONS.map(d => {
                  const raw = dims[d.key];
                  const val = typeof raw === "number" ? Math.round(raw) : null;
                  return (
                    <div key={d.key} className="flex items-center gap-2 sm:gap-3">
                      <span className="text-xs text-muted-foreground w-24 sm:w-36 shrink-0 truncate">{d.label}</span>
                      <div className="flex-1"><ScoreBar value={val ?? 0} color={d.color} /></div>
                      <span className={cn("text-xs font-semibold w-7 text-right shrink-0",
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

        {/* CENTRE — Score details + Signal Monitor */}
        <div className="col-span-12 lg:col-span-4 space-y-5">

          {/* Active Advisor Jobs */}
          {activeJobs.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold">Work with advisors</p>
                <button onClick={() => navigate("/advisors")} className="text-xs text-accent hover:underline">View all →</button>
              </div>
              <div className="space-y-2">
                {activeJobs.slice(0, 3).map((j: any) => (
                  <button
                    key={j.id}
                    onClick={() => navigate("/advisors")}
                    className="w-full flex items-center justify-between p-3 rounded-lg bg-secondary/50 hover:bg-secondary border border-transparent hover:border-border transition-all"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="h-7 w-7 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0">
                        <Users className="h-3.5 w-3.5 text-emerald-500" />
                      </div>
                      <div className="text-left">
                        <p className="text-xs font-semibold">{j.service_type || "Review"}</p>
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
                  <p className="text-sm font-semibold">Cohort Startups</p>
                  <p className="text-xs text-muted-foreground">{myCohortDashboard.startups.length} founders in batch</p>
                </div>
                <Badge variant="outline" className="text-xs font-semibold text-accent border-accent/20 bg-accent/5">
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
                          <p className="text-xs font-semibold truncate text-foreground leading-tight">{s.startup_name}</p>
                          {s.user_id === user?.id && (
                            <span className="text-xs font-semibold text-accent bg-accent/10 px-1 rounded">You</span>
                          )}
                        </div>
                        
                        <div className="flex flex-col text-xs text-muted-foreground leading-snug">
                          <span>Founder: <strong className="text-foreground font-normal">{s.founder_name}</strong></span>
                          <span className="truncate">{s.sector} · {s.stage}</span>
                          {s.dna_archetype && s.dna_archetype !== "Gated" && s.dna_archetype !== "Private" && s.dna_archetype !== "Not assessed" && s.dna_archetype !== "Not Assessed" && (
                            <span className="text-xs text-primary/80 font-semibold mt-0.5">{s.dna_archetype}</span>
                          )}
                        </div>
                      </div>

                      {hasScore ? (
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="text-xs font-semibold text-green-500 bg-green-500/10 px-2 py-0.5 rounded-lg leading-none">
                            {Math.round(s.readiness_score)}
                          </span>
                          <span className="text-xs text-muted-foreground">Ready</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="text-xs font-semibold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-lg leading-none">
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

          {/* DNA Report — latest archetype hero card */}
          {reports.length > 0 && reports[0]?.archetype && (
            <Card className="p-5 border">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-semibold text-primary/70">Founder DNA</p>
                <button onClick={() => navigate("/agent0")} className="text-xs text-accent hover:underline">Retake →</button>
              </div>
              <button
                onClick={() => navigate(`/agent0?report=${reports[0].session_id}`)}
                className="w-full text-left group"
              >
                <p className="text-xl font-semibold text-foreground group-hover:text-primary transition-colors leading-tight">
                  {reports[0].archetype}
                </p>
                {reports[0].archetype_tag && (
                  <p className="text-xs text-muted-foreground italic mt-1 line-clamp-2">{reports[0].archetype_tag}</p>
                )}
                <div className="flex items-center justify-between mt-3">
                  {reports[0].readiness_score != null && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Readiness</span>
                      <span className="text-sm font-semibold text-accent">{Math.round(reports[0].readiness_score)}</span>
                    </div>
                  )}
                  <span className="text-xs text-primary font-semibold group-hover:underline">View full report →</span>
                </div>
              </button>
              {reports.length > 1 && (
                <div className="mt-3 pt-3 border-t border-border/20 space-y-1">
                  {reports.slice(1, 3).map((r: any) => (
                    <button key={r.session_id} onClick={() => navigate(`/agent0?report=${r.session_id}`)}
                      className="w-full flex items-center justify-between text-xs text-muted-foreground hover:text-foreground transition-colors py-0.5">
                      <span className="truncate">{r.archetype}</span>
                      <span className="text-xs shrink-0 ml-2">{r.created_at ? new Date(r.created_at).toLocaleDateString() : ""}</span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* Funding news — recent funding news (Market Intelligence) */}
          {ecosystemFeedItems.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold">Funding news</p>
                <button onClick={() => navigate("/market-intelligence?tab=reports")} className="text-xs text-accent hover:underline">See all →</button>
              </div>
              <div className="space-y-2">
                {ecosystemFeedItems.slice(0, 5).map((a: any) => (
                  <button
                    key={a.id}
                    onClick={() => a.url ? openUrl(a.url) : navigate("/market-intelligence?tab=reports")}
                    className="w-full flex items-start gap-2.5 p-3 rounded-lg bg-secondary/50 hover:bg-secondary border border-transparent hover:border-border transition-all text-left"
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
            <Card className="p-5 hidden md:block">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold">Insights</p>
                <button onClick={() => navigate("/insights")} className="text-xs text-accent hover:underline">See all →</button>
              </div>
              <div className="space-y-2">
                {feedItems.slice(0, 3).map((a: any) => (
                  <button
                    key={a.id}
                    onClick={() => a.url ? openUrl(a.url) : navigate("/insights")}
                    className="w-full flex items-start gap-2.5 p-3 rounded-lg bg-secondary/50 hover:bg-secondary border border-transparent hover:border-border transition-all text-left"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-violet-500 shrink-0 mt-0.5" />
                    <p className="text-xs line-clamp-2 font-medium">{a.title}</p>
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>}
      {/* ── Customise menu (reopens the onboarding feature picker) ──────────── */}
      <ResponsiveModal
        open={featuresOpen}
        onOpenChange={setFeaturesOpen}
        title={<><ListChecks className="h-5 w-5 text-accent" /> Customise your menu</>}
        description="Add or remove what shows up in your navigation. You can change this anytime."
        footer={
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground mr-auto">{countSelectedFeatures(draftFeatures)} selected</span>
            <Button variant="outline" onClick={() => setFeaturesOpen(false)} disabled={saveFeaturesMutation.isPending}>
              Cancel
            </Button>
            <Button onClick={() => saveFeaturesMutation.mutate(draftFeatures)} disabled={saveFeaturesMutation.isPending}>
              {saveFeaturesMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Save
            </Button>
          </div>
        }
      >
        <FeaturePicker value={draftFeatures} onChange={setDraftFeatures} />
      </ResponsiveModal>
    </div>
  );
}
