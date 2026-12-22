import { useState, useMemo } from "react";
import { Plus, Trash2, Info, ShieldCheck, AlertCircle, Layers } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PieChart, Pie, Cell, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { fmt, pct, CHART_COLORS, HowToCard } from "./ToolboxHelpers";

interface Round {
  id: string;
  name: string;
  preMoneyVal: number;
  investment: number;
  type: "founder" | "esop" | "investor";
  color: string;
}

export function CapTableCalculator() {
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

    investorRounds.forEach((round) => {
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
     verdictColor = "bg-brand-500/10 border-brand-500/30";
     verdictIcon = <AlertCircle className="h-5 w-5 text-brand-500 shrink-0 mt-0.5" />;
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
                     <div className="absolute left-0 top-full mt-2 w-56 p-2 bg-foreground text-background text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 font-medium leading-relaxed">
                       {tooltip}
                     </div>
                  </div>
                </Label>
                <Input aria-label={label} type="number" className="h-11 font-bold" value={val}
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
                  <Button aria-label="Remove this round" size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => removeRound(round.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs text-muted-foreground font-bold uppercase">Pre-Money ($)</Label>
                    <Input aria-label="Pre-Money ($)" type="number" className="h-9 text-sm font-bold" value={round.preMoneyVal}
                      onChange={e => updateRound(round.id, "preMoneyVal", Number(e.target.value))} />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground font-bold uppercase">Investment ($)</Label>
                    <Input aria-label="Investment ($)" type="number" className="h-9 text-sm font-bold" value={round.investment}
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
              <p className="text-xs text-muted-foreground mt-1 font-semibold">Current diluted ownership</p>
            </Card>
            <Card className="p-5 border-b-4 border-b-blue-500">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Latest Post-Money</p>
              <p className="text-3xl font-black">{latestPostMoney > 0 ? fmt(latestPostMoney) : "—"}</p>
              <p className="text-xs text-muted-foreground mt-1 font-semibold">Current valuation</p>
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
