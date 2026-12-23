import { useState, type ReactNode } from "react";
import { RoleGoalCard } from "@/components/dashboard/RoleGoalCard";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, Clock, CheckCircle, Pencil, Loader2, Network, ArrowRight } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiClient } from "@/lib/api-client";
import { SECTORS, STAGES, COUNTRIES, GEOGRAPHY_OPTIONS, TagSelect } from "./AuthPage";
import { ApplicationStatusCard } from "@/components/onboarding/ApplicationStatusCard";
import { ThesisFits } from "@/components/investor/ThesisFits";
import { YourList } from "@/components/investor/YourList";
import { YourMarket } from "@/components/investor/YourMarket";
import { DealFlowCard, FundCard, LookingForYou, SentRequests } from "@/components/investor/InvestorPanels";
import { dealflow } from "@/lib/investor-dealflow";
import { FundRoundsPanel } from "@/components/investor/FundRoundsPanel";
import {
  INVESTOR_TYPES, THESIS_STAGES, THESIS_MODELS, THESIS_INSTRUMENTS, THESIS_IMPACT,
  investorKind, stagesFromSignup, keywordList, labelOf,
} from "@/lib/thesis-options";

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
  investor_type: string | null;
  thesis_stages: string[];
  thesis_instruments: string[];
  thesis_impact: string[];
  thesis_keywords: string[];
  invests_via_funds: boolean;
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
  // ?thesis=edit (MyGee's plan after onboarding) opens the thesis editor.
  const [editing, setEditing] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("thesis") === "edit");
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
  const { data: ov } = useQuery({ queryKey: ["investor-overview"], queryFn: dealflow.overview, enabled: verified, retry: false });
  const pending = !verified && appStatus?.status === "pending";
  const rejected = !verified && appStatus?.status === "rejected";
  const kind = investorKind(profile?.investor_type);
  const earlyKind = kind === "angel" || kind === "accelerator";

  const market = <YourMarket thesis={profile} onEdit={() => setEditing(true)} />;
  const founders = (
    <section className="space-y-4" aria-labelledby="home-founders-h">
      <h2 id="home-founders-h" className="text-lg font-semibold">{earlyKind ? "Founders on VenturePrep raising now" : "Founders"}</h2>
      {ov && <LookingForYou ov={ov} />}
      <DealFlowCard verified={verified} />
      {ov && <SentRequests ov={ov} />}
    </section>
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-sans text-2xl lg:text-3xl font-bold flex items-center gap-2">
            <Landmark className="h-6 w-6 text-primary shrink-0" /> Home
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

      <ApplicationStatusCard kind="investor" verified={verified} />
      <RoleGoalCard />

      {/* ── 1. New rounds that fit the thesis (and the thesis alert) ── */}
      <ThesisFits onEdit={() => setEditing(true)} />
      <YourList />

      {/* ── 2–3. The market through the thesis, and founders on VenturePrep. Angels and
             accelerators see founders first: the press rarely covers the rounds they join. ── */}
      {earlyKind ? <>{founders}{market}</> : <>{market}{founders}</>}

      {/* ── 4. Your fund: claim, confirm its rounds, its co-investors ── */}
      <section className="space-y-4" aria-labelledby="home-fund-h">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="home-fund-h" className="text-lg font-semibold">Your fund</h2>
          {ov?.claim?.status === "approved" && (
            <Link to="/market-intelligence?tab=coinvestors" className="min-h-10 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">Its co-investors <ArrowRight className="h-4 w-4" /></Link>
          )}
        </div>
        {ov && <FundCard ov={ov} />}
        <FundRoundsPanel />
      </section>

      {/* ── 4. Thesis ── */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Your thesis</h2>
          <button className="min-h-10 text-sm font-semibold text-primary hover:underline" onClick={() => setEditing(true)}>Edit</button>
        </div>
        {isLoading ? (
          <div className="h-16 rounded-lg bg-muted animate-pulse" />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <ThesisField label="Investor type" values={profile?.investor_type ? [profile.investor_type] : []} />
            <ThesisField label="Sectors" values={profile?.target_sectors} />
            <ThesisField label="Stages" values={profile?.thesis_stages?.length
              ? profile.thesis_stages.map((s) => labelOf(THESIS_STAGES, s))
              : profile?.target_stages?.map((s) => STAGE_LABEL[s] ?? s)} />
            <ThesisField label="Geographies" values={profile?.target_geographies} />
            <ThesisField label="Business model" values={profile?.target_business_models?.map((s) => labelOf(THESIS_MODELS, s.toLowerCase()))} />
            <ThesisField label="Instruments" values={profile?.thesis_instruments?.map((s) => labelOf(THESIS_INSTRUMENTS, s))} />
            <ThesisField label="Impact" values={profile?.thesis_impact?.map((s) => labelOf(THESIS_IMPACT, s))} />
            <ThesisField label="Words you look for" values={profile?.thesis_keywords} />
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Cheque size</p>
              <p className={profile && chequeText(profile) ? "" : "text-muted-foreground"}>
                {(profile && chequeText(profile)) || "Not set"}
              </p>
            </div>
          </div>
        )}
      </Card>

      {editing && !isLoading && <EditThesisDialog profile={profile} onClose={() => setEditing(false)} />}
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

function EditThesisDialog({ profile, onClose }: { profile?: InvestorProfile; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [firm, setFirm] = useState(profile?.firm_name?.trim() ?? "");
  const [title, setTitle] = useState(profile?.title ?? "");
  const [linkedin, setLinkedin] = useState(profile?.linkedin_url ?? "");
  const [type, setType] = useState(profile?.investor_type ?? "");
  const [sectors, setSectors] = useState<string[]>(profile?.target_sectors ?? []);
  // Precise stages; a thesis saved before them starts from its sign-up stages, same rounds.
  const [stages, setStages] = useState<string[]>(profile?.thesis_stages?.length ? profile.thesis_stages : stagesFromSignup(profile?.target_stages));
  const [geos, setGeos] = useState<string[]>(profile?.target_geographies ?? []);
  const [models, setModels] = useState<string[]>((profile?.target_business_models ?? []).map((m) => m.toLowerCase()).filter((m) => THESIS_MODELS.some((x) => x.value === m)));
  const [instruments, setInstruments] = useState<string[]>(profile?.thesis_instruments ?? []);
  const [impact, setImpact] = useState<string[]>(profile?.thesis_impact ?? []);
  const [words, setWords] = useState((profile?.thesis_keywords ?? []).join(", "));
  const [viaFunds, setViaFunds] = useState(!!profile?.invests_via_funds);
  const [min, setMin] = useState(profile?.check_size_min_usd?.toString() ?? "");
  const [max, setMax] = useState(profile?.check_size_max_usd?.toString() ?? "");
  const kind = investorKind(type);

  const save = useMutation({
    mutationFn: () => apiClient.put<InvestorProfile>("/investor/profile", {
      firm_name: firm, title, linkedin_url: linkedin, investor_type: type,
      target_sectors: sectors,
      target_geographies: geos,
      target_business_models: models,
      thesis_stages: stages,
      thesis_instruments: instruments,
      thesis_impact: impact,
      thesis_keywords: keywordList(words),
      invests_via_funds: viaFunds,
      check_size_min_usd: min === "" ? "" : Number(min),
      check_size_max_usd: max === "" ? "" : Number(max),
    }),
    onSuccess: (data) => {
      qc.setQueryData(["investorProfile"], data);
      qc.invalidateQueries({ queryKey: ["investor-fits"] });
      toast({ title: "Thesis saved" });
      onClose();
    },
    onError: (e: any) => toast({ title: "Couldn't save", description: e?.detail || e?.message || "Please try again.", variant: "destructive" }),
  });

  const minN = min === "" ? null : Number(min), maxN = max === "" ? null : Number(max);
  const chequeError = (minN != null && minN < 0) || (maxN != null && maxN < 0) || (minN != null && maxN != null && minN > maxN);
  const sectorOptions = Array.from(new Set([...SECTORS, ...sectors]));
  const geoOptions = Array.from(new Set([...GEO_OPTIONS, ...geos]));
  const typeOptions = Array.from(new Set([...INVESTOR_TYPES, ...(type ? [type] : [])]));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Edit firm & thesis</DialogTitle></DialogHeader>
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Firm"><Input value={firm} onChange={(e) => setFirm(e.target.value)} maxLength={200} /></Field>
            <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></Field>
            <Field label="Investor type">
              <select value={type} onChange={(e) => setType(e.target.value)}
                className="w-full min-h-10 rounded-md border border-input bg-background px-3 text-sm">
                <option value="">Choose…</option>
                {typeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="LinkedIn">
              <Input value={linkedin} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://linkedin.com/in/…" maxLength={300} />
            </Field>
          </div>
          <TagSelect label="Sectors" options={sectorOptions} selected={sectors} onChange={setSectors} />
          <Chips label="Stages" hint="Rounds at these stages only. Debt and grant rounds don't have a stage." options={THESIS_STAGES} selected={stages} onChange={setStages} />
          <TagSelect label="Geographies" options={geoOptions} selected={geos} onChange={setGeos} />
          <Chips label="Business model" hint="Used when we know the company's model; others still show." options={THESIS_MODELS} selected={models} onChange={setModels} />
          <Chips label="Instruments" hint="None picked: equity rounds, plus debt and grants when no stage is set." options={THESIS_INSTRUMENTS} selected={instruments} onChange={setInstruments} />
          <Chips label="Impact you look for" hint="Shown as a reason, never a filter. Only what the company's own sources say." options={THESIS_IMPACT} selected={impact} onChange={setImpact} />
          <Field label={kind === "cvc" ? "Strategic words (what your company cares about)" : "Words you look for (optional)"}>
            <Input value={words} onChange={(e) => setWords(e.target.value)} maxLength={400}
              placeholder="payments, cold chain, logistics" />
            <span className="block text-xs text-muted-foreground">Comma separated, up to 10. We look for them in what each company does.</span>
          </Field>
          {(kind === "dfi" || kind === "family_office" || kind === "impact_fund") && (
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={viaFunds} onChange={(e) => setViaFunds(e.target.checked)} />
              We also invest in funds (show new fund closes)
            </label>
          )}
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

function Chips({ label, hint, options, selected, onChange }: {
  label: string; hint?: string; options: { value: string; label: string }[]; selected: string[]; onChange: (v: string[]) => void;
}) {
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = selected.includes(o.value);
          return (
            <button key={o.value} type="button" aria-pressed={on} onClick={() => toggle(o.value)}
              className={`min-h-10 rounded-full border px-3 text-sm ${on ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border hover:bg-muted"}`}>
              {o.label}
            </button>
          );
        })}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </fieldset>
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
