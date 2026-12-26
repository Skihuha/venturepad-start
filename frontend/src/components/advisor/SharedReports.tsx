// ── Advisor panel: reports founders shared for comment ───────────────────────
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { commentOnShare, reportSummary, sharedWithMe, type SharedWithMe } from "@/lib/report-share";

export function SharedReports() {
  const { data, isLoading, error } = useQuery({ queryKey: ["advisor-shared-reports"], queryFn: sharedWithMe, staleTime: 60_000 });
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin" />;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (!data?.length) return <p className="text-sm text-muted-foreground" data-testid="shared-reports-empty">When a founder you work with shares a Deck Doctor report or a Pitch Simulator debrief, it appears here for your comments.</p>;
  return (
    <div className="space-y-4" data-testid="shared-reports">
      {data.slice(0, 20).map((s) => <SharedCard key={s.id} s={s} />)}
    </div>
  );
}

function SharedCard({ s }: { s: SharedWithMe }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [text, setText] = useState(s.comment ?? "");
  const [busy, setBusy] = useState(false);
  const sum = reportSummary(s.kind, s.report);
  const save = async () => {
    setBusy(true);
    try {
      await commentOnShare(s.id, text);
      toast({ title: "Comment sent", description: `${s.founder_name} will be told.` });
      await qc.invalidateQueries({ queryKey: ["advisor-shared-reports"] });
    } catch (e) {
      toast({ title: "Not sent", description: (e as Error).message, variant: "destructive" });
    } finally { setBusy(false); }
  };
  return (
    <Card className="p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{s.founder_name}{s.startup ? ` · ${s.startup}` : ""}</p>
          <p className="text-xs text-muted-foreground">{s.kind === "deck" ? "Deck Doctor" : "Pitch Simulator"}: {s.title ?? "report"} · shared {new Date(s.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>
        </div>
        {s.score !== null && <span className="text-lg font-semibold tabular-nums shrink-0">{Math.round(Number(s.score))}<span className="text-xs font-normal text-muted-foreground">/100</span></span>}
      </div>
      {s.note && <p className="text-sm rounded-md bg-muted/60 p-2"><span className="font-semibold">Their note: </span>{s.note}</p>}
      {sum.headline && <p className="text-sm">{sum.headline}</p>}
      {sum.points.length > 0 && (
        <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-0.5">{sum.points.map((p, i) => <li key={i}>{p}</li>)}</ul>
      )}
      <Textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 4000))} rows={3} className="text-sm"
        placeholder="Your comments for the founder" aria-label={`Comment for ${s.founder_name}`} />
      <Button className="h-10" disabled={busy || !text.trim()} onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : s.comment ? "Update comment" : "Send comment"}</Button>
    </Card>
  );
}
