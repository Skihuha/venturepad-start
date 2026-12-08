import { DollarSign, TrendingUp, Calendar, Layers, TrendingDown, Landmark, PieChart as PieIcon, Info, ShieldCheck, AlertCircle } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useStoredState, fmt, pct, HowToCard } from "./ToolboxHelpers";

export function ConvertibleNoteCalculator() {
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
     verdictColor = "bg-brand-500/10 border-brand-500/30";
     verdictIcon = <AlertCircle className="h-5 w-5 text-brand-500 shrink-0 mt-0.5" />;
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
