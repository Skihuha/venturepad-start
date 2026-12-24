// ── Notes, actions and reports between a founder and the programme ───────────
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle, Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { Textarea } from "@/components/ui/textarea";
import { LoadError } from "@/components/layout/LoadError";
import { useToast } from "@/hooks/use-toast";
import { cohortCall, errorText, fmtDay, type Note, type OpenedReport, ROLE_NAME, type CohortRole, type SharedReport, type StartupView } from "@/lib/cohort";
import { Empty, Loading } from "./Parts";

const LABEL: Record<Note["kind"], string> = { note: "Note", action: "To do", comment: "On your report", message: "Message", help: "Asked for help" };

export function NoteList({ v, onChange, onOpenReport }: { v: StartupView; onChange: () => void; onOpenReport?: (id: string) => void }) {
  const { toast } = useToast();
  const [shown, setShown] = useState(8);
  const tick = useMutation({
    mutationFn: (n: Note) => cohortCall("tick", { what: "action", id: n.id, done: !n.done_at }),
    onSuccess: onChange, onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  const open = v.notes.filter((n) => n.kind === "action" && !n.done_at), rest = v.notes.filter((n) => !open.includes(n));
  const rows = [...open, ...rest];
  if (!rows.length) return <Empty>{v.own ? "Notes and to-dos from your programme show here." : "Nothing written yet. The founders see everything written here."}</Empty>;
  return (
    <Card className="divide-y divide-border/50 px-4">
      {rows.slice(0, shown).map((n) => (
        <div key={n.id} className="flex items-start gap-2 py-3" data-testid={`cohort-note-${n.kind}`}>
          {(n.kind === "action" || (n.kind === "help" && !v.own)) && (
            <button type="button" className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-muted" disabled={tick.isPending} aria-pressed={!!n.done_at}
              aria-label={`${n.done_at ? "Mark as not done" : n.kind === "help" ? "Mark as answered" : "Mark as done"}: ${n.body.slice(0, 60)}`} onClick={() => tick.mutate(n)}>
              {n.done_at ? <CheckCircle2 className="h-5 w-5 text-green-500" /> : <Circle className="h-5 w-5 text-muted-foreground" />}
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">{n.kind === "comment" && !v.own ? "On their report" : LABEL[n.kind]} · {n.author}{n.author_role ? `, ${(ROLE_NAME[n.author_role as CohortRole] ?? "").toLowerCase()}` : ""} · {fmtDay(n.at)}</p>
            <p className="whitespace-pre-wrap break-words text-sm">{n.body}</p>
            {n.due_on && <p className="text-xs text-muted-foreground">{n.done_at ? `Done ${fmtDay(n.done_at)}` : `By ${fmtDay(n.due_on)}`}</p>}
            {n.kind === "help" && n.done_at && <p className="text-xs text-muted-foreground">Answered {fmtDay(n.done_at)}</p>}
            {n.share_id && onOpenReport && v.reports.some((r) => r.id === n.share_id) && <button type="button" className="min-h-10 text-sm font-semibold text-accent" onClick={() => onOpenReport(n.share_id!)}>Open the report</button>}
          </div>
        </div>
      ))}
      {rows.length > shown && <Button variant="ghost" className="h-11 w-full" onClick={() => setShown(shown + 20)}>Show more</Button>}
    </Card>
  );
}

/** What the team can leave a startup. Founders read all of it: there are no hidden notes. */
export function WriteBox({ startupId, shareId, own = false, running = true, onDone }: { startupId: string; shareId?: string; own?: boolean; running?: boolean; onDone: () => void }) {
  const { toast } = useToast();
  const [kind, setKind] = useState<"note" | "action">("note");
  const [body, setBody] = useState(""), [due, setDue] = useState("");
  const k = own ? "help" : shareId ? "comment" : kind;
  const send = useMutation({
    mutationFn: () => cohortCall("write", { startup_id: startupId, note: { kind: k, body, due_on: k === "action" ? due || null : null, share_id: shareId ?? null } }),
    onSuccess: () => { setBody(""); setDue(""); toast({ title: own ? "Sent to your programme" : k === "action" ? "To-do given" : "Saved, and the founders were told" }); onDone(); },
    onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  const field = `write-${k}-${startupId}`;
  return (
    <Card className="space-y-3 p-4">
      {!own && !shareId && running && (
        <div role="group" aria-label="What to write" className="flex gap-2">
          {([["note", "Note"], ["action", "To-do"]] as const).map(([v, l]) => <Button key={v} type="button" size="sm" className="h-10" variant={kind === v ? "default" : "outline"} aria-pressed={kind === v} onClick={() => setKind(v)}>{l}</Button>)}
        </div>
      )}
      <div><Label htmlFor={field}>{own ? "What are you stuck on?" : shareId ? "Your comment" : k === "action" ? "What should they do?" : "Your note"}</Label>
        <Textarea id={field} value={body} maxLength={4000} rows={3} onChange={(e) => setBody(e.target.value)} className="mt-1 text-base md:text-sm" /></div>
      {k === "action" && <div><Label htmlFor={`${field}-due`}>By when (optional)</Label><Input id={`${field}-due`} type="date" value={due} onChange={(e) => setDue(e.target.value)} className="mt-1 h-11 w-full sm:w-52" /></div>}
      <div className="flex flex-wrap items-center gap-3">
        <Button className="h-11" disabled={body.trim().length < 2 || send.isPending} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{own ? "Ask for help" : "Send"}</Button>
        <p className="text-xs text-muted-foreground">{own ? "Goes to your programme's admins and your mentor." : "The founders see this, with your name."}</p>
      </div>
    </Card>
  );
}

export function SharedReports({ reports, onOpen, own, onStop }: { reports: SharedReport[]; onOpen: (id: string) => void; own: boolean; onStop?: (r: SharedReport) => void }) {
  if (!reports.length) return <Empty>{own ? "Nothing shared yet. A shared report opens in full for your programme's admins and your mentor, until you stop sharing it." : "No reports shared yet. Founders choose which full reports you can open."}</Empty>;
  return (
    <Card className="divide-y divide-border/50 px-4">
      {reports.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 py-2">
          <div className="min-w-0 flex-1 basis-48"><p className="text-sm font-semibold">{r.kind === "deck" ? "Deck review" : "Pitch debrief"} <span className="font-normal text-muted-foreground">shared {fmtDay(r.at)}</span></p>{r.note && <p className="text-sm text-muted-foreground">"{r.note}"</p>}</div>
          <Button variant="outline" className="h-10" onClick={() => onOpen(r.id)}>Open</Button>
          {r.mine && onStop && <Button variant="ghost" className="h-10" onClick={() => onStop(r)}>Stop sharing</Button>}
        </div>
      ))}
    </Card>
  );
}

/** A shared deck review or pitch debrief, with the comments on it. */
export function ReportDialog({ shareId, v, onClose, onChange }: { shareId: string | null; v: StartupView; onClose: () => void; onChange: () => void }) {
  const { data, error, refetch } = useQuery({ queryKey: ["cohort-report-open", shareId], queryFn: () => cohortCall<OpenedReport>("open_report", { share_id: shareId }), enabled: !!shareId, retry: false });
  const r = data?.report;
  const comments = v.notes.filter((n) => n.share_id === shareId);
  return (
    <ResponsiveModal open={!!shareId} onOpenChange={(o) => { if (!o) onClose(); }} title={r?.title || (data?.kind === "sim" ? "Pitch debrief" : "Shared report")} description={r ? `${fmtDay(r.at)}${r.score != null ? ` · ${r.score} out of 100` : ""}` : undefined}>
      {error ? <LoadError what="this report" onRetry={() => void refetch()} /> : !data ? <Loading what="the report" /> : !r ? <p className="text-sm text-muted-foreground">This report was deleted by the founder.</p> : (
        <div className="space-y-4 pb-4">
          {data.note && <p className="rounded-md bg-muted p-3 text-sm">"{data.note}"</p>}
          {r.verdict && <p className="text-sm">{r.verdict}</p>}
          {!!r.top_changes?.length && <div><h3 className="text-sm font-bold">Change first</h3><ol className="ml-5 list-decimal space-y-1 text-sm">{r.top_changes.map((c, i) => <li key={i}>{c.slide ? `Slide ${c.slide}: ` : ""}{c.change}</li>)}</ol></div>}
          {!!r.missing?.length && <p className="text-sm"><b>Missing slides:</b> {r.missing.join(", ")}</p>}
          {!!r.dimensions?.length && <div><h3 className="text-sm font-bold">By subject</h3><ul className="text-sm">{r.dimensions.map((d) => <li key={d.label} className="flex justify-between gap-3 border-b border-border/40 py-1.5"><span>{d.label}</span><b className="tabular-nums">{d.score ?? "Not covered"}</b></li>)}</ul></div>}
          {!!r.next?.length && <div><h3 className="text-sm font-bold">Questions to prepare</h3><ul className="ml-5 list-disc space-y-1 text-sm">{r.next.map((q, i) => <li key={i}>{String(q)}</li>)}</ul></div>}
          {!!r.slides?.length && <details><summary className="min-h-10 cursor-pointer text-sm font-bold">Slide by slide ({r.slides.length})</summary><ul className="space-y-2 text-sm">{r.slides.map((s) => <li key={s.n}><b>Slide {s.n}.</b> {s.doing}{s.question ? <span className="block text-muted-foreground">They may ask: {s.question}</span> : null}</li>)}</ul></details>}
          {comments.length > 0 && <div><h3 className="text-sm font-bold">Comments</h3>{comments.map((n) => <p key={n.id} className="border-b border-border/40 py-2 text-sm"><span className="block text-xs text-muted-foreground">{n.author} · {fmtDay(n.at)}</span>{n.body}</p>)}</div>}
          {!v.own && v.can_coach && <WriteBox startupId={v.id} shareId={shareId!} onDone={onChange} />}
        </div>
      )}
    </ResponsiveModal>
  );
}
