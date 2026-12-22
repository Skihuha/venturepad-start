// ── Admin: exchange rate for advisor prices ──────────────────────────────────
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { useKesPerUsd } from "@/lib/fx";
import { humanDetail } from "@/lib/human-error";
import { useToast } from "@/hooks/use-toast";

export function ExchangeRateCard() {
  const rate = useKesPerUsd();
  const [value, setValue] = useState(String(rate));
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();
  useEffect(() => setValue(String(rate)), [rate]);

  const n = Number(value);
  const valid = Number.isFinite(n) && n >= 50 && n <= 500;
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_set_setting", { _key: "kes_per_usd", _value: n });
    setBusy(false);
    if (error) { toast({ title: "Couldn't save", description: humanDetail(error.message, 400), variant: "destructive" }); return; }
    qc.invalidateQueries({ queryKey: ["app_settings", "kes_per_usd"] });
    toast({ title: "Exchange rate saved", description: `US$1 = KES ${n}` });
  };

  return (
    <Card className="p-6 space-y-3">
      <div>
        <h2 className="font-sans font-semibold">Advisor prices: exchange rate</h2>
        <p className="text-sm text-muted-foreground mt-0.5">Advisors price in US$; founders see and pay KES at this rate. New checkouts use it straight away.</p>
      </div>
      <div className="flex items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="kes-per-usd">KES per US$1</Label>
          <Input id="kes-per-usd" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="h-10 w-32" />
        </div>
        <Button className="h-10" disabled={!valid || busy || n === rate} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Save
        </Button>
      </div>
      {!valid && <p className="text-sm text-destructive">Enter a rate between 50 and 500.</p>}
    </Card>
  );
}
