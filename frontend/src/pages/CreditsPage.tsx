// ── Packages: pay as you go, in KES (M-Pesa or card through Paystack) ────────
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, CreditCard, Loader2, Smartphone, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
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
  const [buying, setBuying] = useState<Product | null>(null);
  const [phone, setPhone] = useState(() => localStorage.getItem(PHONE_KEY) ?? "");
  const [busy, setBusy] = useState<"mpesa" | "card" | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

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
        toast(s.status === "success" ? { title: "Payment received ✅", description: "Your package is active." }
          : { title: s.status === "pending" ? "Still confirming…" : "Payment not completed", description: s.message, variant: s.status === "pending" ? undefined : "destructive" });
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

  useEffect(() => () => abort.current?.abort(), []);

  const payMpesa = async () => {
    if (!buying) return;
    if (!kenyanPhone(phone)) { toast({ title: "Check the number", description: "Enter your M-Pesa number, e.g. 0712 345 678.", variant: "destructive" }); return; }
    setBusy("mpesa");
    try {
      localStorage.setItem(PHONE_KEY, phone);
      const r = await startCheckout({ product_id: buying.id }, "mpesa", phone);
      setWaiting(r.message ?? "Check your phone and enter your M-Pesa PIN.");
      abort.current = new AbortController();
      const s = await waitForPayment(r.reference, { signal: abort.current.signal });
      if (s.status === "success") {
        toast({ title: `${buying.name} is active ✅`, description: `Paid KES ${s.amount_kes}.` });
        setBuying(null);
      } else if (s.status === "pending") {
        toast({ title: "Still waiting for M-Pesa", description: "If you paid, your package will appear here within a minute." });
      } else {
        toast({ title: "Payment not completed", description: s.message, variant: "destructive" });
      }
      refresh();
    } catch (e: any) {
      toast({ title: "M-Pesa payment failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(null); setWaiting(null);
    }
  };

  const payCard = async () => {
    if (!buying) return;
    setBusy("card");
    try {
      const r = await startCheckout({ product_id: buying.id }, "checkout", undefined, "/credits");
      if (r.authorization_url) window.location.href = r.authorization_url;
    } catch (e: any) {
      toast({ title: "Checkout failed", description: e.message, variant: "destructive" });
      setBusy(null);
    }
  };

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
              {p.id === POPULAR && <Badge><Sparkles className="h-3 w-3 mr-1" /> Popular</Badge>}
            </div>
            {p.tagline && <p className="text-sm text-muted-foreground mt-1">{p.tagline}</p>}
            <p className="mt-3"><span className="text-3xl font-black">KES {p.price_kes.toLocaleString()}</span>
              <span className="text-sm text-muted-foreground"> · {duration(p.hours)}</span></p>
            <ul className="mt-3 space-y-1.5 text-sm flex-1">
              {allowanceList(p.allowances).map((a) => (
                <li key={a} className="flex items-start gap-2"><Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />{a}</li>
              ))}
            </ul>
            <Button className="mt-4 w-full" variant={p.id === POPULAR ? "default" : "outline"} onClick={() => setBuying(p)}>
              Get {p.name}
            </Button>
          </Card>
        ))}
      </div>

      <Card className="p-5 text-sm text-muted-foreground space-y-1.5">
        <p><b className="text-foreground">How it works.</b> Each package lasts for the time shown. Every deck review, investor meeting or term sheet read uses one from the package that ends soonest. If the AI fails, the use is given back.</p>
        <p>Founder DNA: your first run is free. Counter-offer suggestions in the Deal Room are free. Advisors are paid separately on the Advisors page.</p>
      </Card>

      <Dialog open={!!buying} onOpenChange={(o) => { if (!o && !busy) setBuying(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{buying?.name} — KES {buying?.price_kes.toLocaleString()}</DialogTitle>
            <DialogDescription>{buying && `${allowanceList(buying.allowances).join(", ")} · ${duration(buying.hours)}`}</DialogDescription>
          </DialogHeader>
          {waiting ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center" data-testid="mpesa-waiting">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm">{waiting}</p>
              <p className="text-xs text-muted-foreground">Keep this open. We'll confirm as soon as M-Pesa does.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <Label htmlFor="mpesa-phone">M-Pesa number</Label>
              <Input id="mpesa-phone" inputMode="tel" placeholder="0712 345 678" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <Button className="w-full" onClick={payMpesa} disabled={!!busy}>
                {busy === "mpesa" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Smartphone className="h-4 w-4 mr-2" />}
                Pay KES {buying?.price_kes.toLocaleString()} with M-Pesa
              </Button>
            </div>
          )}
          <DialogFooter className="sm:justify-center">
            {!waiting && (
              <Button variant="ghost" size="sm" onClick={payCard} disabled={!!busy}>
                {busy === "card" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CreditCard className="h-4 w-4 mr-2" />}
                Pay by card instead
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
