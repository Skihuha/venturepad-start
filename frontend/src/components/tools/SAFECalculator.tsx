import { useMemo } from "react";
import { DollarSign, Layers, TrendingDown, TrendingUp, PieChart as PieIcon, Info, ShieldCheck, AlertCircle } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useStoredState, fmt, pct, HowToCard } from "./ToolboxHelpers";

export function SAFECalculator() {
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
     verdictColor = "bg-brand-500/10 border-brand-500/30";
     verdictIcon = <AlertCircle className="h-5 w-5 text-brand-500 shrink-0 mt-0.5" />;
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
                   <div className="absolute right-0 bottom-full mb-2 w-48 p-2 bg-foreground text-background text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 font-medium leading-relaxed">
                     {tooltip}
                   </div>
                </div>
              </Label>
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
                <p className="text-xs text-muted-foreground mt-1 font-semibold">{sub}</p>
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
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickFormatter={v => `${v}%`} />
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
