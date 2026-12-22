// ── "Report an error" (on deals, profiles and patterns) and the corrections log ──
// A signed-in person says what is wrong, optionally with a source; a person checks it.
// Fixed reports show on the profile as "Corrected <date>: …".
import { safeUrl } from "@/lib/safe-url";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trust, checkReport, type SubjectKind } from "@/lib/data-trust";

/** "Report an error", or with missing: "Missing a round? Tell us" (same queue, field missing_round). */
export function ReportError({ kind, id, label, field, compact, missing }: { kind: SubjectKind; id: string; label: string; field?: string; compact?: boolean; missing?: boolean }) {
  const title = missing ? "Tell us about a missing round" : "Report an error";
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [source, setSource] = useState("");
  const problem = checkReport(message, source);
  const send = useMutation({
    mutationFn: () => trust.report(kind, id, message.trim(), missing ? "missing_round" : field, source.trim()),
    onSuccess: () => { toast.success("Thank you — a person will check it"); setOpen(false); setMessage(""); setSource(""); },
    onError: (e) => toast.error(e instanceof Error && !/PGRST|violates|JWT/.test(e.message) ? e.message : "Couldn't send that. Try again."),
  });
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="report-error"
        className={compact ? "text-xs text-muted-foreground underline min-h-10 px-1" : "text-xs text-muted-foreground underline min-h-10 inline-flex items-center"}>
        {missing ? "Missing a round? Tell us" : "Report an error"}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>About: {label}. A person reads every report; corrections are listed on the page.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} rows={4}
              placeholder={missing ? "Company, amount, date, and who invested" : "What is wrong, and what is right?"} aria-label={missing ? "The missing round" : "What is wrong"} />
            <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder={missing ? "Link to an article or announcement (optional): https://…" : "Source (optional): https://…"} className="h-10" aria-label="Source" />
            {message && problem && <p className="text-xs text-destructive">{problem}</p>}
            <div className="flex justify-between items-center gap-2">
              <Link to="/methodology" className="text-xs underline text-muted-foreground">How we collect this data</Link>
              <Button className="h-10" disabled={!!problem || send.isPending} onClick={() => send.mutate()}>Send</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Corrections({ kind, id }: { kind: SubjectKind; id: string }) {
  const { data } = useQuery({ queryKey: ["corrections", kind, id], queryFn: () => trust.corrections(kind, id), staleTime: 600_000, enabled: !!id });
  if (!data?.length) return null;
  return (
    <section className="text-sm space-y-1" data-testid="corrections">
      <h3 className="font-semibold">Corrections</h3>
      <ul className="space-y-1">
        {data.slice(0, 20).map((c, i) => (
          <li key={i} className="text-muted-foreground">
            <span className="tabular-nums">{c.corrected_on}</span>: {c.note}
            {c.source_url && <> (<a href={safeUrl(c.source_url)} target="_blank" rel="noopener noreferrer" className="underline">source</a>)</>}
          </li>
        ))}
      </ul>
    </section>
  );
}
