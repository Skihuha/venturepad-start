import { useState, useMemo } from "react";
import { 
  TrendingDown, 
  DollarSign, 
  Calendar, 
  TrendingUp, 
  AlertCircle,
  ArrowRight,
  Info
} from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from "recharts";
import { cn } from "@/lib/utils";
import { HowToButton } from "@/components/ui/HowToButton";

export default function RunwayCalculatorPage() {
  const [cashOnHand, setCashOnHand] = useState<number>(150000);
  const [monthlyBurn, setMonthlyBurn] = useState<number>(15000);
  const [monthlyRevenue, setMonthlyRevenue] = useState<number>(2000);
  const [growthRate, setGrowthRate] = useState<number>(0); // Month over month revenue growth

  const netBurn = Math.max(0, monthlyBurn - monthlyRevenue);
  const runwayMonths = netBurn > 0 ? Math.floor(cashOnHand / netBurn) : Infinity;

  const chartData = useMemo(() => {
    const data = [];
    let currentCash = cashOnHand;
    let currentRev = monthlyRevenue;
    
    // Show 24 months or until cash hits zero
    for (let i = 0; i <= 24; i++) {
      data.push({
        month: `M${i}`,
        cash: Math.max(0, Math.round(currentCash)),
        revenue: Math.round(currentRev),
      });
      
      currentRev = currentRev * (1 + (growthRate / 100));
      currentCash = currentCash - monthlyBurn + currentRev;
      
      if (currentCash < -100000) break; // Don't show too much debt
    }
    return data;
  }, [cashOnHand, monthlyBurn, monthlyRevenue, growthRate]);

  const runwayStatus = useMemo(() => {
    if (runwayMonths > 18) return { label: "Healthy", color: "text-green-500", bg: "bg-green-500/10" };
    if (runwayMonths > 6) return { label: "Moderate", color: "text-brand-500", bg: "bg-brand-500/10" };
    return { label: "Critical", color: "text-red-500", bg: "bg-red-500/10" };
  }, [runwayMonths]);

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-fade-in">
      {/* ── Header ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold uppercase tracking-widest mb-3">
            <TrendingDown className="h-3.5 w-3.5" />
            VentureCalc · Cash & Runway
          </div>
          <h1 className="font-sans text-4xl font-black tracking-tight">Runway Calculator</h1>
          <p className="text-muted-foreground mt-1 text-sm">Project your survival time and capital requirements.</p>
        </div>
        <div className="flex items-center gap-3">
           <HowToButton agentId="runway" size="sm" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* ── Left: Controls ── */}
        <Card className="lg:col-span-4 p-6 space-y-6 self-start">
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="cash" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Current Cash on Hand</Label>
              <div className="relative">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input 
                  id="cash"
                  type="number"
                  placeholder="150000"
                  className="pl-9 h-12 font-bold"
                  value={cashOnHand}
                  onChange={(e) => setCashOnHand(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="burn" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Monthly Gross Burn</Label>
              <div className="relative">
                <TrendingDown className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-red-500" />
                <Input 
                  id="burn"
                  type="number"
                  placeholder="15000"
                  className="pl-9 h-12 font-bold"
                  value={monthlyBurn}
                  onChange={(e) => setMonthlyBurn(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="rev" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Monthly Revenue</Label>
              <div className="relative">
                <TrendingUp className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-green-500" />
                <Input 
                  id="rev"
                  type="number"
                  placeholder="2000"
                  className="pl-9 h-12 font-bold"
                  value={monthlyRevenue}
                  onChange={(e) => setMonthlyRevenue(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="growth" className="text-xs font-black uppercase tracking-widest text-muted-foreground">MoM Revenue Growth (%)</Label>
              <div className="relative">
                <TrendingUp className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input 
                  id="growth"
                  type="number"
                  placeholder="0"
                  className="pl-9 h-12 font-bold"
                  value={growthRate}
                  onChange={(e) => setGrowthRate(Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-border/40">
            <div className="flex items-start gap-3 p-4 rounded-[8px] bg-primary/5 border border-primary/10">
              <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <p className="text-xs text-muted-foreground leading-relaxed">
                Runway is calculated based on <span className="text-foreground font-bold">Net Burn</span> (Gross Burn - Revenue). 
                VCs typically advocate for 18+ months of runway.
              </p>
            </div>
          </div>
        </Card>

        {/* ── Right: Visualization & Results ── */}
        <div className="lg:col-span-8 space-y-6">
          {/* Main Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-6 space-y-2 border-b-4 border-b-primary">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Runway</p>
              <div className="flex items-baseline gap-1">
                <span className="text-4xl font-black">{runwayMonths === Infinity ? "∞" : runwayMonths}</span>
                <span className="text-sm font-bold text-muted-foreground">MONTHS</span>
              </div>
              <Badge className={cn("mt-1", runwayStatus.bg, runwayStatus.color, "border-none")}>
                {runwayStatus.label}
              </Badge>
            </Card>

            <Card className="p-6 space-y-2">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Net Monthly Burn</p>
              <div className="flex items-baseline gap-1">
                <span className="text-4xl font-black">${netBurn.toLocaleString()}</span>
              </div>
              <p className="text-[10px] text-muted-foreground uppercase font-bold">Capital Outflow</p>
            </Card>

            <Card className="p-6 space-y-2">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Default Alive?</p>
              <div className="flex items-baseline gap-1">
                <span className={cn("text-4xl font-black", monthlyRevenue >= monthlyBurn ? "text-green-500" : "text-brand-500")}>
                  {monthlyRevenue >= monthlyBurn ? "YES" : "NO"}
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground uppercase font-bold">Profitability Check</p>
            </Card>
          </div>

          {/* Chart */}
          <Card className="p-8">
            <div className="flex items-center justify-between mb-8">
              <div>
                <h3 className="text-xl font-bold">Cash Projection</h3>
                <p className="text-sm text-muted-foreground">Forecasted cash balance over the next 24 months.</p>
              </div>
              <div className="flex gap-4">
                <div className="flex items-center gap-2">
                  <div className="h-3 w-3 rounded-full bg-primary" />
                  <span className="text-xs font-bold uppercase">Cash</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-3 w-3 rounded-full bg-green-500" />
                  <span className="text-xs font-bold uppercase">Revenue</span>
                </div>
              </div>
            </div>

            <div className="h-[350px] w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorCash" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--accent))" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="hsl(var(--accent))" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border) / 0.3)" />
                  <XAxis 
                    dataKey="month" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    dy={10}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    tickFormatter={(val) => `$${val > 999 ? (val/1000).toFixed(0)+'k' : val}`}
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: "hsl(var(--card))", 
                      border: "1px solid hsl(var(--border))", 
                      borderRadius: "12px",
                      fontSize: "12px",
                      fontWeight: "bold"
                    }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="cash" 
                    stroke="hsl(var(--accent))" 
                    strokeWidth={3}
                    fillOpacity={1} 
                    fill="url(#colorCash)" 
                  />
                  <Area 
                    type="monotone" 
                    dataKey="revenue" 
                    stroke="#10b981" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#colorRev)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Advice Section */}
          <Card className="p-6 bg-secondary/20 flex flex-col md:flex-row items-center gap-6">
             <div className="h-16 w-16 rounded-[8px] bg-primary/10 flex items-center justify-center shrink-0">
                <AlertCircle className="h-8 w-8 text-primary" />
             </div>
             <div className="space-y-1 text-center md:text-left">
                <h4 className="font-bold text-lg">Strategy Insight</h4>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {runwayMonths < 6 
                    ? "Your runway is critical. Immediate focus should be on aggressive cost-cutting or intensive fundraising." 
                    : runwayMonths < 12 
                    ? "You are entering the 'Fundraising Window'. Ideally, you should start pitching 6 months before you need the cash."
                    : "You have strong runway. Focus on hitting key milestones to maximize your valuation for the next round."}
                </p>
             </div>
             <Button className="ml-auto gap-2 group" variant="outline" onClick={() => window.location.href='/investors'}>
               Find Investors <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />
             </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
