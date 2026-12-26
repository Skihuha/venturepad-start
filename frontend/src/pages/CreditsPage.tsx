// ── Packages: pay as you go, in KES (M-Pesa or card through Paystack) ────────
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadError } from "@/components/layout/LoadError";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { dataPlan, KES } from "@/lib/data-plan";
import { useAuthStore } from "@/stores/auth-store";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CreditCard, Loader2, Smartphone } from "@/components/icons";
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
  allowanceList, dataPlanLines, GIFT_ID, UNIT_LABEL, type Unit, duration, kenyanPhone, loadBilling, paymentStatus, startCheckout, timeLeft, waitForPayment, type Product,
} from "@/lib/billing";

const PHONE_KEY = "vp_mpesa_phone";
/** The line on the package that fits most people with a meeting coming up (not a popularity claim). */
const BEST_FOR: Record<string, string> = { pitch: "Best for pitching this week" };

function PaymentsList() {
  const { data } = useQuery({ queryKey: ["my-payments"], queryFn: dataPlan.payments, staleTime: 60_000 });
  if (!data?.length) return null;
  return (
    <Card className="p-5" data-testid="payments">
      <h2 className="font-semibold">Payments and invoices</h2>
      <ul className="divide-y text-sm mt-2">
        {data.map((p) => (
          <li key={p.id} className="flex justify-between items-center gap-2 min-h-10">
            <span>{p.paid_at?.slice(0, 10)} · {KES(p.amount_kes)}</span>
            <Link to={`/billing/invoice?id=${p.id}`} className="underline min-h-10 inline-flex items-center">Invoice {p.invoice_no ?? ""}</Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function CreditsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["billing"], queryFn: loadBilling });
  const [buyId, setBuyId] = useState<string | null>(null);

  // /credits?need=gee (from the extension) opens the window for what ran out.
  const asked = params.get("need");
  const need = asked && asked in UNIT_LABEL ? asked as Unit : null;
  const closeNeed = () => setParams((p) => { p.delete("need"); return p; }, { replace: true });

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

  // Founders see every package; investors and advisors see the Market data plans.
  const role = useAuthStore((st) => st.user?.role ?? "founder");
  const products = (data?.products ?? []).filter((p) => role === "founder" || role === "admin" || dataPlanLines(p.allowances).length > 0);
  const passes = data?.passes ?? [];
  const names = Object.fromEntries(products.map((p) => [p.id, p.name]));

  return (
    <div className="space-y-8">
      <PageHeader title="Packages" description="Pay once for the days you need, with M-Pesa or a card. Nothing renews. Prices include VAT." />

      {isError && !data && <LoadError what="your packages" onRetry={() => void refetch()} />}

      {/* Active passes */}
      <Card className={cn("p-5", isError && !data && "hidden")}>
        <h2 className="font-semibold">What you have now</h2>
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin mt-3" /> : passes.length === 0 ? (
          <p className="text-sm text-muted-foreground mt-2">
            No active package. Founder DNA is always free for your first run, and you can open 1 investor profile a day free.
          </p>
        ) : (
          <div className="mt-2 divide-y divide-border" data-testid="active-passes">
            {passes.map((p) => {
              const left = Object.fromEntries(Object.entries(p.allowances).map(([u, n]) => [u, Math.max(0, (n ?? 0) - (p.used?.[u as keyof typeof p.used] ?? 0))]));
              return (
                <div key={p.id} className="py-3 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold">{names[p.product_id] ?? (p.product_id === GIFT_ID ? "My gift to you" : p.product_id)}</span>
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
      </Card>

      {/* Packages */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="packages">
        {products.map((p) => (
          <Card key={p.id} className={cn("p-5 flex flex-col", !!BEST_FOR[p.id] && "border-primary")}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-lg">{p.name}</h3>
              {!!BEST_FOR[p.id] && <Badge>{BEST_FOR[p.id]}</Badge>}
            </div>
            {p.tagline && <p className="text-sm text-muted-foreground mt-1">{p.tagline}</p>}
            <p className="mt-3"><span className="text-3xl font-semibold">KES {p.price_kes.toLocaleString()}</span>
              <span className="text-sm text-muted-foreground"> · {duration(p.hours)}</span></p>
            <ul className="mt-3 space-y-1.5 text-sm flex-1">
              {allowanceList(p.allowances).map((a) => (
                <li key={a} className="flex items-start gap-2"><Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />{a}</li>
              ))}
            </ul>
            <Button className="mt-4 w-full" variant={BEST_FOR[p.id] ? "default" : "outline"} onClick={() => setBuyId(p.id)}>
              Get {p.name}
            </Button>
          </Card>
        ))}
      </div>

      <div className="max-w-[70ch] space-y-1.5 text-sm text-muted-foreground">
        <p>Each package lasts for the time shown. Every deck review, pitch practice, application or term sheet read uses one from the package that ends soonest. If something fails on our side, the use is given back.</p>
        <p>Founder DNA: your first run is free. Counter-offer suggestions in the Deal Room are free. Advisors are paid separately on the Advisors page.</p>
      </div>

      <PaymentsList />

      <BuySheet open={need != null && !buyId} need={need} returnTo="/credits" onClose={closeNeed} onPaid={refresh} />
      <BuySheet open={!!buyId} preferProduct={buyId ?? undefined} returnTo="/credits" onClose={() => setBuyId(null)} onPaid={refresh} />
    </div>
  );
}
