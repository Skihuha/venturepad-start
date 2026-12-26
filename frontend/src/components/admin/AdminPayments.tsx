// ── Admin: package sales and advisor payouts ─────────────────────────────────
// We collect the full advisor fee, keep our share (30% when the founder found the
// advisor on VenturePrep, 10% when the advisor brought the founder) and pay the
// advisor the rest. This view shows what each advisor is owed and what we keep.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Loader2, Wallet } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";

interface PaymentRow {
  id: string; kind: "package" | "advisor"; product_id: string | null; advisor_job_id: string | null; advisor_id: string | null;
  reference: string; amount_kes: number; status: string; method: string | null; channel: string | null; created_at: string; paid_at: string | null;
  source: "marketplace" | "advisor" | null; fee_pct: number | null; platform_kes: number | null; advisor_kes: number | null;
  payout_status: "not_due" | "owed" | "paid" | "on_hold" | "cancelled" | null; payout_note?: string | null; payout_reference: string | null; paid_out_at: string | null; user_id: string;
}

const KES = (n: number | null | undefined) => `KES ${(n ?? 0).toLocaleString()}`;

async function load() {
  const since = new Date(Date.now() - 90 * 86400_000).toISOString();
  const { data, error } = await supabase.from("billing_payments" as any).select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as PaymentRow[];
  const advisorIds = [...new Set(rows.map((r) => r.advisor_id).filter(Boolean))] as string[];
  const names: Record<string, string> = {};
  if (advisorIds.length) {
    const { data: a } = await supabase.from("advisor_profiles").select("id, full_name").in("id", advisorIds);
    for (const x of (a ?? []) as any[]) names[x.id] = x.full_name;
  }
  return { rows, names };
}

export function AdminPayments() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["admin-billing"], queryFn: load });
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (id: string, action: "source" | "paid" | "unpaid", value?: string) => {
    setBusy(id);
    const { error } = await supabase.rpc("billing_admin_payout" as any, { _payment: id, _action: action, _value: value ?? null });
    setBusy(null);
    if (error) toast({ title: "Couldn't update", description: error.message, variant: "destructive" });
    else qc.invalidateQueries({ queryKey: ["admin-billing"] });
  };

  if (isLoading) return <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  const rows = data?.rows ?? [];
  const paid = rows.filter((r) => r.status === "success");
  const packages = paid.filter((r) => r.kind === "package");
  const advisor = rows.filter((r) => r.kind === "advisor" && r.status === "success");
  const owed = advisor.filter((r) => r.payout_status === "owed");
  const reversed = rows.filter((r) => r.status === "refunded" || r.status === "disputed");
  const sum = (xs: PaymentRow[], f: (r: PaymentRow) => number | null) => xs.reduce((a, r) => a + (f(r) ?? 0), 0);
  const byProduct = packages.reduce<Record<string, { n: number; kes: number }>>((m, r) => {
    const k = r.product_id ?? "?"; m[k] = { n: (m[k]?.n ?? 0) + 1, kes: (m[k]?.kes ?? 0) + r.amount_kes }; return m;
  }, {});

  return (
    <div className="space-y-6" data-testid="admin-payments">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ["Package sales (90 days)", KES(sum(packages, (r) => r.amount_kes)), `${packages.length} payments`],
          ["Advisor money collected", KES(sum(advisor, (r) => r.amount_kes)), `${advisor.length} jobs`],
          ["We keep (advisor fees)", KES(sum(advisor, (r) => r.platform_kes)), "30% marketplace · 10% advisor-sourced"],
          ["Owed to advisors now", KES(sum(owed, (r) => r.advisor_kes)), `${owed.length} to pay`],
        ].map(([t, v, s]) => (
          <Card key={t} className="p-4">
            <p className="text-xs text-muted-foreground">{t}</p>
            <p className="text-xl font-semibold mt-1">{v}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{s}</p>
          </Card>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Amounts include VAT and are before Paystack's fee (about 1.5% for M-Pesa, 2.9–3.8% for cards).</p>

      {reversed.length > 0 && (
        <div className="rounded-lg border border-destructive/40 p-4 space-y-2" data-testid="admin-payments-reversed">
          <h3 className="font-semibold">Refunded or disputed ({reversed.length})</h3>
          <p className="text-sm text-muted-foreground">Paystack sent these back or a card holder disputed them. Packages paid by a refund have ended; disputed advisor payouts are on hold.</p>
          <ul className="text-sm divide-y">
            {reversed.map((r) => (
              <li key={r.id} className="py-2 flex flex-wrap items-center gap-2">
                <Badge variant="destructive">{r.status === "refunded" ? "Refunded" : "Disputed"}</Badge>
                <span className="font-mono text-xs break-all">{r.reference}</span>
                <span>{KES(r.amount_kes)} · {r.kind}</span>
                {r.payout_note && <span className="text-destructive">{r.payout_note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Card className="p-5">
        <h3 className="font-semibold flex items-center gap-2"><Wallet className="h-4 w-4" /> Advisor payouts</h3>
        {advisor.length === 0 ? <p className="text-sm text-muted-foreground mt-2">No paid advisor jobs yet.</p> : (
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground text-left">
                <tr><th className="py-2 pr-3">Paid</th><th className="pr-3">Advisor</th><th className="pr-3 text-right">Founder paid</th><th className="pr-3">Found via</th>
                  <th className="pr-3 text-right">We keep</th><th className="pr-3 text-right">Advisor gets</th><th className="pr-3">Payout</th><th /></tr>
              </thead>
              <tbody>
                {advisor.map((r) => (
                  <tr key={r.id} className="border-t align-middle">
                    <td className="py-2 pr-3 whitespace-nowrap">{new Date(r.paid_at ?? r.created_at).toLocaleDateString()}</td>
                    <td className="pr-3">{(r.advisor_id && data?.names[r.advisor_id]) || "—"}<div className="text-xs text-muted-foreground">{r.reference}</div></td>
                    <td className="pr-3 text-right">{KES(r.amount_kes)}</td>
                    <td className="pr-3">
                      <select className="bg-transparent border rounded px-1 py-0.5 text-xs" value={r.source ?? "marketplace"} disabled={busy === r.id || r.payout_status === "paid"}
                        onChange={(e) => act(r.id, "source", e.target.value)}>
                        <option value="marketplace">VenturePrep (30%)</option>
                        <option value="advisor">Advisor's own client (10%)</option>
                      </select>
                    </td>
                    <td className="pr-3 text-right">{KES(r.platform_kes)}</td>
                    <td className="pr-3 text-right font-semibold">{KES(r.advisor_kes)}</td>
                    <td className="pr-3">
                      <Badge variant={r.payout_status === "paid" ? "secondary" : "default"}>{r.payout_status === "paid" ? `Paid${r.payout_reference ? ` · ${r.payout_reference}` : ""}` : "Owed"}</Badge>
                    </td>
                    <td className="py-2">
                      {r.payout_status === "paid" ? (
                        <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => act(r.id, "unpaid")}>Undo</Button>
                      ) : (
                        <div className="flex gap-1.5">
                          <Input className="h-8 w-32 text-xs" placeholder="M-Pesa code" value={refs[r.id] ?? ""} onChange={(e) => setRefs((m) => ({ ...m, [r.id]: e.target.value }))} />
                          <Button size="sm" disabled={busy === r.id} onClick={() => act(r.id, "paid", refs[r.id])}>Mark paid</Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h3 className="font-semibold">Packages sold (90 days)</h3>
        <div className="flex flex-wrap gap-3 mt-3 text-sm">
          {Object.entries(byProduct).map(([k, v]) => <Badge key={k} variant="outline">{k}: {v.n} · {KES(v.kes)}</Badge>)}
          {packages.length === 0 && <span className="text-muted-foreground">None yet.</span>}
        </div>
        <h4 className="text-xs font-semibold text-muted-foreground mt-5 mb-2">Latest payments (all statuses)</h4>
        <div className="space-y-1 text-xs">
          {rows.slice(0, 25).map((r) => (
            <div key={r.id} className="flex justify-between border-b py-1">
              <span>{new Date(r.created_at).toLocaleString()} · {r.kind === "package" ? r.product_id : "advisor"} · {r.method ?? ""}{r.channel ? `/${r.channel}` : ""}</span>
              <span>{KES(r.amount_kes)} · <b>{r.status}</b></span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
