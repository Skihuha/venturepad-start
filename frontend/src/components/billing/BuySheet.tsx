// ── Buy a package in place ───────────────────────────────────────────────────
// Opens over the page the founder is on (Deck Doctor, Simulator…), so an
// upload or a typed form is never thrown away to visit /credits. Opens with the
// founder's own work and one recommended package (lib/buy-offer.ts), says when
// it ends and what happens if something fails, pays with M-Pesa (STK push) or
// card, and says plainly what went wrong when a payment fails.
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CreditCard, Loader2, Smartphone } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { trackEvent } from "@/lib/funnel";
import {
  allowanceList, duration, kenyanPhone, loadBilling, startCheckout, waitForPayment, type PaymentStatus, type Product,
  type Unit,
} from "@/lib/billing";
import { endsLine, loadWork, offerCopy, recommend } from "@/lib/buy-offer";
import { GAvatar } from "@/components/g/GAvatar";

const PHONE_KEY = "vp_mpesa_phone";

/** Goals → the package that fits (ids from billing_products). */
export const GOALS: { key: string; label: string; product: string }[] = [
  { key: "try", label: "Try it for a day", product: "day" },
  { key: "pitch", label: "Pitching soon", product: "pitch" },
  { key: "meetings", label: "Investor meetings this week", product: "week" },
  { key: "termsheet", label: "I have a term sheet", product: "deal" },
  { key: "raise", label: "Raising this month", product: "month" },
];

/** Plain words for the payment outcomes founders actually hit. */
export function friendlyPaymentMessage(s: Pick<PaymentStatus, "status" | "message">): string {
  if (s.status === "pending") return "Still waiting for M-Pesa. If you entered your PIN, your package will appear within a minute.";
  const m = (s.message || "").toLowerCase();
  if (/timeout|timed out|expired/.test(m)) return "The M-Pesa prompt timed out before the PIN was entered. Try again and keep your phone unlocked.";
  if (/insufficient|balance/.test(m)) return "M-Pesa says there isn't enough balance. Top up and try again, or pay by card.";
  if (/cancel/.test(m)) return "The M-Pesa prompt was cancelled. Try again when you're ready.";
  if (/pin|wrong/.test(m)) return "The M-Pesa PIN was not accepted. Try again.";
  if (s.status === "abandoned") return "The payment wasn't completed. You have not been charged. Try again?";
  return "The payment didn't go through. You have not been charged. Try again, or pay by card.";
}

export function BuySheet({ open, onClose, need, preferProduct, returnTo, onPaid }: {
  open: boolean;
  onClose: () => void;
  /** What the founder ran out of: sets the opening line and the recommendation. */
  need?: Unit | null;
  /** Package to select first, when they already chose one. */
  preferProduct?: string;
  /** Where card checkout returns to (default: the current page). */
  returnTo?: string;
  onPaid?: () => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, enabled: open });
  const { data: work, isPending: workPending } = useQuery({ queryKey: ["buy-work"], queryFn: loadWork, enabled: open, staleTime: 60_000, retry: false });
  const products = data?.products ?? [];
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [phone, setPhone] = useState(() => { try { return localStorage.getItem(PHONE_KEY) ?? ""; } catch { return ""; } });
  const [busy, setBusy] = useState<"mpesa" | "card" | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  // Each time the sheet opens, start from the package the caller suggested.
  useEffect(() => {
    if (!open || !products.length || workPending) return;
    setError(null);
    setShowAll(false);
    setSelected((products.find((p) => p.id === preferProduct) ?? recommend(products, need, work?.goal))?.id ?? null);
  }, [open, products.length, preferProduct, need, workPending]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { if (open) trackEvent("paywall_seen", { need: need ?? "any", page: window.location.pathname }); }, [open, need]);
  const copy = offerCopy(need, work);

  const product: Product | undefined = products.find((p) => p.id === selected);

  const payMpesa = async () => {
    if (!product) return;
    if (!kenyanPhone(phone)) { setError("Enter your M-Pesa number, for example 0712 345 678."); return; }
    setBusy("mpesa"); setError(null);
    trackEvent("checkout_started", { product: product.id, method: "mpesa" });
    try {
      try { localStorage.setItem(PHONE_KEY, phone); } catch { /* ignore */ }
      const r = await startCheckout({ product_id: product.id }, "mpesa", phone);
      setWaiting(r.message ?? "Check your phone and enter your M-Pesa PIN.");
      abort.current = new AbortController();
      const s = await waitForPayment(r.reference, { signal: abort.current.signal });
      if (s.status === "success") {
        trackEvent("paid", { product: product.id, method: "mpesa" });
        toast({ title: `${product.name} is active`, description: `Paid KES ${s.amount_kes}. A receipt is on its way to your email.` });
        await qc.invalidateQueries({ queryKey: ["billing"] });
        onPaid?.();
        onClose();
      } else {
        setError(friendlyPaymentMessage(s));
      }
    } catch (e: any) {
      setError(e?.message || "M-Pesa payment could not start. You have not been charged.");
    } finally {
      setBusy(null); setWaiting(null);
    }
  };

  const payCard = async () => {
    if (!product) return;
    setBusy("card"); setError(null);
    trackEvent("checkout_started", { product: product.id, method: "card" });
    try {
      const back = returnTo ?? `${window.location.pathname}${window.location.search}`;
      const r = await startCheckout({ product_id: product.id }, "checkout", undefined, back);
      if (r.authorization_url) window.location.href = r.authorization_url;
    } catch (e: any) {
      setError(e?.message || "Card checkout could not start. You have not been charged.");
      setBusy(null);
    }
  };

  const goal = GOALS.find((g) => g.product === selected);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-md max-h-[92vh] overflow-y-auto" data-testid="buy-sheet">
        <DialogHeader>
          <div className="flex items-start gap-3 text-left">
            <GAvatar size="md" />
            <div className="min-w-0 space-y-1">
              <DialogTitle>{copy.title}</DialogTitle>
              <DialogDescription>{copy.line}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {waiting ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center" data-testid="mpesa-waiting">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm">{waiting}</p>
            <p className="text-xs text-muted-foreground">Keep this open. We'll confirm as soon as M-Pesa does.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {showAll && <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">What's coming up?</p>
              <div className="flex flex-wrap gap-2">
                {GOALS.filter((g) => products.some((p) => p.id === g.product)).map((g) => (
                  <button aria-pressed={selected === g.product} key={g.key} type="button" onClick={() => setSelected(g.product)}
                    className={cn("px-3 min-h-10 rounded-full text-xs font-semibold border transition-colors",
                      selected === g.product ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/40")}>
                    {g.label}
                  </button>
                ))}
              </div>
            </div>}

            {!product && <Loader2 className="h-5 w-5 animate-spin" />}
            {product && !showAll && (
              <div className="rounded-[10px] border-2 border-primary bg-primary/5 p-4" data-testid="buy-recommended">
                <p className="flex items-center justify-between gap-2">
                  <span className="font-bold">{product.name}</span>
                  <span className="font-black tabular-nums">KES {product.price_kes.toLocaleString()}</span>
                </p>
                <ul className="mt-2 space-y-1 text-sm">
                  {allowanceList(product.allowances).map((a) => (
                    <li key={a} className="flex items-start gap-2"><Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />{a}</li>
                  ))}
                </ul>
                <button type="button" onClick={() => setShowAll(true)} className="mt-1 min-h-10 text-sm font-semibold text-primary underline" data-testid="buy-see-all">See all packages</button>
              </div>
            )}
            {showAll && <div className="grid gap-2" role="radiogroup" aria-label="Package">
              {products.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={selected === p.id} onClick={() => setSelected(p.id)}
                  className={cn("text-left rounded-[10px] border p-3 min-h-[44px] transition-colors",
                    selected === p.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{p.name}</span>
                    <span className="text-sm font-black tabular-nums">KES {p.price_kes.toLocaleString()}</span>
                  </span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{duration(p.hours)} · {allowanceList(p.allowances).join(", ")}</span>
                </button>
              ))}
            </div>}
            {showAll && goal && <p className="text-xs text-muted-foreground flex items-center gap-1"><Check className="h-3.5 w-3.5 text-primary" /> Fits "{goal.label.toLowerCase()}"</p>}

            {product && (
              <ul className="text-xs text-muted-foreground space-y-0.5" data-testid="buy-terms">
                <li>{endsLine(product.hours)}</li>
                <li>One payment. Nothing renews by itself.</li>
                <li>If something fails on our side, the use is given back. Your work here stays where it is.</li>
              </ul>
            )}

            <div className="space-y-2">
              <Label htmlFor="buy-mpesa-phone">M-Pesa number</Label>
              <Input id="buy-mpesa-phone" inputMode="tel" placeholder="0712 345 678" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11" />
              <Button className="w-full h-11" onClick={payMpesa} disabled={!!busy || !product}>
                {busy === "mpesa" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Smartphone className="h-4 w-4 mr-2" />}
                Pay KES {product?.price_kes.toLocaleString() ?? ""} with M-Pesa
              </Button>
              <Button variant="ghost" className="w-full min-h-[40px]" onClick={payCard} disabled={!!busy || !product}>
                {busy === "card" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CreditCard className="h-4 w-4 mr-2" />}
                Pay by card instead
              </Button>
            </div>
            {error && <p className="text-sm text-destructive" role="alert" data-testid="buy-error">{error}</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
