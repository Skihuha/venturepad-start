// ── Download my data (export_my_data RPC) ────────────────────────────────────
import { useState } from "react";
import { Download, Loader2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { humanDetail } from "@/lib/human-error";
import { useToast } from "@/hooks/use-toast";

export function DownloadDataCard() {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const download = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc("export_my_data" as never);
    setBusy(false);
    if (error) {
      toast({ title: "Couldn't prepare your data", description: humanDetail(error.message, 400), variant: "destructive" });
      return;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ventureprep-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h3 className="font-sans font-semibold">Download my data</h3>
        <p className="text-sm text-muted-foreground mt-0.5">A copy of everything stored about you, as a JSON file. Uploaded files stay in your Founder Vault.</p>
      </div>
      <Button variant="outline" className="h-10 gap-2 shrink-0" disabled={busy} onClick={download}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download
      </Button>
    </Card>
  );
}
