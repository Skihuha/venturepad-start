import { useState, type ComponentType, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, Clock, CheckCircle, Pencil, Loader2, Globe2, Users, Inbox, BarChart3, XCircle, Network } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiClient } from "@/lib/api-client";
import { SECTORS, STAGES, COUNTRIES, GEOGRAPHY_OPTIONS, TagSelect } from "./AuthPage";

// ── Types ────────────────────────────────────────────────────────────────────
type InvestorProfile = {
  full_name: string | null;
  firm_name: string | null;
  title: string | null;
  linkedin_url: string | null;
  website: string | null;
  verified: boolean;
  check_size_min_usd: number | null;
  check_size_max_usd: number | null;
  target_sectors: string[];
  target_stages: string[];
  target_geographies: string[];
  target_business_models: string[];
};
type AppStatus = { status: string; rejection_reason?: string | null };

const STAGE_LABEL: Record<string, string> = Object.fromEntries(STAGES.map((s) => [s.value, s.label]));
const GEO_OPTIONS = Array.from(new Set([...GEOGRAPHY_OPTIONS, ...COUNTRIES]));

const usd = (n: number | null) =>
  n == null ? null : n >= 1_000_000 ? `$${+(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `$${Math.round(n / 1_000)}K` : `$${n}`;

function chequeText(p: InvestorProfile) {
  const lo = usd(p.check_size_min_usd), hi = usd(p.check_size_max_usd);
  if (lo && hi) return `${lo} – ${hi}`;
  if (lo) return `from ${lo}`;
  if (hi) return `up to ${hi}`;
  return null;
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function InvestorDashboardPage() {
  const [editing, setEditing] = useState(false);
  const { data: profile, isLoading } = useQuery({
    queryKey: ["investorProfile"],
    queryFn: () => apiClient.get<InvestorProfile>("/investor/profile"),
    retry: false,
  });
  const { data: appStatus } = useQuery({
    queryKey: ["investorApplicationStatus"],
    queryFn: () => apiClient.get<AppStatus>("/investor/application-status"),
  });

  const verified = !!profile?.verified || appStatus?.status === "approved";
  const pending = !verified && appStatus?.status === "pending";
  const rejected = !verified && appStatus?.status === "rejected";

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-sans text-2xl lg:text-3xl font-bold flex items-center gap-2">
            <Landmark className="h-6 w-6 text-primary shrink-0" /> Investor Command Center
          </h1>
          <p className="text-muted-foreground mt-1 truncate">
            {isLoading ? "Loading…" : profile?.firm_name
              ? `${profile.firm_name.trim()}${profile.title ? ` · ${profile.title}` : ""}`
              : "Add your firm and thesis to get started"}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {verified && (
            <span className="inline-flex items-center gap-1 rounded-full bg-green-500/10 text-green-700 dark:text-green-400 px-3 py-1 text-xs font-semibold">
              <CheckCircle className="h-3.5 w-3.5" /> Verified
            </span>
          )}
          {pending && (
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-500/10 text-brand-700 px-3 py-1 text-xs font-semibold">
              <Clock className="h-3.5 w-3.5" /> Under review
            </span>
          )}
          <Button asChild size="sm" variant="outline">
            <Link to="/market-intelligence/graph"><Network className="h-3.5 w-3.5 mr-1.5" /> Investor graph</Link>
          </Button>
          <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={isLoading}>
            <Pencil className="h-3.5 w-3.5 mr-1.5" /> Edit thesis
          </Button>
        </div>
      </div>

      {pending && (
        <Card className="p-5 border-brand-500/30 bg-brand-500/5 flex items-start gap-3">
          <Clock className="h-5 w-5 text-brand-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm">Your application is under review</p>
            <p className="text-sm text-muted-foreground mt-1">
              An admin is checking your firm. You'll get an email once it's decided. You can already refine your thesis.
            </p>
          </div>
        </Card>
      )}
      {rejected && (
        <Card className="p-5 border-destructive/30 bg-destructive/5 flex items-start gap-3">
          <XCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm">Your application wasn't approved</p>
            <p className="text-sm text-muted-foreground mt-1">
              {appStatus?.rejection_reason || "Reply to the decision email if you think this is a mistake."}
            </p>
          </div>
        </Card>
      )}

      {/* Thesis */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Your thesis</h2>
          <button className="text-xs font-semibold text-primary hover:underline" onClick={() => setEditing(true)}>Edit</button>
        </div>
        {isLoading ? (
          <div className="h-16 rounded-lg bg-muted animate-pulse" />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <ThesisField label="Sectors" values={profile?.target_sectors} />
            <ThesisField label="Stages" values={profile?.target_stages?.map((s) => STAGE_LABEL[s] ?? s)} />
            <ThesisField label="Geographies" values={profile?.target_geographies} />
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Cheque size</p>
              <p className={profile && chequeText(profile) ? "" : "text-muted-foreground"}>
                {(profile && chequeText(profile)) || "Not set"}
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* What's coming, stated honestly */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatusCard icon={Users} title="Deal flow"
          text="Founders ranked against your thesis, with the reasons for each match. Being built now." badge="In progress" />
        <StatusCard icon={Inbox} title="Watchlist & intro requests"
          text="Save founders, request intros (free, 20 a week), and get their contacts and data room when they accept." badge="Next" />
        <StatusCard icon={BarChart3} title="Market pulse"
          text="Deals and active co-investors in your sectors and countries over the last 12 months." badge="Planned" />
        <StatusCard icon={Globe2} title="Your fund profile"
          text="Claim your fund in the investor directory founders use, and see your 12-month activity as they see it." badge="Planned" />
      </div>

      {editing && <EditThesisDialog profile={profile} onClose={() => setEditing(false)} />}
    </div>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────────────
function ThesisField({ label, values }: { label: string; values?: string[] }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">{label}</p>
      {values?.length ? (
        <div className="flex flex-wrap gap-1.5">
          {values.map((v) => (
            <span key={v} className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium">{v}</span>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground">Not set</p>
      )}
    </div>
  );
}

function StatusCard({ icon: Icon, title, text, badge, action }: {
  icon: ComponentType<{ className?: string }>; title: string; text: string; badge?: string; action?: ReactNode;
}) {
  return (
    <Card className="p-5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-sm flex items-center gap-2"><Icon className="h-4 w-4 text-primary" /> {title}</h3>
        {badge && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{badge}</span>}
      </div>
      <p className="text-sm text-muted-foreground">{text}</p>
      {action}
    </Card>
  );
}

function EditThesisDialog({ profile, onClose }: { profile?: InvestorProfile; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [firm, setFirm] = useState(profile?.firm_name?.trim() ?? "");
  const [title, setTitle] = useState(profile?.title ?? "");
  const [linkedin, setLinkedin] = useState(profile?.linkedin_url ?? "");
  const [sectors, setSectors] = useState<string[]>(profile?.target_sectors ?? []);
  const [stages, setStages] = useState<string[]>((profile?.target_stages ?? []).map((s) => STAGE_LABEL[s] ?? s));
  const [geos, setGeos] = useState<string[]>(profile?.target_geographies ?? []);
  const [min, setMin] = useState(profile?.check_size_min_usd?.toString() ?? "");
  const [max, setMax] = useState(profile?.check_size_max_usd?.toString() ?? "");

  const labelToValue = Object.fromEntries(STAGES.map((s) => [s.label, s.value]));
  const save = useMutation({
    mutationFn: () => apiClient.put<InvestorProfile>("/investor/profile", {
      firm_name: firm, title, linkedin_url: linkedin,
      target_sectors: sectors,
      target_stages: stages.map((s) => labelToValue[s] ?? s),
      target_geographies: geos,
      check_size_min_usd: min === "" ? "" : Number(min),
      check_size_max_usd: max === "" ? "" : Number(max),
    }),
    onSuccess: (data) => {
      qc.setQueryData(["investorProfile"], data);
      toast({ title: "Thesis saved" });
      onClose();
    },
    onError: (e: any) => toast({ title: "Couldn't save", description: e?.detail || e?.message || "Please try again.", variant: "destructive" }),
  });

  const minN = min === "" ? null : Number(min), maxN = max === "" ? null : Number(max);
  const chequeError = (minN != null && minN < 0) || (maxN != null && maxN < 0) || (minN != null && maxN != null && minN > maxN);
  // Stages the investor saved that aren't in today's list are kept, not dropped.
  const stageOptions = Array.from(new Set([...STAGES.map((s) => s.label), ...stages]));
  const sectorOptions = Array.from(new Set([...SECTORS, ...sectors]));
  const geoOptions = Array.from(new Set([...GEO_OPTIONS, ...geos]));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Edit firm & thesis</DialogTitle></DialogHeader>
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Firm"><Input value={firm} onChange={(e) => setFirm(e.target.value)} maxLength={200} /></Field>
            <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></Field>
            <Field label="LinkedIn" className="sm:col-span-2">
              <Input value={linkedin} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://linkedin.com/in/…" maxLength={300} />
            </Field>
          </div>
          <TagSelect label="Sectors" options={sectorOptions} selected={sectors} onChange={setSectors} />
          <TagSelect label="Stages" options={stageOptions} selected={stages} onChange={setStages} />
          <TagSelect label="Geographies" options={geoOptions} selected={geos} onChange={setGeos} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cheque min (USD)"><Input type="number" min={0} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} /></Field>
            <Field label="Cheque max (USD)"><Input type="number" min={0} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} /></Field>
          </div>
          {chequeError && <p className="text-xs text-destructive">Minimum must be less than or equal to maximum, and not negative.</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || chequeError}>
            {save.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block space-y-1.5 ${className ?? ""}`}>
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
