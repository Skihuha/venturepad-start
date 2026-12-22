import { useMemo } from "react";
import { DollarSign, TrendingDown, BarChart2, TrendingUp, Scale, Landmark, Layers, Info } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { useStoredState, fmt, pct, HowToCard } from "./ToolboxHelpers";

export function VentureCalculator() {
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
                <Input aria-label={label} type="number" className="pl-9 h-11 font-bold" value={val}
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
              { label: "LP Net MOIC", val: `${lpMOIC.toFixed(2)}x`, sub: "Multiple on capital", color: "border-b-brand-500" },
              { label: "LP Net IRR", val: `${lpIRR.toFixed(1)}%`, sub: `Over ${investmentPeriod} year period`, color: "border-b-cyan-500" },
            ].map(({ label, val, sub, color }) => (
              <Card key={label} className={cn("p-5 border-b-4", color)}>
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">{label}</p>
                <p className="text-2xl font-black">{val}</p>
                <p className="text-xs text-muted-foreground mt-1 font-semibold">{sub}</p>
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
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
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
