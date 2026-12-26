// ── "Planning my raise" and "Comparing offers" panels ───────────────────────
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { loanCost, money, payout, pct, raiseForRunway, round, type CapTable, type DealTerms } from "@/lib/deal-math";
import { checkClauses, verdict } from "@/lib/deal-clauses";
import { dealLine } from "@/lib/deal-summary";
import type { DealAssumptions } from "@/lib/deal-room";
import { TermsForm } from "./TermsForm";

/** Raise ← runway, and a check that the Vault (which the deck and every agent read) says the same. */
export function PlanPanel({ terms, assumptions, onAssumptions, onUseAmount }: {
  terms: DealTerms; assumptions: DealAssumptions; onAssumptions: (a: DealAssumptions) => void; onUseAmount: (n: number) => void;
}) {
  const [vaultAsk, setVaultAsk] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    apiClient.get<{ dna?: { fundraising_ask_usd?: number | null } }>("/vault/identity")
      .then((r) => { if (live) setVaultAsk(r?.dna?.fundraising_ask_usd ?? null); })
      .catch(() => { if (live) setVaultAsk(null); });
    return () => { live = false; };
  }, []);
  const c = terms.currency || "USD";
  const need = raiseForRunway(assumptions.burn ?? 0, assumptions.runway_months ?? 18, assumptions.cash ?? 0);
  const num = (k: "burn" | "runway_months" | "cash", label: string) => (
    <div className="space-y-1">
      <Label htmlFor={`plan-${k}`} className="text-xs font-semibold text-muted-foreground">{label}</Label>
      <Input id={`plan-${k}`} type="number" min={0} value={assumptions[k] ?? (k === "runway_months" ? 18 : "")}
        onChange={(e) => onAssumptions({ ...assumptions, [k]: e.target.value === "" ? null : Number(e.target.value) })} />
    </div>
  );
  const mismatch = c === "USD" && vaultAsk && terms.amount && Math.abs(vaultAsk - terms.amount) / Math.max(vaultAsk, terms.amount) > 0.1;

  return (
    <Card className="p-4 space-y-3">
      <h3 className="text-sm font-semibold">How much should you raise?</h3>
      <p className="text-xs text-muted-foreground">Investors expect a round to last 18–24 months. We add a 20% buffer because things take longer than planned.</p>
      <div className="grid grid-cols-3 gap-3">
        {num("burn", `Monthly spend after the raise (${c})`)}
        {num("runway_months", "Months it should last")}
        {num("cash", `Cash in the bank now (${c})`)}
      </div>
      {need > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-primary/5 border border-primary/15 p-3">
          <span className="text-sm">Raise about <b>{money(need, c)}</b></span>
          {terms.amount !== need && <Button type="button" size="sm" variant="outline" onClick={() => onUseAmount(need)}>Use this amount</Button>}
        </div>
      )}
      {vaultAsk !== undefined && (
        mismatch ? (
          <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="ask-mismatch">
            Your Vault (and so your deck and pitch practice) says you're raising <b>{money(vaultAsk)}</b>, but this plan says <b>{money(terms.amount)}</b>. Investors notice when the numbers don't match — <Link to="/project" className="underline font-semibold">update your Vault</Link> or change the plan.
          </p>
        ) : vaultAsk && terms.amount ? (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">Matches the raise in your Vault ({money(vaultAsk)}).</p>
        ) : !vaultAsk ? (
          <p className="text-xs text-muted-foreground">Add your raise to your <Link to="/project" className="underline font-semibold">Vault</Link> so your deck review and pitch practice use the same number.</p>
        ) : null
      )}
    </Card>
  );
}

/** The other offer, side by side on the same cap table and sale prices. */
export function ComparePanel({ a, b, cap, exits, nextPreMoney, onB }: {
  a: DealTerms; b: DealTerms; cap: CapTable; exits: number[]; nextPreMoney?: number | null; onB: (t: DealTerms) => void;
}) {
  const offers = [a, b].map((t) => {
    const r = round(t, cap, nextPreMoney);
    const v = verdict(checkClauses(t, cap));
    return { t, r, v, loan: t.instrument === "loan" ? loanCost(t) : null };
  });
  const c = a.currency || "USD";
  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <h3 className="text-sm font-semibold">The other offer</h3>
        <TermsForm terms={b} onChange={onB} idPrefix="b" />
      </Card>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-xs" data-testid="compare-table">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1" /><th className="font-semibold text-foreground">This offer</th><th className="font-semibold text-foreground">Other offer</th></tr></thead>
          <tbody>
            <Row label="The deal" cells={offers.map((o) => dealLine(o.t))} />
            <Row label="Founders keep" cells={offers.map((o) => (o.t.instrument === "loan" ? `${pct(o.r.founders)} (no shares sold)` : o.r.ok ? pct(o.r.founders) : o.r.reason ?? "—"))} bold />
            <Row label="Investor gets" cells={offers.map((o) => (o.t.instrument === "loan" ? "—" : o.r.ok ? pct(o.r.newInvestor) : "—"))} />
            <Row label="Cost of the money" cells={offers.map((o) => (o.loan ? `${money(o.loan.interest, o.t.currency)} interest${o.loan.monthly ? `, ${money(o.loan.monthly, o.t.currency)}/month` : ""}` : "Shares (no repayments)"))} />
            {exits.filter((x) => x > 0).map((x) => (
              <Row key={x} label={`Founders get at a ${money(x, c)} sale`} cells={offers.map((o) => money(payout(o.t, o.r, x).founders, o.t.currency))} />
            ))}
            <Row label="Clause check" cells={offers.map((o) => o.v.text)} />
          </tbody>
        </table>
        {a.currency !== b.currency && <p className="mt-2 text-xs text-amber-600">The offers are in different currencies; sale prices are read in each offer's own currency.</p>}
      </Card>
    </div>
  );
}

function Row({ label, cells, bold }: { label: string; cells: string[]; bold?: boolean }) {
  return (
    <tr className="border-t border-border/40 align-top">
      <td className="py-1.5 pr-2 font-semibold text-muted-foreground">{label}</td>
      {cells.map((x, n) => <td key={n} className={bold ? "font-semibold" : ""}>{x}</td>)}
    </tr>
  );
}
