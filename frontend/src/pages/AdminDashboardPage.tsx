import { useState } from "react";
import { Shield, Users, FileText, DollarSign, AlertTriangle, Loader2, CheckCircle, XCircle, Clock, ChevronDown, ChevronRight, RefreshCw, Activity, Star, TrendingUp, BarChart3, AlertCircle, CheckCircle2, ArrowRight, TrendingDown, AlertOctagon, Gem, PlusCircle, Pencil, Trash2, Eye, EyeOff, Building2, Calendar, Settings, Hourglass } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { AdminInvestorIntelligenceDirectory } from "@/components/admin/AdminInvestorIntelligenceDirectory";
import { dataroomFunnel } from "@/lib/vault-api";
import { AdminPayments } from "@/components/admin/AdminPayments";
import { AdminWhatsApp } from "@/components/admin/AdminWhatsApp";
import { AdminHealth } from "@/components/admin/AdminHealth";

// ── Status helpers ─────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-brand-500/10 text-brand-600 border-brand-200",
  pending_review: "bg-brand-500/10 text-brand-600 border-brand-200",
  published: "bg-green-500/10 text-green-600 border-green-200",
  approved: "bg-green-500/10 text-green-600 border-green-200",
  rejected: "bg-red-500/10 text-red-600 border-red-200",
  founder: "bg-blue-500/10 text-blue-600 border-blue-200",
  advisor: "bg-purple-500/10 text-purple-600 border-purple-200",
  admin: "bg-zinc-500/10 text-zinc-600 border-zinc-200",
};

function StatusBadge({ label }: { label: string }) {
  return (
    <span className={cn(
      "px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border",
      STATUS_COLORS[label] || "bg-muted text-muted-foreground border-border"
    )}>
      {label}
    </span>
  );
}

// ── Engine status indicator ───────────────────────────────────────────────────

function EngineStatus({ status }: { status: "healthy" | "warning" | "critical" }) {
  if (status === "healthy") return (
    <span className="flex items-center gap-1.5 text-xs font-bold text-green-600 dark:text-green-400">
      <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" /> Healthy
    </span>
  );
  if (status === "warning") return (
    <span className="flex items-center gap-1.5 text-xs font-bold text-brand-600 dark:text-brand-400">
      <span className="h-2 w-2 rounded-full bg-brand-500" /> Warning
    </span>
  );
  return (
    <span className="flex items-center gap-1.5 text-xs font-bold text-red-600 dark:text-red-400">
      <span className="h-2 w-2 rounded-full bg-red-500 animate-ping" /> Critical
    </span>
  );
}

// ── Engine icon map ───────────────────────────────────────────────────────────

const ENGINE_ICONS: Record<string, any> = {
  activity: Activity,
  star: Star,
  funnel: BarChart3,
  clock: Clock,
  "trending-up": TrendingUp,
  users: Users,
  "dollar-sign": DollarSign,
  "file-text": FileText,
};

// ── Decision Engine Card ───────────────────────────────────────────────────────

function EngineCard({ engine }: { engine: any }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = ENGINE_ICONS[engine.icon] || Settings;
  const borderColor = engine.status === "critical"
    ? "border-red-400/40 bg-red-50/30 dark:bg-red-950/10"
    : engine.status === "warning"
    ? "border-brand-400/40 bg-brand-50/30 dark:bg-brand-950/10"
    : "border-border";

  return (
    <Card className={cn("p-5 transition-all", borderColor)}>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-start gap-3">
          <div className={cn(
            "h-9 w-9 rounded-[8px] flex items-center justify-center shrink-0",
            engine.status === "critical" ? "bg-red-500/10 text-red-600"
            : engine.status === "warning" ? "bg-brand-500/10 text-brand-600"
            : "bg-primary/10 text-primary"
          )}>
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <p className="font-bold text-sm">{engine.title}</p>
            <EngineStatus status={engine.status} />
          </div>
        </div>
        <Button variant="ghost" size="sm" className="h-7 w-7 p-0 shrink-0" onClick={() => setExpanded(!expanded)}>
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </Button>
      </div>

      {/* Key metric */}
      <div className="mb-3">
        <p className="text-3xl font-black tabular-nums text-foreground">{engine.metric}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{engine.metric_label}</p>
      </div>

      {/* Threshold info */}
      <div className="flex items-start gap-2 p-2.5 rounded-lg bg-muted/50 text-xs text-muted-foreground">
        <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
        <span>{engine.threshold}</span>
      </div>

      {/* Action if not healthy */}
      {engine.status !== "healthy" && (
        <div className="mt-3 flex items-start gap-2 p-2.5 rounded-lg bg-brand-500/10 border border-brand-500/20 text-xs text-brand-800 dark:text-brand-300">
          <ArrowRight className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>{engine.action}</span>
        </div>
      )}

      {/* Expanded detail */}
      {expanded && engine.detail && (
        <div className="mt-4 pt-4 border-t space-y-2">
          {Object.entries(engine.detail).map(([key, val]) => {
            if (key === "steps" && Array.isArray(val)) {
              return (
                <div key={key} className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Funnel Steps</p>
                  {(val as any[]).map((step: any) => (
                    <div key={step.step}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium">{step.step}</span>
                        <span className="text-muted-foreground">{step.users} users ({step.pct}%)</span>
                      </div>
                      <Progress value={step.pct} className="h-1.5" />
                    </div>
                  ))}
                </div>
              );
            }
            if (typeof val === "string" || typeof val === "number") {
              return (
                <div key={key} className="flex justify-between text-xs">
                  <span className="text-muted-foreground capitalize">{key.replace(/_/g, " ")}</span>
                  <span className="font-semibold">{String(val)}</span>
                </div>
              );
            }
            return null;
          })}
        </div>
      )}
    </Card>
  );
}

// ── Advisor Application Card ──────────────────────────────────────────────────

function AdvisorAppCard({ app, onAction }: { app: any; onAction: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [confirming, setConfirming] = useState<"approved" | "rejected" | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const reviewMutation = useMutation({
    mutationFn: (body: { decision: string; rejection_reason?: string }) =>
      apiClient.post(`/admin/advisor-applications/${app.id}/review`, body),
    onSuccess: (_, vars) => {
      toast({
        title: vars.decision === "approved" ? "Advisor Approved" : "Application Rejected",
        description: vars.decision === "approved"
          ? `${app.full_name} can now log in as an advisor.`
          : "The applicant has been notified.",
      });
      queryClient.invalidateQueries({ queryKey: ["advisorApplications"] });
      onAction();
    },
    onError: (err: any) => {
      toast({ title: "Action Failed", description: err.detail || err.message, variant: "destructive" });
    },
  });

  return (
    <Card className={cn(
      "p-5 border transition-all",
      app.status === "pending" ? "border-brand-200/60 bg-brand-50/30 dark:bg-brand-950/10" : "border-border"
    )}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center font-bold text-primary shrink-0">
            {app.full_name?.[0] || "?"}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-bold text-base">{app.full_name}</p>
              <StatusBadge label={app.status} />
            </div>
            <p className="text-sm text-muted-foreground">{app.email}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {app.geography} · {app.years_experience} yrs exp · Applied {new Date(app.created_at).toLocaleDateString()}
            </p>
            <div className="flex flex-wrap gap-1 mt-2">
              {app.expertise_areas?.slice(0, 4).map((e: string) => (
                <span key={e} className="px-2 py-0.5 rounded text-[10px] font-semibold bg-primary/10 text-primary">{e}</span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {app.status === "pending" && (
            <>
              <Button size="sm" variant="outline"
                className="border-green-300 text-green-700 hover:bg-green-50"
                onClick={() => setConfirming("approved")}
                disabled={reviewMutation.isPending}>
                <CheckCircle className="h-4 w-4 mr-1" /> Approve
              </Button>
              <Button size="sm" variant="outline"
                className="border-red-300 text-red-700 hover:bg-red-50"
                onClick={() => setConfirming("rejected")}
                disabled={reviewMutation.isPending}>
                <XCircle className="h-4 w-4 mr-1" /> Reject
              </Button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="mt-4 pt-4 border-t space-y-3 text-sm">
          <div>
            <p className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-1">Professional Bio</p>
            <p className="text-muted-foreground leading-relaxed">{app.bio}</p>
          </div>
          {app.why_join && (
            <div>
              <p className="font-semibold text-xs uppercase tracking-wide text-muted-foreground mb-1">Motivation</p>
              <p className="text-muted-foreground leading-relaxed">{app.why_join}</p>
            </div>
          )}
          <div className="flex gap-4 flex-wrap">
            {app.linkedin_url && (
              <a href={app.linkedin_url} target="_blank" rel="noopener noreferrer"
                className="text-primary text-xs underline">View LinkedIn →</a>
            )}
            {app.portfolio_url && (
              <a href={app.portfolio_url} target="_blank" rel="noopener noreferrer"
                className="text-primary text-xs underline">Portfolio →</a>
            )}
          </div>
          {app.rejection_reason && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 text-red-700 text-xs">
              <strong>Rejection reason:</strong> {app.rejection_reason}
            </div>
          )}
        </div>
      )}

      {confirming === "rejected" && (
        <div className="mt-4 pt-4 border-t space-y-3">
          <p className="text-sm font-semibold text-red-600">Provide rejection reason (optional):</p>
          <textarea
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="e.g. Insufficient experience in African markets..."
            rows={3}
            className="w-full text-sm p-3 rounded-lg border border-input bg-background resize-none focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button size="sm" variant="destructive" disabled={reviewMutation.isPending}
              onClick={() => reviewMutation.mutate({ decision: "rejected", rejection_reason: rejectionReason || undefined })}>
              {reviewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Confirm Rejection
            </Button>
          </div>
        </div>
      )}

      {confirming === "approved" && (
        <div className="mt-4 pt-4 border-t space-y-3">
          <p className="text-sm font-semibold text-green-700">
            Approve <strong>{app.full_name}</strong>? They will immediately gain advisor dashboard access.
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white" disabled={reviewMutation.isPending}
              onClick={() => reviewMutation.mutate({ decision: "approved" })}>
              {reviewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              <CheckCircle2 className="h-4 w-4 mr-1" /> Confirm Approval
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ── Market Intel Deal Review Card ─────────────────────────────────────────────

function DealReviewCard({ deal, onAction }: { deal: any; onAction: () => void }) {
  const [rejectionReason, setRejectionReason] = useState("");
  const [confirming, setConfirming] = useState<"approved" | "rejected" | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const reviewMutation = useMutation({
    mutationFn: (body: { decision: string; rejection_reason?: string }) =>
      apiClient.post(`/admin/deals/${deal.id}/review`, body),
    onSuccess: (_, vars) => {
      toast({
        title: vars.decision === "approved" ? "Deal Verified" : "Deal Rejected",
        description: vars.decision === "approved"
          ? `${deal.company_name} is now live on Market Intelligence.`
          : "This deal is excluded from every public view.",
      });
      queryClient.invalidateQueries({ queryKey: ["marketIntelDealsQueue"] });
      onAction();
    },
    onError: (err: any) => {
      toast({ title: "Action Failed", description: err.detail || err.message, variant: "destructive" });
    },
  });

  return (
    <Card className={cn(
      "p-5 border transition-all",
      deal.submission_status === "pending_review" ? "border-brand-200/60 bg-brand-50/30 dark:bg-brand-950/10" : "border-border"
    )}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center font-bold text-primary shrink-0">
            {deal.company_name?.[0] || "?"}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-bold text-base">{deal.company_name}</p>
              <StatusBadge label={deal.submission_status} />
              {deal.is_self_reported && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/10 text-blue-600">Self-reported</span>
              )}
              {deal.needs_review && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-orange-500/10 text-orange-600">Auto-flagged</span>
              )}
              {deal.regulator_licensed && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-600">Regulator-licensed</span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {deal.amount_display || "Undisclosed"} · {deal.stage || "Unknown stage"} · {deal.date_announced || "no date"}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {deal.investor_names?.length ? deal.investor_names.join(", ") : "No investors listed"}
            </p>
            <div className="flex flex-wrap gap-3 mt-2 text-xs">
              {deal.source_url && (
                <a href={deal.source_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                  Source{deal.corroborating_sources?.length ? ` (+${deal.corroborating_sources.length} more)` : ""} →
                </a>
              )}
            </div>
            {deal.rejection_reason && (
              <div className="mt-2 p-2 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 text-red-700 text-xs">
                <strong>Rejection reason:</strong> {deal.rejection_reason}
              </div>
            )}
          </div>
        </div>

        {deal.submission_status === "pending_review" && (
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="outline"
              className="border-green-300 text-green-700 hover:bg-green-50"
              onClick={() => setConfirming("approved")}
              disabled={reviewMutation.isPending}>
              <CheckCircle className="h-4 w-4 mr-1" /> Approve
            </Button>
            <Button size="sm" variant="outline"
              className="border-red-300 text-red-700 hover:bg-red-50"
              onClick={() => setConfirming("rejected")}
              disabled={reviewMutation.isPending}>
              <XCircle className="h-4 w-4 mr-1" /> Reject
            </Button>
          </div>
        )}
      </div>

      {confirming === "rejected" && (
        <div className="mt-4 pt-4 border-t space-y-3">
          <p className="text-sm font-semibold text-red-600">Provide rejection reason (optional):</p>
          <textarea
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="e.g. Duplicate of an existing deal, wrong company, unverifiable amount..."
            rows={3}
            className="w-full text-sm p-3 rounded-lg border border-input bg-background resize-none focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button size="sm" variant="destructive" disabled={reviewMutation.isPending}
              onClick={() => reviewMutation.mutate({ decision: "rejected", rejection_reason: rejectionReason || undefined })}>
              {reviewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Confirm Rejection
            </Button>
          </div>
        </div>
      )}

      {confirming === "approved" && (
        <div className="mt-4 pt-4 border-t space-y-3">
          <p className="text-sm font-semibold text-green-700">
            Verify this {deal.amount_display || "deal"} for <strong>{deal.company_name}</strong>? It will immediately appear on Market Intelligence.
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white" disabled={reviewMutation.isPending}
              onClick={() => reviewMutation.mutate({ decision: "approved" })}>
              {reviewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              <CheckCircle2 className="h-4 w-4 mr-1" /> Confirm Verification
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ── Investor Application Card ─────────────────────────────────────────────────
// Only applications that couldn't be auto-verified by work-email domain match
// land here — see POST /investor/apply for the hybrid verification logic.

function InvestorAppCard({ app, onAction }: { app: any; onAction: () => void }) {
  const [confirming, setConfirming] = useState<"approved" | "rejected" | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const reviewMutation = useMutation({
    mutationFn: (body: { decision: string; rejection_reason?: string }) =>
      apiClient.post(`/admin/investor-applications/${app.id}/review`, body),
    onSuccess: (_, vars) => {
      toast({
        title: vars.decision === "approved" ? "Investor Verified" : "Application Rejected",
        description: vars.decision === "approved"
          ? `${app.full_name} is now a verified investor.`
          : "The applicant has been notified.",
      });
      queryClient.invalidateQueries({ queryKey: ["investorApplications"] });
      onAction();
    },
    onError: (err: any) => {
      toast({ title: "Action Failed", description: err.detail || err.message, variant: "destructive" });
    },
  });

  return (
    <Card className={cn(
      "p-5 border transition-all",
      app.status === "pending" ? "border-brand-200/60 bg-brand-50/30 dark:bg-brand-950/10" : "border-border"
    )}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center font-bold text-primary shrink-0">
            {app.full_name?.[0] || "?"}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-bold text-base">{app.full_name}</p>
              <StatusBadge label={app.status} />
            </div>
            <p className="text-sm text-muted-foreground">{app.work_email}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {app.firm_name}{app.title ? ` · ${app.title}` : ""} · Applied {new Date(app.created_at).toLocaleDateString()}
            </p>
            {app.linkedin_url && (
              <a href={app.linkedin_url} target="_blank" rel="noopener noreferrer" className="text-primary text-xs underline mt-1 inline-block">
                View LinkedIn →
              </a>
            )}
            {app.rejection_reason && (
              <div className="mt-2 p-2 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 text-red-700 text-xs">
                <strong>Rejection reason:</strong> {app.rejection_reason}
              </div>
            )}
          </div>
        </div>

        {app.status === "pending" && (
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="outline"
              className="border-green-300 text-green-700 hover:bg-green-50"
              onClick={() => setConfirming("approved")}
              disabled={reviewMutation.isPending}>
              <CheckCircle className="h-4 w-4 mr-1" /> Approve
            </Button>
            <Button size="sm" variant="outline"
              className="border-red-300 text-red-700 hover:bg-red-50"
              onClick={() => setConfirming("rejected")}
              disabled={reviewMutation.isPending}>
              <XCircle className="h-4 w-4 mr-1" /> Reject
            </Button>
          </div>
        )}
      </div>

      {confirming === "rejected" && (
        <div className="mt-4 pt-4 border-t space-y-3">
          <p className="text-sm font-semibold text-red-600">Provide rejection reason (optional):</p>
          <textarea
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="e.g. Couldn't confirm firm affiliation..."
            rows={3}
            className="w-full text-sm p-3 rounded-lg border border-input bg-background resize-none focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button size="sm" variant="destructive" disabled={reviewMutation.isPending}
              onClick={() => reviewMutation.mutate({ decision: "rejected", rejection_reason: rejectionReason || undefined })}>
              {reviewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Confirm Rejection
            </Button>
          </div>
        </div>
      )}

      {confirming === "approved" && (
        <div className="mt-4 pt-4 border-t space-y-3">
          <p className="text-sm font-semibold text-green-700">
            Verify <strong>{app.full_name}</strong>? They will immediately gain deal-flow access.
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white" disabled={reviewMutation.isPending}
              onClick={() => reviewMutation.mutate({ decision: "approved" })}>
              {reviewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              <CheckCircle2 className="h-4 w-4 mr-1" /> Confirm Approval
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ── Error Log Card ──────────────────────────────────────────────────────────────
// Captured failures from founder-facing features — see
// app/services/error_log_service.py and the global exception handler in main.py.

function ErrorLogCard({ log, onAction }: { log: any; onAction: () => void }) {
  const [showDetail, setShowDetail] = useState(false);
  const { toast } = useToast();

  const resolveMutation = useMutation({
    mutationFn: () => apiClient.patch(`/admin/error-logs/${log.id}/resolve`, {}),
    onSuccess: () => {
      toast({ title: "Marked resolved" });
      onAction();
    },
    onError: (err: any) => {
      toast({ title: "Action failed", description: err.detail || err.message, variant: "destructive" });
    },
  });

  return (
    <Card className={cn(
      "p-5 border transition-all",
      !log.resolved ? "border-red-200/60 bg-red-50/30 dark:bg-red-950/10" : "border-border opacity-70"
    )}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="h-10 w-10 rounded-[8px] bg-red-500/10 flex items-center justify-center shrink-0">
            <AlertOctagon className="h-5 w-5 text-red-500" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                {log.feature}
              </span>
              {!log.resolved && <StatusBadge label="pending" />}
            </div>
            <p className="text-sm font-medium mt-1.5 break-words">{log.message}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {log.user_email || "Unknown user"} · {new Date(log.created_at).toLocaleString()}
            </p>
            {log.detail && (
              <button
                onClick={() => setShowDetail((s) => !s)}
                className="text-xs text-primary underline mt-1.5 inline-block"
              >
                {showDetail ? "Hide" : "Show"} details
              </button>
            )}
            {showDetail && log.detail && (
              <pre className="mt-2 p-2 rounded-lg bg-muted/60 text-[11px] leading-relaxed overflow-x-auto max-h-48 whitespace-pre-wrap break-words">
                {log.detail}
              </pre>
            )}
          </div>
        </div>

        {!log.resolved && (
          <Button size="sm" variant="outline" className="shrink-0"
            disabled={resolveMutation.isPending}
            onClick={() => resolveMutation.mutate()}>
            {resolveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Resolve"}
          </Button>
        )}
      </div>
    </Card>
  );
}

// ── Main Admin Dashboard ───────────────────────────────────────────────────────

// ── Data room funnel (did shared links lead to meetings?) ─────────────────────
function DataroomFunnelCard() {
  const { data, isLoading, isError } = useQuery({ queryKey: ["admin-dataroom-funnel"], queryFn: () => dataroomFunnel(30), staleTime: 300_000 });
  if (isError) return null;
  const pct = (n: number) => (data && data.links ? `${Math.round((100 * n) / data.links)}%` : "–");
  const steps = data ? [
    { label: "Links sent", value: data.links, sub: `${data.founders} founders` },
    { label: "Opened in 7 days", value: data.opened_7d, sub: pct(data.opened_7d) },
    { label: "Read 60%+", value: data.deep_read, sub: pct(data.deep_read) },
    { label: "Asked a question", value: data.asked, sub: pct(data.asked) },
    { label: "Meeting or later", value: data.meetings, sub: pct(data.meetings) },
  ] : [];
  return (
    <Card className="p-5 space-y-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Data rooms, last 30 days</span>
        {data && <span className="text-xs text-muted-foreground ml-auto">
          {data.team_links} forwarded to colleagues · {data.followed_up} followed up · {data.ai_answers} AI answers ({data.ai_corrected} corrected)
          {data.stuck_docs > 0 && <span className="text-red-600 font-semibold"> · {data.stuck_docs} documents stuck preparing</span>}
        </span>}
      </div>
      {isLoading ? <div className="h-12 rounded bg-muted animate-pulse" /> : (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {steps.map((s) => (
            <div key={s.label}>
              <p className="text-xl font-bold">{s.value}</p>
              <p className="text-xs">{s.label}</p>
              <p className="text-[11px] text-muted-foreground">{s.sub}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function AdminDashboardPage() {
  const { toast } = useToast();

  const [invModal, setInvModal] = useState<any>(null); // null = closed, {} = new, {...} = edit
  const [invForm, setInvForm] = useState<any>({});
  const [seedLoading, setSeedLoading] = useState(false);

  const [testModal, setTestModal] = useState<any>(null); // null = closed, {} = new, {...} = edit
  const [testForm, setTestForm] = useState<any>({});

  const { data: testimonialsList, isError: testimonialsError, refetch: refetchTestimonials } = useQuery({
    queryKey: ["adminTestimonials"],
    queryFn: () => apiClient.get<any[]>("/testimonials"),
    staleTime: 30_000,
    retry: false,
  });

  const [eventModal, setEventModal] = useState<any>(null); // null = closed, {} = new, {...} = edit
  const [eventForm, setEventForm] = useState<any>({});

  const { data: eventsList, isError: eventsError, refetch: refetchEvents } = useQuery({
    queryKey: ["adminEvents"],
    queryFn: () => apiClient.get<any[]>("/networking-events"),
    staleTime: 30_000,
    retry: false,
  });

  const { data: stats, isLoading: statsLoading, error: statsError, refetch: refetchStats } = useQuery({
    queryKey: ["adminStats"],
    queryFn: () => apiClient.get<any>("/admin/stats"),
  });

  const { data: allUsers, isLoading: usersLoading } = useQuery({
    queryKey: ["adminUsers"],
    queryFn: () => apiClient.get<any[]>("/admin/users"),
  });

  const {
    data: loginHistory,
    isLoading: loginHistoryLoading,
    isError: loginHistoryError,
    refetch: refetchLoginHistory,
  } = useQuery({
    queryKey: ["adminLoginHistory"],
    queryFn: async () => {
      const { data: entries, error } = await supabase
        .from("login_history")
        .select("id, user_id, provider, signed_in_at")
        .order("signed_in_at", { ascending: false })
        .limit(100);
      if (error) throw error;

      const userIds = Array.from(new Set((entries ?? [])
        .map((entry) => entry.user_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)));
      if (userIds.length === 0) return [];

      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, email, full_name")
        .in("id", userIds);
      if (profilesError) throw profilesError;

      const profilesById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
      return (entries ?? []).map((entry) => ({
        ...entry,
        profile: profilesById.get(entry.user_id),
      }));
    },
    staleTime: 30_000,
    retry: false,
  });

  const { data: applications, isLoading: appsLoading, refetch: refetchApps } = useQuery({
    queryKey: ["advisorApplications"],
    queryFn: () => apiClient.get<any[]>("/admin/advisor-applications"),
  });

  const { data: dealsQueueData, isLoading: dealsQueueLoading, refetch: refetchDealsQueue } = useQuery({
    queryKey: ["marketIntelDealsQueue"],
    queryFn: () => apiClient.get<{ items: any[]; total: number }>("/admin/deals?limit=200"),
  });

  const { data: investorApplications, isLoading: investorAppsLoading, refetch: refetchInvestorApps } = useQuery({
    queryKey: ["investorApplications"],
    queryFn: () => apiClient.get<any[]>("/admin/investor-applications"),
  });

  const { data: errorLogs, isLoading: errorLogsLoading, refetch: refetchErrorLogs } = useQuery({
    queryKey: ["adminErrorLogs"],
    queryFn: () => apiClient.get<any[]>("/admin/error-logs"),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const { data: enginesData, isLoading: enginesLoading, refetch: refetchEngines } = useQuery({
    queryKey: ["adminEngines"],
    queryFn: () => apiClient.get<any>("/admin/engines"),
    staleTime: 60_000,
  });

  const { data: auditData, isLoading: auditLoading, isError: auditError } = useQuery({
    queryKey: ["adminAudit"],
    queryFn: () => apiClient.get<any>("/admin/audit"),
    staleTime: 60_000,
    retry: false,
  });

  const { data: investorsList, isError: investorsListError, refetch: refetchInvestors } = useQuery({
    queryKey: ["adminInvestors"],
    queryFn: () => apiClient.get<any[]>("/admin/investors"),
    staleTime: 30_000,
    retry: false,
  });

  const pendingApps = applications?.filter((a) => a.status === "pending") || [];
  const pendingInvestorApps = investorApplications?.filter((a) => a.status === "pending") || [];
  const dealsQueue = dealsQueueData?.items || [];
  const pendingDeals = dealsQueue.filter((d) => d.submission_status === "pending_review");
  const unresolvedErrorLogs = errorLogs?.filter((e) => !e.resolved) || [];
  const engines = enginesData?.engines || [];
  const criticalEngines = engines.filter((e: any) => e.status === "critical").length;
  const warningEngines = engines.filter((e: any) => e.status === "warning").length;

  const handleSeedInvestors = async () => {
    setSeedLoading(true);
    try {
      const res = await apiClient.post<any>("/admin/investors/seed", {});
      toast({ title: res.message });
      refetchInvestors();
    } catch (e: any) {
      toast({ title: "Seed failed", description: e.message, variant: "destructive" });
    } finally {
      setSeedLoading(false);
    }
  };

  const handleSaveInvestor = async () => {
    try {
      if (invModal?.id) {
        await apiClient.patch(`/admin/investors/${invModal.id}`, invForm);
        toast({ title: "Investor updated" });
      } else {
        await apiClient.post("/admin/investors", invForm);
        toast({ title: "Investor created" });
      }
      setInvModal(null);
      refetchInvestors();
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    }
  };

  const handleDeleteInvestor = async (id: string) => {
    if (!confirm("Remove this investor listing?")) return;
    try {
      await apiClient.delete(`/admin/investors/${id}`);
      toast({ title: "Investor removed" });
      refetchInvestors();
    } catch (e: any) {
      toast({ title: "Delete failed", description: e.message, variant: "destructive" });
    }
  };

  const handleSaveTestimonial = async () => {
    try {
      if (testModal?.id) {
        await apiClient.put(`/testimonials/${testModal.id}`, testForm);
        toast({ title: "Testimonial updated" });
      } else {
        await apiClient.post("/testimonials", testForm);
        toast({ title: "Testimonial created" });
      }
      setTestModal(null);
      refetchTestimonials();
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    }
  };

  const handleDeleteTestimonial = async (id: string) => {
    if (!confirm("Remove this testimonial?")) return;
    try {
      await apiClient.delete(`/testimonials/${id}`);
      toast({ title: "Testimonial removed" });
      refetchTestimonials();
    } catch (e: any) {
      toast({ title: "Delete failed", description: e.message, variant: "destructive" });
    }
  };

  const handleSaveEvent = async () => {
    try {
      if (eventModal?.id) {
        await apiClient.put(`/networking-events/${eventModal.id}`, eventForm);
        toast({ title: "Event updated" });
      } else {
        await apiClient.post("/networking-events", eventForm);
        toast({ title: "Event created" });
      }
      setEventModal(null);
      refetchEvents();
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    }
  };

  const handleDeleteEvent = async (id: string) => {
    if (!confirm("Remove this networking event?")) return;
    try {
      await apiClient.delete(`/networking-events/${id}`);
      toast({ title: "Event removed" });
      refetchEvents();
    } catch (e: any) {
      toast({ title: "Delete failed", description: e.message, variant: "destructive" });
    }
  };

  if (statsError) {
    // Only a real 403 from the backend means "you're not an admin" — anything
    // else (network blip, timeout, 500) is a transient failure and should say
    // so, not tell a genuine admin they lack permission (that was happening:
    // every fetch error rendered this same "Access Denied" message).
    const isForbidden = (statsError as any)?.status_code === 403;
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center p-8">
        <div className="h-16 w-16 rounded-[8px] bg-red-500/10 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="h-8 w-8 text-red-500" />
        </div>
        <h2 className="text-xl font-bold">{isForbidden ? "Access Denied" : "Couldn't load admin dashboard"}</h2>
        <p className="text-muted-foreground mt-2 max-w-sm">
          {isForbidden
            ? "You must be logged in as an Admin to view this page."
            : (statsError as any)?.detail || "Something went wrong loading admin data. This is usually temporary."}
        </p>
        {!isForbidden && (
          <Button variant="outline" className="mt-4" onClick={() => refetchStats()}>
            Try again
          </Button>
        )}
      </div>
    );
  }

  const statCards = [
    { label: "Total Users", value: stats?.total_users ?? "—", icon: Users, color: "text-blue-500" },
    { label: "Decks Analyzed", value: stats?.total_decks_analyzed ?? "—", icon: FileText, color: "text-purple-500" },
    { label: "Simulations Run", value: stats?.total_simulations ?? "—", icon: Shield, color: "text-green-500" },
    {
      label: "Est. LLM Cost",
      value: stats ? `$${((stats.llm_cost_by_module?.decks ?? 0) + (stats.llm_cost_by_module?.simulation ?? 0)).toFixed(2)}` : "—",
      icon: DollarSign,
      color: "text-brand-500",
    },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-in fade-in pb-12">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold flex items-center gap-2">
            <Shield className="h-7 w-7 text-primary" /> Admin Console
          </h1>
          <p className="text-muted-foreground mt-1">Platform management · Decision engines · Advisor approvals</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => { refetchStats(); refetchApps(); refetchEngines(); }} className="gap-2">
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {/* Alert banners */}
      {pendingApps.length > 0 && (
        <div className="p-4 rounded-[8px] bg-brand-500/10 border border-brand-300 flex items-center gap-3">
          <Clock className="h-5 w-5 text-brand-600 shrink-0" />
          <p className="text-sm font-semibold text-brand-700">
            {pendingApps.length} advisor application{pendingApps.length > 1 ? "s" : ""} awaiting your review
          </p>
          <Button size="sm" variant="outline" className="ml-auto border-brand-300 text-brand-700 hover:bg-brand-50"
            onClick={() => document.getElementById("advisors-tab")?.click()}>
            Review Now →
          </Button>
        </div>
      )}
      {criticalEngines > 0 && (
        <div className="p-4 rounded-[8px] bg-red-500/10 border border-red-300 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-red-600 shrink-0" />
          <p className="text-sm font-semibold text-red-700">
            {criticalEngines} engine{criticalEngines > 1 ? "s are" : " is"} in critical state — action required
          </p>
          <Button size="sm" variant="outline" className="ml-auto border-red-300 text-red-700 hover:bg-red-50"
            onClick={() => document.getElementById("engines-tab")?.click()}>
            View Engines →
          </Button>
        </div>
      )}

      {/* Stats grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((stat) => (
          <Card key={stat.label} className="p-5">
            <div className="flex items-center gap-2 mb-3">
              <stat.icon className={cn("h-4 w-4", stat.color)} />
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{stat.label}</span>
            </div>
            {statsLoading ? (
              <div className="h-8 w-16 rounded bg-muted animate-pulse" />
            ) : (
              <span className="font-sans text-2xl font-bold">{stat.value}</span>
            )}
          </Card>
        ))}
      </div>

      <DataroomFunnelCard />

      {/* Tabs */}
      <Tabs defaultValue="engines">
        <div className="overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0">
        <TabsList className="h-11 w-max">
          <TabsTrigger value="engines" id="engines-tab" className="gap-2 relative">
            <Settings className="h-4 w-4" />
            Decision Engines
            {(criticalEngines + warningEngines) > 0 && (
              <span className={cn(
                "h-5 w-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center",
                criticalEngines > 0 ? "bg-red-500" : "bg-brand-500"
              )}>
                {criticalEngines + warningEngines}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="advisors" id="advisors-tab" className="gap-2 relative">
            Advisor Applications
            {pendingApps.length > 0 && (
              <span className="h-5 w-5 rounded-full bg-brand-500 text-white text-[10px] font-bold flex items-center justify-center">
                {pendingApps.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="investor-apps" id="investor-apps-tab" className="gap-2 relative">
            Investor Applications
            {pendingInvestorApps.length > 0 && (
              <span className="h-5 w-5 rounded-full bg-brand-500 text-white text-[10px] font-bold flex items-center justify-center">
                {pendingInvestorApps.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="deal-verification" id="deal-verification-tab" className="gap-2 relative">
            Deal Verification
            {pendingDeals.length > 0 && (
              <span className="h-5 w-5 rounded-full bg-brand-500 text-white text-[10px] font-bold flex items-center justify-center">
                {pendingDeals.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="errors" id="errors-tab" className="gap-2 relative">
            <AlertOctagon className="h-4 w-4" />
            Errors
            {unresolvedErrorLogs.length > 0 && (
              <span className="h-5 w-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                {unresolvedErrorLogs.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="users">All Users</TabsTrigger>
          <TabsTrigger value="login-history" className="gap-2">
            <Clock className="h-4 w-4" /> Login history
          </TabsTrigger>
          <TabsTrigger value="audit">Audit</TabsTrigger>
          <TabsTrigger value="intel-directory" id="intel-directory-tab" className="gap-2 relative font-semibold text-primary">
            <Gem className="h-4 w-4 text-brand-500" />
            Intelligence Directory
          </TabsTrigger>
          <TabsTrigger value="investors">Legacy Listings</TabsTrigger>
          <TabsTrigger value="testimonials" className="gap-2">
            <Star className="h-4 w-4" /> Testimonials
          </TabsTrigger>
          <TabsTrigger value="events" className="gap-2">
            <Calendar className="h-4 w-4" /> VC Events
          </TabsTrigger>
          <TabsTrigger value="marketplace" className="gap-2">
            <Building2 className="h-4 w-4" /> Marketplace
          </TabsTrigger>
          <TabsTrigger value="payments" className="gap-2">Payments</TabsTrigger>
          <TabsTrigger value="whatsapp" className="gap-2">WhatsApp</TabsTrigger>
          <TabsTrigger value="health" className="gap-2">Health</TabsTrigger>
        </TabsList>
        </div>

        {/* ── DECISION ENGINES ── */}
        <TabsContent value="engines" className="mt-6">
          {enginesLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
            <>
              {/* Summary row */}
              <div className="flex items-center gap-4 mb-5 p-4 rounded-[8px] bg-muted/40 border">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                  <span className="text-sm font-semibold">{engines.filter((e: any) => e.status === "healthy").length} healthy</span>
                </div>
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-brand-500" />
                  <span className="text-sm font-semibold">{warningEngines} warning</span>
                </div>
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-red-500" />
                  <span className="text-sm font-semibold">{criticalEngines} critical</span>
                </div>
                {enginesData?.generated_at && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    Updated {new Date(enginesData.generated_at).toLocaleTimeString()}
                  </span>
                )}
              </div>

              {/* Engine cards grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {engines.map((engine: any) => (
                  <EngineCard key={engine.id} engine={engine} />
                ))}
              </div>
            </>
          )}
        </TabsContent>

        {/* ── ADVISOR APPLICATIONS ── */}
        <TabsContent value="advisors" className="mt-6 space-y-4">
          {appsLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : !applications?.length ? (
            <Card className="p-8 text-center">
              <CheckCircle className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No advisor applications yet.</p>
            </Card>
          ) : (
            <>
              {pendingApps.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-brand-600"><Hourglass className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle" />Pending Review ({pendingApps.length})</p>
                  {pendingApps.map((app) => (
                    <AdvisorAppCard key={app.id} app={app} onAction={refetchApps} />
                  ))}
                </div>
              )}
              {applications?.filter((a) => a.status !== "pending").length > 0 && (
                <div className="space-y-3 mt-6">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Previous Decisions</p>
                  {applications?.filter((a) => a.status !== "pending").map((app) => (
                    <AdvisorAppCard key={app.id} app={app} onAction={refetchApps} />
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ── INVESTOR APPLICATIONS ── */}
        {/* Only the manual-review fallback lands here — auto-verified investors
            (matched to an existing InvestorListing's work-email domain) never
            appear in this queue. */}
        <TabsContent value="investor-apps" className="mt-6 space-y-4">
          {investorAppsLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : !investorApplications?.length ? (
            <Card className="p-8 text-center">
              <CheckCircle className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No investor applications need review — auto-verified investors don't show up here.</p>
            </Card>
          ) : (
            <>
              {pendingInvestorApps.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-brand-600"><Hourglass className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle" />Pending Review ({pendingInvestorApps.length})</p>
                  {pendingInvestorApps.map((app) => (
                    <InvestorAppCard key={app.id} app={app} onAction={refetchInvestorApps} />
                  ))}
                </div>
              )}
              {investorApplications?.filter((a) => a.status !== "pending").length > 0 && (
                <div className="space-y-3 mt-6">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Previous Decisions</p>
                  {investorApplications?.filter((a) => a.status !== "pending").map((app) => (
                    <InvestorAppCard key={app.id} app={app} onAction={refetchInvestorApps} />
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ── MARKET INTEL DEAL VERIFICATION (V2) ── */}
        {/* Founder self-reports and cron_deals.py's auto-flagged outliers (future-dated,
            thin extraction, out-of-bounds amount) land in pending_review. Approving/
            rejecting here is the only thing that changes what shows on the public
            Market Intelligence deal feed. */}
        <TabsContent value="deal-verification" className="mt-6 space-y-4">
          {dealsQueueLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : !dealsQueue.length ? (
            <Card className="p-8 text-center">
              <CheckCircle className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No deals need review — nothing self-reported or auto-flagged yet.</p>
            </Card>
          ) : (
            <>
              {pendingDeals.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-brand-600"><Hourglass className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle" />Pending Review ({pendingDeals.length})</p>
                  {pendingDeals.map((deal) => (
                    <DealReviewCard key={deal.id} deal={deal} onAction={refetchDealsQueue} />
                  ))}
                </div>
              )}
              {dealsQueue.filter((d) => d.submission_status !== "pending_review").length > 0 && (
                <div className="space-y-3 mt-6">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Previous Decisions</p>
                  {dealsQueue.filter((d) => d.submission_status !== "pending_review").map((deal) => (
                    <DealReviewCard key={deal.id} deal={deal} onAction={refetchDealsQueue} />
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ── ERROR LOGS ── */}
        {/* Failures from founder-facing features — deck analysis, simulation,
            Agent0, and any unhandled 500 on a non-admin route (global exception
            handler in main.py). Not every backend error, just the ones that hit
            a founder's flow. */}
        <TabsContent value="errors" className="mt-6 space-y-4">
          {errorLogsLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : !errorLogs?.length ? (
            <Card className="p-8 text-center">
              <CheckCircle className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No errors logged — founder-facing features are running clean.</p>
            </Card>
          ) : (
            <>
              {unresolvedErrorLogs.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-red-600"><AlertCircle className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle" />Unresolved ({unresolvedErrorLogs.length})</p>
                  {unresolvedErrorLogs.map((log) => (
                    <ErrorLogCard key={log.id} log={log} onAction={refetchErrorLogs} />
                  ))}
                </div>
              )}
              {errorLogs?.filter((e) => e.resolved).length > 0 && (
                <div className="space-y-3 mt-6">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Resolved</p>
                  {errorLogs?.filter((e) => e.resolved).map((log) => (
                    <ErrorLogCard key={log.id} log={log} onAction={refetchErrorLogs} />
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ── ALL USERS ── */}
        <TabsContent value="users" className="mt-6">
          {usersLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : !allUsers?.length ? (
            <Card className="p-8 text-center">
              <p className="text-muted-foreground">No users found.</p>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/30">
                      <th className="text-left p-4 text-xs font-bold uppercase tracking-wide text-muted-foreground">User</th>
                      <th className="text-left p-4 text-xs font-bold uppercase tracking-wide text-muted-foreground">Role</th>
                      <th className="text-left p-4 text-xs font-bold uppercase tracking-wide text-muted-foreground">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {allUsers.map((user) => (
                      <tr key={user.id} className="hover:bg-muted/20 transition-colors">
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center font-bold text-primary text-xs">
                              {user.email?.[0]?.toUpperCase()}
                            </div>
                            <span className="text-muted-foreground">{user.email}</span>
                          </div>
                        </td>
                        <td className="p-4"><StatusBadge label={user.role} /></td>
                        <td className="p-4 text-muted-foreground">
                          {user.created_at ? new Date(user.created_at).toLocaleDateString() : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </TabsContent>

        {/* ── Login history ─────────────────────────────────────────────── */}
        <TabsContent value="login-history" className="mt-6">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-4 border-b border-border p-5">
              <h2 className="font-sans text-lg font-bold">Recent successful sign-ins</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Refresh login history"
                title="Refresh login history"
                disabled={loginHistoryLoading}
                onClick={() => void refetchLoginHistory()}
              >
                <RefreshCw className={cn("h-4 w-4", loginHistoryLoading && "animate-spin")} />
              </Button>
            </div>
            {loginHistoryError ? (
              <div className="p-8 text-center text-sm text-destructive">Couldn’t load login history.</div>
            ) : loginHistoryLoading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : !loginHistory?.length ? (
              <div className="p-8 text-center text-sm text-muted-foreground">No successful sign-ins recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/30">
                      <th className="p-4 text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">Name</th>
                      <th className="p-4 text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">Email</th>
                      <th className="p-4 text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">Provider</th>
                      <th className="p-4 text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">Signed in</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {loginHistory.map((entry: any) => (
                      <tr key={entry.id} className="hover:bg-muted/20 transition-colors">
                        <td className="p-4 font-medium">{entry.profile?.full_name || entry.user_id}</td>
                        <td className="p-4 text-muted-foreground">{entry.profile?.email || "—"}</td>
                        <td className="p-4 capitalize">{entry.provider || "unknown"}</td>
                        <td className="p-4 text-muted-foreground">
                          {entry.signed_in_at ? new Date(entry.signed_in_at).toLocaleString() : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* ── Audit Tab ─────────────────────────────────────────────────── */}
        <TabsContent value="audit" className="mt-6 space-y-6">
          {auditError ? (
            <div className="text-center py-12 text-destructive">Couldn't load audit data — try refreshing the page.</div>
          ) : auditLoading || !auditData ? (
            <div className="text-center py-12 text-muted-foreground">Loading audit data...</div>
          ) : (
            <>
              {/* Bounce Rate Banner */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Card className="p-5 text-center border-red-200 bg-red-50 dark:bg-red-500/10">
                  <p className="text-3xl font-bold text-red-600">{auditData.bounce_rate}%</p>
                  <p className="text-xs font-semibold text-red-600 uppercase tracking-wider mt-1">Bounce Rate</p>
                  <p className="text-xs text-muted-foreground mt-1">{auditData.bounced_users} founders did nothing after signup</p>
                </Card>
                <Card className="p-5 text-center">
                  <p className="text-3xl font-bold">{auditData.total_founders}</p>
                  <p className="text-xs font-semibold uppercase tracking-wider mt-1 text-muted-foreground">Total Founders</p>
                </Card>
                <Card className="p-5 text-center">
                  <p className="text-3xl font-bold text-emerald-600">{auditData.total_active_users}</p>
                  <p className="text-xs font-semibold uppercase tracking-wider mt-1 text-muted-foreground">Active Users</p>
                  <p className="text-xs text-muted-foreground mt-1">Founders with &gt;30s activity</p>
                </Card>
                <Card className="p-5 text-center">
                  <p className="text-3xl font-bold text-primary">${auditData.earnings?.estimated_revenue_usd?.toFixed(2) || "0.00"}</p>
                  <p className="text-xs font-semibold uppercase tracking-wider mt-1 text-muted-foreground">Est. Revenue</p>
                  <p className="text-xs text-muted-foreground mt-1">{auditData.earnings?.total_credits_sold || 0} credits sold</p>
                </Card>
              </div>

              {/* User Flow */}
              <Card className="p-6">
                <h3 className="font-sans font-bold text-lg mb-4">User Flow Funnel</h3>
                <div className="space-y-3">
                  {(auditData.user_flow || []).map((step: any, i: number) => (
                    <div key={i} className="flex items-center gap-4">
                      <div className="w-32 text-sm font-medium shrink-0">{step.step}</div>
                      <div className="flex-1 bg-muted rounded-full h-6 relative overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-500"
                          style={{ width: `${step.pct}%` }}
                        />
                      </div>
                      <div className="w-24 text-right text-sm">
                        <span className="font-bold">{step.users}</span>
                        <span className="text-muted-foreground ml-1">({step.pct}%)</span>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Module Success + Credits Used */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card className="p-6">
                  <h3 className="font-sans font-bold text-lg mb-4">Module Success Rates</h3>
                  <div className="space-y-4">
                    {(auditData.module_success || []).map((mod: any) => (
                      <div key={mod.module}>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="font-medium">{mod.module}</span>
                          <span className={`font-bold ${mod.success_rate >= 80 ? "text-emerald-600" : mod.success_rate >= 50 ? "text-brand-600" : "text-red-600"}`}>
                            {mod.success_rate}%
                          </span>
                        </div>
                        <div className="w-full bg-muted rounded-full h-2">
                          <div
                            className={`h-full rounded-full ${mod.success_rate >= 80 ? "bg-emerald-500" : mod.success_rate >= 50 ? "bg-brand-500" : "bg-red-500"}`}
                            style={{ width: `${mod.success_rate}%` }}
                          />
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">{mod.successful} / {mod.total_attempts} completed</p>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card className="p-6">
                  <h3 className="font-sans font-bold text-lg mb-4">Credits Burned by Feature</h3>
                  <div className="space-y-2">
                    {Object.entries(auditData.earnings?.credits_by_feature || {}).map(([feature, amount]) => (
                      <div key={feature} className="flex justify-between items-center py-1.5 border-b border-border/50 last:border-0">
                        <span className="text-sm capitalize">{feature.replace("_", " ")}</span>
                        <span className="font-bold text-sm">{amount as number} credits</span>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              {/* Recent Errors */}
              {(auditData.recent_errors || []).length > 0 && (
                <Card className="p-6 border-red-200 dark:border-red-500/30">
                  <h3 className="font-sans font-bold text-lg mb-4 flex items-center gap-2 text-red-600">
                    <AlertOctagon className="h-5 w-5" /> Recent Error Codes
                  </h3>
                  <div className="space-y-2">
                    {auditData.recent_errors.map((err: any, i: number) => (
                      <div key={i} className="flex items-start gap-3 p-3 bg-red-50 dark:bg-red-500/10 rounded-lg text-sm">
                        <span className="font-mono font-bold text-red-600 shrink-0">{err.code}</span>
                        <span className="text-muted-foreground">{err.module} · {err.detail}</span>
                        <span className="ml-auto text-xs text-muted-foreground shrink-0">{new Date(err.timestamp).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </>
          )}
        </TabsContent>

        {/* ── Investor Intelligence Directory (Canonical) ────────────────── */}
        <TabsContent value="intel-directory" className="mt-6">
          <AdminInvestorIntelligenceDirectory />
        </TabsContent>

        {/* ── Investors Tab (Legacy) ──────────────────────────────────────── */}
        <TabsContent value="investors" className="mt-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-sans font-bold text-xl">Investor Database</h2>
              <p className="text-muted-foreground text-sm">{(investorsList || []).length} listings in DB</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={handleSeedInvestors} disabled={seedLoading} size="sm">
                {seedLoading ? "Seeding..." : "Seed DB from Static"}
              </Button>
              <Button onClick={() => { setInvForm({ category: "vcs", founder_type_focus: ["for_profit"], stage_focus: [], sector_focus_json: [], geography_focus: [], portfolio_companies: [] }); setInvModal({}); }} size="sm">
                <PlusCircle className="h-4 w-4 mr-2" /> Add Investor
              </Button>
            </div>
          </div>

          {investorsListError ? (
            <Card className="p-12 text-center">
              <Building2 className="h-12 w-12 mx-auto mb-4 text-destructive opacity-60" />
              <h3 className="font-semibold text-lg mb-2">Couldn't load investors</h3>
              <p className="text-muted-foreground mb-4">Something went wrong fetching the list — try again.</p>
              <Button variant="outline" onClick={() => refetchInvestors()}>Retry</Button>
            </Card>
          ) : !(investorsList || []).length ? (
            <Card className="p-12 text-center">
              <Building2 className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-40" />
              <h3 className="font-semibold text-lg mb-2">No investors in database yet</h3>
              <p className="text-muted-foreground mb-4">Click "Seed DB from Static" to populate with 40+ curated investors, or add manually.</p>
              <Button onClick={handleSeedInvestors} disabled={seedLoading}>
                {seedLoading ? "Seeding..." : "Seed Investor Database"}
              </Button>
            </Card>
          ) : (
            <div className="space-y-2">
              {(investorsList || []).map((inv: any) => (
                <Card key={inv.id} className="p-4 flex items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="font-semibold text-sm">{inv.name}</span>
                      {inv.hidden_gem && <span className="text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded">Hidden Gem</span>}
                      <span className={`text-xs px-1.5 py-0.5 rounded ${inv.status === "open" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>{inv.status}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{inv.category} · {inv.amount_display} · {(inv.geography_focus || []).join(", ")}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setInvForm({...inv}); setInvModal(inv); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700" onClick={() => handleDeleteInvestor(inv.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* ── Add/Edit Modal ───────────────────────────────────────────── */}
          {invModal !== null && (
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <Card className="max-w-2xl w-full p-6 shadow-none max-h-[90vh] overflow-y-auto">
                <h2 className="font-sans font-bold text-xl mb-4">{invModal?.id ? "Edit Investor" : "Add New Investor"}</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div className="space-y-1">
                    <Label>Name *</Label>
                    <Input value={invForm.name || ""} onChange={e => setInvForm({...invForm, name: e.target.value})} placeholder="Fund/Investor name" />
                  </div>
                  <div className="space-y-1">
                    <Label>Organization</Label>
                    <Input value={invForm.organization || ""} onChange={e => setInvForm({...invForm, organization: e.target.value})} placeholder="Organization name" />
                  </div>
                  <div className="space-y-1">
                    <Label>Category</Label>
                    <select className="w-full h-10 rounded-md border bg-background px-3 text-sm" value={invForm.category || "vcs"} onChange={e => setInvForm({...invForm, category: e.target.value})}>
                      <option value="vcs">VC</option>
                      <option value="accelerators">Accelerator</option>
                      <option value="angels">Angel</option>
                      <option value="grants">Grant / Impact</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>Check Size (display)</Label>
                    <Input value={invForm.amount_display || ""} onChange={e => setInvForm({...invForm, amount_display: e.target.value})} placeholder="e.g. $100K – $500K" />
                  </div>
                  <div className="space-y-1 col-span-2">
                    <Label>Description</Label>
                    <Textarea value={invForm.description || ""} onChange={e => setInvForm({...invForm, description: e.target.value})} rows={3} />
                  </div>
                  <div className="space-y-1">
                    <Label>Website</Label>
                    <Input value={invForm.website || ""} onChange={e => setInvForm({...invForm, website: e.target.value})} placeholder="https://" />
                  </div>
                  <div className="space-y-1">
                    <Label>Contact Email</Label>
                    <Input value={invForm.contact_email || ""} onChange={e => setInvForm({...invForm, contact_email: e.target.value})} placeholder="pitch@fund.com" />
                  </div>
                  <div className="space-y-1">
                    <Label>Contact Name</Label>
                    <Input value={invForm.contact_name || ""} onChange={e => setInvForm({...invForm, contact_name: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <Label>Contact Title</Label>
                    <Input value={invForm.contact_title || ""} onChange={e => setInvForm({...invForm, contact_title: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <Label>LinkedIn URL</Label>
                    <Input value={invForm.linkedin_url || ""} onChange={e => setInvForm({...invForm, linkedin_url: e.target.value})} placeholder="https://linkedin.com/..." />
                  </div>
                  <div className="space-y-1">
                    <Label>Sectors (comma-separated)</Label>
                    <Input
                      value={(invForm.sector_focus_json || []).join(", ")}
                      onChange={e => setInvForm({...invForm, sector_focus_json: e.target.value.split(",").map((s: string) => s.trim()).filter(Boolean)})}
                      placeholder="Fintech, SaaS, Healthtech"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Stages (comma-separated)</Label>
                    <Input
                      value={(invForm.stage_focus || []).join(", ")}
                      onChange={e => setInvForm({...invForm, stage_focus: e.target.value.split(",").map((s: string) => s.trim()).filter(Boolean)})}
                      placeholder="Pre-Seed, Seed, Series A"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Geography (comma-separated)</Label>
                    <Input
                      value={(invForm.geography_focus || []).join(", ")}
                      onChange={e => setInvForm({...invForm, geography_focus: e.target.value.split(",").map((s: string) => s.trim()).filter(Boolean)})}
                      placeholder="Nigeria, Pan-Africa, Global"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Portfolio Companies (JSON)</Label>
                    <Input
                      value={JSON.stringify(invForm.portfolio_companies || [])}
                      onChange={e => { try { setInvForm({...invForm, portfolio_companies: JSON.parse(e.target.value)}); } catch {} }}
                      placeholder='[{"name":"Flutterwave","sector":"Fintech"}]'
                    />
                  </div>
                  <div className="flex items-center gap-3 col-span-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={!!invForm.hidden_gem} onChange={e => setInvForm({...invForm, hidden_gem: e.target.checked})} className="h-4 w-4" />
                      <span className="text-sm font-medium">Hidden Gem (lesser-known, highly active)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer ml-4">
                      <input type="checkbox" checked={!!invForm.ai_verified} onChange={e => setInvForm({...invForm, ai_verified: e.target.checked})} className="h-4 w-4" />
                      <span className="text-sm font-medium">AI Verified</span>
                    </label>
                  </div>
                </div>
                <div className="flex gap-3 justify-end">
                  <Button variant="outline" onClick={() => setInvModal(null)}>Cancel</Button>
                  <Button onClick={handleSaveInvestor} disabled={!invForm.name}>Save Investor</Button>
                </div>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* ── Testimonials Tab ─────────────────────────────────────────────── */}
        <TabsContent value="testimonials" className="mt-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-sans font-bold text-xl">Testimonials Database</h2>
              <p className="text-muted-foreground text-sm">{(testimonialsList || []).length} active testimonials</p>
            </div>
            <Button onClick={() => { setTestForm({ is_active: true }); setTestModal({}); }} size="sm">
              <PlusCircle className="h-4 w-4 mr-2" /> Add Testimonial
            </Button>
          </div>

          {testimonialsError ? (
            <Card className="p-12 text-center">
              <Star className="h-12 w-12 mx-auto mb-4 text-destructive opacity-60" />
              <h3 className="font-semibold text-lg mb-2">Couldn't load testimonials</h3>
              <p className="text-muted-foreground mb-4">Something went wrong fetching the list — try again.</p>
              <Button variant="outline" onClick={() => refetchTestimonials()}>Retry</Button>
            </Card>
          ) : !(testimonialsList || []).length ? (
            <Card className="p-12 text-center">
              <Star className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-40 animate-pulse text-accent" />
              <h3 className="font-semibold text-lg mb-2">No testimonials in database yet</h3>
              <p className="text-muted-foreground mb-4">Add your first testimonial to have it scroll beautifully on the landing page!</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(testimonialsList || []).map((t: any) => (
                <Card key={t.id} className="p-5 flex flex-col justify-between border hover:border-accent/40 transition-all duration-300">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        {t.image ? (
                          <img src={t.image} alt={t.name} className="h-10 w-10 rounded-full object-cover border border-border" />
                        ) : (
                          <div className="h-10 w-10 rounded-full bg-accent/10 flex items-center justify-center font-bold text-accent border border-accent/20">
                            {t.name?.[0] || "?"}
                          </div>
                        )}
                        <div>
                          <p className="font-bold text-sm">{t.name}</p>
                          <p className="text-xs text-muted-foreground">{t.role}</p>
                        </div>
                      </div>
                      <Badge variant={t.is_active ? "default" : "secondary"}>
                        {t.is_active ? "Active" : "Draft"}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground italic leading-relaxed">"{t.text}"</p>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-4 mt-4 border-t border-border/50">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setTestForm({...t}); setTestModal(t); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700" onClick={() => handleDeleteTestimonial(t.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* ── Testimonial Add/Edit Modal ─────────────────────────────────── */}
          {testModal !== null && (
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <Card className="max-w-md w-full p-6 shadow-none">
                <h2 className="font-sans font-bold text-xl mb-4">{testModal?.id ? "Edit Testimonial" : "Add Testimonial"}</h2>
                <div className="space-y-4 mb-6">
                  <div className="space-y-1">
                    <Label>Founder Name *</Label>
                    <Input value={testForm.name || ""} onChange={e => setTestForm({...testForm, name: e.target.value})} placeholder="e.g. Chidi Okafor" />
                  </div>
                  <div className="space-y-1">
                    <Label>Role / Company *</Label>
                    <Input value={testForm.role || ""} onChange={e => setTestForm({...testForm, role: e.target.value})} placeholder="e.g. CEO, AgriLink Kenya" />
                  </div>
                  <div className="space-y-1">
                    <Label>Testimonial Content *</Label>
                    <Textarea value={testForm.text || ""} onChange={e => setTestForm({...testForm, text: e.target.value})} rows={4} placeholder="Brutal check is exactly why it worked..." />
                  </div>
                  <div className="space-y-1">
                    <Label>Avatar Image URL (optional)</Label>
                    <Input value={testForm.image || ""} onChange={e => setTestForm({...testForm, image: e.target.value})} placeholder="https://images.unsplash.com/..." />
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" id="test-active" checked={!!testForm.is_active} onChange={e => setTestForm({...testForm, is_active: e.target.checked})} className="h-4 w-4" />
                    <Label htmlFor="test-active" className="cursor-pointer">Active (renders on landing page)</Label>
                  </div>
                </div>
                <div className="flex gap-3 justify-end">
                  <Button variant="outline" onClick={() => setTestModal(null)}>Cancel</Button>
                  <Button onClick={handleSaveTestimonial} disabled={!testForm.name || !testForm.role || !testForm.text}>Save Testimonial</Button>
                </div>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* ── VC Events Tab ────────────────────────────────────────────────── */}
        <TabsContent value="events" className="mt-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-sans font-bold text-xl">VC Events & Networking Database</h2>
              <p className="text-muted-foreground text-sm">{(eventsList || []).length} active Luma mixers/summits in the system</p>
            </div>
            <Button onClick={() => { setEventForm({ is_active: true, category: "mixer" }); setEventModal({}); }} size="sm">
              <PlusCircle className="h-4 w-4 mr-2" /> Add Event
            </Button>
          </div>

          {eventsError ? (
            <Card className="p-12 text-center">
              <Calendar className="h-12 w-12 mx-auto mb-4 text-destructive opacity-60" />
              <h3 className="font-semibold text-lg mb-2">Couldn't load events</h3>
              <p className="text-muted-foreground mb-4">Something went wrong fetching the list — try again.</p>
              <Button variant="outline" onClick={() => refetchEvents()}>Retry</Button>
            </Card>
          ) : !(eventsList || []).length ? (
            <Card className="p-12 text-center">
              <Calendar className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-40 animate-pulse text-accent" />
              <h3 className="font-semibold text-lg mb-2">No networking events in database</h3>
              <p className="text-muted-foreground mb-4">Add your first curated Luma event to help founders meet VCs in person.</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(eventsList || []).map((ev: any) => (
                <Card key={ev.id} className="p-5 flex flex-col justify-between border hover:border-accent/40 transition-all duration-300">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[10px] font-black uppercase tracking-wider bg-secondary/80 px-2 py-0.5 rounded mr-2">
                          {ev.category}
                        </span>
                        <h3 className="font-sans font-bold text-base mt-1 leading-tight">{ev.title}</h3>
                        <p className="text-xs text-muted-foreground mt-0.5">{ev.location}</p>
                      </div>
                      <Badge variant={ev.is_active ? "default" : "secondary"}>
                        {ev.is_active ? "Active" : "Draft"}
                      </Badge>
                    </div>

                    <div className="text-xs space-y-1.5 pt-1.5 border-t border-dashed border-border">
                      <p className="text-muted-foreground"><strong>Date:</strong> {ev.date_time}</p>
                      {ev.key_investors && <p className="text-muted-foreground"><strong>Investors:</strong> {ev.key_investors}</p>}
                      {ev.confirmed_attendees && <p className="text-muted-foreground"><strong>Attendees:</strong> {ev.confirmed_attendees}</p>}
                      <p className="text-muted-foreground"><strong>Link:</strong> <span className="text-primary hover:underline cursor-pointer" onClick={() => window.open(ev.link, "_blank")}>{ev.link}</span></p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-4 mt-4 border-t border-border/50">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEventForm({...ev}); setEventModal(ev); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700" onClick={() => handleDeleteEvent(ev.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* ── VC Event Add/Edit Modal ────────────────────────────────────── */}
          {eventModal !== null && (
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <Card className="max-w-lg w-full p-6 shadow-none max-h-[90vh] overflow-y-auto space-y-4">
                <h2 className="font-sans font-bold text-xl">{eventModal?.id ? "Edit VC Event" : "Add VC Event"}</h2>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label>Event Title *</Label>
                    <Input value={eventForm.title || ""} onChange={e => setEventForm({...eventForm, title: e.target.value})} placeholder="e.g. Lagos VC Speed Dating & Mixer" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Category *</Label>
                      <select 
                        value={eventForm.category || "mixer"} 
                        onChange={e => setEventForm({...eventForm, category: e.target.value})}
                        className="w-full h-10 rounded-[8px] border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="mixer">Mixer / Social</option>
                        <option value="pitch">Pitch / Speed Dating</option>
                        <option value="panel">Panel / Summit</option>
                        <option value="demo-day">Demo Day</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label>Date & Time *</Label>
                      <Input value={eventForm.date_time || ""} onChange={e => setEventForm({...eventForm, date_time: e.target.value})} placeholder="e.g. June 28, 2026, 5:30 PM WAT" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Location / Venue *</Label>
                    <Input value={eventForm.location || ""} onChange={e => setEventForm({...eventForm, location: e.target.value})} placeholder="e.g. Zone Tech Park, Gbagada, Lagos" />
                  </div>
                  <div className="space-y-1">
                    <Label>Key VCs Attending (comma-separated)</Label>
                    <Input value={eventForm.key_investors || ""} onChange={e => setEventForm({...eventForm, key_investors: e.target.value})} placeholder="e.g. TLcom Capital, Ventures Platform" />
                  </div>
                  <div className="space-y-1">
                    <Label>Confirmed High-Value Attendees (comma-separated)</Label>
                    <Input value={eventForm.confirmed_attendees || ""} onChange={e => setEventForm({...eventForm, confirmed_attendees: e.target.value})} placeholder="e.g. Emma Mwangi (AgriLink), Sarah Chen (Novastar)" />
                  </div>
                  <div className="space-y-1">
                    <Label>Registration Link *</Label>
                    <Input value={eventForm.link || ""} onChange={e => setEventForm({...eventForm, link: e.target.value})} placeholder="e.g. https://lu.ma/lagos-vc-speed-dating" />
                  </div>
                  <div className="space-y-1">
                    <Label>Strategy Tips for Founders</Label>
                    <Textarea value={eventForm.tips || ""} onChange={e => setEventForm({...eventForm, tips: e.target.value})} rows={3} placeholder="Prepare a 60s elevator pitch focused on CAC/LTV..." />
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <input type="checkbox" id="ev-active" checked={!!eventForm.is_active} onChange={e => setEventForm({...eventForm, is_active: e.target.checked})} className="h-4 w-4" />
                    <Label htmlFor="ev-active" className="cursor-pointer">Active / Visible to Founders</Label>
                  </div>
                </div>
                <div className="flex gap-3 justify-end pt-2 border-t">
                  <Button variant="outline" onClick={() => setEventModal(null)}>Cancel</Button>
                  <Button onClick={handleSaveEvent} disabled={!eventForm.title || !eventForm.location || !eventForm.link}>Save Event</Button>
                </div>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* ── Advisor Marketplace Tab ─────────────────────────────────────── */}
        <TabsContent value="payments" className="mt-6">
          <AdminPayments />
        </TabsContent>

        <TabsContent value="health" className="mt-6">
          <AdminHealth />
        </TabsContent>

        <TabsContent value="whatsapp" className="mt-6">
          <AdminWhatsApp />
        </TabsContent>

        <TabsContent value="marketplace" className="mt-6 space-y-6">
          <AdvisorMarketplacePanel />
        </TabsContent>

      </Tabs>
    </div>
  );
}

// ── Advisor Marketplace Admin Panel ───────────────────────────────────────────
function AdvisorMarketplacePanel() {
  const { data, isLoading } = useQuery({
    queryKey: ["adminMarketplace"],
    queryFn: () => apiClient.get<any>("/admin/advisor-marketplace"),
    staleTime: 60_000,
    retry: 1,
  });

  if (isLoading) {
    return <div className="flex items-center gap-3 text-muted-foreground p-6"><Loader2 className="h-5 w-5 animate-spin" /> Loading marketplace data…</div>;
  }

  const s = data?.summary || {};
  const advisors: any[] = data?.advisors || [];
  const requests: any[] = data?.recent_requests || [];
  const disputed: any[] = data?.disputed_requests || [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-sans font-bold text-xl">Advisor Marketplace</h2>
        <p className="text-muted-foreground text-sm">Real-time overview of advisor activity and revenue</p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Advisors", value: s.total_advisors ?? 0, icon: Users, color: "text-blue-500" },
          { label: "Total GMV", value: `$${(s.total_gmv ?? 0).toLocaleString()}`, icon: DollarSign, color: "text-green-500" },
          { label: "Active in Escrow", value: `$${(s.active_escrow ?? 0).toLocaleString()}`, icon: TrendingUp, color: "text-brand-500" },
          { label: "Disputes Open", value: s.disputed_requests ?? 0, icon: AlertTriangle, color: s.disputed_requests > 0 ? "text-red-500" : "text-muted-foreground" },
        ].map((c) => (
          <Card key={c.label} className="p-5">
            <div className="flex items-center gap-2 mb-2">
              <c.icon className={cn("h-4 w-4", c.color)} />
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{c.label}</span>
            </div>
            <span className="font-sans text-2xl font-bold">{c.value}</span>
          </Card>
        ))}
      </div>

      {/* Status breakdown */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Pending Review", value: s.pending_requests ?? 0, color: "text-brand-600" },
          { label: "Active Jobs", value: s.active_requests ?? 0, color: "text-blue-600" },
          { label: "Completed", value: s.completed_requests ?? 0, color: "text-green-600" },
          { label: "Total Requests", value: s.total_requests ?? 0, color: "text-muted-foreground" },
        ].map((c) => (
          <div key={c.label} className="p-3 rounded-lg border bg-muted/20 text-center">
            <p className={cn("text-xl font-black", c.color)}>{c.value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{c.label}</p>
          </div>
        ))}
      </div>

      {/* Disputed requests */}
      {disputed.length > 0 && (
        <Card className="p-5 border-red-200 dark:border-red-800">
          <h3 className="font-sans font-bold text-lg mb-3 flex items-center gap-2 text-red-600">
            <AlertTriangle className="h-5 w-5" /> Open Disputes ({disputed.length})
          </h3>
          <div className="space-y-3">
            {disputed.map((r: any) => (
              <div key={r.id} className="flex items-center justify-between p-3 bg-red-50 dark:bg-red-950/20 rounded-lg border border-red-200">
                <div>
                  <p className="text-sm font-semibold">{r.service_type || "Job"} — {r.status}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.dispute?.raised_by} · "{r.dispute?.reason}" · {r.dispute?.raised_at?.split("T")[0]}
                  </p>
                </div>
                <span className="text-sm font-bold text-red-600">${r.price_usd}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Advisor roster */}
      <Card className="p-5">
        <h3 className="font-sans font-bold text-lg mb-4">Active Advisors ({advisors.length})</h3>
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {advisors.map((a: any) => (
            <div key={a.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-muted/40 transition-colors">
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary">
                  {a.full_name?.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                </div>
                <div>
                  <p className="text-sm font-semibold">{a.full_name}</p>
                  <p className="text-xs text-muted-foreground">{a.email} · {(a.expertise || []).slice(0, 2).join(", ")}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-right">
                {a.verified && <CheckCircle className="h-4 w-4 text-green-500" />}
                {a.avg_rating > 0 && <span className="text-xs font-bold text-brand-600 inline-flex items-center gap-0.5"><Star className="h-3 w-3" /> {a.avg_rating.toFixed(1)}</span>}
                <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full",
                  a.availability_status === "available" ? "bg-green-100 text-green-700" : "bg-brand-100 text-brand-700"
                )}>{a.availability_status}</span>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Recent requests */}
      <Card className="p-5">
        <h3 className="font-sans font-bold text-lg mb-4">Recent Requests (last 50)</h3>
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {requests.map((r: any) => (
            <div key={r.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-muted/40 border-b border-border/30 last:border-0">
              <div>
                <p className="text-sm font-semibold">{r.service_type || "Review"}</p>
                <p className="text-xs text-muted-foreground">{r.created_at?.split("T")[0]} · {r.message_count} messages</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold">${r.price_usd}</span>
                <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full border",
                  r.status === "completed" ? "bg-green-100 text-green-700 border-green-200" :
                  r.status === "in_progress" ? "bg-purple-100 text-purple-700 border-purple-200" :
                  r.status === "declined" ? "bg-red-100 text-red-700 border-red-200" :
                  "bg-brand-100 text-brand-700 border-brand-200"
                )}>{r.status?.replace(/_/g, " ")}</span>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
