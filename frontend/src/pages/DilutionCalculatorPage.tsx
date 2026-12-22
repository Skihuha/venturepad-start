import { useState, useMemo } from "react";
import { 
  PieChart as PieChartIcon, 
  DollarSign, 
  Users, 
  TrendingUp, 
  Info,
  ArrowRight,
  ShieldCheck,
  Plus,
  Trash2
} from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend
} from "recharts";
import { cn } from "@/lib/utils";
import { HowToButton } from "@/components/ui/HowToButton";

interface Stakeholder {
  id: string;
  name: string;
  shares: number;
  color: string;
}

const COLORS = ["#F5C518", "#10b981", "#3b82f6", "#8b5cf6", "#f43f5e", "#06b6d4", "#f97316"];

export default function DilutionCalculatorPage() {
  const [stakeholders, setStakeholders] = useState<Stakeholder[]>([
    { id: "1", name: "Founders", shares: 10000000, color: COLORS[0] },
    { id: "2", name: "Initial ESOP", shares: 1000000, color: COLORS[1] },
  ]);

  const [preMoneyValuation, setPreMoneyValuation] = useState<number>(5000000);
  const [investmentAmount, setInvestmentAmount] = useState<number>(1000000);
  const [newESOPPool, setNewESOPPool] = useState<number>(0); // Target ESOP pool % post-money

  const totalSharesPre = stakeholders.reduce((sum, s) => sum + s.shares, 0);
  const pricePerShare = preMoneyValuation / totalSharesPre;
  const newInvestmentShares = investmentAmount / pricePerShare;
  
  // Post-money calculation
  const postMoneyValuation = preMoneyValuation + investmentAmount;
  
  // ESOP Dilution is tricky. Usually ESOP expansion happens "pre-money" to create a specific post-money %
  // This simulator uses a simplified "At Round" dilution for UX clarity.
  const newTotalShares = totalSharesPre + newInvestmentShares;
  const investmentDilution = (newInvestmentShares / newTotalShares) * 100;

  const chartData = useMemo(() => {
    const data = stakeholders.map(s => ({
      name: s.name,
      value: (s.shares / newTotalShares) * 100,
      color: s.color
    }));
    
    data.push({
      name: "New Investor",
      value: investmentDilution,
      color: "#3b82f6" // Blue for new money
    });

    if (newESOPPool > 0) {
       // In a real scenario this math is circular, but here we just show an extra slice
       // to represent the impact for visualization.
    }

    return data.sort((a, b) => b.value - a.value);
  }, [stakeholders, newTotalShares, investmentDilution]);

  const updateShares = (id: string, val: number) => {
    setStakeholders(prev => prev.map(s => s.id === id ? { ...s, shares: val } : s));
  };

  const addStakeholder = () => {
    const nextId = (stakeholders.length + 1).toString();
    setStakeholders([...stakeholders, { 
      id: nextId, 
      name: `Partner ${nextId}`, 
      shares: 0, 
      color: COLORS[stakeholders.length % COLORS.length] 
    }]);
  };

  const removeStakeholder = (id: string) => {
    if (stakeholders.length <= 1) return;
    setStakeholders(stakeholders.filter(s => s.id !== id));
  };

  const exportCapTable = () => {
    const rows = [
      ["Stakeholder", "Shares (Pre-Round)", "Post-Round Ownership %"],
      ...stakeholders.map(s => [s.name, s.shares.toString(), ((s.shares / newTotalShares) * 100).toFixed(2) + "%"]),
      ["New Investor", newInvestmentShares.toFixed(0), investmentDilution.toFixed(2) + "%"],
    ];
    const csv = rows.map(r => r.map(cell => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "cap-table.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-fade-in pb-12">
      {/* ── Header ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold uppercase tracking-widest mb-3">
            <PieChartIcon className="h-3.5 w-3.5" />
            VentureCalc · Equity & Cap Table
          </div>
          <h1 className="font-sans text-4xl font-black tracking-tight">Dilution Simulator</h1>
          <p className="text-muted-foreground mt-1">Model your next round and see the impact on ownership.</p>
        </div>
        <div className="flex items-center gap-3">
          <HowToButton agentId="dilution" size="sm" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* ── Left: Controls ── */}
        <div className="lg:col-span-5 space-y-6">
          <Card className="p-6 space-y-6">
            <div className="space-y-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                <Users className="h-4 w-4" /> Current Cap Table
              </h3>
              <div className="space-y-3">
                {stakeholders.map((s) => (
                  <div key={s.id} className="flex items-end gap-3 p-3 rounded-[8px] bg-secondary/20 border border-border/20 group">
                    <div className="flex-1 space-y-1.5">
                      <Label className="text-xs uppercase font-bold text-muted-foreground">{s.name}</Label>
                      <Input aria-label={s.name} 
                        type="number"
                        className="h-10 font-bold bg-background"
                        value={s.shares}
                        onChange={(e) => updateShares(s.id, Number(e.target.value))}
                      />
                    </div>
                    {stakeholders.length > 1 && (
                      <Button aria-label={`Remove ${s.name}`} 
                        variant="ghost" 
                        size="icon" 
                        className="h-10 w-10 text-muted-foreground hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => removeStakeholder(s.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
                <Button variant="outline" className="w-full border-dashed gap-2" onClick={addStakeholder}>
                  <Plus className="h-4 w-4" /> Add Stakeholder
                </Button>
              </div>
            </div>

            <div className="pt-6 border-t border-border/40 space-y-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                <TrendingUp className="h-4 w-4" /> New Round Terms
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="dilution-calculator-pre-money-valuation" className="text-xs uppercase font-bold text-muted-foreground">Pre-Money Valuation</Label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input id="dilution-calculator-pre-money-valuation" 
                      type="number"
                      className="pl-9 font-bold"
                      value={preMoneyValuation}
                      onChange={(e) => setPreMoneyValuation(Number(e.target.value))}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="dilution-calculator-investment-amount" className="text-xs uppercase font-bold text-muted-foreground">Investment Amount</Label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input id="dilution-calculator-investment-amount" 
                      type="number"
                      className="pl-9 font-bold border-primary/40 bg-primary/5"
                      value={investmentAmount}
                      onChange={(e) => setInvestmentAmount(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-5 bg-primary/5 border-primary/20 flex gap-4">
            <Info className="h-5 w-5 text-primary shrink-0" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              Real-world dilution often involves <span className="font-bold text-foreground">Option Pool Shuffling</span> and <span className="font-bold text-foreground">Anti-Dilution</span> clauses. This simulator provides a baseline standard arithmetic model.
            </p>
          </Card>
        </div>

        {/* ── Right: Visualization ── */}
        <div className="lg:col-span-7 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-6 space-y-1 border-b-4 border-b-blue-500">
               <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Post-Money Valuation</p>
               <h2 className="text-3xl font-black">${postMoneyValuation.toLocaleString()}</h2>
            </Card>
            <Card className="p-6 space-y-1 border-b-4 border-b-primary">
               <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">New Investor Ownership</p>
               <h2 className="text-3xl font-black">{investmentDilution.toFixed(2)}%</h2>
            </Card>
          </div>

          <Card className="p-8">
            <h3 className="text-xl font-bold mb-8">Post-Money Cap Table</h3>
            <div className="flex flex-col md:flex-row items-center gap-8">
              <div className="h-[300px] w-full md:w-1/2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip 
                      formatter={(value: number) => `${value.toFixed(2)}%`}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 30px rgba(0,0,0,0.1)' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="w-full md:w-1/2 space-y-4">
                 {chartData.map((item, idx) => (
                   <div key={idx} className="flex items-center justify-between p-3 rounded-[8px] border border-border/40 bg-secondary/10">
                      <div className="flex items-center gap-3">
                        <div className="h-3 w-3 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="text-sm font-bold">{item.name}</span>
                      </div>
                      <span className="text-sm font-black">{item.value.toFixed(2)}%</span>
                   </div>
                 ))}
              </div>
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-green-500" />
              <h4 className="font-bold">Dilution Analysis</h4>
            </div>
            <div className="space-y-4">
              <div className="p-4 rounded-[8px] bg-secondary/30 border border-border/40">
                <p className="text-sm leading-relaxed text-muted-foreground">
                  The current round will dilute existing shareholders by <span className="font-bold text-foreground">{investmentDilution.toFixed(1)}%</span>. 
                  {investmentDilution > 25 ? " This is a relatively high dilution for a single round. Ensure the cash injection justifies the equity give-up." : " This is within the standard 10-25% range for a VC round."}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button className="flex-1 gap-2 border-primary/20 hover:border-primary/40" variant="outline" onClick={() => window.location.href='/agent0'}>
                  Check Readiness <ArrowRight className="h-4 w-4" />
                </Button>
                <Button className="flex-1 gap-2" style={{ background: 'hsl(var(--accent))', color: '#000' }} onClick={exportCapTable}>
                  Export Cap Table
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
