// ── Admin › Error reports: what people said is wrong in the data ─────────────
// Fix the data first (Data quality / News sources / the deal), then mark the report
// fixed with a note: the note is shown publicly on that profile as a correction.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { trust, type ErrorReport } from "@/lib/data-trust";

function Row({ r }: { r: ErrorReport }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const done = useMutation({
    mutationFn: (status: "fixed" | "rejected") => trust.resolve(r.id, status, note),
    onSuccess: () => { toast.success("Saved"); qc.invalidateQueries({ queryKey: ["admin-error-reports"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save"),
  });
  return (
    <Card className="p-4 space-y-2 text-sm">
      <div className="flex flex-wrap gap-2 items-center">
        <Badge variant="outline">{r.subject_kind}</Badge>
        <span className="font-medium">{r.subject_name ?? r.subject_id}</span>
        {r.field && <span className="text-muted-foreground">· {r.field}</span>}
        <span className="text-muted-foreground ml-auto text-xs">{r.created_at.slice(0, 10)}</span>
      </div>
      <p className="whitespace-pre-wrap">{r.message}</p>
      {r.source_url && <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="underline text-xs break-all">{r.source_url}</a>}
      {r.status === "open" ? (
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="h-10"
            placeholder="Public note, e.g. Amount corrected to $2M from the fund's announcement" />
          <Button className="h-10" disabled={done.isPending || note.trim().length < 3} onClick={() => done.mutate("fixed")}>Fixed</Button>
          <Button variant="outline" className="h-10" disabled={done.isPending} onClick={() => done.mutate("rejected")}>Not an error</Button>
        </div>
      ) : r.resolution && <p className="text-muted-foreground">{r.resolution}</p>}
    </Card>
  );
}

export function AdminErrorReports() {
  const [status, setStatus] = useState<ErrorReport["status"]>("open");
  const { data, isLoading } = useQuery({ queryKey: ["admin-error-reports", status], queryFn: () => trust.queue(status) });
  return (
    <section className="space-y-3">
      <div className="flex gap-2">
        {(["open", "fixed", "rejected"] as const).map((s) => (
          <Button key={s} variant={s === status ? "default" : "outline"} className="h-10 capitalize" onClick={() => setStatus(s)}>{s}</Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Correct the data first, then mark the report fixed: the note is shown on the profile as a public correction.</p>
      {isLoading ? <p className="text-sm text-muted-foreground animate-pulse">Loading…</p>
        : !data?.length ? <p className="text-sm text-muted-foreground">No {status} reports.</p>
        : data.map((r) => <Row key={r.id} r={r} />)}
    </section>
  );
}
