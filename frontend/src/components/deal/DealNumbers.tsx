// ── What you keep, and what you'd take home ─────────────────────────────────
// Every number comes from lib/deal-math (never the AI), so it matches the summary.
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { afterNextRound, loanCost, money, payout, pct, type CapTable, type DealTerms, type RoundResult } from "@/lib/deal-math";
import type { DealAssumptions } from "@/lib/deal-room";

type Props = {
  terms: DealTerms; cap: CapTable; r: RoundResult; exits: number[]; assumptions: DealAssumptions;
  onCap: (c: CapTable) => void; onAssumptions: (a: DealAssumptions) => void;
};

export function DealNumbers({ terms, cap, r, exits, assumptions, onCap, onAssumptions }: Props) {
  const c = terms.currency || "USD";
  const nextDil = assumptions.next_dilution_pct ?? 20;
  const conv = terms.instrument === "safe" || terms.instrument === "note";
  const sum = cap.founders + cap.investors + cap.pool;
  const loan = terms.instrument === "loan" ? loanCost(terms) : null;

  const rows: Array<[string, number, number]> = [
    ["Founders", cap.founders / (sum || 100), r.founders],
    ["New investor", 0, r.newInvestor],
    ["Earlier investors", cap.investors / (sum || 100), r.priorInvestors],
    ["Option pool", cap.pool / (sum || 100), r.pool],
  ];

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <h3 className="text-sm font-semibold">Who owns the company today</h3>
        <div className="grid grid-cols-3 gap-3">
          {(["founders", "investors", "pool"] as const).map((k) => (
            <div key={k} className="space-y-1">
              <Label htmlFor={`cap-${k}`} className="text-xs font-semibold text-muted-foreground">{k === "founders" ? "Founders %" : k === "investors" ? "Earlier investors %" : "Option pool %"}</Label>
              <Input id={`cap-${k}`} type="number" min={0} max={100} value={cap[k]} onChange={(e) => onCap({ ...cap, [k]: Number(e.target.value) || 0 })} />
            </div>
          ))}
        </div>
        {Math.abs(sum - 100) > 0.5 && <p className="text-xs text-amber-600">These add up to {sum}%; we scale them to 100%.</p>}
      </Card>

      {terms.instrument === "loan" ? (
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-semibold">What this loan costs</h3>
          {loan?.monthly ? (
            <div className="grid grid-cols-3 gap-3 text-center">
              <Stat label="Monthly repayment" value={money(loan.monthly, c)} />
              <Stat label="Total interest" value={money(loan.interest, c)} />
              <Stat label="Total repaid" value={money(loan.total, c)} />
            </div>
          ) : <p className="text-xs text-muted-foreground">Enter the amount and the interest rate to see the repayments.</p>}
          <p className="text-xs text-muted-foreground">A loan takes no shares: you keep all your ownership, but the repayments come out of your cash every month, whatever happens.</p>
        </Card>
      ) : (
        <Card className="p-4 space-y-3">
          <h3 className="text-sm font-semibold">What you keep</h3>
          {conv && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="next-pre" className="text-xs font-semibold text-muted-foreground">Next round's expected pre-money (optional)</Label>
                <Input id="next-pre" type="number" min={0} value={assumptions.next_pre_money ?? ""} onChange={(e) => onAssumptions({ ...assumptions, next_pre_money: e.target.value ? Number(e.target.value) : null })} />
              </div>
              <p className="text-xs text-muted-foreground self-end">A {terms.instrument === "safe" ? "SAFE" : "note"} turns into shares at your next priced round, at the cap or the discount — whichever gives the investor more shares.</p>
            </div>
          )}
          {!r.ok ? <p className="text-xs text-muted-foreground">{r.reason}</p> : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead><tr className="text-muted-foreground text-left"><th className="py-1 font-semibold">Who</th><th className="font-semibold">Today</th><th className="font-semibold">After this deal</th><th className="font-semibold">After the next round*</th></tr></thead>
                  <tbody>
                    {rows.filter(([, a, b]) => a > 0 || b > 0).map(([who, before, after]) => (
                      <tr key={who} className="border-t border-border/40">
                        <td className="py-1.5 font-semibold">{who}</td><td>{pct(before)}</td><td className="font-semibold">{pct(after)}</td><td>{pct(afterNextRound(after, nextDil))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>* if the next round sells</span>
                <Input aria-label="Next round dilution %" type="number" min={0} max={60} className="h-7 w-16 text-xs" value={nextDil}
                  onChange={(e) => onAssumptions({ ...assumptions, next_dilution_pct: Math.min(60, Math.max(0, Number(e.target.value) || 0)) })} />
                <span>% of the company (20% is typical).</span>
              </div>
              <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-4">
                {r.postMoney ? <li>Post-money valuation: <b className="text-foreground">{money(r.postMoney, c)}</b></li> : null}
                {r.conversionValuation ? <li>Converts at <b className="text-foreground">{money(r.conversionValuation, c)}</b> (the {r.convertsAt === "cap" ? "valuation cap" : "discount"}){r.owed && terms.amount && r.owed > terms.amount ? `, including ${money(r.owed - terms.amount, c)} of interest` : ""}.</li> : null}
                {r.poolShuffleCost ? <li className="text-amber-700 dark:text-amber-400">Creating the pool before the money cuts your real pre-money to <b>{money(r.effectivePreMoney, c)}</b> — {money(r.poolShuffleCost, c)} of value paid by existing shareholders only.</li> : null}
              </ul>
            </>
          )}
        </Card>
      )}

      {(r.ok || terms.instrument === "loan") && <Card className="p-4 space-y-3">
        <h3 className="text-sm font-semibold">If the company is sold</h3>
        <p className="text-xs text-muted-foreground">Change the sale prices to ones that feel realistic for you. Assumes a sale right after this deal.</p>
        <div className="grid grid-cols-3 gap-2">
          {exits.map((x, n) => (
            <Input key={n} aria-label={`Sale price ${n + 1}`} type="number" min={0} value={x || ""}
              onChange={(e) => { const next = [...exits]; next[n] = Number(e.target.value) || 0; onAssumptions({ ...assumptions, exits: next }); }} />
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-muted-foreground text-left"><th className="py-1 font-semibold">Sale price</th><th className="font-semibold">Founders get</th><th className="font-semibold">{terms.instrument === "loan" ? "Lender is repaid" : "This investor gets"}</th><th className="font-semibold">Others</th></tr></thead>
            <tbody>
              {exits.filter((x) => x > 0).map((x) => {
                const p = payout(terms, r, x);
                return (
                  <tr key={x} className="border-t border-border/40">
                    <td className="py-1.5 font-semibold">{money(x, c)}</td>
                    <td className="font-semibold">{money(p.founders, c)}</td>
                    <td>{money(p.newInvestor + p.debtRepaid, c)}{p.investorTakesPreference && <span className="ml-1 text-xs text-amber-600">(takes preference)</span>}</td>
                    <td>{money(p.others, c)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {terms.instrument === "equity" && terms.participating && (
          <p className="text-xs text-amber-700 dark:text-amber-400">Participating preference: the investor gets their money back <b>and</b> a share of what's left, so founders get less at every sale price.</p>
        )}
      </Card>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-secondary/40 p-2"><div className="text-xs text-muted-foreground font-semibold">{label}</div><div className="text-sm font-semibold">{value}</div></div>;
}
