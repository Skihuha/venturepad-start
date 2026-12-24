// ── Portal › Plan: the milestones every startup works towards, and the cohort's own settings ──
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Empty, Section } from "@/components/cohort/Parts";
import { useToast } from "@/hooks/use-toast";
import { cohortCall, errorText, fmtDay, type Overview } from "@/lib/cohort";

const KINDS = [["manual", "The founder ticks it"], ["deck", "Deck versions reviewed"], ["tracker_listed", "Investors listed in the tracker"], ["tracker_contacted", "Investors contacted"], ["tracker_met", "Investors met"]] as const;
const counted = (k: string) => k !== "manual";
type Draft = { id?: string; title: string; detail: string; due_on: string; kind: string; target: string };

export function Plan({ v }: { v: Overview }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [d, setD] = useState<Draft | null>(null);
  const [sure, setSure] = useState(false);
  const [about, setAbout] = useState(v.cohort.about ?? "");
  const c = v.cohort, admin = v.role === "admin" && c.status !== "ended" && c.status !== "archived", joined = v.group.joined;
  const save = useMutation({
    mutationFn: (x: { action: string; body: Record<string, unknown> }) => cohortCall(x.action, { cohort_id: c.id, ...x.body }),
    onSuccess: () => { setD(null); setSure(false); toast({ title: "Saved" }); void qc.invalidateQueries({ queryKey: ["cohort"] }); void qc.invalidateQueries({ queryKey: ["cohorts"] }); }, onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  const builtIn = d?.id ? !["manual", "deck", "tracker_listed", "tracker_contacted", "tracker_met"].includes(d.kind) : false;
  return (
    <div className="space-y-7">
      <Section id="plan" title="The plan" aside={admin && <Button className="h-10" onClick={() => setD({ title: "", detail: "", due_on: "", kind: "manual", target: "1" })}>Add a milestone</Button>}>
        <p className="mb-2 text-sm text-muted-foreground">Most milestones tick themselves when the work is done in VenturePrep. Every startup works to the same plan.</p>
        {!v.milestones.length ? <Empty>No milestones yet.</Empty> : <Card className="divide-y divide-border/50 px-4">{v.milestones.map((m) => (
          <div key={m.id} className="flex items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{m.title}</p><p className="text-xs text-muted-foreground">Due {fmtDay(m.due_on)} · {m.done} of {joined} done</p>
            <div className="mt-1.5 h-1.5 max-w-sm rounded-full bg-border" aria-hidden><div className="h-full rounded-full bg-accent" style={{ width: `${joined ? (m.done / joined) * 100 : 0}%` }} /></div></div>
            {admin && <Button variant="ghost" className="h-10" aria-label={`Edit ${m.title}`} onClick={() => { setSure(false); setD({ id: m.id, title: m.title, detail: m.detail ?? "", due_on: m.due_on, kind: m.kind, target: String(m.target) }); }}>Edit</Button>}</div>))}</Card>}
      </Section>

      {admin && <Section id="settings" title="This cohort"><Card className="space-y-4 p-4">
        <div><Label htmlFor="cohort-about">What founders read when they're invited</Label><Textarea id="cohort-about" rows={3} maxLength={1000} value={about} onChange={(e) => setAbout(e.target.value)} className="mt-1 text-base md:text-sm" /></div>
        <Button variant="outline" className="h-11" disabled={save.isPending || about === (c.about ?? "")} onClick={() => save.mutate({ action: "update", body: { changes: { about } } })}>Save</Button>
        <div className="flex items-start gap-3 border-t border-border/50 pt-4"><div className="flex-1"><Label htmlFor="cohort-mygee">MyGee prepares work for this cohort</Label><p className="text-sm text-muted-foreground">Follow-ups and reminders for founders, check-ins and sessions for you. Each waits for a yes. Switch off and MyGee stops preparing programme work.</p></div><Switch id="cohort-mygee" checked={c.mygee_on} disabled={save.isPending} onCheckedChange={(on) => save.mutate({ action: "update", body: { changes: { mygee_on: on } } })} /></div>
        {c.status === "draft" && <div className="border-t border-border/50 pt-4"><Button className="h-11" disabled={save.isPending} onClick={() => save.mutate({ action: "update", body: { changes: { status: "live" } } })}>Start the programme</Button><p className="mt-1 text-sm text-muted-foreground">MyGee starts preparing work and the weekly emails begin.</p></div>}
        <p className="border-t border-border/50 pt-4 text-sm text-muted-foreground">Dates, places ({c.max_startups} startups) and what each startup gets are set with VenturePrep.</p>
      </Card></Section>}

      <ResponsiveModal open={!!d} onOpenChange={(o) => { if (!o) setD(null); }} title={d?.id ? "Edit milestone" : "Add a milestone"} description="Every startup in the cohort gets it."
        footer={d && <div className="flex w-full flex-wrap gap-2"><Button className="h-11 flex-1" disabled={save.isPending || d.title.trim().length < 2 || !d.due_on} onClick={() => save.mutate({ action: "milestone", body: { milestone: { ...d, target: Number(d.target) || 1 } } })}>{save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save</Button>
          {d.id && (sure ? <Button variant="destructive" className="h-11" disabled={save.isPending} onClick={() => save.mutate({ action: "milestone", body: { milestone: { id: d.id, remove: true } } })}>Remove for everyone</Button> : <Button variant="ghost" className="h-11" onClick={() => setSure(true)}>Remove</Button>)}</div>}>
        {d && <div className="space-y-3 pb-4">
          <div><Label htmlFor="ms-title">Name</Label><Input id="ms-title" maxLength={140} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} className="mt-1 h-11" /></div>
          <div><Label htmlFor="ms-detail">What to do (optional)</Label><Textarea id="ms-detail" rows={2} maxLength={600} value={d.detail} onChange={(e) => setD({ ...d, detail: e.target.value })} className="mt-1 text-base md:text-sm" /></div>
          <div><Label htmlFor="ms-due">Due</Label><Input id="ms-due" type="date" min={d.id ? undefined : c.start_date} value={d.due_on} onChange={(e) => setD({ ...d, due_on: e.target.value })} className="mt-1 h-11" /></div>
          {!d.id ? <><div><Label htmlFor="ms-kind">Done when</Label><select id="ms-kind" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value })} className="mt-1 flex h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            {counted(d.kind) && <div><Label htmlFor="ms-target">How many</Label><Input id="ms-target" type="number" inputMode="numeric" min={1} max={500} value={d.target} onChange={(e) => setD({ ...d, target: e.target.value })} className="mt-1 h-11" /></div>}</> : <p className="text-sm text-muted-foreground">{builtIn || counted(d.kind) ? "This one ticks itself when the work is done." : "The founder ticks this one."}{d.kind === "checkpoint" && " Moving the date moves the pitch's opening too. Removing it also closes the pitch."}</p>}
        </div>}
      </ResponsiveModal>
    </div>
  );
}
