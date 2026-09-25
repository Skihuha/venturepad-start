import { useState } from "react";
import { Lock, Sparkles, Loader2, CheckCircle2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";

const PRICE_USD = 29;

const PERKS = [
  "Full Recent Deals feed — every tracked funding round, not just the latest 10",
  "Complete Companies directory with deep-dive funding history",
  "Unrestricted sector, country, and stage filtering",
];

// No existing paywall pattern to clone (none exists anywhere in the app before this) —
// reuses CreditsPage.tsx's visual language and its exact checkout redirect flow
// (apiClient.post -> window.location.href = authorization_url).
export function MarketIntelPaywall({ totalAvailable }: { totalAvailable?: number }) {
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const handleUpgrade = async () => {
    setLoading(true);
    try {
      const res = await apiClient.post<{ authorization_url: string }>("/subscriptions/market-intel/initialize", {});
      if (res.authorization_url) {
        window.location.href = res.authorization_url;
      }
    } catch (e: any) {
      toast({ title: "Couldn't start checkout", description: e.detail || e.message, variant: "destructive" });
      setLoading(false);
    }
  };

  return (
    <Card className="p-8 text-center border-2 border-primary/20 bg-gradient-to-b from-primary/5 to-transparent">
      <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
        <Lock className="h-6 w-6 text-primary" />
      </div>
      <h3 className="font-sans text-xl font-bold mb-1">
        {typeof totalAvailable === "number"
          ? `Unlock ${totalAvailable - 10 > 0 ? totalAvailable - 10 : ""} more with Market Intelligence Pro`
          : "Unlock Market Intelligence Pro"}
      </h3>
      <p className="text-muted-foreground text-sm max-w-md mx-auto mb-6">
        You're seeing a preview. Upgrade for full access to the deal database and company directory.
      </p>
      <div className="max-w-sm mx-auto text-left space-y-2 mb-6">
        {PERKS.map((p) => (
          <div key={p} className="flex items-start gap-2 text-sm">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
            <span className="text-zinc-600 dark:text-zinc-400">{p}</span>
          </div>
        ))}
      </div>
      <Button size="lg" className="gap-2 font-bold" onClick={handleUpgrade} disabled={loading}>
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        Upgrade — ${PRICE_USD}/mo
      </Button>
    </Card>
  );
}
