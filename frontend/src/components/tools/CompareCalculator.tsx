import { useState, useMemo } from "react";
import { DollarSign, GitCompare } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { fmt, pct, HowToCard } from "./ToolboxHelpers";

export function CompareCalculator() {
  const [amount, setAmount] = useState(500_000);
  const [valuationCap, setValuationCap] = useState(5_000_000);
  const [discountRate, setDiscountRate] = useState(20);
  const [loanRate, setLoanRate] = useState(14);
  const [loanTerm, setLoanTerm] = useState(36);
  const [equityPreMoney, setEquityPreMoney] = useState(4_000_000);
  const [sharesOutstanding, setSharesOutstanding] = useState(10_000_000);
  const [nextRoundPre, setNextRoundPre] = useMemo(() => [8_000_000, () => {}], []); // Wait, let's see. In original code it was [nextRoundPre, setNextRoundPre] = useState(8_000_000);
  const [realNextRoundPre, setRealNextRoundPre] = useState(8_000_000);

  // ── SAFE calc ──
  const safeCapPrice = valuationCap / sharesOutstanding;
  const safeDiscPrice = (realNextRoundPre / sharesOutstanding) * (1 - discountRate / 100);
  const safeEffPrice = Math.min(safeCapPrice, safeDiscPrice);
  const safeEffVal = safeEffPrice * sharesOutstanding;
  const safeShares = amount / safeEffPrice;
  const safeOwnership = (safeShares / (sharesOutstanding + safeShares)) * 100;

  // ── Loan calc ──
  const r = loanRate / 12 / 100;
  const loanPayment = r > 0
    ? amount * r * Math.pow(1 + r, loanTerm) / (Math.pow(1 + r, loanTerm) - 1)
    : amount / loanTerm;
  const loanTotal = loanPayment * loanTerm;
  const loanInterest = loanTotal - amount;

  // ── Equity calc ──
  const equityPPS = equityPreMoney / sharesOutstanding;
  const equityShares = amount / equityPPS;
  const equityOwnership = (equityShares / (sharesOutstanding + equityShares)) * 100;

  // Radar-style comparison table
  const comparison = [
    {
      factor: "Founder Dilution",
      SAFE: `${safeOwnership.toFixed(1)}% at conversion`,
      Loan: "0% — no equity given",
      Equity: `${equityOwnership.toFixed(1)}% immediately`,
    },
    {
      factor: "Cash Obligation",
      SAFE: "None until conversion",
      Loan: `${fmt(loanPayment)}/mo for ${loanTerm} months`,
      Equity: "None",
    },
    {
      factor: "Total Cost",
      SAFE: `${fmt(safeEffVal)} effective valuation`,
      Loan: `${fmt(loanInterest)} in interest`,
      Equity: `${fmt(equityPreMoney)} pre-money given up`,
    },
    {
      factor: "Investor Rights",
      SAFE: "Pro-rata, info rights",
      Loan: "Collateral, covenants",
      Equity: "Board seat, voting rights",
    },
    {
      factor: "Best For",
      SAFE: "Early stage, fast close",
      Loan: "Revenue-generating, asset-backed",
      Equity: "Scale, strategic partners",
    },
  ];

  // Chart: cost of capital at various exit scenarios
  const exitData = useMemo(() => {
    return [2, 4, 6, 8, 10, 15, 20].map(exitMul => {
      const exitVal = equityPreMoney * exitMul;
      const safeCostAtExit = safeOwnership / 100 * exitVal;
      const loanCostAtExit = loanInterest;
      const equityCostAtExit = equityOwnership / 100 * exitVal;
      return {
        label: `${exitMul}x`,
        SAFE: parseFloat((safeCostAtExit / 1000).toFixed(0)),
        Loan: parseFloat((loanCostAtExit / 1000).toFixed(0)),
        Equity: parseFloat((equityCostAtExit / 1000).toFixed(0)),
      };
    });
  }, [safeOwnership, equityOwnership, loanInterest, equityPreMoney]);

  return (
    <div className="space-y-6">
      <HowToCard
        title="How to Use the Comparative Analysis — What to Look For"
        items={[
          "This tool shows the real cost of SAFE, Loan, and Equity financing for the same amount of capital raised.",
          "SAFE: no immediate dilution, but converts to equity later. The cap determines how much your future self pays.",
          "Loan: zero dilution but cash obligations from day one. Dangerous if monthly revenue doesn't cover the payment.",
          "Equity: immediate dilution but no cash repayment. Investors own a piece permanently — and that piece grows with your company.",
          "The exit cost chart is the most important: as your company grows, the cost of giving up equity (SAFE/Equity) compounds. A loan's cost is fixed.",
          "Rule of thumb: if you're confident in growth, loans protect ownership. If uncertain of exit, equity is safer than debt.",
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-4 p-6 space-y-5 self-start">
          <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Shared Parameters</h3>
          <div className="space-y-1.5">
            <Label htmlFor="compare-calculator-capital-raised" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Capital Raised ($)</Label>
            <div className="relative"><DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input id="compare-calculator-capital-raised" type="number" className="pl-9 h-11 font-bold" value={amount} onChange={e => setAmount(Number(e.target.value))} /></div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="compare-calculator-shares-outstanding" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Shares Outstanding</Label>
            <Input id="compare-calculator-shares-outstanding" type="number" className="h-11 font-bold" value={sharesOutstanding} onChange={e => setSharesOutstanding(Number(e.target.value))} />
          </div>

          <div className="pt-2 border-t border-border/40 space-y-3">
            <p className="text-xs font-black uppercase tracking-widest text-primary">SAFE Terms</p>
            {[
              { label: "Valuation Cap ($)", val: valuationCap, set: setValuationCap },
              { label: "Discount Rate (%)", val: discountRate, set: setDiscountRate },
              { label: "Next Round Pre-Money ($)", val: realNextRoundPre, set: setRealNextRoundPre },
            ].map(({ label, val, set }) => (
              <div key={label} className="space-y-1">
                <Label className="text-xs text-muted-foreground font-bold">{label}</Label>
                <Input aria-label={label} type="number" className="h-9 font-bold" value={val} onChange={e => set(Number(e.target.value))} />
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-border/40 space-y-3">
            <p className="text-xs font-black uppercase tracking-widest text-red-500">Loan Terms</p>
            {[
              { label: "Annual Rate (%)", val: loanRate, set: setLoanRate },
              { label: "Term (Months)", val: loanTerm, set: setLoanTerm },
            ].map(({ label, val, set }) => (
              <div key={label} className="space-y-1">
                <Label className="text-xs text-muted-foreground font-bold">{label}</Label>
                <Input aria-label={label} type="number" className="h-9 font-bold" value={val} onChange={e => set(Number(e.target.value))} />
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-border/40 space-y-3">
            <p className="text-xs font-black uppercase tracking-widest text-blue-500">Equity Terms</p>
            <div className="space-y-1">
              <Label htmlFor="compare-calculator-pre-money-valuation" className="text-xs text-muted-foreground font-bold">Pre-Money Valuation ($)</Label>
              <Input id="compare-calculator-pre-money-valuation" type="number" className="h-9 font-bold" value={equityPreMoney} onChange={e => setEquityPreMoney(Number(e.target.value))} />
            </div>
          </div>
        </Card>

        <div className="lg:col-span-8 space-y-5">
          {/* Summary cards */}
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: "SAFE", dilution: `${safeOwnership.toFixed(1)}%`, cost: "No cash cost", color: "border-primary bg-primary/5", badge: "text-primary bg-primary/10" },
              { label: "Loan", dilution: "0% dilution", cost: fmt(loanInterest) + " interest", color: "border-red-500/40 bg-red-500/5", badge: "text-red-500 bg-red-500/10" },
              { label: "Equity", dilution: `${equityOwnership.toFixed(1)}%`, cost: "No cash cost", color: "border-blue-500/40 bg-blue-500/5", badge: "text-blue-500 bg-blue-500/10" },
            ].map(({ label, dilution, cost, color, badge }) => (
              <Card key={label} className={cn("p-5 border-2", color)}>
                <Badge className={cn("text-xs font-black mb-3", badge)}>{label}</Badge>
                <p className="text-xl font-black">{dilution}</p>
                <p className="text-xs text-muted-foreground mt-1">{cost}</p>
              </Card>
            ))}
          </div>

          {/* Comparison table */}
          <Card className="p-5 overflow-x-auto">
            <h3 className="font-bold text-sm mb-4">Side-by-Side Breakdown</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50">
                  <th className="text-left py-2 pr-4 text-xs font-black uppercase tracking-widest text-muted-foreground">Factor</th>
                  <th className="text-left py-2 px-3 text-xs font-black uppercase tracking-widest text-primary">SAFE</th>
                  <th className="text-left py-2 px-3 text-xs font-black uppercase tracking-widest text-red-500">Loan</th>
                  <th className="text-left py-2 px-3 text-xs font-black uppercase tracking-widest text-blue-500">Equity</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((row, i) => (
                  <tr key={i} className="border-b border-border/30 last:border-0">
                    <td className="py-3 pr-4 font-bold text-xs text-muted-foreground whitespace-nowrap">{row.factor}</td>
                    <td className="py-3 px-3 text-xs leading-snug">{row.SAFE}</td>
                    <td className="py-3 px-3 text-xs leading-snug">{row.Loan}</td>
                    <td className="py-3 px-3 text-xs leading-snug">{row.Equity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Exit cost chart */}
          <Card className="p-6">
            <h3 className="font-bold text-sm mb-1">True Cost at Exit — Equity Value Given Up ($k)</h3>
            <p className="text-xs text-muted-foreground mb-5">As your company value grows, equity-based financing (SAFE/Equity) becomes exponentially more expensive vs a fixed-cost loan</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={exitData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border)/0.3)" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickFormatter={v => `$${v}k`} />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 12 }}
                    formatter={(v: any, name: string) => [`$${v}k`, name]} />
                  <Legend />
                  <Line type="monotone" dataKey="SAFE" stroke="#F5C518" strokeWidth={2.5} dot={false} />
                  <Line type="monotone" dataKey="Loan" stroke="#f43f5e" strokeWidth={2.5} dot={false} strokeDasharray="5 5" />
                  <Line type="monotone" dataKey="Equity" stroke="#3b82f6" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
