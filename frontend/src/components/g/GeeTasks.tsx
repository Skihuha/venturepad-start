// ── MyGee's tasks: prepared, and done on your yes ────────────────────────────
// Used on Home, My programme, the portal's Today and in MyGee's chat. A card says what,
// why, and shows the words that would go out; "yes" does it as the person, once.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Loader2, Mail } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GAvatar } from "./GAvatar";
import { G_TASKS as C } from "@/content/g-copy";
import { useToast } from "@/hooks/use-toast";
import { geeTasks, mailto, needs, type GeeTask } from "@/lib/gee-tasks";
import { trackEvent } from "@/lib/funnel";
import { nairobiDay } from "@/lib/tz";

export function GeeTaskCard({ task, compact = false, onDone }: { task: GeeTask; compact?: boolean; onDone?: (t: GeeTask) => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [t, setT] = useState(task);
  const [open, setOpen] = useState(compact);
  const [text, setText] = useState(task.draft ?? ""), [date, setDate] = useState(task.action.on ?? ""), [local, setLocal] = useState(task.action.local ?? "");
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState<"yes" | "no" | "words" | null>(null);
  const n = needs(t);
  const email = t.action.type === "follow_up_sent";

  const decide = async (yes: boolean) => {
    setBusy(yes ? "yes" : "no");
    try {
      const done = await geeTasks.decide(t.id, yes, yes ? { ...(n.text ? { text } : {}), ...(n.date ? { date } : {}), ...(n.local ? { local } : {}) } : {});
      trackEvent("gee_task", { kind: t.kind, yes, where: compact ? "chat" : "card" });
      setT({ ...t, ...done });
      onDone?.(done);
      void qc.invalidateQueries({ queryKey: ["cohort"] }); void qc.invalidateQueries({ queryKey: ["founder-path"] });
      if (yes && t.action.type === "open" && t.action.link) navigate(t.action.link);
    } catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); } finally { setBusy(null); }
  };
  const reword = async () => {
    setBusy("words");
    try { const r = await geeTasks.reword(t.id, text, wish); if (r.changed) { setText(r.text); setWish(""); } else toast({ title: C.rewordKept }); }
    catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); } finally { setBusy(null); }
  };

  if (t.status === "done") return <p role="status" className="flex items-start gap-2 text-sm" data-testid="gee-task-done"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />{t.result ?? t.title}</p>;
  if (t.status !== "open") return <p role="status" className="text-sm text-muted-foreground" data-testid="gee-task-closed">{C.dismissed}</p>;
  const editable = n.text || n.date || n.local;
  return (
    <div className="space-y-2" data-testid={`gee-task-${t.kind}`}>
      <div><p className="text-sm font-semibold">{t.title}</p><p className="text-sm text-muted-foreground">{t.reason}</p></div>
      {editable && open && (
        <div className="space-y-3 rounded-md border border-border bg-muted/30 p-3">
          {n.text && <div><Label htmlFor={`gt-${t.id}`}>{t.action.type === "session" ? "What founders will read" : C.words}</Label>
            <Textarea id={`gt-${t.id}`} rows={compact ? 5 : 7} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)} className="mt-1 text-base md:text-sm" /></div>}
          {n.text && !compact && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[180px] flex-1"><Label htmlFor={`gw-${t.id}`}>{C.wish}</Label><Input id={`gw-${t.id}`} value={wish} maxLength={200} placeholder={C.wishHint} onChange={(e) => setWish(e.target.value)} className="mt-1 h-11" /></div>
              <Button type="button" variant="outline" className="h-11" disabled={!!busy || text.trim().length < 5} onClick={() => void reword()}>{busy === "words" && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{C.reword}</Button>
            </div>
          )}
          {email && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" className="h-11 gap-1.5"><a href={mailto(t, text)}><Mail className="h-4 w-4" />{C.openEmail}</a></Button>
              <Button type="button" variant="ghost" className="h-11 gap-1.5" onClick={() => navigator.clipboard.writeText(text).then(() => toast({ title: "Copied" }), () => toast({ title: "Select the text and copy it", variant: "destructive" }))}><Copy className="h-4 w-4" />Copy</Button>
              <p className="w-full text-xs text-muted-foreground">{C.emailNote}</p>
            </div>
          )}
          {n.date && <div><Label htmlFor={`gd-${t.id}`}>{email ? "Remind me to check again on" : "Follow up on"}</Label><Input id={`gd-${t.id}`} type="date" min={nairobiDay()} value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-11 w-full sm:w-52" /></div>}
          {n.local && <div><Label htmlFor={`gl-${t.id}`}>When (programme time)</Label><Input id={`gl-${t.id}`} type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} className="mt-1 h-11 w-full sm:w-64" /></div>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {editable && !open
          ? <Button className="h-11" onClick={() => setOpen(true)}>{C.look}</Button>
          : <Button className="h-11" disabled={!!busy} onClick={() => void decide(true)} data-testid="gee-task-yes">{busy === "yes" && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t.yes_label}</Button>}
        <Button variant="ghost" className="h-11" disabled={!!busy} onClick={() => void decide(false)} data-testid="gee-task-no">{C.no}</Button>
      </div>
    </div>
  );
}

/** The list. `cohort` = the programme team's; without it, the founder's own. Nothing prepared, nothing shown. */
export function GeeTasks({ cohort, className }: { cohort?: string; className?: string }) {
  const key = ["gee-tasks", cohort ?? "mine"];
  const qc = useQueryClient();
  const [shown, setShown] = useState(3);
  const { data, isError } = useQuery({ queryKey: key, queryFn: () => (cohort ? geeTasks.staff(cohort) : geeTasks.list()), staleTime: 60_000, retry: false });
  if (isError || !data) return null;
  const open = data.filter((t) => t.status === "open"), done = data.filter((t) => t.status === "done").slice(0, 3);
  if (!open.length && !done.length) return null;
  return (
    <Card id="mygee" className={`scroll-mt-24 p-4 ${className ?? ""}`} data-testid="gee-tasks" data-gee="gee-tasks">
      <div className="flex items-center gap-2"><GAvatar size="sm" /><h2 className="text-base font-bold">{open.length ? C.title : C.doneTitle}</h2></div>
      {open.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{C.how}</p>}
      <ul className="mt-3 divide-y divide-border/50">
        {open.slice(0, shown).map((t) => <li key={t.id} className="py-3 first:pt-0"><GeeTaskCard task={t} onDone={() => setTimeout(() => void qc.invalidateQueries({ queryKey: key }), 2500)} /></li>)}
      </ul>
      {open.length > shown && <Button variant="ghost" className="h-11 w-full" onClick={() => setShown(shown + 5)}>Show {Math.min(5, open.length - shown)} more</Button>}
      {done.length > 0 && <div className="mt-2 space-y-1 border-t border-border/50 pt-3">{open.length > 0 && <p className="text-xs font-semibold text-muted-foreground">{C.doneTitle}</p>}{done.map((t) => <GeeTaskCard key={t.id} task={t} />)}</div>}
    </Card>
  );
}
