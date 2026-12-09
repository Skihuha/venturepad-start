// ── A4 · Investor Agent ─────────────────────────────────────────────────────
// 1. Confirm: sector, stage, country, raise, investor types, 5 or 10 (prefilled from sign-up).
// 2. Find: the best-fit investors we haven't given this founder before, each with why they
//    fit (portfolio + deals), focus, recent deals, key people and portfolio founders to ask
//    for an intro. One investor profile from the founder's package per investor.
// 3. Past lists re-open for free.
import { EmailReportButton } from "@/components/email/EmailReportButton";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Briefcase, Building2, CheckCircle2, Download, ExternalLink, History, Linkedin, Loader2, Mail, Plus, Search, UserSearch, Users } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { loadBilling } from "@/lib/billing";
import { BuySheet } from "@/components/billing/BuySheet";
import { downloadText } from "@/lib/deck-export";
import { investorHref } from "@/lib/profile-links";
import { RaisingLikeYouTeaser } from "@/components/market-intel/RaisingLikeYou";
import { useAuthStore } from "@/stores/auth-store";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import {
  AgentError, type AgentResult, type AgentRun, COUNTRIES, countryName, type Criteria, fmtUsd, investorAgent, type InvestorKind, KINDS,
  linkedinSearch, parseUsd, type Preview, raiseFromProfile, resultsCsv, type RunSummary, SECTORS, STAGES, toCountry, toStage,
} from "@/lib/investor-agent";

const STRENGTH: Record<AgentResult["strength"], { label: string; cls: string }> = {
  strong: { label: "Strong fit", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" },
  good: { label: "Good fit", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30" },
  possible: { label: "Worth a try", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30" },
};
const TYPE_LABEL: Record<string, string> = {
  vc: "VC fund", angel: "Angel", angel_network: "Angel network", accelerator: "Accelerator", pe: "Private equity", family_office: "Family office",
  dfi: "Development finance", foundation: "Foundation", sovereign_fund: "Sovereign fund", government: "Government fund",
  loan_fund: "Loan fund", bank: "Bank", credit_union: "Credit union", unknown: "Investor", other: "Investor",
};
const host = (u: string) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return u; } };
const ensureUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

export default function InvestorAgentPage() {
  const [params, setParams] = useSearchParams();
  const runId = params.get("run");
  const [run, setRun] = useState<AgentRun | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [loadingRun, setLoadingRun] = useState(false);
  const { toast } = useToast();

  const refreshRuns = () => investorAgent.list().then(setRuns).catch(() => { /* list is optional */ });
  useEffect(() => { refreshRuns(); }, []);
  useEffect(() => {
    if (!runId) { setRun(null); return; }
    if (run?.id === runId) return;
    setLoadingRun(true);
    investorAgent.get(runId).then(setRun)
      .catch((e) => { toast({ title: "Couldn't open that list", description: e.message, variant: "destructive" }); setParams({}); })
      .finally(() => setLoadingRun(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  const opened = (r: AgentRun) => { setRun(r); setParams({ run: r.id }); refreshRuns(); };

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-fade-in pb-12" data-testid="investor-agent">
      <header className="space-y-1">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary"><UserSearch className="h-4 w-4" /> A4 · Investor Agent</div>
        <h1 className="text-2xl md:text-3xl font-bold">Find the investors who fit you</h1>
        <p className="text-muted-foreground max-w-2xl">
          Confirm what you're raising. We rank every investor we track by what they've <em>actually</em> backed — not just what they say —
          and give you the best 5 or 10, with who to contact and founders they've funded who can introduce you.
        </p>
      </header>

      {loadingRun ? (
        <Card className="p-10 text-center text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin inline mr-2" />Opening your list…</Card>
      ) : run ? (
        <Results run={run} onBack={() => setParams({})} onUpdate={(r) => setRun((cur) => cur && { ...cur, results: cur.results.map((x) => (x.id === r.id ? r : x)) })} />
      ) : (
        <ConfirmForm onFound={opened} />
      )}

      {runs.length > 0 && !run && (
        <Card className="p-5 space-y-3" data-testid="agent-history">
          <h2 className="font-semibold flex items-center gap-2"><History className="h-4 w-4" /> Your lists</h2>
          <ul className="divide-y">
            {runs.map((r) => (
              <li key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{r.criteria.sector} · {STAGES.find((s) => s.value === r.criteria.stage)?.label} · {countryName(r.criteria.country)}</div>
                  <div className="text-xs text-muted-foreground truncate max-w-xl">{new Date(r.created_at).toLocaleDateString()} · {r.names.join(", ")}</div>
                </div>
                <Button size="sm" variant="outline" onClick={() => setParams({ run: r.id })}>Open</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

// ── Step 1: confirm ────────────────────────────────────────────────────────
function ConfirmForm({ onFound }: { onFound: (r: AgentRun) => void }) {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const { toast } = useToast();
  const [cr, setCr] = useState<Criteria>({ sector: "", stage: "seed", country: "", raise_usd: null, kinds: [], count: 5 });
  const [raiseText, setRaiseText] = useState("");
  const [fromProfile, setFromProfile] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [left, setLeft] = useState<{ investor: number; credits: number } | null>(null);
  const [buyOpen, setBuyOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<AgentError | null>(null);

  // Prefill from the sign-up form / Vault.
  useEffect(() => {
    let off = false;
    (async () => {
      const { data: { user: au } } = await supabase.auth.getUser();
      const { data: fp } = au
        ? await supabase.from("founder_profiles").select("sector, stage, country, target_raise_usd, funding_target").eq("user_id", au.id).maybeSingle()
        : { data: null };
      if (off) return;
      type Prof = { sector?: string | null; stage?: string | null; country?: string | null; target_raise_usd?: number | null; funding_target?: string | null };
      const p = (fp ?? {}) as Prof;
      const u = (user ?? {}) as Prof;
      const sector = p.sector || u.sector || "";
      const raise = raiseFromProfile(p.target_raise_usd, p.funding_target ?? u.funding_target);
      setCr((c) => ({ ...c, sector: c.sector || sector, stage: toStage(p.stage || u.stage), country: toCountry(p.country || u.country), raise_usd: raise }));
      if (raise) setRaiseText(fmtUsd(raise));
      setFromProfile(!!(sector || p.stage || p.country));
    })();
    loadBilling().then((b) => !off && setLeft({ investor: b.left.investor ?? 0, credits: b.credits })).catch(() => { /* shown as unknown */ });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Free live count as they adjust.
  const key = JSON.stringify(cr);
  useEffect(() => {
    if (cr.sector.trim().length < 2) { setPreview(null); return; }
    setPreviewing(true);
    const t = setTimeout(() => {
      investorAgent.preview(cr).then(setPreview).catch(() => setPreview(null)).finally(() => setPreviewing(false));
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const toggleKind = (k: InvestorKind) => setCr((c) => ({ ...c, kinds: c.kinds.includes(k) ? c.kinds.filter((x) => x !== k) : [...c.kinds, k] }));
  const affordable = left ? left.investor + Math.floor(left.credits / 2) : null;
  const willGet = preview ? Math.min(cr.count, preview.total) : cr.count;

  const find = async () => {
    setError(null);
    setFinding(true);
    try {
      const r = await investorAgent.find(cr);
      if (r.short) toast({ title: `You got ${r.delivered} of ${r.asked}`, description: "That's all your package covered. Top up to get the rest." });
      onFound(r);
    } catch (e) {
      const err = e instanceof AgentError ? e : new AgentError(String((e as Error).message), "unavailable");
      setError(err);
      if (err.code === "auth_required") navigate("/auth");
    } finally { setFinding(false); }
  };

  return (
    <Card className="p-5 md:p-6 space-y-6" data-testid="agent-confirm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">1. Confirm what you're looking for</h2>
          <p className="text-sm text-muted-foreground">{fromProfile ? "Filled in from your sign-up — change anything that's not right." : "Tell us about your raise."}</p>
        </div>
        {left && (
          <Badge variant="outline" className="text-xs" data-testid="agent-allowance">
            {left.investor > 0 ? `${left.investor} investor profile${left.investor === 1 ? "" : "s"} left` : left.credits >= 2 ? `${left.credits} credits (2 per investor)` : "No investor profiles left"}
          </Badge>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <label className="space-y-1.5 block">
          <span className="text-sm font-medium">Is this your sector?</span>
          <Input list="agent-sectors" value={cr.sector} onChange={(e) => setCr({ ...cr, sector: e.target.value })} placeholder="e.g. Fintech" data-testid="agent-sector" />
          <datalist id="agent-sectors">{SECTORS.map((s) => <option key={s} value={s} />)}</datalist>
        </label>
        <label className="space-y-1.5 block">
          <span className="text-sm font-medium">Where is your startup?</span>
          <select className="w-full h-10 rounded-md border bg-background px-3 text-sm" value={cr.country} onChange={(e) => setCr({ ...cr, country: e.target.value })} data-testid="agent-country">
            <option value="">Anywhere in Africa</option>
            {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </label>
      </div>

      <div className="space-y-1.5">
        <span className="text-sm font-medium">Is this your stage?</span>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {STAGES.map((s) => (
            <button key={s.value} type="button" onClick={() => setCr({ ...cr, stage: s.value })} data-testid={`agent-stage-${s.value}`}
              className={cn("rounded-lg border p-3 text-left transition", cr.stage === s.value ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50")}>
              <div className="font-medium text-sm">{s.label}</div>
              <div className="text-xs text-muted-foreground">{s.hint}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <label className="space-y-1.5 block">
          <span className="text-sm font-medium">How much are you raising? (USD)</span>
          <Input value={raiseText} placeholder="e.g. 500k or 1.2M" data-testid="agent-raise"
            onChange={(e) => { setRaiseText(e.target.value); setCr({ ...cr, raise_usd: parseUsd(e.target.value) }); }} />
          <span className="text-xs text-muted-foreground">{cr.raise_usd ? `We'll favour investors whose cheque fits ${fmtUsd(cr.raise_usd)}.` : "Optional — helps us match cheque size."}</span>
        </label>
        <div className="space-y-1.5">
          <span className="text-sm font-medium">What kind of investors?</span>
          <div className="flex flex-wrap gap-2">
            {KINDS.map((k) => (
              <button key={k.value} type="button" onClick={() => toggleKind(k.value)} data-testid={`agent-kind-${k.value}`}
                className={cn("rounded-full border px-3 py-1 text-sm transition", cr.kinds.includes(k.value) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted/50")}>
                {k.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">{cr.kinds.length ? "" : "None picked = all equity investors (no lenders)."}</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="text-sm font-medium">How many?</span>
        <div className="flex gap-2">
          {([5, 10] as const).map((n) => (
            <button key={n} type="button" onClick={() => setCr({ ...cr, count: n })} data-testid={`agent-count-${n}`}
              className={cn("rounded-lg border px-5 py-2 font-medium transition", cr.count === n ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50")}>
              {n} investors
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-lg bg-muted/50 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm" data-testid="agent-preview">
          {previewing ? <span className="text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin inline mr-1" />Counting matches…</span>
            : preview ? (preview.total
              ? <><b>{preview.total}</b> investors fit — <b>{preview.strong}</b> strong, {preview.good} good.{preview.already_given ? <span className="text-muted-foreground"> ({preview.already_given} you've already got are left out.)</span> : null}</>
              : <span>No investors fit yet. Try a broader sector, “Anywhere in Africa”, or more investor types.</span>)
            : <span className="text-muted-foreground">Enter your sector to see how many investors fit.</span>}
        </div>
        <div className="flex items-center gap-2">
          {affordable !== null && affordable < willGet && affordable > 0 && (
            <span className="text-xs text-muted-foreground">Your package covers {affordable}.</span>
          )}
          <Button size="lg" onClick={find} disabled={finding || cr.sector.trim().length < 2 || preview?.total === 0} className="gap-2" data-testid="agent-find">
            {finding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {finding ? "Finding your investors…" : `Find my ${willGet || cr.count} investors`}
            {!finding && <span className="text-xs font-normal opacity-80">· uses {willGet || cr.count} profile{(willGet || cr.count) === 1 ? "" : "s"}</span>}
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground -mt-3">Each investor uses one investor profile from your package. You keep the list and their profiles for good.</p>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm space-y-2" data-testid="agent-error">
          <p>{error.message}</p>
          {error.code === "insufficient_credits" && <Button size="sm" onClick={() => setBuyOpen(true)}>Get more investor profiles</Button>}
        </div>
      )}
      <BuySheet open={buyOpen} onClose={() => setBuyOpen(false)} preferProduct="week"
        onPaid={() => { setBuyOpen(false); setError(null); loadBilling().then((b) => setLeft({ investor: b.left.investor ?? 0, credits: b.credits })).catch(() => {}); }} />
    </Card>
  );
}

// ── Step 2: results ────────────────────────────────────────────────────────
function Results({ run, onBack, onUpdate }: { run: AgentRun; onBack: () => void; onUpdate: (r: AgentResult) => void }) {
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const started = useRef(new Set<string>());

  const enrichOne = async (id: string) => {
    setBusy((b) => new Set(b).add(id));
    try { onUpdate(await investorAgent.enrich(run.id, id)); } catch { /* keep what we have */ }
    setBusy((b) => { const n = new Set(b); n.delete(id); return n; });
  };
  // Read key people + portfolio founders from websites, one investor at a time (the AI has a rate limit).
  useEffect(() => {
    const todo = run.results.filter((r) => !r.enriched && !started.current.has(r.id));
    if (!todo.length) return;
    todo.forEach((r) => started.current.add(r.id));
    let i = 0;
    const next = async (): Promise<void> => {
      const r = todo[i++];
      if (!r) return;
      await enrichOne(r.id);
      return next();
    };
    next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.id]);

  const navigate = useNavigate();
  const { toast } = useToast();
  const { addInvestor, loadFromAPI } = useInvestorCRMStore();
  const [addingAll, setAddingAll] = useState(false);
  const addAll = async () => {
    setAddingAll(true);
    await loadFromAPI().catch(() => {});
    const have = new Set(useInvestorCRMStore.getState().investors.map((i) => i.investor_listing_id).filter(Boolean));
    let added = 0;
    for (const r of run.results) {
      if (have.has(r.id)) continue;
      const email = r.contacts.find((c) => c.email)?.email ?? undefined;
      try {
        await addInvestor({ name: r.people[0]?.name || r.contacts[0]?.name || r.name, organization: r.name, stageId: "lead", website: r.website ?? undefined, email, investor_listing_id: r.id } as Parameters<typeof addInvestor>[0]);
        added++;
      } catch { /* keep going */ }
    }
    setAddingAll(false);
    toast({ title: added ? `Added ${added} to your investor tracker` : "They're all in your tracker already", description: "Open one there to draft your first email." });
    navigate("/crm");
  };
  const cr = run.criteria;
  const exportCsv = () => downloadText(`investors-${cr.sector.replace(/\W+/g, "-").toLowerCase()}-${run.created_at.slice(0, 10)}.csv`, resultsCsv(run.results), "text/csv");

  return (
    <div className="space-y-4" data-testid="agent-results">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="gap-1 -ml-2" onClick={onBack}><ArrowLeft className="h-4 w-4" /> New search</Button>
        <div className="flex flex-wrap gap-2">
          <EmailReportButton kind="agent" id={run.id} compact />
          <Button variant="outline" size="sm" className="gap-1" onClick={exportCsv} data-testid="agent-export"><Download className="h-4 w-4" /> Download CSV</Button>
          <Button size="sm" className="gap-1" onClick={addAll} disabled={addingAll} data-testid="agent-add-all">
            {addingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add all to tracker
          </Button>
        </div>
      </div>
      <Card className="p-4 text-sm">
        Your <b>{run.results.length}</b> best-fit investors for <b>{cr.sector}</b> · {STAGES.find((s) => s.value === cr.stage)?.label} · {countryName(cr.country)}
        {cr.raise_usd ? <> · raising {fmtUsd(cr.raise_usd)}</> : null}
        <span className="text-muted-foreground"> — ranked by what they've actually funded.</span>
      </Card>
      {run.results.map((r, i) => <InvestorCard key={r.id} r={r} n={i + 1} loading={busy.has(r.id)} onRetry={() => enrichOne(r.id)} />)}
      <RaisingLikeYouTeaser sector={cr.sector} country={cr.country} />
    </div>
  );
}

function InvestorCard({ r, n, loading, onRetry }: { r: AgentResult; n: number; loading: boolean; onRetry: () => void }) {
  const { addInvestor } = useInvestorCRMStore();
  const { toast } = useToast();
  const [added, setAdded] = useState(false);
  const relevant = r.portfolio.filter((p) => p.relevant);
  const others = r.portfolio.filter((p) => !p.relevant);
  const founderOf = useMemo(() => new Map(r.founders.map((f) => [f.company, f.people])), [r.founders]);
  const s = STRENGTH[r.strength];

  const addToCrm = async () => {
    const email = r.contacts.find((c) => c.email)?.email ?? undefined;
    try {
      await addInvestor({ name: r.people[0]?.name || r.contacts[0]?.name || r.name, organization: r.name, stageId: "lead", website: r.website ?? undefined, email, investor_listing_id: r.id } as Parameters<typeof addInvestor>[0]);
      setAdded(true);
      toast({ title: `${r.name} added to your investor tracker` });
    } catch { toast({ title: "Couldn't add to your tracker", variant: "destructive" }); }
  };

  return (
    <Card className="p-5 space-y-4" data-testid="agent-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">#{n}</span>
            <Link to={investorHref(r.slug)} className="text-lg font-bold hover:underline">{r.name}</Link>
            <Badge variant="outline" className={cn("text-xs", s.cls)}>{s.label} · {r.score}</Badge>
          </div>
          <div className="text-sm text-muted-foreground">
            {TYPE_LABEL[r.type] ?? "Investor"}{r.hq ? ` · ${r.hq}` : ""}{r.ticket ? ` · Cheque ${r.ticket}` : ""}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {r.website && <Button asChild size="sm" variant="outline" className="gap-1"><a href={ensureUrl(r.website)} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" /> Website</a></Button>}
          {r.application_url && <Button asChild size="sm" className="gap-1"><a href={ensureUrl(r.application_url)} target="_blank" rel="noreferrer">Apply / pitch</a></Button>}
          <Button size="sm" variant="outline" className="gap-1" onClick={addToCrm} disabled={added}>{added ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />} {added ? "In tracker" : "Add to tracker"}</Button>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-1">Why they fit you</h3>
        <ul className="space-y-1">
          {r.reasons.map((x) => <li key={x} className="text-sm flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />{x}</li>)}
        </ul>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        {/* Who to talk to */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Users className="h-4 w-4" /> Who to contact</h3>
          {r.contacts.map((c) => (
            <div key={`c-${c.name}`} className="text-sm">
              <span className="font-medium">{c.name}</span>{c.title ? <span className="text-muted-foreground"> · {c.title}</span> : null}
              {c.email && <a href={`mailto:${c.email}`} className="ml-2 inline-flex items-center gap-1 text-primary hover:underline"><Mail className="h-3.5 w-3.5" />{c.email}</a>}
            </div>
          ))}
          {r.people.filter((p) => !r.contacts.some((c) => c.name.toLowerCase() === p.name.toLowerCase())).map((p) => (
            <PersonRow key={`p-${p.name}`} p={p} org={r.name} />
          ))}
          {loading && <div className="text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin inline mr-1" />Reading their website for the team…</div>}
          {!loading && r.retry && (
            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2" data-testid="agent-retry">
              <span>We couldn't read their website just now.</span>
              <Button size="sm" variant="outline" className="h-8" onClick={onRetry}>Try again</Button>
            </div>
          )}
          {!loading && r.enriched && !r.contacts.length && !r.people.length && (
            <div className="text-xs text-muted-foreground space-y-1">
              <p>Their website doesn't list the team.</p>
              <a className="inline-flex items-center gap-1 text-primary hover:underline" href={linkedinSearch("partner", r.name)} target="_blank" rel="noreferrer"><Linkedin className="h-3.5 w-3.5" /> Find {r.name}'s partners on LinkedIn</a>
            </div>
          )}
        </div>

        {/* Founders they backed */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Building2 className="h-4 w-4" /> Founders they've backed — ask for an intro</h3>
          {relevant.length + others.length === 0 && <p className="text-xs text-muted-foreground">No portfolio companies on record yet.</p>}
          {[...relevant, ...others].slice(0, 6).map((p) => (
            <div key={p.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium">{p.name}</span>
                {p.relevant && <Badge variant="secondary" className="text-xs px-1.5 py-0">your sector</Badge>}
                {p.country && <span className="text-xs text-muted-foreground">{countryName(p.country)}</span>}
                {p.website && <a href={ensureUrl(p.website)} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">{host(ensureUrl(p.website))}</a>}
              </div>
              {(founderOf.get(p.name) ?? []).map((f) => <PersonRow key={f.name} p={f} org={p.name} indent />)}
            </div>
          ))}
          {loading && <div className="text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin inline mr-1" />Looking up their founders…</div>}
        </div>
      </div>

      {r.deals.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold mb-1">Recent deals</h3>
          <ul className="text-sm space-y-0.5">
            {r.deals.map((d, i) => (
              <li key={i} className="text-muted-foreground">
                <span className="text-foreground font-medium">{d.company}</span>{d.stage ? ` · ${d.stage}` : ""}{d.amount ? ` · ${d.amount}` : ""}{d.date ? ` · ${new Date(d.date).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}` : ""}
                {d.source && <a href={d.source} target="_blank" rel="noreferrer" className="ml-1 text-primary hover:underline">source</a>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(r.sectors.length > 0 || r.countries.length > 0 || r.stages.length > 0) && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {r.stages.map((x) => <Badge key={`s-${x}`} variant="outline">{x}</Badge>)}
          {r.sectors.map((x) => <Badge key={`sec-${x}`} variant="secondary">{x}</Badge>)}
          {r.countries.map((x) => <Badge key={`c-${x}`} variant="outline">{x.length === 2 ? countryName(x) : x.replace(/_/g, " ").toLowerCase()}</Badge>)}
        </div>
      )}
      <div className="text-right"><Link to={investorHref(r.slug)} className="text-sm text-primary hover:underline inline-flex items-center gap-1"><Search className="h-3.5 w-3.5" /> Full profile</Link></div>
    </Card>
  );
}

function PersonRow({ p, org, indent }: { p: AgentResult["people"][number]; org: string; indent?: boolean }) {
  return (
    <div className={cn("text-sm flex flex-wrap items-center gap-x-2", indent && "pl-3 text-[13px]")}>
      <span className="font-medium">{p.name}</span>{p.role && <span className="text-muted-foreground">· {p.role}</span>}
      <a href={p.linkedin ?? linkedinSearch(p.name, org)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline text-xs">
        <Linkedin className="h-3.5 w-3.5" />{p.linkedin ? "LinkedIn" : "Find on LinkedIn"}
      </a>
      <a href={p.source} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline" title="Where we found this name">({host(p.source)})</a>
    </div>
  );
}
