import { useMemo } from "react";
import { DollarSign, TrendingDown, TrendingUp, Calendar, Info, AlertCircle, GitCompare } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { useStoredState, fmt, HowToCard } from "./ToolboxHelpers";

export function RunwayCalculator() {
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
    ? { label: "Moderate", color: "text-brand-500", bg: "bg-brand-500/10", border: "border-b-brand-500" }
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
          <h2 className="font-bold text-sm uppercase tracking-widest text-muted-foreground">Cash & Burn</h2>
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
                <Input aria-label={label} type="number" className="pl-9 h-11 font-bold" value={val}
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
              <p className="text-xs text-muted-foreground mt-1 font-bold uppercase">Months</p>
              <Badge className={cn("mt-2 text-xs border-none", status.bg, status.color)}>{status.label}</Badge>
            </Card>
            <Card className="p-5 border-b-4 border-b-red-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Net Monthly Burn</p>
              <p className="text-3xl font-black">{fmt(netBurn)}</p>
              <p className="text-xs text-muted-foreground mt-1 font-bold uppercase">Capital Outflow</p>
            </Card>
            <Card className="p-5 border-b-4 border-b-emerald-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Default Alive?</p>
              <p className={cn("text-3xl font-black", monthlyRevenue >= monthlyBurn ? "text-green-500" : "text-brand-500")}>
                {monthlyRevenue >= monthlyBurn ? "YES" : "NO"}
              </p>
              <p className="text-xs text-muted-foreground mt-1 font-bold uppercase">Profitability Check</p>
            </Card>
          </div>

          <Card className="p-6">
            <h2 className="font-bold text-sm mb-1">Cash Projection — 24 Months</h2>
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
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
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
