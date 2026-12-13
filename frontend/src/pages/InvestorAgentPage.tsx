// ── Investor Match ──────────────────────────────────────────────────────────
// 1. Confirm: sector, stage, country, raise (KES or US$), investor types, 5 or 10, and
//    "less obvious first" (prefilled from sign-up). Warnings before anything is charged.
// 2. Find: strong/good fits we haven't given this founder before (one investor profile
//    each); "worth a try" ones come free. Each card: evidence, their own words, how they
//    invest, who to contact, founders to ask for an intro, deals; then write the first
//    email, prep for the meeting (→ Simulator), and mark what happened.
// 3. Past lists re-open for free; "Email me these investors" sends the whole list.
import { EmailReportButton } from "@/components/email/EmailReportButton";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle, ArrowLeft, BadgeCheck, Building2, CheckCircle2, Copy, Download, ExternalLink, FileEdit, History, Linkedin, Loader2, Mail,
  MessageCircle, Newspaper, Plus, Quote, Search, Target, TrendingUp, UserCheck, UserSearch, Users,
} from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { loadBilling } from "@/lib/billing";
import { useKesPerUsd } from "@/lib/fx";
import { BuySheet } from "@/components/billing/BuySheet";
import { downloadText } from "@/lib/deck-export";
import { investorHref } from "@/lib/profile-links";
import { RaisingLikeYouTeaser } from "@/components/market-intel/RaisingLikeYou";
import { useAuthStore } from "@/stores/auth-store";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import {
  AgentError, type AgentNote, type AgentResult, type AgentRun, COUNTRIES, countryName, type Criteria, type Drafts, fmtKes, fmtUsd, investorAgent,
  type InvestorKind, KINDS, linkedinSearch, type Outcome, OUTCOMES, parseMoney, type Prep, type Preview, raiseFromProfile, resultsCsv,
  type Level, LEVEL_LABEL, type RunSummary, SECTORS, STAGES, type TeamPerson, toCountry, toStage, type WhoToEmail,
  monthYearOf, type Peer, peerText, type SectorMapRow, YEARS,
} from "@/lib/investor-agent";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GAvatar } from "@/components/g/GAvatar";
import { GLoading } from "@/components/g/GLoading";
import { G_EMPTY, G_LOADING_COPY, G_RESULTS } from "@/content/g-copy";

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
const monthYear = (d: string) => new Date(d).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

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
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary"><UserSearch className="h-4 w-4" /> Investor Match</div>
        <h1 className="text-2xl md:text-3xl font-bold">Find investors who fit you — not just the obvious names</h1>
        <p className="text-muted-foreground max-w-2xl">
          We rank every investor we track by what they've <em>actually</em> backed, put the less obvious ones first, and read their own website
          for who to contact and what they look for. You get the founders they've funded who can introduce you, a first email, and the questions they'll ask.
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
            {runs.slice(0, 20).map((r) => (
              <li key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{r.criteria.sector} · {STAGES.find((s) => s.value === r.criteria.stage)?.label} · {countryName(r.criteria.country)}</div>
                  <div className="text-xs text-muted-foreground truncate max-w-[70vw] md:max-w-xl">{new Date(r.created_at).toLocaleDateString()} · {r.names.join(", ")}</div>
                </div>
                <Button size="sm" variant="outline" className="min-h-[40px]" onClick={() => setParams({ run: r.id })}>Open</Button>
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
  const rate = useKesPerUsd();
  const [cr, setCr] = useState<Criteria>({ sector: "", stage: "seed", country: "", raise_usd: null, kinds: [], count: 5, include_known: false, years: 3 });
  const [raiseText, setRaiseText] = useState("");
  const [currency, setCurrency] = useState<"KES" | "USD">("USD");
  const [fromProfile, setFromProfile] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [left, setLeft] = useState<{ investor: number } | null>(null);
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
      const country = toCountry(p.country || u.country);
      const raise = raiseFromProfile(p.target_raise_usd, p.funding_target ?? u.funding_target);
      setCr((c) => ({ ...c, sector: c.sector || sector, stage: toStage(p.stage || u.stage), country, raise_usd: raise }));
      if (country === "KE") setCurrency("KES");
      if (raise) { setCurrency("USD"); setRaiseText(fmtUsd(raise)); }
      setFromProfile(!!(sector || p.stage || p.country));
    })();
    loadBilling().then((b) => !off && setLeft({ investor: b.left.investor ?? 0 })).catch(() => { /* shown as unknown */ });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setRaise = (text: string, cur = currency) => { setRaiseText(text); setCr((c) => ({ ...c, raise_usd: parseMoney(text, cur, rate) })); };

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
  const affordable = left ? left.investor : null;
  const paid = preview?.paid ?? (preview ? Math.min(cr.count, preview.strong + preview.good) : cr.count);
  const willPay = affordable !== null ? Math.min(paid, affordable) : paid;
  const free = preview?.free ?? 0;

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
            {left.investor > 0 ? `${left.investor} investor profile${left.investor === 1 ? "" : "s"} left` : "No investor profiles left"}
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
              className={cn("rounded-lg border p-3 text-left transition min-h-[44px]", cr.stage === s.value ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50")}>
              <div className="font-medium text-sm">{s.label}</div>
              <div className="text-xs text-muted-foreground">{s.hint}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <span className="text-sm font-medium">How much are you raising?</span>
          <div className="flex gap-2">
            <div className="flex rounded-md border overflow-hidden shrink-0" role="group" aria-label="Currency">
              {(["KES", "USD"] as const).map((c) => (
                <button key={c} type="button" data-testid={`agent-currency-${c}`}
                  className={cn("px-3 min-h-[40px] text-sm font-medium", currency === c ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted/50")}
                  onClick={() => { setCurrency(c); setRaise(raiseText, c); }}>{c === "KES" ? "KSh" : "US$"}</button>
              ))}
            </div>
            <Input value={raiseText} placeholder={currency === "KES" ? "e.g. 5M or 65,000,000" : "e.g. 500k or 1.2M"} data-testid="agent-raise"
              inputMode="decimal" onChange={(e) => setRaise(e.target.value)} />
          </div>
          <span className="text-xs text-muted-foreground">
            {cr.raise_usd
              ? currency === "KES" ? `About ${fmtUsd(cr.raise_usd)} at KSh ${rate} to the dollar. We'll favour investors whose cheque fits.` : `About ${fmtKes(cr.raise_usd * rate)}. We'll favour investors whose cheque fits.`
              : "Optional — helps us match cheque size."}
          </span>
        </div>
        <div className="space-y-1.5">
          <span className="text-sm font-medium">What kind of investors?</span>
          <div className="flex flex-wrap gap-2">
            {KINDS.map((k) => (
              <button key={k.value} type="button" onClick={() => toggleKind(k.value)} data-testid={`agent-kind-${k.value}`}
                className={cn("rounded-full border px-3 min-h-[40px] text-sm transition", cr.kinds.includes(k.value) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted/50")}>
                {k.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">{cr.kinds.length ? "" : "None picked = all equity investors (no lenders)."}</span>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <span className="text-sm font-medium">How many?</span>
          <div className="flex gap-2">
            {([5, 10] as const).map((n) => (
              <button key={n} type="button" onClick={() => setCr({ ...cr, count: n })} data-testid={`agent-count-${n}`}
                className={cn("rounded-lg border px-5 min-h-[44px] font-medium transition", cr.count === n ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50")}>
                {n} investors
              </button>
            ))}
          </div>
          <span className="text-sm font-medium block pt-2">Recent deals means the last</span>
          <div className="flex gap-2" role="group" aria-label="How far back a deal counts as recent">
            {YEARS.map((y) => (
              <button key={y} type="button" onClick={() => setCr({ ...cr, years: y })} data-testid={`agent-years-${y}`}
                className={cn("rounded-lg border px-4 min-h-[44px] text-sm font-medium transition", (cr.years ?? 3) === y ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50")}>
                {y} years
              </button>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">Investors in companies like yours that raised in this time come first.</span>
        </div>
        <label className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer" data-testid="agent-less-obvious">
          <Switch checked={!cr.include_known} onCheckedChange={(on) => setCr({ ...cr, include_known: !on })} aria-label="Less obvious first" className="mt-0.5" />
          <span className="text-sm">
            <span className="font-medium">Less obvious first</span>
            <span className="block text-xs text-muted-foreground">At most one well-known name (the big programmes and funds every founder already applies to). We dig for specialists, local angels and funds that back your sector.</span>
          </span>
        </label>
      </div>

      {!!preview?.warnings?.length && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 space-y-1.5" data-testid="agent-warnings">
          <p className="text-sm font-semibold flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> Before you search</p>
          <ul className="text-sm space-y-1 list-disc pl-5">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}

      <div className="rounded-lg bg-muted/50 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm space-y-1" data-testid="agent-preview">
          {previewing ? <span className="text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin inline mr-1" />Counting matches…</span>
            : preview ? (preview.total
              ? <>
                  <p><b>{preview.strong + preview.good}</b> strong or good fits (<b>{preview.strong}</b> strong), backed by what they've funded{preview.possible ? <>, plus {preview.possible} worth a try</> : null}.</p>
                  <MapTeaser preview={preview} cr={cr} />
                  {!!preview.well_known_left_out?.length && (
                    <p className="text-xs text-muted-foreground">Moved down: {preview.well_known_left_out.join(", ")} — most founders already pitch them.{" "}
                      <button type="button" className="underline text-primary min-h-[32px]" onClick={() => setCr({ ...cr, include_known: true })}>Include them</button></p>
                  )}
                  {preview.already_given ? <p className="text-xs text-muted-foreground">{preview.already_given} you've already got are left out.</p> : null}
                </>
              : <span className="flex items-start gap-2" data-testid="g-empty-investors"><GAvatar size="sm" reaction="tilt" /><span>{G_EMPTY.investors} Try a broader sector, “Anywhere in Africa”, or more investor types.</span></span>)
            : <span className="text-muted-foreground">Enter your sector to see how many investors fit.</span>}
        </div>
        <Button size="lg" onClick={find} disabled={finding || cr.sector.trim().length < 2 || preview?.total === 0} className="gap-2 min-h-[48px] w-full sm:w-auto" data-testid="agent-find">
          {finding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          {finding ? "Finding your investors…" : willPay > 0 ? `Find my ${willPay} investor${willPay === 1 ? "" : "s"}` : free ? `See ${free} worth a try (free)` : "Find my investors"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground -mt-3">
        Only strong and good fits use an investor profile from your package{willPay ? ` (${willPay} this time)` : ""}. “Worth a try” ones{free ? ` (up to ${free})` : ""} are free. You keep the list and their profiles for good.
        {affordable !== null && affordable < paid && affordable > 0 ? ` Your package covers ${affordable}.` : ""}
      </p>

      {finding && <GLoading message={G_LOADING_COPY.investors} detail="Checking sector, stage, country and what each fund has backed." />}

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm space-y-2" data-testid="agent-error">
          <p>{error.message}</p>
          {error.code === "insufficient_credits" && <Button size="sm" className="min-h-[40px]" onClick={() => setBuyOpen(true)}>Get more investor profiles</Button>}
        </div>
      )}
      <BuySheet open={buyOpen} onClose={() => setBuyOpen(false)} preferProduct="week"
        onPaid={() => { setBuyOpen(false); setError(null); loadBilling().then((b) => setLeft({ investor: b.left.investor ?? 0 })).catch(() => {}); }} />
    </Card>
  );
}

// ── Step 2: results ────────────────────────────────────────────────────────
function Results({ run, onBack, onUpdate }: { run: AgentRun; onBack: () => void; onUpdate: (r: AgentResult) => void }) {
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Map<string, AgentNote>>(new Map());
  const started = useRef(new Set<string>());

  useEffect(() => {
    investorAgent.notes(run.id).then((ns) => setNotes(new Map(ns.map((n) => [n.investor_id, n])))).catch(() => { /* optional */ });
  }, [run.id]);
  const patchNote = (id: string, patch: Partial<AgentNote>) => setNotes((m) => {
    const n = new Map(m);
    n.set(id, { investor_id: id, status: null, note: null, drafts: null, prep: null, practise_at: null, ...m.get(id), ...patch });
    return n;
  });

  const enrichOne = async (id: string) => {
    setBusy((b) => new Set(b).add(id));
    try { onUpdate(await investorAgent.enrich(run.id, id)); } catch { /* keep what we have */ }
    setBusy((b) => { const n = new Set(b); n.delete(id); return n; });
  };
  // Read each investor's website (team, their own words, emails) one at a time — the AI has a rate limit.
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
      try { await addInvestor(trackerEntry(r, notes.get(r.id))); added++; } catch { /* keep going */ }
    }
    setAddingAll(false);
    toast({ title: added ? `Added ${added} to your investor tracker` : "They're all in your tracker already", description: "Your drafts go with them." });
    navigate("/crm");
  };
  const cr = run.criteria;
  const exportCsv = () => downloadText(`investors-${cr.sector.replace(/\W+/g, "-").toLowerCase()}-${run.created_at.slice(0, 10)}.csv`, resultsCsv(run.results), "text/csv");
  const paid = run.results.filter((r) => !r.free);
  const free = run.results.filter((r) => r.free);

  return (
    <div className="space-y-4" data-testid="agent-results">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="gap-1 -ml-2 min-h-[40px]" onClick={onBack}><ArrowLeft className="h-4 w-4" /> New search</Button>
        <div className="flex flex-wrap gap-2">
          <EmailReportButton kind="agent" id={run.id} meLabel="Email me these investors" shareLabel="Send to my team"
            shareNote="To a co-founder or teammate. They get every investor in full — why they fit, who to contact, intro paths and your drafts — plus a spreadsheet." />
          <Button variant="outline" size="sm" className="gap-1 min-h-[40px]" onClick={exportCsv} data-testid="agent-export"><Download className="h-4 w-4" /> CSV</Button>
          <Button size="sm" className="gap-1 min-h-[40px]" onClick={addAll} disabled={addingAll} data-testid="agent-add-all">
            {addingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add all to tracker
          </Button>
        </div>
      </div>
      {run.results.length > 0 && <GSpeechBubble message={G_RESULTS.investorsReady} reaction="look" announce testId="g-investors-ready" />}
      <Card className="p-4 text-sm space-y-1">
        <p>Your <b>{paid.length}</b> best-fit investor{paid.length === 1 ? "" : "s"} for <b>{cr.sector}</b> · {STAGES.find((s) => s.value === cr.stage)?.label} · {countryName(cr.country)}
          {cr.raise_usd ? <> · raising {fmtUsd(cr.raise_usd)}</> : null}{free.length ? <>, plus {free.length} worth a try (free)</> : null}.</p>
        <p className="text-muted-foreground">Ranked by what they've actually funded: investors in companies like yours come first{cr.include_known ? "" : ", less obvious names first"}. Start with the founders they backed — a warm intro beats a cold email.</p>
        {run.results.some((r) => r.chatbot != null) && (
          <p className="text-muted-foreground" data-testid="agent-chatbot-summary">
            <b className="text-foreground">{run.results.filter((r) => r.chatbot === false).length} of {run.results.filter((r) => r.chatbot != null).length}</b> weren't named
            when we asked a general AI chatbot the same question.
          </p>
        )}
      </Card>
      {!!run.sector_map?.length && <SectorMap rows={run.sector_map} cr={cr} />}
      {paid.map((r, i) => (
        <div key={r.id} className="space-y-4">
          {groupTitle(r, paid[i - 1], cr) && <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground pt-2" data-testid="agent-group">{groupTitle(r, paid[i - 1], cr)}</h2>}
          <InvestorCard r={r} n={i + 1} runId={run.id} note={notes.get(r.id)} onNote={(p) => patchNote(r.id, p)} loading={busy.has(r.id)} onRetry={() => enrichOne(r.id)} />
        </div>
      ))}
      {free.length > 0 && <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground pt-2">Worth a try — free</h2>}
      {free.map((r, i) => <InvestorCard key={r.id} r={r} n={paid.length + i + 1} runId={run.id} note={notes.get(r.id)} onNote={(p) => patchNote(r.id, p)} loading={busy.has(r.id)} onRetry={() => enrichOne(r.id)} />)}
      <RaisingLikeYouTeaser sector={cr.sector} country={cr.country} />
    </div>
  );
}

function trackerEntry(r: AgentResult, note?: AgentNote) {
  const email = r.contacts.find((c) => c.email)?.email ?? r.facts?.emails?.[0] ?? undefined;
  const d = note?.drafts;
  return {
    name: r.people[0]?.name || r.contacts.find((c) => c.name !== "Public email")?.name || r.name, organization: r.name, stageId: "lead",
    website: r.website ?? undefined, email, investor_listing_id: r.id,
    notes: [
      `Why they fit: ${(r.evidence ?? r.reasons).join("; ")}`,
      d ? `Draft first email — ${d.subject}\n${d.email}` : "",
    ].filter(Boolean).join("\n\n"),
  } as Parameters<ReturnType<typeof useInvestorCRMStore.getState>["addInvestor"]>[0];
}

function InvestorCard({ r, n, runId, note, onNote, loading, onRetry }: {
  r: AgentResult; n: number; runId: string; note?: AgentNote; onNote: (p: Partial<AgentNote>) => void; loading: boolean; onRetry: () => void;
}) {
  const { addInvestor } = useInvestorCRMStore();
  const { toast } = useToast();
  const [added, setAdded] = useState(false);
  const relevant = r.portfolio.filter((p) => p.relevant);
  const others = r.portfolio.filter((p) => !p.relevant);
  const founderOf = useMemo(() => new Map(r.founders.map((f) => [f.company, f.people])), [r.founders]);
  const s = STRENGTH[r.strength];
  const d = r.depth;
  const peers = (r.peers ?? []).filter((p) => !p.near);
  const nearby = (r.peers ?? []).filter((p) => p.near);
  // The "Backed N … like yours: …" line is shown as its own block below, with links.
  const evidence = (r.evidence ?? r.reasons).filter((x) => !(peers.length && / like yours: /.test(x)) && !(nearby.length && /^Backs sectors next to yours/.test(x)));
  const quotes = r.facts?.quotes ?? [];
  const publicEmails = (r.facts?.emails ?? []).filter((e) => !r.contacts.some((c) => (c.email ?? "").toLowerCase() === e));
  const apply = r.application_url ?? r.facts?.apply_url ?? null;
  const named = r.people.filter((p) => !r.contacts.some((c) => c.name.toLowerCase() === p.name.toLowerCase()) && !(r.team ?? []).some((t) => t.name.toLowerCase() === p.name.toLowerCase()));
  const team = r.team ?? [];
  const teamNames = new Set(team.map((t) => t.name.toLowerCase()));
  const otherTeam = team.filter((t) => t.name.toLowerCase() !== r.who?.name.toLowerCase())
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)).slice(0, 5);
  const nobody = r.enriched && !r.contacts.length && !r.people.length && !team.length;
  const recent = !!d?.last_deal && Date.now() - new Date(d.last_deal).getTime() < 122 * 86_400_000;

  const addToCrm = async () => {
    try {
      await addInvestor(trackerEntry(r, note));
      setAdded(true);
      toast({ title: `${r.name} added to your investor tracker` });
    } catch { toast({ title: "Couldn't add to your tracker", variant: "destructive" }); }
  };

  return (
    <Card className="p-4 md:p-5 space-y-4" data-testid="agent-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">#{n}</span>
            <Link to={investorHref(r.slug)} className="text-lg font-bold hover:underline">{r.name}</Link>
            <Badge variant="outline" className={cn("text-xs", s.cls)}>{s.label}{r.free ? " · free" : ""}</Badge>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {d?.confirmed && <Badge variant="secondary" className="text-xs gap-1"><BadgeCheck className="h-3.5 w-3.5" /> Confirmed by the fund</Badge>}
            {d?.specialist && <Badge variant="secondary" className="text-xs">Sector specialist</Badge>}
            {(r.tier === 1 || r.tier === 2) && <Badge variant="secondary" className="text-xs gap-1 bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100" data-testid="agent-backer">
              <Building2 className="h-3.5 w-3.5" /> Backed companies like yours</Badge>}
            {d && !d.well_known && d.founders_here === 0 && <Badge variant="secondary" className="text-xs">Less obvious pick</Badge>}
            {d?.well_known && <Badge variant="outline" className="text-xs">Well-known — expect a queue</Badge>}
            {r.chatbot === false && (
              <Badge variant="secondary" className="text-xs" title="We asked a general AI chatbot the same question. It didn't name this investor." data-testid="agent-not-chatbot">
                Not in a chatbot's answer
              </Badge>
            )}
            {recent && <Badge variant="secondary" className="text-xs gap-1"><TrendingUp className="h-3.5 w-3.5" /> Invested in the last 4 months</Badge>}
            {!!r.fund_news?.length && <Badge variant="secondary" className="text-xs gap-1"><Newspaper className="h-3.5 w-3.5" /> New fund</Badge>}
          </div>
          <div className="text-sm text-muted-foreground">
            {TYPE_LABEL[r.type] ?? "Investor"}{r.hq ? ` · ${r.hq}` : ""}{r.ticket ? ` · Cheque ${r.ticket}` : ""}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {r.website && <Button asChild size="sm" variant="outline" className="gap-1 min-h-[40px]"><a href={ensureUrl(r.website)} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" /> Website</a></Button>}
          {apply && <Button asChild size="sm" className="gap-1 min-h-[40px]"><a href={ensureUrl(apply)} target="_blank" rel="noreferrer">Apply / pitch</a></Button>}
          <Button size="sm" variant="outline" className="gap-1 min-h-[40px]" onClick={addToCrm} disabled={added}>{added ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />} {added ? "In tracker" : "Add to tracker"}</Button>
        </div>
      </div>

      {(peers.length > 0 || (nearby.length > 0 && r.tier === 3)) && (
        <PeerBlock peers={peers.length ? peers : nearby} near={!peers.length} />
      )}

      <div>
        <h3 className="text-sm font-semibold mb-1">Why they fit you</h3>
        {evidence.length ? (
          <ul className="space-y-1">
            {evidence.map((x) => <li key={x} className="text-sm flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />{x}</li>)}
          </ul>
        ) : peers.length || nearby.length ? null
          : <p className="text-sm text-muted-foreground">No deals or portfolio on record yet — this one is based on what their profile says.</p>}
        {!!r.stated?.length && <p className="text-xs text-muted-foreground mt-1.5">Their profile also says: {r.stated.map((x) => x.replace(/^Says it /, "")).join(" · ")}</p>}
      </div>

      {quotes.length > 0 && (
        <div className="space-y-1.5" data-testid="agent-quotes">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Quote className="h-4 w-4" /> In their own words</h3>
          {quotes.map((q) => (
            <p key={q.text} className="text-sm italic border-l-2 border-primary/50 pl-3">“{q.text}” <a href={q.source} target="_blank" rel="noreferrer" className="not-italic text-xs text-muted-foreground hover:underline">({host(q.source)})</a></p>
          ))}
        </div>
      )}

      {d && (d.portfolio_total > 0 || d.deals_total > 0) && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Target className="h-4 w-4" /> How they invest</h3>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
            {d.portfolio_total > 0 && <Stat label="Portfolio on record" value={`${d.portfolio_total}${d.sector_count ? ` · ${d.sector_count} in your sector` : ""}`} />}
            {d.africa_count > 0 && <Stat label="In Africa" value={String(d.africa_count)} />}
            {d.leads > 0 && <Stat label="Rounds led" value={String(d.leads)} />}
            {d.typical_round && <Stat label="Typical round" value={d.typical_round} />}
            {d.last_deal && <Stat label="Last deal" value={monthYear(d.last_deal)} />}
          </dl>
          {d.coinvestors.length > 0 && <p className="text-xs text-muted-foreground">Often invests alongside {d.coinvestors.join(", ")} — worth a look too.</p>}
        </div>
      )}

      {!!r.fund_news?.length && (
        <div className="space-y-1" data-testid="agent-fund-news">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Newspaper className="h-4 w-4" /> New money to invest</h3>
          {r.fund_news.map((f) => (
            <p key={f.url} className="text-sm">
              {f.title}{f.amount ? ` · ${f.amount}` : ""}{f.date ? ` · ${monthYear(f.date)}` : ""}{" "}
              <a href={f.url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">source</a>
            </p>
          ))}
          <p className="text-xs text-muted-foreground">A fund that just raised is usually looking for new companies.</p>
        </div>
      )}

      {r.outcomes && (
        <div className="rounded-md bg-muted/50 px-3 py-2 text-sm" data-testid="agent-outcomes">
          <span className="font-semibold inline-flex items-center gap-1.5"><MessageCircle className="h-4 w-4" /> Founders on VenturePrep:</span>{" "}
          {r.outcomes.replied} of {r.outcomes.founders} got a reply
          {r.outcomes.median_days != null ? `, usually within ${r.outcomes.median_days} day${r.outcomes.median_days === 1 ? "" : "s"}` : ""}
          {r.outcomes.meetings ? ` · ${r.outcomes.meetings} got a meeting` : ""}.
          <span className="text-xs text-muted-foreground"> Pooled, no names.</span>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        {/* Who to talk to */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold flex items-center gap-1.5"><Users className="h-4 w-4" /> Who to contact</h3>
          {r.who && <WhoBlock w={r.who} org={r.name} />}
          {otherTeam.map((t) => <TeamRow key={`t-${t.name}`} t={t} org={r.name} />)}
          {r.contacts.filter((c) => !teamNames.has(c.name.toLowerCase())).map((c) => (
            <div key={`c-${c.name}-${c.email ?? ""}`} className="text-sm break-words">
              <span className="font-medium">{c.name}</span>{c.title ? <span className="text-muted-foreground"> · {c.title}</span> : null}
              {c.email && <a href={`mailto:${c.email}`} className="ml-2 inline-flex items-center gap-1 text-primary hover:underline"><Mail className="h-3.5 w-3.5" />{c.email}</a>}
            </div>
          ))}
          {named.map((p) => <PersonRow key={`p-${p.name}`} p={p} org={r.name} />)}
          {publicEmails.map((e) => (
            <div key={e} className="text-sm">Public email on their site: <a href={`mailto:${e}`} className="text-primary hover:underline">{e}</a></div>
          ))}
          {loading && <div className="text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin inline mr-1" />Reading their website for the team and what they look for…</div>}
          {!loading && r.retry && (
            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2" data-testid="agent-retry">
              <span>We couldn't read their website just now.</span>
              <Button size="sm" variant="outline" className="min-h-[40px]" onClick={onRetry}>Try again</Button>
            </div>
          )}
          {!loading && nobody && (
            <div className="text-xs text-muted-foreground space-y-1">
              <p>No named person on their website or in our data.{apply ? " Use their pitch form." : publicEmails.length ? " Use the public email above." : ""} Or find the partners on LinkedIn:</p>
              <a className="inline-flex items-center gap-1 text-primary hover:underline min-h-[32px]" href={linkedinSearch("partner", r.name)} target="_blank" rel="noreferrer"><Linkedin className="h-3.5 w-3.5" /> {r.name} partners on LinkedIn</a>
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
            {r.deals.map((dl, i) => (
              <li key={i} className="text-muted-foreground">
                <span className="text-foreground font-medium">{dl.company}</span>{dl.stage ? ` · ${dl.stage}` : ""}{dl.amount ? ` · ${dl.amount}` : ""}{dl.date ? ` · ${monthYear(dl.date)}` : ""}
                {dl.source && <a href={dl.source} target="_blank" rel="noreferrer" className="ml-1 text-primary hover:underline">source</a>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <NextSteps r={r} runId={runId} note={note} onNote={onNote} />

      <div className="text-right"><Link to={investorHref(r.slug)} className="text-sm text-primary hover:underline inline-flex items-center gap-1 min-h-[32px]"><Search className="h-3.5 w-3.5" /> Full profile</Link></div>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-muted/50 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

// ── Write the first email · prep for the meeting · what happened ───────────
function NextSteps({ r, runId, note, onNote }: { r: AgentResult; runId: string; note?: AgentNote; onNote: (p: Partial<AgentNote>) => void }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<"draft" | "prep" | "practise" | Outcome | "clear" | null>(null);
  const [open, setOpen] = useState<"draft" | "prep" | null>(null);

  const run = async <T,>(kind: "draft" | "prep", f: () => Promise<T>, done: (x: T) => void) => {
    setBusy(kind);
    try { done(await f()); setOpen(kind); } catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); } finally { setBusy(null); }
  };
  const setOutcome = async (s: Outcome | null) => {
    setBusy(s ?? "clear");
    try {
      const res = await investorAgent.outcome(runId, r.id, s);
      onNote({ status: s });
      if (s && res.tracker) toast({ title: "Your tracker is updated too" });
      if (s === "wrong_data") toast({ title: "Thanks — we'll check this investor's details" });
    } catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); } finally { setBusy(null); }
  };
  const practise = async () => {
    setBusy("practise");
    try { await investorAgent.practise(r.id); navigate("/simulation"); } catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); setBusy(null); }
  };

  return (
    <div className="border-t pt-4 space-y-3" data-testid="agent-next">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={open === "draft" ? "default" : "outline"} className="gap-1.5 min-h-[40px]" disabled={busy === "draft"} data-testid="agent-draft"
          onClick={() => note?.drafts ? setOpen(open === "draft" ? null : "draft") : run("draft", () => investorAgent.draft(runId, r.id), (d) => onNote({ drafts: d }))}>
          {busy === "draft" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileEdit className="h-4 w-4" />} {note?.drafts ? "Your first email" : "Write my first email"}
        </Button>
        <Button size="sm" variant={open === "prep" ? "default" : "outline"} className="gap-1.5 min-h-[40px]" disabled={busy === "prep"} data-testid="agent-prep"
          onClick={() => note?.prep ? setOpen(open === "prep" ? null : "prep") : run("prep", () => investorAgent.prep(runId, r.id), (p) => onNote({ prep: p }))}>
          {busy === "prep" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Target className="h-4 w-4" />} Before you pitch them
        </Button>
      </div>

      {open === "draft" && note?.drafts && <DraftView d={note.drafts} />}
      {open === "prep" && note?.prep && (
        <PrepView p={note.prep} name={r.name} onPractise={practise} practising={busy === "practise"} />
      )}

      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">What happened with {r.name}?</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Outcome">
          {OUTCOMES.map((o) => (
            <button key={o.value} type="button" data-testid={`agent-outcome-${o.value}`} disabled={!!busy}
              onClick={() => setOutcome(note?.status === o.value ? null : o.value)}
              className={cn("rounded-full border px-3 min-h-[40px] text-sm transition", note?.status === o.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted/50")}>
              {busy === o.value ? <Loader2 className="h-3.5 w-3.5 animate-spin inline" /> : o.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const { toast } = useToast();
  return (
    <Button size="sm" variant="ghost" className="gap-1 min-h-[40px]" onClick={() => navigator.clipboard.writeText(text).then(() => toast({ title: "Copied" })).catch(() => toast({ title: "Couldn't copy", variant: "destructive" }))}>
      <Copy className="h-3.5 w-3.5" /> {label}
    </Button>
  );
}

function DraftView({ d }: { d: Drafts }) {
  return (
    <div className="rounded-lg bg-muted/40 p-3 space-y-3 text-sm" data-testid="agent-draft-view">
      <p className="text-xs text-muted-foreground">Fill in anything in [square brackets] — we never guess your numbers.</p>
      <div>
        <div className="flex items-center justify-between gap-2"><b>First email</b><CopyButton text={`Subject: ${d.subject}\n\n${d.email}`} /></div>
        <p className="text-muted-foreground">Subject: {d.subject}</p>
        <p className="whitespace-pre-wrap">{d.email}</p>
      </div>
      {d.intro_ask && (
        <div>
          <div className="flex items-center justify-between gap-2"><b>Ask a founder they backed for an intro</b><CopyButton text={d.intro_ask} /></div>
          <p className="whitespace-pre-wrap">{d.intro_ask}</p>
        </div>
      )}
      {d.linkedin && (
        <div>
          <div className="flex items-center justify-between gap-2"><b>LinkedIn note</b><CopyButton text={d.linkedin} /></div>
          <p className="whitespace-pre-wrap">{d.linkedin}</p>
        </div>
      )}
    </div>
  );
}

function PrepView({ p, name, onPractise, practising }: { p: Prep; name: string; onPractise: () => void; practising: boolean }) {
  return (
    <div className="rounded-lg bg-muted/40 p-3 space-y-3 text-sm" data-testid="agent-prep-view">
      <div>
        <b>{name} will likely ask</b>
        <ol className="list-decimal pl-5 mt-1 space-y-1">{p.questions.map((q) => <li key={q}>{q}</li>)}</ol>
      </div>
      {p.angle && <p><b>Lead with:</b> {p.angle}</p>}
      {p.avoid && <p><b>Avoid:</b> {p.avoid}</p>}
      {!!p.gaps.length && <p><b>Gaps they'll spot</b> (from your Founder DNA): {p.gaps.join(" · ")}</p>}
      {!!p.warnings.length && <ul className="list-disc pl-5 text-amber-700 dark:text-amber-300">{p.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <Button size="sm" className="gap-1.5 min-h-[40px]" onClick={onPractise} disabled={practising} data-testid="agent-practise">
        {practising ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />} Practise this meeting in the Simulator
      </Button>
    </div>
  );
}

// Who reads decks first: associates and principals, then venture partners, analysts, partners, leaders.
const LEVEL_ORDER: Level[] = ["associate", "principal", "venture_partner", "analyst", "scout", "partner", "leader", "other"];
const EVIDENCE_LABEL: Record<string, string> = { deal_quote: "quoted in deal news", team_page: "their team page", listing: "investor directory", board: "board seat", event: "event speaker" };

function WhoBlock({ w, org }: { w: WhoToEmail; org: string }) {
  return (
    <div className="rounded-md border border-primary/40 bg-primary/5 p-3 space-y-1" data-testid="agent-who">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1"><UserCheck className="h-3.5 w-3.5" /> Email first</p>
      <p className="text-sm"><span className="font-semibold">{w.name}</span>{w.title ? <span className="text-muted-foreground"> · {w.title}</span> : null}</p>
      <p className="text-xs text-muted-foreground">{w.why}</p>
      <div className="flex flex-wrap items-center gap-x-3 text-xs">
        {w.email && <a href={`mailto:${w.email}`} className="inline-flex items-center gap-1 text-primary hover:underline min-h-[32px]"><Mail className="h-3.5 w-3.5" />{w.email}</a>}
        <a href={w.linkedin ?? linkedinSearch(w.name, org)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline min-h-[32px]">
          <Linkedin className="h-3.5 w-3.5" />{w.linkedin ? "LinkedIn" : "Find on LinkedIn"}
        </a>
        {w.source && /^https?:/.test(w.source) && <a href={w.source} target="_blank" rel="noreferrer" className="text-muted-foreground hover:underline min-h-[32px] inline-flex items-center">({host(w.source)})</a>}
      </div>
    </div>
  );
}

function TeamRow({ t, org }: { t: TeamPerson; org: string }) {
  const ev = t.evidence.find((e) => /^https?:/.test(e.url));
  return (
    <div className="text-sm flex flex-wrap items-center gap-x-2">
      <span className="font-medium">{t.name}</span>
      <span className="text-muted-foreground">· {t.title || LEVEL_LABEL[t.level]}</span>
      <a href={t.linkedin ?? linkedinSearch(t.name, org)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline text-xs min-h-[32px]">
        <Linkedin className="h-3.5 w-3.5" />{t.linkedin ? "LinkedIn" : "Find on LinkedIn"}
      </a>
      {ev && <a href={ev.url} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline" title="Where we found this person">({EVIDENCE_LABEL[ev.kind] ?? host(ev.url)})</a>}
    </div>
  );
}

function PersonRow({ p, org, indent }: { p: AgentResult["people"][number]; org: string; indent?: boolean }) {
  return (
    <div className={cn("text-sm flex flex-wrap items-center gap-x-2", indent && "pl-3")}>
      <span className="font-medium">{p.name}</span>{p.role && <span className="text-muted-foreground">· {p.role}</span>}
      <a href={p.linkedin ?? linkedinSearch(p.name, org)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline text-xs min-h-[32px]">
        <Linkedin className="h-3.5 w-3.5" />{p.linkedin ? "LinkedIn" : "Find on LinkedIn"}
      </a>
      <a href={p.source} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline" title="Where we found this name">({host(p.source)})</a>
    </div>
  );
}

// ── Companies like yours ───────────────────────────────────────────────────
function groupTitle(r: AgentResult, prev: AgentResult | undefined, cr: Criteria): string | null {
  const g = (x: AgentResult) => x.tier == null ? 0 : x.tier <= 2 ? 1 : x.tier === 3 ? 3 : 4;
  if (prev && g(prev) === g(r)) return null;
  if (g(r) === 1) return `Backed ${cr.sector} companies like yours`;
  if (g(r) === 3) return "Backed sectors next to yours";
  if (g(r) === 4) return `Say they invest in ${cr.sector}`;
  return null;
}

function PeerBlock({ peers, near }: { peers: Peer[]; near: boolean }) {
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30 p-3 space-y-1.5" data-testid="agent-peers">
      <h3 className="text-sm font-semibold flex items-center gap-1.5"><Building2 className="h-4 w-4" /> {near ? "Companies they backed in sectors next to yours" : "Companies like yours they backed"}</h3>
      <ul className="space-y-1">
        {peers.slice(0, 5).map((p) => (
          <li key={p.name} className="text-sm flex flex-wrap items-baseline gap-x-2">
            <span>{peerText(p)}</span>
            {p.source && <a href={p.source} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline min-h-[24px]">{p.date ? "the round" : "their portfolio"} ({host(p.source)})</a>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Free, before the list: the companies like yours that raised lately (names of investors come with the list). */
function MapTeaser({ preview, cr }: { preview: Preview; cr: Criteria }) {
  const same = (preview.sector_map ?? []).filter((m) => !m.near);
  const backers = preview.backers ?? 0;
  if (!same.length && !backers) return null;
  const years = cr.years ?? 3;
  return (
    <p className="text-xs text-muted-foreground" data-testid="agent-map-teaser">
      {same.length > 0 && <>{same.length} {cr.sector} compan{same.length === 1 ? "y" : "ies"} like yours raised in the last {years} years ({same.slice(0, 4).map((m) => m.company).join(", ")}{same.length > 4 ? "…" : ""}). </>}
      {backers > 0 && <><b className="text-foreground">{backers}</b> investor{backers === 1 ? " has" : "s have"} backed companies like yours — they come first in your list.</>}
    </p>
  );
}

function SectorMap({ rows, cr }: { rows: SectorMapRow[]; cr: Criteria }) {
  const [all, setAll] = useState(false);
  const same = rows.filter((m) => !m.near);
  const near = rows.filter((m) => m.near);
  const years = cr.years ?? 3;
  const where = cr.country ? countryName(cr.country) : "Africa";
  const Row = ({ m }: { m: SectorMapRow }) => (
    <li className="py-2 border-t first:border-t-0 space-y-1">
      <div className="text-sm flex flex-wrap items-baseline gap-x-2">
        <b>{m.company}</b>
        <span className="text-muted-foreground">{[m.country ? countryName(m.country) : null, m.round, m.amount, monthYearOf(m.date)].filter(Boolean).join(" · ")}</span>
        {m.source && <a href={m.source} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline">source</a>}
      </div>
      {m.investors.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {m.investors.map((i) => (
            <span key={i.id} className={cn("rounded-full border px-2 py-0.5 text-xs", i.in_list ? "border-primary bg-primary/10 font-medium" : "bg-background")}>
              {i.name}{i.lead ? " · led" : ""}
            </span>
          ))}
        </div>
      )}
    </li>
  );
  const shownSame = all ? same : same.slice(0, 5);
  return (
    <Card className="p-4 space-y-2" data-testid="agent-sector-map">
      <h2 className="font-semibold flex items-center gap-1.5"><TrendingUp className="h-4 w-4" /> Who backs {cr.sector} now</h2>
      <p className="text-sm text-muted-foreground">
        Companies like yours that raised in the last {years} years{cr.country ? `, ${where} first` : ""}, and every investor in those rounds.
        Highlighted names are in your lists. These investors have already said yes to {cr.sector} — that's why they come first.
      </p>
      {same.length ? <ul>{shownSame.map((m) => <Row key={m.company} m={m} />)}</ul>
        : <p className="text-sm">We have no {cr.sector} rounds in {where} from the last {years} years yet. Try 5 years, or "anywhere in Africa".</p>}
      {all && near.length > 0 && (
        <>
          <h3 className="text-sm font-semibold pt-2">Sectors next to yours</h3>
          <ul>{near.map((m) => <Row key={m.company} m={m} />)}</ul>
        </>
      )}
      {(same.length > 5 || near.length > 0) && (
        <Button variant="ghost" size="sm" className="min-h-[40px] -ml-2" onClick={() => setAll(!all)} data-testid="agent-map-more">
          {all ? "Show less" : `Show all${near.length ? ` (and ${near.length} in sectors next to yours)` : ""}`}
        </Button>
      )}
    </Card>
  );
}
