import { useMemo } from "react";
import { DollarSign, TrendingUp, BarChart2, Info, AlertCircle, GitCompare } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { useStoredState, fmt, pct, HowToCard } from "./ToolboxHelpers";

export function LoanCalculator() {
  const [principal, setPrincipal] = useStoredState("loan_principal", 500_000);
  const [annualRate, setAnnualRate] = useStoredState("loan_rate", 12);
  const [termMonths, setTermMonths] = useStoredState("loan_term", 36);
  const [gracePeriod, setGracePeriod] = useStoredState("loan_grace", 0); // months of interest-only

  const r = annualRate / 12 / 100;
  const amortMonths = termMonths - gracePeriod;

  // Monthly payment (amortising portion)
  const monthlyPayment = r > 0 && amortMonths > 0
    ? principal * r * Math.pow(1 + r, amortMonths) / (Math.pow(1 + r, amortMonths) - 1)
    : principal / amortMonths;

  const totalPaid = monthlyPayment * amortMonths + (principal * r * gracePeriod);
  const totalInterest = totalPaid - principal;

  // Amortisation schedule
  const chartData = useMemo(() => {
    const data = [];
    let balance = principal;
    for (let m = 0; m <= termMonths; m++) {
      data.push({
        month: `M${m}`,
        balance: Math.max(0, Math.round(balance)),
        principal: 0,
        interest: 0,
      });
      if (m < gracePeriod) {
        balance -= 0; // interest only
      } else {
        const interestPaid = balance * r;
        const principalPaid = monthlyPayment - interestPaid;
        balance -= principalPaid;
      }
      if (balance < 0) break;
    }
    return data;
  }, [principal, r, termMonths, gracePeriod, monthlyPayment]);

  return (
    <div className="space-y-6">
      <HowToCard
        title="How Loan Financing Works — What This Calculator Shows"
        items={[
          "A loan is debt financing — you borrow a fixed amount and repay it with interest over a set term. Unlike equity, you keep 100% ownership.",
          "Annual Interest Rate: the percentage of the outstanding balance charged per year. Startup loans typically range from 8–20% annually.",
          "Monthly Payment = Principal × r × (1+r)^n ÷ ((1+r)^n − 1), where r = monthly rate and n = term in months.",
          "Grace Period: months where you only pay interest — useful if you need time before revenue starts. The principal payment starts after the grace period.",
          "Key trade-off: loans preserve equity but create fixed cash obligations. If your monthly revenue doesn't comfortably cover the payment, this is a risk.",
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-4 p-6 space-y-5 self-start">
          <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Loan Terms</h3>
          {[
            { label: "Loan Amount (Principal)", val: principal, set: setPrincipal, icon: DollarSign },
            { label: "Annual Interest Rate (%)", val: annualRate, set: setAnnualRate, icon: TrendingUp },
            { label: "Loan Term (Months)", val: termMonths, set: setTermMonths, icon: BarChart2 },
            { label: "Grace Period (Months)", val: gracePeriod, set: setGracePeriod, icon: Info },
          ].map(({ label, val, set, icon: Icon }) => (
            <div key={label} className="space-y-1.5">
              <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground">{label}</Label>
              <div className="relative">
                <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input aria-label={label} type="number" className="pl-9 h-11 font-bold" value={val}
                  onChange={e => set(Number(e.target.value))} />
              </div>
            </div>
          ))}

          <div className="p-3 rounded-[8px] bg-primary/5 border border-primary/10 flex gap-2">
            <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              No equity dilution. Monthly obligation of <span className="font-bold text-foreground">{fmt(monthlyPayment)}</span> must be covered by revenue.
            </p>
          </div>
        </Card>

        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: "Monthly Payment", val: fmt(monthlyPayment), sub: "After grace period", color: "border-b-primary" },
              { label: "Total Repaid", val: fmt(totalPaid), sub: "Principal + Interest", color: "border-b-red-500" },
              { label: "Total Interest", val: fmt(totalInterest), sub: "Cost of the loan", color: "border-b-brand-500" },
              { label: "Interest %", val: pct((totalInterest / principal) * 100), sub: "of principal", color: "border-b-blue-500" },
            ].map(({ label, val, sub, color }) => (
              <Card key={label} className={cn("p-5 border-b-4", color)}>
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">{label}</p>
                <p className="text-2xl font-black">{val}</p>
                <p className="text-xs text-muted-foreground mt-1 font-semibold">{sub}</p>
              </Card>
            ))}
          </div>

          <Card className="p-6">
            <h3 className="font-bold text-sm mb-1">Loan Balance Over Time</h3>
            <p className="text-xs text-muted-foreground mb-5">Remaining principal balance month by month</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="loanGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border)/0.3)" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
                    interval={Math.floor(termMonths / 6)} />
                  <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
                    tickFormatter={v => `$${v >= 1000 ? (v / 1000).toFixed(0) + "k" : v}`} />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 12 }}
                    formatter={(v: any) => [fmt(Number(v)), "Balance"]} />
                  <Area type="monotone" dataKey="balance" stroke="#f43f5e" strokeWidth={2.5} fill="url(#loanGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5 bg-red-500/5 border-red-500/20">
            <div className="flex gap-3">
              <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
              <p className="text-sm text-muted-foreground leading-relaxed">
                <span className="font-bold text-foreground">Cash flow check: </span>
                Your monthly obligation of <span className="font-bold text-foreground">{fmt(monthlyPayment)}</span> must be covered by revenue before paying yourself or your team.
                Total cost of this loan is <span className="font-bold text-foreground">{fmt(totalInterest)}</span> in interest over {termMonths} months.
              </p>
            </div>
          </Card>
          <div className="flex justify-end">
            <Button size="sm" variant="outline" className="gap-2 text-xs border-primary/30 text-primary hover:bg-primary/5"
              onClick={() => (window as any).__pinScenario?.([
                { name: "Monthly Payment", value: fmt(monthlyPayment) },
                { name: "Total Repaid", value: fmt(totalPaid) },
                { name: "Total Interest", value: fmt(totalInterest) },
                { name: "Interest %", value: pct((totalInterest / principal) * 100) },
              ])}>
              <GitCompare className="h-3.5 w-3.5" /> Pin Scenario
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
