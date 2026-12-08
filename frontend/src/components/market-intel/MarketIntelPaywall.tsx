import { Link } from "react-router-dom";
import { Lock, CheckCircle2, Package } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const PERKS = [
  "Full Recent Deals feed — every tracked funding round, not just the latest 10",
  "Complete Companies directory with deep-dive funding history",
  "Unrestricted sector, country, and stage filtering",
];

// Shown only if a list comes back cut short (gated). Full access is part of the
// packages on /credits; there is no separate Market Intelligence subscription.
export function MarketIntelPaywall({ totalAvailable }: { totalAvailable?: number }) {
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
      <Button asChild size="lg" className="gap-2 font-bold min-h-[44px]">
        <Link to="/credits"><Package className="h-4 w-4" /> See packages</Link>
      </Button>
    </Card>
  );
}
