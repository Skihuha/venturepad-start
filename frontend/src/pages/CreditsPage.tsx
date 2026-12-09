// ── Packages: pay as you go, in KES (M-Pesa or card through Paystack) ────────
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, CreditCard, Loader2, Smartphone, Medal } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { BuySheet, friendlyPaymentMessage } from "@/components/billing/BuySheet";
import { trackEvent } from "@/lib/funnel";
import {
  allowanceList, duration, kenyanPhone, loadBilling, paymentStatus, startCheckout, timeLeft, waitForPayment, type Product,
} from "@/lib/billing";

const PHONE_KEY = "vp_mpesa_phone";
const POPULAR = "pitch";

export default function CreditsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { data, isLoading, refetch } = useQuery({ queryKey: ["billing"], queryFn: loadBilling });
  const [buyId, setBuyId] = useState<string | null>(null);

  const refresh = () => { refetch(); qc.invalidateQueries({ queryKey: ["creditsBalance"] }); };

  // Back from Paystack's hosted checkout: ?reference=vp_…
  const returned = params.get("reference") || params.get("trxref");
  useEffect(() => {
    if (!returned) return;
    let stop = false;
    (async () => {
      try {
        let s = await paymentStatus(returned);
        if (s.status === "pending") s = await waitForPayment(returned, { timeoutMs: 30_000, everyMs: 3000 });
        if (stop) return;
        if (s.status === "success") trackEvent("paid", { product: s.product_id, method: "card" });
        toast(s.status === "success" ? { title: "Payment received", description: "Your package is active. A receipt is on its way to your email." }
          : { title: s.status === "pending" ? "Still confirming…" : "Payment not completed", description: friendlyPaymentMessage(s), variant: s.status === "pending" ? undefined : "destructive" });
        refresh();
      } catch (e: any) {
        if (!stop) toast({ title: "Couldn't check the payment", description: e.message, variant: "destructive" });
      } finally {
        if (!stop) setParams((p) => { p.delete("reference"); p.delete("trxref"); return p; }, { replace: true });
      }
    })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned]);

  const products = data?.products ?? [];
  const passes = data?.passes ?? [];
  const names = Object.fromEntries(products.map((p) => [p.id, p.name]));

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-fade-in py-6 pb-16">
      <div>
        <h1 className="text-2xl lg:text-3xl font-bold">Packages</h1>
        <p className="text-muted-foreground mt-1">
          No subscription. Pay for the days you're raising, with M-Pesa or a card. Prices include VAT.
        </p>
      </div>

      {/* Active passes */}
      <Card className="p-5">
        <h2 className="font-semibold flex items-center gap-2"><Clock className="h-4 w-4 text-primary" /> What you have now</h2>
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin mt-3" /> : passes.length === 0 ? (
          <p className="text-sm text-muted-foreground mt-2">
            No active package. Founder DNA is always free for your first run, and you can open 1 investor profile a day free.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3 mt-3" data-testid="active-passes">
            {passes.map((p) => {
              const left = Object.fromEntries(Object.entries(p.allowances).map(([u, n]) => [u, Math.max(0, (n ?? 0) - (p.used?.[u as keyof typeof p.used] ?? 0))]));
              return (
                <div key={p.id} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{names[p.product_id] ?? (p.product_id === "welcome" ? "Welcome gift" : p.product_id)}</span>
                    <Badge variant="secondary">{timeLeft(p.ends_at)}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    Left: {allowanceList(left).join(" · ") || "all used"}
                  </p>
                </div>
              );
            })}
          </div>
        )}
        {(data?.credits ?? 0) > 0 && (
          <p className="text-xs text-muted-foreground mt-3">
            You also have {data!.credits} old credits. They're used automatically when a package runs out.
          </p>
        )}
      </Card>

      {/* Packages */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="packages">
        {products.map((p) => (
          <Card key={p.id} className={cn("p-5 flex flex-col", p.id === POPULAR && "border-primary ring-1 ring-primary")}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">{p.name}</h3>
              {p.id === POPULAR && <Badge><Medal className="h-3 w-3 mr-1" /> Popular</Badge>}
            </div>
            {p.tagline && <p className="text-sm text-muted-foreground mt-1">{p.tagline}</p>}
            <p className="mt-3"><span className="text-3xl font-black">KES {p.price_kes.toLocaleString()}</span>
              <span className="text-sm text-muted-foreground"> · {duration(p.hours)}</span></p>
            <ul className="mt-3 space-y-1.5 text-sm flex-1">
              {allowanceList(p.allowances).map((a) => (
                <li key={a} className="flex items-start gap-2"><Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />{a}</li>
              ))}
            </ul>
            <Button className="mt-4 w-full" variant={p.id === POPULAR ? "default" : "outline"} onClick={() => setBuyId(p.id)}>
              Get {p.name}
            </Button>
          </Card>
        ))}
      </div>

      <Card className="p-5 text-sm text-muted-foreground space-y-1.5">
        <p><b className="text-foreground">How it works.</b> Each package lasts for the time shown. Every deck review, investor meeting or term sheet read uses one from the package that ends soonest. If the AI fails, the use is given back.</p>
        <p>Founder DNA: your first run is free. Counter-offer suggestions in the Deal Room are free. Advisors are paid separately on the Advisors page.</p>
      </Card>

      <BuySheet open={!!buyId} preferProduct={buyId ?? undefined} returnTo="/credits" onClose={() => setBuyId(null)} onPaid={refresh} />
    </div>
  );
}
