// ── "Share with an advisor" on a Deck Doctor report or Simulator debrief ──────
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserCheck, Loader2, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { myAdvisors, revokeShare, shareReport, sharesFor, type ShareKind } from "@/lib/report-share";

export function ShareWithAdvisor({ kind, reportId }: { kind: ShareKind; reportId: string }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [advisor, setAdvisor] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const advisors = useQuery({ queryKey: ["my-advisors"], queryFn: myAdvisors, enabled: open, staleTime: 300_000 });
  const shares = useQuery({ queryKey: ["report-shares", kind, reportId], queryFn: () => sharesFor(kind, reportId), staleTime: 60_000 });
  const nameOf = (id: string) => advisors.data?.find((a) => a.advisor_id === id)?.full_name ?? "Your advisor";
  const list = shares.data ?? [];

  const send = async () => {
    if (!advisor) return;
    setBusy(true);
    try {
      await shareReport(advisor, kind, reportId, note);
      toast({ title: "Shared", description: `${nameOf(advisor)} can read it now and will be told.` });
      setNote(""); setOpen(false);
      await qc.invalidateQueries({ queryKey: ["report-shares", kind, reportId] });
    } catch (e) {
      toast({ title: "Not shared", description: (e as Error).message, variant: "destructive" });
    } finally { setBusy(false); }
  };
  const stop = async (id: string) => {
    try { await revokeShare(id); await qc.invalidateQueries({ queryKey: ["report-shares", kind, reportId] }); }
    catch (e) { toast({ title: "Couldn't stop sharing", description: (e as Error).message, variant: "destructive" }); }
  };

  return (
    <div className="space-y-2" data-testid="share-with-advisor">
      {!open && (
        <Button variant="outline" className="h-10 gap-2" onClick={() => setOpen(true)}>
          <UserCheck className="h-4 w-4" /> Share with an advisor
        </Button>
      )}
      {open && (
        <div className="rounded-lg border p-3 space-y-2 bg-card">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Ask an advisor for comments</p>
            <button type="button" className="h-10 w-10 inline-flex items-center justify-center rounded-md hover:bg-muted" onClick={() => setOpen(false)} aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          {advisors.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : !advisors.data?.length ? (
            <p className="text-sm text-muted-foreground">
              You can share with advisors you have worked with. <Link to="/advisors" className="text-accent font-semibold underline">Find an advisor</Link>
            </p>
          ) : (
            <>
              <label className="text-xs font-semibold text-muted-foreground" htmlFor={`adv-${reportId}`}>Advisor</label>
              <select id={`adv-${reportId}`} value={advisor} onChange={(e) => setAdvisor(e.target.value)}
                className="w-full h-10 rounded-md border bg-background px-3 text-sm">
                <option value="">Choose an advisor</option>
                {advisors.data.map((a) => <option key={a.advisor_id} value={a.advisor_id}>{a.full_name}</option>)}
              </select>
              <Textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 1000))} rows={2} className="text-sm"
                placeholder="What should they look at? (optional)" aria-label="Note to your advisor" />
              <p className="text-xs text-muted-foreground">They'll see this report and your note. You can stop sharing at any time.</p>
              <Button className="h-10" disabled={!advisor || busy} onClick={send}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Share"}</Button>
            </>
          )}
        </div>
      )}
      {list.length > 0 && (
        <ul className="space-y-2">
          {list.map((s) => (
            <li key={s.id} className="rounded-lg border p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p><span className="font-semibold">Shared with {advisors.data ? nameOf(s.advisor_id) : "your advisor"}</span>
                  <span className="text-muted-foreground"> · {new Date(s.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></p>
                <button type="button" onClick={() => stop(s.id)} className="text-xs font-semibold text-muted-foreground hover:underline min-h-10 shrink-0">Stop sharing</button>
              </div>
              {s.comment ? (
                <p className="mt-1 whitespace-pre-wrap"><span className="font-semibold">Their comment: </span>{s.comment}</p>
              ) : <p className="mt-1 text-muted-foreground text-xs">No comment yet. You'll get a notice when they reply.</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
