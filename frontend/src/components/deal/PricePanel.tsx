// ── "Price my round": five questions → instrument, valuation range, ownership, script ──
import { useState } from "react";
import { Calculator, ExternalLink, AlertTriangle } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { money, pct, type CapTable, type DealTerms } from "@/lib/deal-math";
import { BENCHMARKS, priceRound, type Investors, type PriceInputs, type PriceStage, type Registered } from "@/lib/deal-pricing";
import { INSTRUMENT_LABEL } from "@/lib/deal-summary";

const STAGES: Array<[PriceStage, string]> = [["idea", "Idea / building"], ["pre_seed", "Pre-seed: product, early users"], ["seed", "Seed: paying customers"], ["series_a", "Series A: repeatable growth"]];
const INVESTORS: Array<[Investors, string]> = [["angels", "Angels / friends"], ["accelerator", "Accelerator"], ["vc", "A VC fund"], ["dfi_or_impact", "Impact fund / DFI"], ["not_sure", "Not sure yet"]];
const REGISTERED: Array<[Registered, string]> = [["local", "At home (e.g. Kenya, Nigeria)"], ["delaware", "Delaware (US)"], ["mauritius_uk_other", "Mauritius, UK or elsewhere"], ["not_sure", "Not sure"]];

export function PricePanel({ terms, cap, saved, onSave, onApply }: {
  terms: DealTerms; cap: CapTable; saved?: Partial<PriceInputs> | null;
  onSave: (p: Partial<PriceInputs>) => void; onApply: (t: Partial<DealTerms>) => void;
}) {
  const [p, setP] = useState<Partial<PriceInputs>>(saved ?? {});
  const [show, setShow] = useState(!!saved?.stage);
  const currency = terms.currency || "USD";
  const input: PriceInputs = {
    stage: p.stage ?? "pre_seed", monthly_revenue: p.monthly_revenue ?? null, growth_pct: p.growth_pct ?? null,
    raise: p.raise ?? terms.amount ?? null, currency, investors: p.investors ?? "not_sure", registered: p.registered ?? "not_sure", founders_pct: cap.founders,
  };
  const r = priceRound(input);
  const up = (q: Partial<PriceInputs>) => { const n = { ...p, ...q }; setP(n); onSave(n); };
  const num = (k: "monthly_revenue" | "growth_pct" | "raise", label: string) => (
    <div className="space-y-1">
      <Label htmlFor={`price-${k}`} className="text-xs font-semibold text-muted-foreground">{label}</Label>
      <Input id={`price-${k}`} type="number" min={0} value={input[k] ?? ""} onChange={(e) => up({ [k]: e.target.value === "" ? null : Number(e.target.value) })} />
    </div>
  );
  const pick = <T extends string>(k: keyof PriceInputs, opts: Array<[T, string]>, label: string, value: T) => (
    <div className="space-y-1">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {opts.map(([id, l]) => (
          <button aria-pressed={value === id} key={id} type="button" onClick={() => up({ [k]: id })} data-testid={`price-${String(k)}-${id}`}
            className={cn("rounded-full border px-3 py-1 text-xs", value === id ? "border-primary bg-primary/10 font-semibold" : "hover:bg-secondary")}>{l}</button>
        ))}
      </div>
    </div>
  );

  if (!show) {
    return (
      <Card className="p-4 flex flex-wrap items-center gap-3 border-primary/30 bg-primary/5">
        <Calculator className="h-5 w-5 text-primary" />
        <div className="flex-1"><p className="text-sm font-semibold">Don't know what to ask for?</p><p className="text-xs text-muted-foreground">Answer 5 questions and we'll suggest the deal type, a fair valuation range and what to say.</p></div>
        <Button size="sm" onClick={() => setShow(true)} data-testid="price-open">Price my round</Button>
      </Card>
    );
  }

  return (
    <Card className="p-4 space-y-4" data-testid="price-panel">
      <h3 className="text-sm font-semibold flex items-center gap-2"><Calculator className="h-4 w-4 text-primary" />Price my round</h3>
      {pick("stage", STAGES, "1. Where are you?", input.stage)}
      <div className="grid grid-cols-2 gap-3">
        {num("monthly_revenue", `2. Revenue per month (${currency}) — 0 if none`)}
        {num("growth_pct", "…growing % a month")}
      </div>
      {num("raise", `3. How much you want to raise (${currency})`)}
      {pick("investors", INVESTORS, "4. Who are you raising from?", input.investors)}
      {pick("registered", REGISTERED, "5. Where is your company registered?", input.registered)}

      {r.ok ? (
        <div className="space-y-3 border-t pt-3" data-testid="price-result">
          <div className="rounded-lg bg-primary/5 border border-primary/15 p-3 space-y-1">
            <p className="text-sm"><b>Deal type:</b> {INSTRUMENT_LABEL[r.instrument]}</p>
            <p className="text-xs text-muted-foreground">{r.instrumentWhy}</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-lg border p-3">
              <p className="text-xs font-semibold text-muted-foreground">Valuation range (post-money)</p>
              <p className="text-lg font-semibold" data-testid="price-range">{money(r.postLow, currency)} – {money(r.postHigh, currency)}</p>
              <p className="text-xs text-muted-foreground">Selling {pct(r.band.low, 0)}–{pct(r.band.high, 0)} for {money(input.raise, currency)}. {r.band.why}</p>
            </div>
            <div className="rounded-lg border p-3 text-sm space-y-0.5">
              <p className="text-xs font-semibold text-muted-foreground">Founders own</p>
              <p>Today: <b>{pct(r.foundersNow, 0)}</b></p>
              <p>After this round: <b>{pct(r.foundersAfter[0], 0)}–{pct(r.foundersAfter[1], 0)}</b></p>
              <p>After a typical next round (~20%): <b>{pct(r.foundersAfterNext[0], 0)}–{pct(r.foundersAfterNext[1], 0)}</b></p>
            </div>
          </div>
          {r.warnings.map((w) => <p key={w} className="text-xs text-amber-700 dark:text-amber-400"><AlertTriangle className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle" />{w}</p>)}
          <p className="text-xs text-muted-foreground">How we got this: valuation = what you raise ÷ the share founders usually sell at your stage. It is a starting point for the conversation, not a market price — your traction, team and the investor decide the final number.</p>
          <Button size="sm" onClick={() => onApply(r.terms)} data-testid="price-apply">Use these terms in my plan</Button>
          <div className="space-y-1">
            <p className="text-xs font-semibold">What to say</p>
            {r.script.map((s) => <p key={s} className="text-xs rounded bg-secondary/40 px-2 py-1">{s}</p>)}
          </div>
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold">The numbers behind this (with sources)</summary>
            <table className="mt-2 w-full">
              <tbody>
                {BENCHMARKS.map((b) => (
                  <tr key={b.label} className="border-t align-top">
                    <td className="py-1 pr-2">{b.label}</td>
                    <td className="py-1 pr-2 font-semibold whitespace-nowrap">{b.value}</td>
                    <td className="py-1 text-muted-foreground"><a href={b.url} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-0.5">{b.source}<ExternalLink className="h-3 w-3" /></a> · {b.period}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-muted-foreground">We couldn't find a reliable published median valuation for African pre-seed or seed rounds, so we don't show one. Check the sources before quoting these figures.</p>
          </details>
        </div>
      ) : <p className="text-xs text-muted-foreground">{r.reason}</p>}
    </Card>
  );
}
