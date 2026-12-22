// Investor Match, step 1: confirm the search (warnings before anything is charged).
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Loader2, Search } from "@/components/icons";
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
import { useAuthStore } from "@/stores/auth-store";
import { AgentError, type AgentRun, COUNTRIES, type Criteria, fmtKes, fmtUsd, investorAgent, type InvestorKind, KINDS, parseMoney, type Preview, raiseFromProfile, SECTORS, STAGES, toCountry, toStage, YEARS } from "@/lib/investor-agent";
import { GAvatar } from "@/components/g/GAvatar";
import { GLoading } from "@/components/g/GLoading";
import { G_EMPTY, G_LOADING_COPY } from "@/content/g-copy";
import { MapTeaser } from "./SectorMap";

// ── Step 1: confirm ────────────────────────────────────────────────────────
export function ConfirmForm({ onFound }: { onFound: (r: AgentRun) => void }) {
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
            <button aria-pressed={cr.stage === s.value} key={s.value} type="button" onClick={() => setCr({ ...cr, stage: s.value })} data-testid={`agent-stage-${s.value}`}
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
                <button aria-pressed={currency === c} key={c} type="button" data-testid={`agent-currency-${c}`}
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
              <button aria-pressed={!!(cr.kinds.includes(k.value))} key={k.value} type="button" onClick={() => toggleKind(k.value)} data-testid={`agent-kind-${k.value}`}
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
              <button aria-pressed={cr.count === n} key={n} type="button" onClick={() => setCr({ ...cr, count: n })} data-testid={`agent-count-${n}`}
                className={cn("rounded-lg border px-5 min-h-[44px] font-medium transition", cr.count === n ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50")}>
                {n} investors
              </button>
            ))}
          </div>
          <span className="text-sm font-medium block pt-2">Recent deals means the last</span>
          <div className="flex gap-2" role="group" aria-label="How far back a deal counts as recent">
            {YEARS.map((y) => (
              <button aria-pressed={(cr.years ?? 3) === y} key={y} type="button" onClick={() => setCr({ ...cr, years: y })} data-testid={`agent-years-${y}`}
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
