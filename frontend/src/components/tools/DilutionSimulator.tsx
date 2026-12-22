import { useState, useMemo } from "react";
import { Users, Trash2, Plus, TrendingUp, DollarSign, Info, ShieldCheck } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { fmt, pct, CHART_COLORS, HowToCard } from "./ToolboxHelpers";

interface Stakeholder {
  id: string;
  name: string;
  shares: number;
  color: string;
}

export function DilutionSimulator() {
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
              <h2 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                <Users className="h-4 w-4" /> Current Cap Table
              </h2>
              {stakeholders.map(s => (
                <div key={s.id} className="flex items-end gap-3 p-3 rounded-[8px] bg-secondary/20 border border-border/20 group">
                  <div className="flex-1 space-y-1">
                    <Label className="text-xs uppercase font-bold text-muted-foreground">{s.name}</Label>
                    <Input aria-label={s.name} type="number" className="h-10 font-bold bg-background" value={s.shares}
                      onChange={e => updateShares(s.id, Number(e.target.value))} />
                  </div>
                  {stakeholders.length > 1 && (
                    <Button aria-label={`Remove ${s.name}`} variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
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
              <h2 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                <TrendingUp className="h-4 w-4" /> New Round Terms
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="dilution-simulator-pre-money" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Pre-Money ($)</Label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input id="dilution-simulator-pre-money" type="number" className="pl-9 h-11 font-bold" value={preMoneyValuation}
                      onChange={e => setPreMoneyValuation(Number(e.target.value))} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dilution-simulator-investment" className="text-xs font-black uppercase tracking-widest text-muted-foreground">Investment ($)</Label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input id="dilution-simulator-investment" type="number" className="pl-9 h-11 font-bold border-primary/40 bg-primary/5" value={investmentAmount}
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
            <h2 className="font-bold text-sm mb-5">Post-Money Cap Table</h2>
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="h-64 w-full md:w-1/2" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={chartData} cx="50%" cy="50%" innerRadius={55} outerRadius={90} paddingAngle={4} dataKey="value" stroke="none" rootTabIndex={-1}>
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
              <h2 className="font-bold text-sm">Dilution Analysis</h2>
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
