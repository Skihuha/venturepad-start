// ── /billing/invoice?id=<payment> — a printable invoice for one paid payment ──
// Numbers and amounts come from billing_invoice (the payer's own, or any for admins).
// The buyer can add an organisation name, address and tax PIN (billing_invoice_details);
// the issuer lines are the 'invoice_issuer' setting.
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";
import { dataPlan, KES } from "@/lib/data-plan";
import { nairobiDayOf } from "@/lib/tz";

export default function InvoicePage() {
  const [params] = useSearchParams();
  const id = params.get("id") ?? "";
  const qc = useQueryClient();
  const { data: inv, isLoading, isError } = useQuery({ queryKey: ["invoice", id], queryFn: () => dataPlan.invoice(id), enabled: !!id });
  const [org, setOrg] = useState(""); const [addr, setAddr] = useState(""); const [pin, setPin] = useState("");
  useEffect(() => { if (inv?.buyer) { setOrg(inv.buyer.org_name ?? ""); setAddr(inv.buyer.address ?? ""); setPin(inv.buyer.tax_pin ?? ""); } }, [inv]);
  const save = useMutation({
    mutationFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in again");
      const { error } = await supabase.from("billing_invoice_details" as never).upsert({
        user_id: user.id, org_name: org.trim() || null, address: addr.trim() || null, tax_pin: pin.trim() || null, updated_at: new Date().toISOString(),
      } as never);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { toast.success("Saved"); qc.invalidateQueries({ queryKey: ["invoice", id] }); },
    onError: () => toast.error("Couldn't save. Try again."),
  });

  if (isLoading) return <p className="p-8 text-muted-foreground animate-pulse">Loading invoice…</p>;
  if (!id || isError || !inv) return <div className="p-8 space-y-2"><h1 className="text-xl font-semibold">Invoice not found</h1><p>It may belong to another account. <Link to="/credits" className="underline">Back to packages</Link></p></div>;
  return (
    <div className="max-w-2xl mx-auto py-6 pb-16 space-y-6">
      <article className="border rounded-lg p-6 space-y-5 bg-background print:border-0" data-testid="invoice">
        <header className="flex flex-col sm:flex-row sm:justify-between gap-3">
          <div>
            <p className="font-semibold text-lg">{inv.issuer?.name ?? "VenturePrep"}</p>
            {inv.issuer?.lines?.map((l, i) => <p key={i} className="text-sm text-muted-foreground">{l}</p>)}
          </div>
          <div className="sm:text-right">
            <h1 className="font-semibold text-lg">Invoice {inv.invoice_no}</h1>
            <p className="text-sm text-muted-foreground">Paid {nairobiDayOf(inv.paid_at)}</p>
          </div>
        </header>
        <section className="text-sm">
          <p className="font-semibold">Billed to</p>
          {inv.buyer?.org_name && <p>{inv.buyer.org_name}</p>}
          {inv.buyer?.address && <p className="whitespace-pre-wrap">{inv.buyer.address}</p>}
          {inv.buyer?.tax_pin && <p>Tax PIN: {inv.buyer.tax_pin}</p>}
          {inv.buyer_email && <p>{inv.buyer_email}</p>}
        </section>
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left"><th className="py-2">Item</th><th className="py-2 text-right">Amount</th></tr></thead>
          <tbody>
            <tr className="border-b"><td className="py-2">{inv.item}{inv.period && <span className="block text-muted-foreground">{nairobiDayOf(inv.period.from)} to {nairobiDayOf(inv.period.to)}</span>}</td>
              <td className="py-2 text-right tabular-nums">{KES(inv.amount_kes)}</td></tr>
          </tbody>
          <tfoot><tr><td className="py-2 font-semibold">Total paid (VAT included)</td><td className="py-2 text-right font-semibold tabular-nums">{KES(inv.amount_kes)}</td></tr></tfoot>
        </table>
        <p className="text-xs text-muted-foreground">Paid by {inv.method ?? "Paystack"} · reference {inv.reference}</p>
      </article>
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button className="h-10" onClick={() => window.print()}>Print or save as PDF</Button>
        <Button variant="outline" className="h-10" asChild><Link to="/credits">Back to packages</Link></Button>
      </div>
      <section className="space-y-2 print:hidden">
        <h2 className="font-semibold">Your details on invoices</h2>
        <Input value={org} onChange={(e) => setOrg(e.target.value)} maxLength={200} placeholder="Organisation name" className="h-10" />
        <Input value={addr} onChange={(e) => setAddr(e.target.value)} maxLength={500} placeholder="Address" className="h-10" />
        <Input value={pin} onChange={(e) => setPin(e.target.value)} maxLength={40} placeholder="Tax PIN (optional)" className="h-10" />
        <Button variant="outline" className="h-10" disabled={save.isPending} onClick={() => save.mutate()}>Save details</Button>
      </section>
    </div>
  );
}
