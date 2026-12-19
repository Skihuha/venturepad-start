// ── Admin › Price list: prices and what is on sale; who issues the invoices ──
// Writes go through admin_set_product and admin_set_setting('invoice_issuer'); both are
// in the admin audit log. Market data plans start off sale until a price is decided.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/lib/supabase";
import { allowanceList, duration } from "@/lib/billing";

interface Row { id: string; name: string; price_kes: number; hours: number; allowances: Record<string, number>; public: boolean; active: boolean }
const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  return data as unknown as T;
};

function Product({ p }: { p: Row }) {
  const qc = useQueryClient();
  const [price, setPrice] = useState(String(p.price_kes));
  const save = useMutation({
    mutationFn: (onSale: boolean) => rpc("admin_set_product", { _id: p.id, _price_kes: Number(price), _public: onSale, _active: true }),
    onSuccess: () => { toast.success("Saved"); qc.invalidateQueries({ queryKey: ["admin-products"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save"),
  });
  return (
    <Card className="p-4 space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{p.name}</span>
        <Badge variant={p.public ? "default" : "outline"}>{p.public ? "On sale" : "Not for sale"}</Badge>
        <span className="text-muted-foreground">{duration(p.hours)}</span>
      </div>
      <p className="text-muted-foreground">{allowanceList(p.allowances).join(" · ")}</p>
      <div className="flex flex-wrap gap-2 items-center">
        <span>KES</span>
        <Input type="number" min={1} value={price} onChange={(e) => setPrice(e.target.value)} className="h-10 w-36" aria-label={`Price of ${p.name}`} />
        <Button variant="outline" className="h-10" disabled={save.isPending} onClick={() => save.mutate(p.public)}>Save price</Button>
        <Button className="h-10" disabled={save.isPending} onClick={() => save.mutate(!p.public)}>{p.public ? "Take off sale" : "Put on sale"}</Button>
      </div>
    </Card>
  );
}

function Issuer() {
  const { data } = useQuery({
    queryKey: ["invoice-issuer"],
    queryFn: async () => (await supabase.from("app_settings" as never).select("value").eq("key", "invoice_issuer").maybeSingle()).data as { value: { name: string; lines?: string[] } } | null,
  });
  const [name, setName] = useState(""); const [lines, setLines] = useState("");
  useEffect(() => { if (data?.value) { setName(data.value.name); setLines((data.value.lines ?? []).join("\n")); } }, [data]);
  const save = useMutation({
    mutationFn: () => rpc("admin_set_setting", { _key: "invoice_issuer", _value: { name: name.trim(), lines: lines.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 6) } }),
    onSuccess: () => toast.success("Saved"),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save"),
  });
  return (
    <Card className="p-4 space-y-2">
      <h3 className="font-semibold">On every invoice</h3>
      <p className="text-xs text-muted-foreground">The company that issues invoices: legal name, then up to 6 lines (address, tax PIN, VAT number if registered).</p>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Legal name" className="h-10" />
      <Textarea value={lines} onChange={(e) => setLines(e.target.value)} rows={4} placeholder={"P.O. Box …, Nairobi\nPIN …"} />
      <Button className="h-10" disabled={name.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>Save</Button>
    </Card>
  );
}

export function AdminPriceList() {
  const { data } = useQuery({ queryKey: ["admin-products"], queryFn: () => rpc<Row[]>("admin_products") });
  return (
    <section className="space-y-3">
      {(data ?? []).map((p) => <Product key={p.id} p={p} />)}
      <Issuer />
    </section>
  );
}
