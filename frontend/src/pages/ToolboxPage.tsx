import { useState, useMemo, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import {
  DollarSign, TrendingDown, TrendingUp, BarChart2, PieChart as PieIcon,
  GitCompare, Info, Plus, Trash2, Wrench, AlertCircle, ChevronRight,
  Landmark, Scale, Layers, BookOpen, Calendar, Users, ShieldCheck,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { cn } from "@/lib/utils";
import { HowToButton } from "@/components/ui/HowToButton";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";

// ── Persisted state hook ────────────────────────────────────────────────────
function useStoredState<T>(key: string, defaultValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const storageKey = `vp_toolbox_${key}`;
  const [state, setState] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      return stored !== null ? JSON.parse(stored) : defaultValue;
    } catch {
      return defaultValue;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
  }, [state, storageKey]);
  return [state, setState];
}

// ── Shared helpers ──────────────────────────────────────────────────────────
const fmt = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M`
  : n >= 1_000   ? `$${(n / 1_000).toFixed(1)}k`
  : `$${n.toLocaleString()}`;

const pct = (n: number) => `${n.toFixed(2)}%`;

const CHART_COLORS = [
  "#F5C518", "#10b981", "#3b82f6", "#8b5cf6",
  "#f43f5e", "#06b6d4", "#f97316", "#84cc16",
];

// ── How-To card ─────────────────────────────────────────────────────────────
function HowToCard({ title, items }: { title: string; items: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-[8px] border border-primary/20 bg-primary/5 overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-primary/10 transition-colors"
      >
        <BookOpen className="h-4 w-4 text-primary shrink-0" />
        <span className="text-sm font-bold text-primary">{title}</span>
        <ChevronRight className={cn("h-4 w-4 text-primary ml-auto transition-transform", open && "rotate-90")} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2">
          {items.map((item, i) => (
            <div key={i} className="flex gap-2.5 text-sm text-muted-foreground">
              <span className="text-primary font-bold shrink-0">{i + 1}.</span>
              <span className="leading-relaxed">{item}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// SAFE CALCULATOR
// ═══════════════════════════════════════════════════════════════════════════
function SAFECalculator() {
  const [investment, setInvestment] = useStoredState("safe_investment", 250_000);
  const [valuationCap, setValuationCap] = useStoredState("safe_cap", 5_000_000);
  const [discountRate, setDiscountRate] = useStoredState("safe_discount", 20);
  const [nextRoundPre, setNextRoundPre] = useStoredState("safe_next_round", 8_000_000);
  const [sharesOutstanding, setSharesOutstanding] = useStoredState("safe_shares", 10_000_000);

  const [safeType, setSafeType] = useStoredState<"pre" | "post">("safe_type", "post");
  const { toast } = useToast();

  const saveToVault = async (data: any) => {
    try {
      await apiClient.post("/api/dashboard/vault/save", { module: "safe_calculator", data });
      toast({ title: "Saved to Vault", description: "Your SAFE scenario is locked into your profile." });
    } catch (err) {
      toast({ title: "Error", description: "Failed to save scenario.", variant: "destructive" });
    }
  };

  // Core SAFE math
  let capPrice = 0;
  let discountedPrice = 0;
  let effectivePrice = 0;
  let effectiveValuation = 0;
  let safeShares = 0;
  let safeOwnership = 0;
  let priceSavings = 0;

  if (safeType === "post") {
    // Post-Money SAFE (Standard YC)
    safeOwnership = (investment / valuationCap) * 100;
    effectiveValuation = valuationCap;
    safeShares = (investment / valuationCap) * sharesOutstanding;
    effectivePrice = valuationCap / (sharesOutstanding + safeShares); // approximate
    priceSavings = 0; // The post-money locks ownership regardless of next round price
  } else {
    // Pre-Money SAFE (Old standard)
    capPrice = valuationCap / sharesOutstanding;
    discountedPrice = (nextRoundPre / sharesOutstanding) * (1 - discountRate / 100);
    effectivePrice = Math.min(capPrice, discountedPrice);
    effectiveValuation = effectivePrice * sharesOutstanding;
    safeShares = investment / effectivePrice;
    safeOwnership = (safeShares / (sharesOutstanding + safeShares)) * 100;
    priceSavings = ((nextRoundPre / sharesOutstanding) - effectivePrice) / (nextRoundPre / sharesOutstanding) * 100;
  }

  // Chart: ownership % as pre-money valuation scales from $1M → $25M
  const chartData = useMemo(() => {
    const points = [];
    for (let pre = 1_000_000; pre <= 25_000_000; pre += 1_000_000) {
      if (safeType === "post") {
        points.push({
          label: `$${(pre / 1_000_000).toFixed(0)}M`,
          ownership: parseFloat(((investment / valuationCap) * 100).toFixed(2)),
          capTriggered: 1,
        });
      } else {
        const cp = valuationCap / sharesOutstanding;
        const dp = (pre / sharesOutstanding) * (1 - discountRate / 100);
        const ep = Math.min(cp, dp);
        const sh = investment / ep;
        const total = sharesOutstanding + sh;
        points.push({
          label: `$${(pre / 1_000_000).toFixed(0)}M`,
          ownership: parseFloat(((sh / total) * 100).toFixed(2)),
          capTriggered: cp <= dp ? 1 : 0,
        });
      }
    }
    return points;
  }, [investment, valuationCap, discountRate, sharesOutstanding, safeType]);

  const triggerPre = (valuationCap / (1 - discountRate / 100));

  const loadStandardSAFE = () => { setInvestment(500000); setValuationCap(5000000); setDiscountRate(20); };
  const loadPredatoryCap = () => { setInvestment(1000000); setValuationCap(2000000); setDiscountRate(20); };
  const loadToxicDiscount = () => { setInvestment(500000); setValuationCap(10000000); setDiscountRate(50); };

  let verdictColor = "bg-emerald-500/10 border-emerald-500/20";
  let verdictIcon = <ShieldCheck className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />;
  let verdictTitle = "Healthy Deal";
  let verdictText = `At ${pct(safeOwnership)} dilution, you are giving away a standard amount of equity for an early SAFE.`;
  
  if (safeOwnership > 25 || discountRate > 30) {
     verdictColor = "bg-rose-500/10 border-rose-500/30";
     verdictIcon = <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />;
     verdictTitle = "CRITICAL DANGER: Toxic Term Sheet";
     verdictText = `You are giving away ${pct(safeOwnership)} of your company in a single SAFE! At this rate, you will be uninvestable by Series A. ${discountRate > 30 ? "A discount rate above 30% is predatory." : ""}`;
  } else if (safeOwnership > 15 || discountRate > 20) {
     verdictColor = "bg-amber-500/10 border-amber-500/30";
     verdictIcon = <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />;
     verdictTitle = "CAUTION: Expensive Capital";
     verdictText = `You are giving away ${pct(safeOwnership)} of your company. This is a lot for a pre-priced round. ${discountRate > 20 ? "Your discount rate is slightly above market standard (20%)." : ""}`;
  }

  return (
    <div className="space-y-6">
      <HowToCard
        title="How SAFE Notes Work — What This Calculator Shows"
        items={[
          "A SAFE (Simple Agreement for Future Equity) gives investors the right to convert their investment into equity at a future priced round.",
          "Valuation Cap: the maximum valuation at which the SAFE converts. If the next round values you higher, investors still convert at the cap — getting you cheaper shares.",
          "Discount Rate: investors convert at a % discount to the next round's price per share as a reward for investing early.",
          "Effective Price = the lower of (Cap Price vs Discounted Price). The investor always gets the better deal.",
          "Watch the chart — once your next round pre-money exceeds ~$" + fmt(triggerPre) + ", the cap kicks in and protects the investor's ownership. That's where the cap hurts founders most.",
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Inputs */}
        <Card className="lg:col-span-4 p-6 space-y-5 self-start">
          <div className="flex flex-col gap-2 mb-6">
            <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Load Challenge Scenarios</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="text-xs" onClick={loadStandardSAFE}>Standard YC Deal</Button>
              <Button size="sm" variant="outline" className="text-xs border-rose-500/30 text-rose-600 hover:bg-rose-50" onClick={loadPredatoryCap}>The Predatory Cap</Button>
              <Button size="sm" variant="outline" className="text-xs border-orange-500/30 text-orange-600 hover:bg-orange-50" onClick={loadToxicDiscount}>The Toxic Discount</Button>
            </div>
          </div>

          <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground pt-4 border-t border-border/50">SAFE Terms</h3>
          
          <div className="flex bg-muted p-1 rounded-md mb-2">
            <button className={cn("flex-1 text-xs font-bold py-1.5 rounded-sm transition-all", safeType === "pre" ? "bg-background shadow text-foreground" : "text-muted-foreground")}
              onClick={() => setSafeType("pre")}>Pre-Money</button>
            <button className={cn("flex-1 text-xs font-bold py-1.5 rounded-sm transition-all", safeType === "post" ? "bg-background shadow text-foreground" : "text-muted-foreground")}
              onClick={() => setSafeType("post")}>Post-Money</button>
          </div>
          
          {[
            { label: "SAFE Investment Amount", val: investment, set: setInvestment, icon: DollarSign, prefix: "$", tooltip: "Amount you are raising. The more you raise on a SAFE, the more dilution hits you later." },
            { label: "Valuation Cap", val: valuationCap, set: setValuationCap, icon: Layers, prefix: "$", tooltip: "The absolute maximum valuation your investors will convert at. A lower cap = they get more equity." },
            { label: "Discount Rate (%)", val: discountRate, set: setDiscountRate, icon: TrendingDown, suffix: "%", tooltip: "A guaranteed discount on the next round's price. Standard is 20%. Anything >20% is highly dangerous." },
            { label: "Next Round Pre-Money", val: nextRoundPre, set: setNextRoundPre, icon: TrendingUp, prefix: "$", tooltip: "If this is higher than your cap, the cap triggers and heavily dilutes you." },
            { label: "Shares Outstanding (pre-round)", val: sharesOutstanding, set: setSharesOutstanding, icon: PieIcon, prefix: "", tooltip: "Total shares currently issued. Usually 10M at incorporation." },
          ].map(({ label, val, set, icon: Icon, prefix, tooltip }) => (
            <div key={label} className="space-y-1.5 group">
              <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center justify-between">
                {label}
                <div className="relative cursor-help">
                   <Info className="h-3.5 w-3.5 text-muted-foreground opacity-50 group-hover:opacity-100 transition-opacity" />
                   <div className="absolute right-0 bottom-full mb-2 w-48 p-2 bg-foreground text-background text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 font-medium leading-relaxed">
                     {tooltip}
                   </div>
                </div>
              </Label>
              <div className="relative">
                <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input type="number" className="pl-9 h-11 font-bold" value={val}
                  onChange={e => set(Number(e.target.value))} />
              </div>
            </div>
          ))}

          <div className="p-3 rounded-[8px] bg-primary/5 border border-primary/10 flex gap-2">
            <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              Cap activates when next round pre-money exceeds <span className="font-bold text-foreground">{fmt(triggerPre)}</span>
            </p>
          </div>
        </Card>

        {/* Results */}
        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: "Effective Valuation", val: fmt(effectiveValuation), sub: "Conversion price basis", color: "border-b-primary" },
              { label: "SAFE Ownership", val: pct(safeOwnership), sub: "Post-conversion", color: "border-b-emerald-500" },
              { label: "Price / Share", val: `$${effectivePrice.toFixed(4)}`, sub: "vs $" + (nextRoundPre / sharesOutstanding).toFixed(4) + " round price", color: "border-b-blue-500" },
              { label: "Price Savings", val: pct(priceSavings), sub: "vs paying full price", color: "border-b-violet-500" },
            ].map(({ label, val, sub, color }) => (
              <Card key={label} className={cn("p-5 border-b-4", color)}>
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">{label}</p>
                <p className="text-2xl font-black">{val}</p>
                <p className="text-[10px] text-muted-foreground mt-1 font-semibold">{sub}</p>
              </Card>
            ))}
          </div>

          <Card className="p-6">
            <h3 className="font-bold text-sm mb-1">SAFE Ownership vs Future Valuation</h3>
            <p className="text-xs text-muted-foreground mb-5">Investor ownership % at different next-round pre-money valuations</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="safeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F5C518" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#F5C518" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border)/0.3)" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickFormatter={v => `${v}%`} />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 12 }}
                    formatter={(v: any) => [`${v}%`, "Ownership"]} />
                  <Area type="monotone" dataKey="ownership" stroke="#F5C518" strokeWidth={2.5} fill="url(#safeGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <p className="text-xs text-muted-foreground mt-2 text-center">
              Cap triggers at pre-money ≥ <span className="font-bold text-foreground">{fmt(triggerPre)}</span> — investor ownership stabilises above this point
            </p>
          </Card>

          <Card className={cn("p-5 border-2", verdictColor)}>
            <div className="flex gap-3">
              {verdictIcon}
              <div className="space-y-1">
                <p className="text-sm font-black uppercase tracking-wider text-foreground">{verdictTitle}</p>
                <p className="text-sm text-foreground/80 leading-relaxed font-medium">
                  {verdictText}
                </p>
              </div>
            </div>
          </Card>
          <div className="flex justify-end">
            <Button size="sm" variant="default" className="gap-2 text-xs shadow-none shadow-primary/20 bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={() => saveToVault({
                investment, valuationCap, safeType, safeOwnership
              })}>
              <Layers className="h-3.5 w-3.5" /> Save to Vault
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// LOAN CALCULATOR
// ═══════════════════════════════════════════════════════════════════════════
function LoanCalculator() {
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
  const effectiveAPR = annualRate; // simplified — no fees in this model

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
                <Input type="number" className="pl-9 h-11 font-bold" value={val}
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
              { label: "Total Interest", val: fmt(totalInterest), sub: "Cost of the loan", color: "border-b-amber-500" },
              { label: "Interest %", val: pct((totalInterest / principal) * 100), sub: "of principal", color: "border-b-blue-500" },
            ].map(({ label, val, sub, color }) => (
              <Card key={label} className={cn("p-5 border-b-4", color)}>
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">{label}</p>
                <p className="text-2xl font-black">{val}</p>
                <p className="text-[10px] text-muted-foreground mt-1 font-semibold">{sub}</p>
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
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
                    interval={Math.floor(termMonths / 6)} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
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

// ═══════════════════════════════════════════════════════════════════════════
// CONVERTIBLE NOTE CALCULATOR
// ═══════════════════════════════════════════════════════════════════════════
function ConvertibleNoteCalculator() {
  const [principal, setPrincipal] = useStoredState("note_principal", 500_000);
  const [valuationCap, setValuationCap] = useStoredState("note_cap", 5_000_000);
  const [discountRate, setDiscountRate] = useStoredState("note_discount", 20);
  const [interestRate, setInterestRate] = useStoredState("note_interest", 8);
  const [monthsToConversion, setMonthsToConversion] = useStoredState("note_months", 18);
  const [nextRoundPre, setNextRoundPre] = useStoredState("note_next_round", 8_000_000);
  const [sharesOutstanding, setSharesOutstanding] = useStoredState("note_shares", 10_000_000);

  const { toast } = useToast();

  const saveToVault = async (data: any) => {
    try {
      await apiClient.post("/api/dashboard/vault/save", { module: "convertible_note", data });
      toast({ title: "Saved to Vault", description: "Your Convertible Note scenario is locked in your profile." });
    } catch (err) {
      toast({ title: "Error", description: "Failed to save scenario.", variant: "destructive" });
    }
  };

  const accruedInterest = principal * (interestRate / 100) * (monthsToConversion / 12);
  const totalConversionAmount = principal + accruedInterest;

  const capPrice = valuationCap / sharesOutstanding;
  const discountedPrice = (nextRoundPre / sharesOutstanding) * (1 - discountRate / 100);
  const effectivePrice = Math.min(capPrice, discountedPrice);
  const effectiveValuation = effectivePrice * sharesOutstanding;

  const noteShares = totalConversionAmount / effectivePrice;
  const newTotalShares = sharesOutstanding + noteShares;
  const noteOwnership = (noteShares / newTotalShares) * 100;

  const loadStandardNote = () => { setPrincipal(500000); setValuationCap(5000000); setDiscountRate(20); setInterestRate(8); setMonthsToConversion(18); };
  const loadPredatoryInterest = () => { setPrincipal(500000); setValuationCap(3000000); setDiscountRate(20); setInterestRate(15); setMonthsToConversion(24); };

  let verdictColor = "bg-emerald-500/10 border-emerald-500/20";
  let verdictIcon = <ShieldCheck className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />;
  let verdictTitle = "Standard Note";
  let verdictText = `At ${pct(noteOwnership)} dilution, this note is within normal market standards.`;
  
  if (noteOwnership > 20) {
     verdictColor = "bg-rose-500/10 border-rose-500/30";
     verdictIcon = <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />;
     verdictTitle = "CRITICAL DANGER: Massive Dilution";
     verdictText = `The accrued interest pushes your total debt to ${fmt(totalConversionAmount)}. At this low cap, the investor takes ${pct(noteOwnership)} of your company upon conversion!`;
  } else if (interestRate > 10) {
     verdictColor = "bg-amber-500/10 border-amber-500/30";
     verdictIcon = <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />;
     verdictTitle = "CAUTION: High Interest Rate";
     verdictText = `An interest rate of ${interestRate}% is very high for early-stage notes. It compounds aggressively.`;
  }

  return (
    <div className="space-y-6">
      <HowToCard
        title="How Convertible Notes Work"
        items={[
          "A Convertible Note is a loan that converts into equity at a later date (usually the next priced round).",
          "Unlike a SAFE, it accrues interest over time, meaning the investor gets more shares the longer it takes you to raise.",
          "It features a Valuation Cap and a Discount Rate, similar to a SAFE.",
          "Beware the 'Maturity Date' trap: if you don't raise money before the note matures, investors can theoretically call the loan and bankrupt you."
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-4 p-6 space-y-5 self-start">
          <div className="flex flex-col gap-2 mb-6">
            <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Load Scenarios</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="text-xs" onClick={loadStandardNote}>Standard Deal</Button>
              <Button size="sm" variant="outline" className="text-xs border-rose-500/30 text-rose-600 hover:bg-rose-50" onClick={loadPredatoryInterest}>Predatory Terms</Button>
            </div>
          </div>

          <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground pt-4 border-t border-border/50">Note Terms</h3>
          {[
            { label: "Principal Amount", val: principal, set: setPrincipal, icon: DollarSign, tooltip: "The initial cash amount loaned to you." },
            { label: "Interest Rate (%)", val: interestRate, set: setInterestRate, icon: TrendingUp, tooltip: "Annual interest that accrues on the loan." },
            { label: "Months to Conversion", val: monthsToConversion, set: setMonthsToConversion, icon: Calendar, tooltip: "How long before you raise your next round." },
            { label: "Valuation Cap", val: valuationCap, set: setValuationCap, icon: Layers, tooltip: "Maximum valuation the note converts at." },
            { label: "Discount Rate (%)", val: discountRate, set: setDiscountRate, icon: TrendingDown, tooltip: "Discount on the next round price." },
            { label: "Next Round Pre-Money", val: nextRoundPre, set: setNextRoundPre, icon: Landmark, tooltip: "Expected valuation of your next round." },
            { label: "Shares Outstanding", val: sharesOutstanding, set: setSharesOutstanding, icon: PieIcon, tooltip: "Your current total shares." },
          ].map(({ label, val, set, icon: Icon, tooltip }) => (
            <div key={label} className="space-y-1.5 group">
              <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center justify-between">
                {label}
                <div className="relative cursor-help">
                   <Info className="h-3.5 w-3.5 text-muted-foreground opacity-50 group-hover:opacity-100 transition-opacity" />
                   <div className="absolute left-0 bottom-full mb-2 w-48 p-2 bg-foreground text-background text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 font-medium leading-relaxed">
                     {tooltip}
                   </div>
                </div>
              </Label>
              <div className="relative">
                <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input type="number" className="pl-9 h-11 font-bold" value={val}
                  onChange={e => set(Number(e.target.value))} />
              </div>
            </div>
          ))}
        </Card>

        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-5 border-b-4 border-b-primary">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Accrued Interest</p>
              <p className="text-2xl font-black">{fmt(accruedInterest)}</p>
              <p className="text-[10px] text-muted-foreground mt-1 font-semibold">Over {monthsToConversion} months</p>
            </Card>
            <Card className="p-5 border-b-4 border-b-rose-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Total Conversion</p>
              <p className="text-2xl font-black">{fmt(totalConversionAmount)}</p>
              <p className="text-[10px] text-muted-foreground mt-1 font-semibold">Principal + Interest</p>
            </Card>
            <Card className="p-5 border-b-4 border-b-emerald-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Ownership Loss</p>
              <p className="text-2xl font-black">{pct(noteOwnership)}</p>
              <p className="text-[10px] text-muted-foreground mt-1 font-semibold">At conversion</p>
            </Card>
            <Card className="p-5 border-b-4 border-b-blue-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Effective Cap</p>
              <p className="text-2xl font-black">{fmt(effectiveValuation)}</p>
              <p className="text-[10px] text-muted-foreground mt-1 font-semibold">Conversion valuation</p>
            </Card>
          </div>

          <Card className={cn("p-5 border-2", verdictColor)}>
            <div className="flex gap-3">
              {verdictIcon}
              <div className="space-y-1">
                <p className="text-sm font-black uppercase tracking-wider text-foreground">{verdictTitle}</p>
                <p className="text-sm text-foreground/80 leading-relaxed font-medium">
                  {verdictText}
                </p>
              </div>
            </div>
          </Card>
          
          <div className="flex justify-end">
            <Button size="sm" variant="default" className="gap-2 text-xs shadow-none shadow-primary/20 bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={() => saveToVault({ principal, interestRate, valuationCap, noteOwnership })}>
              <Layers className="h-3.5 w-3.5" /> Save to Vault
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// VENTURE FUND CALCULATOR
// ═══════════════════════════════════════════════════════════════════════════
function VentureCalculator() {
  const [fundSize, setFundSize] = useStoredState("vc_fund", 10_000_000);
  const [mgmtFeePct, setMgmtFeePct] = useStoredState("vc_mgmt", 2);
  const [investmentPeriod, setInvestmentPeriod] = useStoredState("vc_period", 5);
  const [carryPct, setCarryPct] = useStoredState("vc_carry", 20);
  const [hurdleRate, setHurdleRate] = useStoredState("vc_hurdle", 8);
  const [avgTicket, setAvgTicket] = useStoredState("vc_ticket", 500_000);
  const [exitMultiple, setExitMultiple] = useStoredState("vc_exit", 3);

  // Core venture math
  const totalMgmtFees = (mgmtFeePct / 100) * fundSize * investmentPeriod;
  const investableCapital = fundSize - totalMgmtFees;
  const numInvestments = Math.floor(investableCapital / avgTicket);
  const grossReturns = investableCapital * exitMultiple;

  // Hurdle (preferred return)
  const hurdleAmount = fundSize * Math.pow(1 + hurdleRate / 100, investmentPeriod);
  const aboveHurdle = Math.max(0, grossReturns - hurdleAmount);
  const gpCarry = aboveHurdle * (carryPct / 100);
  const lpNet = grossReturns - gpCarry;
  const lpMOIC = lpNet / fundSize;
  const lpIRR = (Math.pow(lpMOIC, 1 / investmentPeriod) - 1) * 100;

  // Chart: LP returns and GP carry at exit multiples 0.5x to 5x
  const chartData = useMemo(() => {
    return [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map(multiple => {
      const gross = investableCapital * multiple;
      const above = Math.max(0, gross - hurdleAmount);
      const carry = above * (carryPct / 100);
      const lp = Math.max(0, gross - carry);
      return {
        label: `${multiple}x`,
        lpReturn: parseFloat((lp / 1_000_000).toFixed(2)),
        gpCarry: parseFloat((carry / 1_000_000).toFixed(2)),
        grossReturn: parseFloat((gross / 1_000_000).toFixed(2)),
      };
    });
  }, [investableCapital, hurdleAmount, carryPct]);

  return (
    <div className="space-y-6">
      <HowToCard
        title="How Venture Fund Economics Work — What This Calculator Shows"
        items={[
          "A venture fund pools capital from Limited Partners (LPs) and deploys it into startups. General Partners (GPs) manage the fund and earn fees + carried interest.",
          "Management Fee (2%/yr typical): annual fee on fund size that covers operating costs. This reduces the capital actually invested — called 'investable capital'.",
          "Investable Capital = Fund Size − (Fund Size × Mgmt Fee % × Investment Period). This is what actually goes into startups.",
          "Carry (Carried Interest): the GP's profit share — typically 20% of returns above the hurdle rate. This is how GPs make most of their money.",
          "Hurdle Rate: the minimum return LPs must receive before the GP takes carry. At " + hurdleRate + "% over " + investmentPeriod + " years, LPs need " + fmt(hurdleAmount) + " returned first.",
          "MOIC (Multiple on Invested Capital): total value returned ÷ capital invested. LPs look for 3x+ net MOIC over a 10-year fund.",
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-4 p-6 space-y-5 self-start">
          <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Fund Parameters</h3>
          {[
            { label: "Fund Size ($)", val: fundSize, set: setFundSize, icon: DollarSign },
            { label: "Management Fee (%/yr)", val: mgmtFeePct, set: setMgmtFeePct, icon: TrendingDown },
            { label: "Investment Period (yrs)", val: investmentPeriod, set: setInvestmentPeriod, icon: BarChart2 },
            { label: "Carried Interest (%)", val: carryPct, set: setCarryPct, icon: TrendingUp },
            { label: "Hurdle Rate (%)", val: hurdleRate, set: setHurdleRate, icon: Scale },
            { label: "Avg Ticket Size ($)", val: avgTicket, set: setAvgTicket, icon: Landmark },
            { label: "Portfolio Exit Multiple", val: exitMultiple, set: setExitMultiple, icon: Layers },
          ].map(({ label, val, set, icon: Icon }) => (
            <div key={label} className="space-y-1.5">
              <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground">{label}</Label>
              <div className="relative">
                <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input type="number" className="pl-9 h-11 font-bold" value={val}
                  onChange={e => set(Number(e.target.value))} step={label.includes("%") ? 0.5 : undefined} />
              </div>
            </div>
          ))}
        </Card>

        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {[
              { label: "Investable Capital", val: fmt(investableCapital), sub: `After ${pct((totalMgmtFees / fundSize) * 100)} mgmt fees`, color: "border-b-primary" },
              { label: "Portfolio Size", val: `${numInvestments} cos`, sub: `Avg ${fmt(avgTicket)} / deal`, color: "border-b-blue-500" },
              { label: "GP Carry", val: fmt(gpCarry), sub: `At ${exitMultiple}x exit`, color: "border-b-violet-500" },
              { label: "LP Net Return", val: fmt(lpNet), sub: "After carry & fees", color: "border-b-emerald-500" },
              { label: "LP Net MOIC", val: `${lpMOIC.toFixed(2)}x`, sub: "Multiple on capital", color: "border-b-amber-500" },
              { label: "LP Net IRR", val: `${lpIRR.toFixed(1)}%`, sub: `Over ${investmentPeriod} year period`, color: "border-b-cyan-500" },
            ].map(({ label, val, sub, color }) => (
              <Card key={label} className={cn("p-5 border-b-4", color)}>
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">{label}</p>
                <p className="text-2xl font-black">{val}</p>
                <p className="text-[10px] text-muted-foreground mt-1 font-semibold">{sub}</p>
              </Card>
            ))}
          </div>

          <Card className="p-6">
            <h3 className="font-bold text-sm mb-1">LP Returns vs GP Carry at Exit</h3>
            <p className="text-xs text-muted-foreground mb-5">How returns split between LPs and the GP at various portfolio exit multiples ($M)</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border)/0.3)" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
                    tickFormatter={v => `$${v}M`} />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 12 }}
                    formatter={(v: any, name: string) => [`$${v}M`, name === "lpReturn" ? "LP Net" : "GP Carry"]} />
                  <Legend formatter={v => v === "lpReturn" ? "LP Net Return" : "GP Carry"} />
                  <Bar dataKey="lpReturn" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="gpCarry" stackId="a" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5 bg-violet-500/5 border-violet-500/20">
            <div className="flex gap-3">
              <Info className="h-5 w-5 text-violet-500 shrink-0 mt-0.5" />
              <p className="text-sm text-muted-foreground leading-relaxed">
                <span className="font-bold text-foreground">Founder's perspective: </span>
                Investors from a {fmt(fundSize)} fund need a {fmt(fundSize * 10)}-scale exit to return the fund (10x rule).
                Your startup must have the potential to be a <span className="font-bold text-foreground">fund-returner</span> for a VC to be interested.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// CAP TABLE CALCULATOR
// ═══════════════════════════════════════════════════════════════════════════
interface Round {
  id: string;
  name: string;
  preMoneyVal: number;
  investment: number;
  type: "founder" | "esop" | "investor";
  color: string;
}

function CapTableCalculator() {
  const [rounds, setRounds] = useState<Round[]>([
    { id: "1", name: "Founders", preMoneyVal: 0, investment: 0, type: "founder", color: CHART_COLORS[0] },
    { id: "2", name: "ESOP Pool (10%)", preMoneyVal: 0, investment: 0, type: "esop", color: CHART_COLORS[1] },
    { id: "3", name: "Seed Round", preMoneyVal: 3_000_000, investment: 750_000, type: "investor", color: CHART_COLORS[2] },
    { id: "4", name: "Series A", preMoneyVal: 12_000_000, investment: 3_000_000, type: "investor", color: CHART_COLORS[3] },
  ]);

  const [founderShares, setFounderShares] = useState(8_000_000);
  const [esopShares, setEsopShares] = useState(1_000_000);
  const { toast } = useToast();

  const saveToVault = async (data: any) => {
    try {
      await apiClient.post("/api/dashboard/vault/save", { module: "cap_table", data });
      toast({ title: "Saved to Vault", description: "Your Cap Table math is now securely locked in your profile." });
    } catch (err) {
      toast({ title: "Error", description: "Failed to save Cap Table.", variant: "destructive" });
    }
  };

  const addRound = () => {
    setRounds(prev => [
      ...prev,
      { id: Date.now().toString(), name: `Round ${prev.filter(r => r.type === "investor").length + 1}`, preMoneyVal: 20_000_000, investment: 5_000_000, type: "investor", color: CHART_COLORS[prev.length % CHART_COLORS.length] },
    ]);
  };

  const removeRound = (id: string) => setRounds(prev => prev.filter(r => r.id !== id));
  const updateRound = (id: string, field: keyof Round, value: any) =>
    setRounds(prev => prev.map(r => r.id === id ? { ...r, [field]: value } : r));

  // Build cap table round-by-round
  const capTable = useMemo(() => {
    let totalShares = founderShares + esopShares;

    interface Holder { name: string; shares: number; color: string; }
    const holders: Holder[] = [
      { name: "Founders", shares: founderShares, color: CHART_COLORS[0] },
      { name: "ESOP", shares: esopShares, color: CHART_COLORS[1] },
    ];

    const investorRounds = rounds.filter(r => r.type === "investor");

    investorRounds.forEach((round, i) => {
      if (round.preMoneyVal <= 0 || round.investment <= 0) return;
      const pricePerShare = round.preMoneyVal / totalShares;
      const newShares = round.investment / pricePerShare;
      totalShares += newShares;
      holders.push({ name: round.name, shares: newShares, color: round.color });
    });

    return holders.map(h => ({
      ...h,
      ownership: (h.shares / totalShares) * 100,
      totalShares,
    }));
  }, [rounds, founderShares, esopShares]);

  const chartData = capTable.map(h => ({
    name: h.name,
    value: parseFloat(h.ownership.toFixed(2)),
    color: h.color,
  }));

  // Dilution waterfall — how founder % drops each round
  const founderWaterfall = useMemo(() => {
    let totalShares = founderShares + esopShares;
    const data: { label: string; founder: number }[] = [
      { label: "Pre-Funding", founder: parseFloat(((founderShares / totalShares) * 100).toFixed(1)) },
    ];
    const investorRounds = rounds.filter(r => r.type === "investor");
    investorRounds.forEach(round => {
      if (round.preMoneyVal <= 0 || round.investment <= 0) return;
      const pps = round.preMoneyVal / totalShares;
      const newShares = round.investment / pps;
      totalShares += newShares;
      data.push({ label: round.name, founder: parseFloat(((founderShares / totalShares) * 100).toFixed(1)) });
    });
    return data;
  }, [rounds, founderShares, esopShares]);

  const latestPostMoney = useMemo(() => {
    const last = rounds.filter(r => r.type === "investor" && r.preMoneyVal > 0).pop();
    return last ? last.preMoneyVal + last.investment : 0;
  }, [rounds]);

  const loadFacebookSeed = () => {
    setFounderShares(10000000);
    setEsopShares(0);
    setRounds([
      { id: "1", name: "Founders", preMoneyVal: 0, investment: 0, type: "founder", color: CHART_COLORS[0] },
      { id: "3", name: "Peter Thiel (Angel)", preMoneyVal: 4500000, investment: 500000, type: "investor", color: CHART_COLORS[2] },
    ]);
  };
  
  const loadWeWorkToxic = () => {
    setFounderShares(8000000);
    setEsopShares(1000000);
    setRounds([
      { id: "1", name: "Founders", preMoneyVal: 0, investment: 0, type: "founder", color: CHART_COLORS[0] },
      { id: "2", name: "ESOP", preMoneyVal: 0, investment: 0, type: "esop", color: CHART_COLORS[1] },
      { id: "3", name: "Seed", preMoneyVal: 2000000, investment: 1000000, type: "investor", color: CHART_COLORS[2] },
      { id: "4", name: "Series A", preMoneyVal: 5000000, investment: 5000000, type: "investor", color: CHART_COLORS[3] },
      { id: "5", name: "Toxic Down Round", preMoneyVal: 8000000, investment: 15000000, type: "investor", color: CHART_COLORS[4] },
    ]);
  };
  
  const loadHealthySeriesA = () => {
    setFounderShares(8000000);
    setEsopShares(1000000);
    setRounds([
      { id: "1", name: "Founders", preMoneyVal: 0, investment: 0, type: "founder", color: CHART_COLORS[0] },
      { id: "2", name: "ESOP", preMoneyVal: 0, investment: 0, type: "esop", color: CHART_COLORS[1] },
      { id: "3", name: "Seed", preMoneyVal: 8000000, investment: 2000000, type: "investor", color: CHART_COLORS[2] },
      { id: "4", name: "Series A", preMoneyVal: 30000000, investment: 8000000, type: "investor", color: CHART_COLORS[3] },
    ]);
  };

  const founderPct = capTable.find(h => h.name === "Founders")?.ownership || 0;
  
  let verdictColor = "bg-emerald-500/10 border-emerald-500/20";
  let verdictIcon = <ShieldCheck className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />;
  let verdictTitle = "Healthy Founder Control";
  let verdictText = `You own ${pct(founderPct)} of the company. You have strong voting control and massive financial upside.`;
  
  if (founderPct < 30) {
     verdictColor = "bg-rose-500/10 border-rose-500/30";
     verdictIcon = <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />;
     verdictTitle = "CRITICAL DANGER: Loss of Control";
     verdictText = `You only own ${pct(founderPct)}. You have lost board control and most of the financial upside. At this level, VCs consider founders "demotivated" and might try to replace you.`;
  } else if (founderPct < 50) {
     verdictColor = "bg-amber-500/10 border-amber-500/30";
     verdictIcon = <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />;
     verdictTitle = "CAUTION: Low Founder Equity";
     verdictText = `You own ${pct(founderPct)}. This is low if you are pre-Series B. You are at high risk of becoming a minority shareholder in your own company in the next round.`;
  }

  return (
    <div className="space-y-6">
      <HowToCard
        title="How Cap Tables Work — What This Calculator Shows"
        items={[
          "A cap table (capitalisation table) tracks who owns what percentage of your company at each point in time.",
          "Each funding round issues new shares at a price per share = Pre-Money Valuation ÷ Current Shares Outstanding.",
          "New Investor Shares = Investment Amount ÷ Price Per Share. Every new share dilutes existing holders.",
          "Founders are diluted by every round — including the ESOP pool. Healthy founder ownership at Series A is 50–70%.",
          "The donut chart shows current ownership. The line chart below shows how founder ownership drops with each round.",
          "Pro tip: negotiate higher pre-money valuations to minimise dilution. A $12M pre vs $10M pre saves founders 2–3% at Series A.",
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls */}
        <div className="lg:col-span-4 space-y-4">
          <div className="flex flex-col gap-2 mb-2">
            <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Historical Deal Autopsies</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="text-xs" onClick={loadHealthySeriesA}>Healthy Series A</Button>
              <Button size="sm" variant="outline" className="text-xs border-blue-500/30 text-blue-600 hover:bg-blue-50" onClick={loadFacebookSeed}>Facebook's Angel Round</Button>
              <Button size="sm" variant="outline" className="text-xs border-rose-500/30 text-rose-600 hover:bg-rose-50" onClick={loadWeWorkToxic}>The Toxic Down Round</Button>
            </div>
          </div>

          <Card className="p-5 space-y-4">
            <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Founding Shares</h3>
            {[
              { label: "Founder Shares", val: founderShares, set: setFounderShares, tooltip: "The amount of shares issued to the founders at incorporation." },
              { label: "ESOP Pool Shares", val: esopShares, set: setEsopShares, tooltip: "Employee Stock Option Pool. Investors force you to create this out of YOUR equity, instantly diluting you by ~10-15% before they even invest." },
            ].map(({ label, val, set, tooltip }) => (
              <div key={label} className="space-y-1.5 group">
                <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center justify-between">
                  {label}
                  <div className="relative cursor-help">
                     <Info className="h-3.5 w-3.5 text-muted-foreground opacity-50 group-hover:opacity-100 transition-opacity" />
                     <div className="absolute left-0 top-full mt-2 w-56 p-2 bg-foreground text-background text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 font-medium leading-relaxed">
                       {tooltip}
                     </div>
                  </div>
                </Label>
                <Input type="number" className="h-11 font-bold" value={val}
                  onChange={e => set(Number(e.target.value))} />
              </div>
            ))}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Funding Rounds</h3>
              <Button size="sm" variant="outline" className="h-7 gap-1" onClick={addRound}>
                <Plus className="h-3.5 w-3.5" /> Add Round
              </Button>
            </div>
            {rounds.filter(r => r.type === "investor").map(round => (
              <div key={round.id} className="rounded-[8px] border border-border/50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <Input className="h-8 text-sm font-bold border-0 p-0 focus-visible:ring-0 w-40" value={round.name}
                    onChange={e => updateRound(round.id, "name", e.target.value)} />
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => removeRound(round.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[10px] text-muted-foreground font-bold uppercase">Pre-Money ($)</Label>
                    <Input type="number" className="h-9 text-sm font-bold" value={round.preMoneyVal}
                      onChange={e => updateRound(round.id, "preMoneyVal", Number(e.target.value))} />
                  </div>
                  <div>
                    <Label className="text-[10px] text-muted-foreground font-bold uppercase">Investment ($)</Label>
                    <Input type="number" className="h-9 text-sm font-bold" value={round.investment}
                      onChange={e => updateRound(round.id, "investment", Number(e.target.value))} />
                  </div>
                </div>
              </div>
            ))}
          </Card>
        </div>

        {/* Results */}
        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <Card className="p-5 border-b-4 border-b-primary">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Founder Ownership</p>
              <p className="text-3xl font-black">{pct(capTable.find(h => h.name === "Founders")?.ownership || 0)}</p>
              <p className="text-[10px] text-muted-foreground mt-1 font-semibold">Current diluted ownership</p>
            </Card>
            <Card className="p-5 border-b-4 border-b-blue-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Latest Post-Money</p>
              <p className="text-3xl font-black">{latestPostMoney > 0 ? fmt(latestPostMoney) : "—"}</p>
              <p className="text-[10px] text-muted-foreground mt-1 font-semibold">Current valuation</p>
            </Card>
          </div>
          
          <Card className={cn("p-5 border-2", verdictColor)}>
            <div className="flex gap-3">
              {verdictIcon}
              <div className="space-y-1">
                <p className="text-sm font-black uppercase tracking-wider text-foreground">{verdictTitle}</p>
                <p className="text-sm text-foreground/80 leading-relaxed font-medium">
                  {verdictText}
                </p>
              </div>
            </div>
          </Card>

          {/* Ownership table */}
          <Card className="p-5">
            <h3 className="font-bold text-sm mb-4">Ownership Breakdown</h3>
            <div className="space-y-2">
              {capTable.map(holder => (
                <div key={holder.name} className="flex items-center gap-3">
                  <div className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: holder.color }} />
                  <span className="text-sm font-semibold flex-1">{holder.name}</span>
                  <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${holder.ownership}%`, backgroundColor: holder.color }} />
                  </div>
                  <span className="text-sm font-black w-16 text-right">{pct(holder.ownership)}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* Donut + waterfall */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-5">
              <h3 className="font-bold text-sm mb-3">Current Ownership</h3>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={chartData} cx="50%" cy="50%" innerRadius="55%" outerRadius="80%" dataKey="value" stroke="none">
                      {chartData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 12 }}
                      formatter={(v: any) => [`${v}%`, "Ownership"]} />
                    <Legend formatter={v => v} iconType="circle" iconSize={8} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="font-bold text-sm mb-3">Founder Dilution Waterfall</h3>
              <div className="h-52 w-full overflow-x-auto">
                <div className="min-w-[400px] h-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={founderWaterfall} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border)/0.3)" />
                      <XAxis dataKey="label" tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} domain={[0, 100]} tickFormatter={v => `${v}%`} />
                      <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 12 }}
                        formatter={(v: any) => [`${v}%`, "Founder %"]} />
                      <Line type="monotone" dataKey="founder" stroke="#F5C518" strokeWidth={2.5} dot={{ fill: "#F5C518", r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </Card>
          </div>
          <div className="flex justify-end">
            <Button size="sm" variant="default" className="gap-2 text-xs shadow-none shadow-primary/20 bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={() => saveToVault({ rounds, founderShares, esopShares, latestPostMoney })}>
              <Layers className="h-3.5 w-3.5" /> Save to Vault
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// COMPARATIVE ANALYSIS
// ═══════════════════════════════════════════════════════════════════════════
function CompareCalculator() {
  const [amount, setAmount] = useState(500_000);
  const [valuationCap, setValuationCap] = useState(5_000_000);
  const [discountRate, setDiscountRate] = useState(20);
  const [loanRate, setLoanRate] = useState(14);
  const [loanTerm, setLoanTerm] = useState(36);
  const [equityPreMoney, setEquityPreMoney] = useState(4_000_000);
  const [sharesOutstanding, setSharesOutstanding] = useState(10_000_000);
  const [nextRoundPre, setNextRoundPre] = useState(8_000_000);

  // ── SAFE calc ──
  const safeCapPrice = valuationCap / sharesOutstanding;
  const safeDiscPrice = (nextRoundPre / sharesOutstanding) * (1 - discountRate / 100);
  const safeEffPrice = Math.min(safeCapPrice, safeDiscPrice);
  const safeEffVal = safeEffPrice * sharesOutstanding;
  const safeShares = amount / safeEffPrice;
  const safeOwnership = (safeShares / (sharesOutstanding + safeShares)) * 100;
  const safeCost = 0; // no cash cost until conversion

  // ── Loan calc ──
  const r = loanRate / 12 / 100;
  const loanPayment = r > 0
    ? amount * r * Math.pow(1 + r, loanTerm) / (Math.pow(1 + r, loanTerm) - 1)
    : amount / loanTerm;
  const loanTotal = loanPayment * loanTerm;
  const loanInterest = loanTotal - amount;
  const loanOwnershipLoss = 0; // zero dilution

  // ── Equity calc ──
  const equityPPS = equityPreMoney / sharesOutstanding;
  const equityShares = amount / equityPPS;
  const equityOwnership = (equityShares / (sharesOutstanding + equityShares)) * 100;

  // Chart: ownership retained, total cost, flexibility (0-100 score)
  const barData = [
    {
      metric: "Founder Ownership Retained (%)",
      SAFE: parseFloat((100 - safeOwnership).toFixed(1)),
      Loan: 100,
      Equity: parseFloat((100 - equityOwnership).toFixed(1)),
    },
    {
      metric: "Cash Cost / $100k raised ($k)",
      SAFE: 0,
      Loan: parseFloat(((loanInterest / amount) * 100).toFixed(1)),
      Equity: 0,
    },
  ];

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
            <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground">Capital Raised ($)</Label>
            <div className="relative"><DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input type="number" className="pl-9 h-11 font-bold" value={amount} onChange={e => setAmount(Number(e.target.value))} /></div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground">Shares Outstanding</Label>
            <Input type="number" className="h-11 font-bold" value={sharesOutstanding} onChange={e => setSharesOutstanding(Number(e.target.value))} />
          </div>

          <div className="pt-2 border-t border-border/40 space-y-3">
            <p className="text-[10px] font-black uppercase tracking-widest text-primary">SAFE Terms</p>
            {[
              { label: "Valuation Cap ($)", val: valuationCap, set: setValuationCap },
              { label: "Discount Rate (%)", val: discountRate, set: setDiscountRate },
              { label: "Next Round Pre-Money ($)", val: nextRoundPre, set: setNextRoundPre },
            ].map(({ label, val, set }) => (
              <div key={label} className="space-y-1">
                <Label className="text-xs text-muted-foreground font-bold">{label}</Label>
                <Input type="number" className="h-9 font-bold" value={val} onChange={e => set(Number(e.target.value))} />
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-border/40 space-y-3">
            <p className="text-[10px] font-black uppercase tracking-widest text-red-500">Loan Terms</p>
            {[
              { label: "Annual Rate (%)", val: loanRate, set: setLoanRate },
              { label: "Term (Months)", val: loanTerm, set: setLoanTerm },
            ].map(({ label, val, set }) => (
              <div key={label} className="space-y-1">
                <Label className="text-xs text-muted-foreground font-bold">{label}</Label>
                <Input type="number" className="h-9 font-bold" value={val} onChange={e => set(Number(e.target.value))} />
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-border/40 space-y-3">
            <p className="text-[10px] font-black uppercase tracking-widest text-blue-500">Equity Terms</p>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground font-bold">Pre-Money Valuation ($)</Label>
              <Input type="number" className="h-9 font-bold" value={equityPreMoney} onChange={e => setEquityPreMoney(Number(e.target.value))} />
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
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickFormatter={v => `$${v}k`} />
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

// ═══════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════════════
// RUNWAY CALCULATOR
// ═══════════════════════════════════════════════════════════════════════════
function RunwayCalculator() {
  const [cashOnHand, setCashOnHand] = useStoredState("runway_cash", 150_000);
  const [monthlyBurn, setMonthlyBurn] = useStoredState("runway_burn", 15_000);
  const [monthlyRevenue, setMonthlyRevenue] = useStoredState("runway_rev", 2_000);
  const [growthRate, setGrowthRate] = useStoredState("runway_growth", 0);

  const netBurn = Math.max(0, monthlyBurn - monthlyRevenue);
  const runwayMonths = netBurn > 0 ? Math.floor(cashOnHand / netBurn) : Infinity;

  const chartData = useMemo(() => {
    const data = [];
    let cash = cashOnHand;
    let rev = monthlyRevenue;
    for (let i = 0; i <= 24; i++) {
      data.push({ month: `M${i}`, cash: Math.max(0, Math.round(cash)), revenue: Math.round(rev) });
      rev = rev * (1 + growthRate / 100);
      cash = cash - monthlyBurn + rev;
      if (cash < -100_000) break;
    }
    return data;
  }, [cashOnHand, monthlyBurn, monthlyRevenue, growthRate]);

  const status = runwayMonths > 18
    ? { label: "Healthy", color: "text-green-500", bg: "bg-green-500/10", border: "border-b-green-500" }
    : runwayMonths > 6
    ? { label: "Moderate", color: "text-amber-500", bg: "bg-amber-500/10", border: "border-b-amber-500" }
    : { label: "Critical", color: "text-red-500", bg: "bg-red-500/10", border: "border-b-red-500" };

  return (
    <div className="space-y-6">
      <HowToCard
        title="How Runway Works — What This Calculator Shows"
        items={[
          "Runway is how many months your startup can survive at its current burn rate before running out of cash.",
          "Net Burn = Gross Burn − Revenue. This is what actually leaves your bank account each month.",
          "Runway = Cash on Hand ÷ Net Monthly Burn. VCs want to see 18+ months before investing.",
          "The MoM Revenue Growth field models compounding revenue growth — even 5% monthly growth dramatically extends runway.",
          "Rule: start fundraising when you have 6+ months left. It takes 3–6 months to close a round. Don't wait until you're at 3 months.",
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-4 p-6 space-y-5 self-start">
          <h3 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Cash & Burn</h3>
          {[
            { label: "Current Cash on Hand ($)", val: cashOnHand, set: setCashOnHand, icon: DollarSign, iconColor: "text-muted-foreground" },
            { label: "Monthly Gross Burn ($)", val: monthlyBurn, set: setMonthlyBurn, icon: TrendingDown, iconColor: "text-red-500" },
            { label: "Monthly Revenue ($)", val: monthlyRevenue, set: setMonthlyRevenue, icon: TrendingUp, iconColor: "text-green-500" },
            { label: "MoM Revenue Growth (%)", val: growthRate, set: setGrowthRate, icon: Calendar, iconColor: "text-muted-foreground" },
          ].map(({ label, val, set, icon: Icon, iconColor }) => (
            <div key={label} className="space-y-1.5">
              <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground">{label}</Label>
              <div className="relative">
                <Icon className={cn("absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4", iconColor)} />
                <Input type="number" className="pl-9 h-11 font-bold" value={val}
                  onChange={e => set(Number(e.target.value))} />
              </div>
            </div>
          ))}
          <div className="p-3 rounded-[8px] bg-primary/5 border border-primary/10 flex gap-2">
            <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              Net burn: <span className="font-bold text-foreground">{fmt(netBurn)}/mo</span> — the cash actually leaving your bank.
            </p>
          </div>
        </Card>

        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-3 gap-4">
            <Card className={cn("p-5 border-b-4", status.border)}>
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Runway</p>
              <p className="text-3xl font-black">{runwayMonths === Infinity ? "∞" : runwayMonths}</p>
              <p className="text-[10px] text-muted-foreground mt-1 font-bold uppercase">Months</p>
              <Badge className={cn("mt-2 text-xs border-none", status.bg, status.color)}>{status.label}</Badge>
            </Card>
            <Card className="p-5 border-b-4 border-b-red-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Net Monthly Burn</p>
              <p className="text-3xl font-black">{fmt(netBurn)}</p>
              <p className="text-[10px] text-muted-foreground mt-1 font-bold uppercase">Capital Outflow</p>
            </Card>
            <Card className="p-5 border-b-4 border-b-emerald-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Default Alive?</p>
              <p className={cn("text-3xl font-black", monthlyRevenue >= monthlyBurn ? "text-green-500" : "text-amber-500")}>
                {monthlyRevenue >= monthlyBurn ? "YES" : "NO"}
              </p>
              <p className="text-[10px] text-muted-foreground mt-1 font-bold uppercase">Profitability Check</p>
            </Card>
          </div>

          <Card className="p-6">
            <h3 className="font-bold text-sm mb-1">Cash Projection — 24 Months</h3>
            <p className="text-xs text-muted-foreground mb-5">Forecasted cash balance and revenue over time</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="runwayCash" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--accent))" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(var(--accent))" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="runwayRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border)/0.3)" />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
                    tickFormatter={v => `$${v >= 1000 ? (v / 1000).toFixed(0) + "k" : v}`} />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 12 }}
                    formatter={(v: any, name: string) => [fmt(Number(v)), name === "cash" ? "Cash" : "Revenue"]} />
                  <Area type="monotone" dataKey="cash" stroke="hsl(var(--accent))" strokeWidth={2.5} fill="url(#runwayCash)" />
                  <Area type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={2} fill="url(#runwayRev)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="flex gap-4 mt-3 justify-center">
              <div className="flex items-center gap-1.5 text-xs font-bold"><div className="h-2.5 w-2.5 rounded-full bg-[#F5C518]" /> Cash Balance</div>
              <div className="flex items-center gap-1.5 text-xs font-bold"><div className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Revenue</div>
            </div>
          </Card>

          <Card className="p-5 bg-primary/5 border-primary/20">
            <div className="flex gap-3">
              <AlertCircle className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <p className="text-sm text-muted-foreground leading-relaxed">
                <span className="font-bold text-foreground">Strategy: </span>
                {runwayMonths < 6
                  ? "Critical runway. Immediate action needed — cut costs or launch emergency fundraising now."
                  : runwayMonths < 12
                  ? "You're in the fundraising window. Start pitching 6 months before you need the cash."
                  : "Strong runway. Focus on hitting milestones that maximise your next-round valuation."}
              </p>
            </div>
          </Card>
          <div className="flex justify-end">
            <Button size="sm" variant="outline" className="gap-2 text-xs border-primary/30 text-primary hover:bg-primary/5"
              onClick={() => (window as any).__pinScenario?.([
                { name: "Runway", value: runwayMonths === Infinity ? "∞ months" : `${runwayMonths} months` },
                { name: "Net Burn", value: fmt(netBurn) + "/mo" },
                { name: "Status", value: status.label },
                { name: "Default Alive", value: monthlyRevenue >= monthlyBurn ? "YES" : "NO" },
              ])}>
              <GitCompare className="h-3.5 w-3.5" /> Pin Scenario
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// DILUTION SIMULATOR
// ═══════════════════════════════════════════════════════════════════════════
interface Stakeholder {
  id: string;
  name: string;
  shares: number;
  color: string;
}

function DilutionSimulator() {
  const [stakeholders, setStakeholders] = useState<Stakeholder[]>([
    { id: "1", name: "Founders", shares: 10_000_000, color: CHART_COLORS[0] },
    { id: "2", name: "Initial ESOP", shares: 1_000_000, color: CHART_COLORS[1] },
  ]);
  const [preMoneyValuation, setPreMoneyValuation] = useState(5_000_000);
  const [investmentAmount, setInvestmentAmount] = useState(1_000_000);

  const totalSharesPre = stakeholders.reduce((sum, s) => sum + s.shares, 0);
  const pricePerShare = preMoneyValuation / totalSharesPre;
  const newInvestorShares = investmentAmount / pricePerShare;
  const postMoneyValuation = preMoneyValuation + investmentAmount;
  const newTotalShares = totalSharesPre + newInvestorShares;
  const investorOwnership = (newInvestorShares / newTotalShares) * 100;

  const chartData = useMemo(() => {
    const data = stakeholders.map(s => ({
      name: s.name,
      value: parseFloat(((s.shares / newTotalShares) * 100).toFixed(2)),
      color: s.color,
    }));
    data.push({ name: "New Investor", value: parseFloat(investorOwnership.toFixed(2)), color: "#3b82f6" });
    return data.sort((a, b) => b.value - a.value);
  }, [stakeholders, newTotalShares, investorOwnership]);

  const updateShares = (id: string, val: number) =>
    setStakeholders(prev => prev.map(s => s.id === id ? { ...s, shares: val } : s));

  const addStakeholder = () => {
    const id = Date.now().toString();
    setStakeholders(prev => [...prev, { id, name: `Partner ${prev.length + 1}`, shares: 0, color: CHART_COLORS[prev.length % CHART_COLORS.length] }]);
  };

  const removeStakeholder = (id: string) => {
    if (stakeholders.length <= 1) return;
    setStakeholders(prev => prev.filter(s => s.id !== id));
  };

  return (
    <div className="space-y-6">
      <HowToCard
        title="How Dilution Works — What This Calculator Shows"
        items={[
          "Every time you issue new shares to an investor, existing shareholders own a smaller percentage — this is dilution.",
          "Price Per Share = Pre-Money Valuation ÷ Total Shares Outstanding. This is how much each share is worth before the round.",
          "New Investor Shares = Investment Amount ÷ Price Per Share. These new shares dilute everyone proportionally.",
          "New Investor Ownership = New Shares ÷ (Old Shares + New Shares). This is always expressed as a post-money percentage.",
          "Typical VC dilution per round: Seed 10–20%, Series A 15–25%, Series B 10–20%. Stack these up and founders often end at 30–50% after Series B.",
          "Option Pool Shuffling: VCs often require a new option pool to be created before the round closes — this dilutes founders only, not the incoming investor. Model this in the Cap Table tab.",
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-5">
          <Card className="p-6 space-y-5">
            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                <Users className="h-4 w-4" /> Current Cap Table
              </h3>
              {stakeholders.map(s => (
                <div key={s.id} className="flex items-end gap-3 p-3 rounded-[8px] bg-secondary/20 border border-border/20 group">
                  <div className="flex-1 space-y-1">
                    <Label className="text-[10px] uppercase font-bold text-muted-foreground">{s.name}</Label>
                    <Input type="number" className="h-10 font-bold bg-background" value={s.shares}
                      onChange={e => updateShares(s.id, Number(e.target.value))} />
                  </div>
                  {stakeholders.length > 1 && (
                    <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => removeStakeholder(s.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              <Button variant="outline" className="w-full border-dashed gap-2 h-10" onClick={addStakeholder}>
                <Plus className="h-4 w-4" /> Add Stakeholder
              </Button>
            </div>

            <div className="pt-4 border-t border-border/40 space-y-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                <TrendingUp className="h-4 w-4" /> New Round Terms
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground">Pre-Money ($)</Label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input type="number" className="pl-9 h-11 font-bold" value={preMoneyValuation}
                      onChange={e => setPreMoneyValuation(Number(e.target.value))} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground">Investment ($)</Label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input type="number" className="pl-9 h-11 font-bold border-primary/40 bg-primary/5" value={investmentAmount}
                      onChange={e => setInvestmentAmount(Number(e.target.value))} />
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-primary/5 border-primary/20 flex gap-3">
            <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              Real-world dilution involves <span className="font-bold text-foreground">Option Pool Shuffling</span> and <span className="font-bold text-foreground">Anti-Dilution</span> clauses. This gives you the baseline arithmetic.
            </p>
          </Card>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <Card className="p-5 border-b-4 border-b-blue-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Post-Money Valuation</p>
              <p className="text-3xl font-black">{fmt(postMoneyValuation)}</p>
            </Card>
            <Card className="p-5 border-b-4 border-b-primary">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Investor Ownership</p>
              <p className="text-3xl font-black">{pct(investorOwnership)}</p>
            </Card>
          </div>

          <Card className="p-6">
            <h3 className="font-bold text-sm mb-5">Post-Money Cap Table</h3>
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="h-64 w-full md:w-1/2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={chartData} cx="50%" cy="50%" innerRadius={55} outerRadius={90} paddingAngle={4} dataKey="value" stroke="none">
                      {chartData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 12 }}
                      formatter={(v: any) => [`${Number(v).toFixed(2)}%`, "Ownership"]} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full md:w-1/2 space-y-2">
                {chartData.map((item, i) => (
                  <div key={i} className="flex items-center justify-between p-2.5 rounded-[8px] border border-border/40 bg-secondary/10">
                    <div className="flex items-center gap-2.5">
                      <div className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="text-sm font-semibold">{item.name}</span>
                    </div>
                    <span className="text-sm font-black">{item.value.toFixed(2)}%</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-green-500" />
              <h4 className="font-bold text-sm">Dilution Analysis</h4>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed p-3 rounded-[8px] bg-secondary/30 border border-border/40">
              This round dilutes existing shareholders by <span className="font-bold text-foreground">{pct(investorOwnership)}</span>.
              {investorOwnership > 25
                ? " This is relatively high for a single round — negotiate a higher pre-money or smaller cheque size to protect your cap table."
                : " This is within the standard 10–25% range for a VC round."}
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ── Tab definitions ──────────────────────────────────────────────────────────
type TabId = "runway" | "dilution" | "safe" | "note" | "loan" | "venture" | "captable" | "compare";

const TABS: { id: TabId; label: string; icon: React.ElementType; color: string; description: string }[] = [
  { id: "runway",   label: "Runway",             icon: TrendingDown, color: "text-amber-500",   description: "Cash survival & burn projection" },
  { id: "dilution", label: "Dilution Sim",       icon: PieIcon,      color: "text-blue-500",    description: "Equity split & round impact" },
  { id: "safe",     label: "SAFE Calculator",    icon: Scale,        color: "text-primary",     description: "Model SAFE note conversion & ownership" },
  { id: "note",     label: "Convertible Note",   icon: Layers,       color: "text-rose-500",    description: "Debt converting to equity with interest" },
  { id: "loan",     label: "Loan Calculator",    icon: Landmark,     color: "text-red-500",     description: "Amortisation schedule & interest cost" },
  { id: "venture",  label: "Venture Fund",       icon: BarChart2,    color: "text-violet-500",  description: "Fund economics, carry & LP returns" },
  { id: "captable", label: "Cap Table",          icon: Users,        color: "text-emerald-500", description: "Equity ownership & dilution waterfall" },
  { id: "compare",  label: "Compare",            icon: GitCompare,   color: "text-cyan-500",    description: "SAFE vs Loan vs Equity side-by-side" },
];

interface PinnedScenario {
  label: string;
  tab: string;
  metrics: { name: string; value: string }[];
  pinnedAt: string;
}

export default function ToolboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab") as TabId | null;
  const [activeTab, setActiveTab] = useState<TabId>(
    tabParam && TABS.some(t => t.id === tabParam) ? tabParam : "safe"
  );
  const [pinnedScenarios, setPinnedScenarios] = useState<PinnedScenario[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [vaultCtx, setVaultCtx] = useState<Record<string, string>>({});

  // Sync when URL param changes
  useEffect(() => {
    const p = searchParams.get("tab") as TabId | null;
    if (p && TABS.some(t => t.id === p)) setActiveTab(p);
  }, [searchParams]);

  // Vault pre-fill
  useEffect(() => {
    import("@/lib/api-client").then(({ apiClient }) => {
      apiClient.get<any>("/vault/identity")
        .then(data => {
          if (data) {
            setVaultCtx({
              startup_name: data.startup_name || "",
              fundraising_ask: data.fundraising_ask_usd || "",
              stage: data.stage || "",
            });
          }
        })
        .catch(() => {});
    });
  }, []);

  // Global pin handler — calculators call window.__pinScenario(metrics)
  useEffect(() => {
    (window as any).__pinScenario = (metrics: { name: string; value: string }[], label?: string) => {
      setPinnedScenarios(prev => {
        if (prev.length >= 4) return prev;
        const count = prev.length + 1;
        return [...prev, {
          label: label || `Scenario ${count} · ${TABS.find(t => t.id === activeTab)?.label || activeTab}`,
          tab: activeTab,
          metrics,
          pinnedAt: new Date().toISOString(),
        }];
      });
      setShowCompare(true);
    };
    return () => { delete (window as any).__pinScenario; };
  }, [activeTab]);

  const handleTabChange = (id: TabId) => {
    setActiveTab(id);
    setSearchParams({ tab: id }, { replace: true });
  };

  const active = TABS.find(t => t.id === activeTab)!;

  return (
    <div className={cn("max-w-6xl mx-auto space-y-8 animate-fade-in", pinnedScenarios.length > 0 && "pb-40")}>
      {/* Header */}
      <div className="rounded-[8px] border bg-gradient-to-br from-card to-muted/30 flex flex-col md:flex-row overflow-hidden shadow-sm">
        <div className="flex-1 p-6 space-y-4">
          <div className="flex items-start gap-4">
            <div className="h-12 w-12 rounded-[8px] bg-amber-500/10 flex items-center justify-center shrink-0">
              <Wrench className="h-6 w-6 text-amber-500" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-sans text-2xl font-black">Financial Workbench</h1>
                <span className="text-xs font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-500">7 Calculators</span>
                <HowToButton agentId="toolbox" size="sm" />
              </div>
              <p className="text-sm font-semibold mt-0.5 text-amber-600 dark:text-amber-400">
                Model your financing decisions before you sign anything
              </p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
            Real-time financial calculators for founders. Model SAFE notes, loan repayments, venture fund mechanics,
            and cap table dilution — then compare all three financing instruments side-by-side. Pin scenarios to compare two versions of the same deal. Every chart updates live as you type.
          </p>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mb-2">
        {TABS.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                "flex items-center gap-2 px-4 py-2.5 rounded-[8px] border text-sm font-bold whitespace-nowrap transition-all",
                isActive
                  ? "bg-card border-primary shadow-sm text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
              )}
            >
              <Icon className={cn("h-4 w-4 shrink-0", isActive ? tab.color : "text-muted-foreground")} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Vault context banner */}
      {vaultCtx.startup_name && (activeTab === "runway" || activeTab === "safe" || activeTab === "dilution") && (
        <div className="flex items-center gap-3 px-4 py-2.5 rounded-[8px] bg-primary/5 border border-primary/20">
          <BookOpen className="h-4 w-4 text-primary shrink-0" />
          <p className="text-xs text-muted-foreground">
            <span className="font-bold text-foreground">{vaultCtx.startup_name}</span> context loaded from your Vault.
            {vaultCtx.fundraising_ask ? ` Target raise: ${vaultCtx.fundraising_ask}.` : ""}
            {" "}Your saved inputs are pre-loaded below.
          </p>
        </div>
      )}

      {/* Tab content */}
      <div>
        {activeTab === "runway"   && <RunwayCalculator />}
        {activeTab === "dilution" && <DilutionSimulator />}
        {activeTab === "safe"     && <SAFECalculator />}
        {activeTab === "note"     && <ConvertibleNoteCalculator />}
        {activeTab === "loan"     && <LoanCalculator />}
        {activeTab === "venture"  && <VentureCalculator />}
        {activeTab === "captable" && <CapTableCalculator />}
        {activeTab === "compare"  && <CompareCalculator />}
      </div>

      {/* ── Scenario comparison strip ── */}
      {pinnedScenarios.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-50 bg-card border-t border-border shadow-none">
          <div className="max-w-6xl mx-auto px-6 py-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-primary" />
                <span className="text-sm font-bold">Scenario Comparison</span>
                <span className="text-xs text-muted-foreground">({pinnedScenarios.length} pinned — max 4)</span>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setPinnedScenarios([])}>Clear All</Button>
                <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setShowCompare(!showCompare)}>
                  <ChevronRight className={cn("h-4 w-4 transition-transform", showCompare ? "rotate-90" : "-rotate-90")} />
                </Button>
              </div>
            </div>
            {showCompare && (
              <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${pinnedScenarios.length}, 1fr)` }}>
                {pinnedScenarios.map((s, idx) => (
                  <div key={idx} className="space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-primary truncate">{s.label}</span>
                      <button onClick={() => setPinnedScenarios(prev => prev.filter((_, i) => i !== idx))}
                        className="text-xs text-muted-foreground hover:text-destructive shrink-0 ml-1">✕</button>
                    </div>
                    <div className="space-y-1">
                      {s.metrics.map((m, mi) => (
                        <div key={mi} className="flex justify-between text-xs gap-2">
                          <span className="text-muted-foreground truncate">{m.name}</span>
                          <span className="font-bold shrink-0">{m.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
