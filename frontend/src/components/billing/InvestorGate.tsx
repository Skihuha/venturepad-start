// ── Investor profile gate: activity, deals and contacts open per investor ────
// Each package includes a number of investor profiles (Day Access: 5); without one,
// a founder can open 1 a day free. Opened profiles stay open until the package ends
// (free ones for 24 hours). Admins and advisors are not gated.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Loader2, Lock } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth-store";
import { BuySheet } from "@/components/billing/BuySheet";
import { GET_ACCESS, loadBilling, unlockInvestor } from "@/lib/billing";
import { toast } from "sonner";

async function isOpen(key: string) {
  const { data } = await supabase.from("billing_unlocks" as any).select("expires_at").eq("investor_key", key)
    .gt("expires_at", new Date().toISOString()).limit(1);
  return (data ?? []).length > 0;
}

export function InvestorGate({ investorKey, name, children }: { investorKey: string; name: string; children: ReactNode }) {
  const role = useAuthStore((s) => s.user?.role);
  const qc = useQueryClient();
  const gated = role === "founder";
  const { data: open, isLoading } = useQuery({ queryKey: ["investor-open", investorKey], queryFn: () => isOpen(investorKey), enabled: gated });
  const { data: billing } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, enabled: gated && open === false });
  const [busy, setBusy] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);

  if (!gated || open) return <>{children}</>;
  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const left = billing?.left.investor ?? 0;
  const unlock = async () => {
    setBusy(true);
    try {
      const r = await unlockInvestor(investorKey);
      if (r.ok) {
        toast.success(r.source === "free" ? "Opened — your free investor profile for today" : `${name} opened`);
        qc.invalidateQueries({ queryKey: ["investor-open", investorKey] });
        qc.invalidateQueries({ queryKey: ["billing"] });
        qc.invalidateQueries({ queryKey: ["investor-profile"] }); // contacts open with the profile
      } else {
        setBuyOpen(true); // today's free one is used
      }
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6 text-center space-y-3" data-testid="investor-gate">
      <Lock className="h-6 w-6 mx-auto text-primary" />
      <h2 className="font-semibold">See {name}'s deals, co-investors and contacts</h2>
      <p className="text-sm text-muted-foreground max-w-md mx-auto">
        {left > 0 ? `You have ${left} investor profile${left === 1 ? "" : "s"} left in your package.`
          : "You can open 1 investor profile a day free. Get a package to open more now."}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={unlock} disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
          {left > 0 ? "Open profile (uses 1)" : "Open free profile for today"}
        </Button>
        {left <= 0 && <Button variant="outline" onClick={() => setBuyOpen(true)}>{GET_ACCESS}</Button>}
      </div>
      <BuySheet open={buyOpen} need="investor" onClose={() => setBuyOpen(false)} onPaid={() => void unlock()} />
    </Card>
  );
}
