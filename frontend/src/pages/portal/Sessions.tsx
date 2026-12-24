// ── Portal › Sessions: plan them, and mark who came ──────────────────────────
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { Textarea } from "@/components/ui/textarea";
import { Empty, Loading, Section, SessionCard } from "@/components/cohort/Parts";
import { LoadError } from "@/components/layout/LoadError";
import { useToast } from "@/hooks/use-toast";
import { cohortCall, type CohortSession, errorText, localInput, type Overview, SESSION_KIND, zoneName } from "@/lib/cohort";

type Draft = { id?: string; title: string; description: string; kind: string; minutes: string; local: string; link: string; recording: string };
const MARKS = [["present", "Came"], ["late", "Late"], ["absent", "Absent"]] as const;

export function Sessions({ v }: { v: Overview }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const c = v.cohort, tz = c.time_zone, admin = v.role === "admin", running = c.status === "draft" || c.status === "live";
  const [d, setD] = useState<Draft | null>(null), [sure, setSure] = useState(false), [mark, setMark] = useState<CohortSession | null>(null), [shown, setShown] = useState(10);
  const save = useMutation({
    mutationFn: (session: Record<string, unknown>) => cohortCall("session", { cohort_id: c.id, session }),
    onSuccess: (_r, s) => { setD(null); toast({ title: s.cancel ? "Cancelled, and everyone was told" : "Saved, and everyone was told" }); void qc.invalidateQueries({ queryKey: ["cohort"] }); }, onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  const next = v.sessions.filter((s) => Date.parse(s.at) + s.minutes * 60_000 > Date.now()), past = v.sessions.filter((s) => !next.includes(s) && s.status !== "cancelled").reverse();
  const edit = (s: CohortSession) => { setSure(false); setD({ id: s.id, title: s.title, description: s.description ?? "", kind: s.kind, minutes: String(s.minutes), local: localInput(s.at, tz), link: s.link ?? "", recording: s.recording ?? "" }); };
  const card = (s: CohortSession) => (
    <SessionCard key={s.id} s={s} tz={tz}>
      {Date.parse(s.at) < Date.now() + 30 * 60_000 ? <Button variant={s.marked ? "outline" : "default"} className="h-11" onClick={() => setMark(s)}>{s.marked ? `${s.present} of ${s.marked} came` : "Mark attendance"}</Button> : <span className="self-center text-sm text-muted-foreground">{s.going} coming</span>}
      {admin && <Button variant="ghost" className="h-11" aria-label={`Edit ${s.title}`} onClick={() => edit(s)}>Edit</Button>}
    </SessionCard>
  );
  return (
    <div className="space-y-7">
      <h1 className="sr-only">Sessions</h1>
      <Section id="upcoming" title="Coming up" aside={admin && running && <Button className="h-10" onClick={() => { setSure(false); setD({ title: "", description: "", kind: "workshop", minutes: "60", local: "", link: "", recording: "" }); }}>Plan a session</Button>}>
        {!next.length ? <Empty>Nothing planned. Founders and mentors hear about a new session at once, and get the link by email the day before.</Empty> : <div className="grid gap-3 md:grid-cols-2">{next.map(card)}</div>}
      </Section>
      {past.length > 0 && <Section id="past" title="Past"><div className="grid gap-3 md:grid-cols-2">{past.slice(0, shown).map(card)}</div>{past.length > shown && <Button variant="outline" className="mt-3 h-11 w-full" onClick={() => setShown(shown + 20)}>Show more</Button>}</Section>}

      <ResponsiveModal open={!!d} onOpenChange={(o) => { if (!o) setD(null); }} title={d?.id ? "Edit session" : "Plan a session"} description={`Times are ${zoneName(tz)}.`}
        footer={d && <div className="flex w-full flex-wrap gap-2"><Button className="h-11 flex-1" disabled={save.isPending || !d.title.trim() || !d.local} onClick={() => save.mutate({ ...d, minutes: Number(d.minutes) || 60 })}>{save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save</Button>
          {d.id && v.sessions.find((s) => s.id === d.id && Date.parse(s.at) > Date.now()) && <Button variant={sure ? "destructive" : "ghost"} className="h-11" disabled={save.isPending} onClick={() => (sure ? save.mutate({ id: d.id, cancel: true }) : setSure(true))}>{sure ? "Cancel it and tell everyone" : "Cancel this session"}</Button>}</div>}>
        {d && <div className="space-y-3 pb-4">
          <div><Label htmlFor="se-title">Name</Label><Input id="se-title" maxLength={160} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} className="mt-1 h-11" /></div>
          <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="se-when">Date and time ({zoneName(tz)})</Label><Input id="se-when" type="datetime-local" value={d.local} onChange={(e) => setD({ ...d, local: e.target.value })} className="mt-1 h-11" /></div>
            <div><Label htmlFor="se-min">Minutes</Label><Input id="se-min" type="number" inputMode="numeric" min={10} max={600} value={d.minutes} onChange={(e) => setD({ ...d, minutes: e.target.value })} className="mt-1 h-11" /></div></div>
          <div><Label htmlFor="se-kind">Kind</Label><select id="se-kind" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value })} className="mt-1 flex h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm">{Object.entries(SESSION_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><Label htmlFor="se-link">Meeting link (https://)</Label><Input id="se-link" type="url" inputMode="url" placeholder="https://" value={d.link} onChange={(e) => setD({ ...d, link: e.target.value })} className="mt-1 h-11" /></div>
          <div><Label htmlFor="se-about">What to bring or prepare (optional)</Label><Textarea id="se-about" rows={2} maxLength={1000} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} className="mt-1 text-base md:text-sm" /></div>
          {d.id && <div><Label htmlFor="se-rec">Recording link (after the session)</Label><Input id="se-rec" type="url" inputMode="url" placeholder="https://" value={d.recording} onChange={(e) => setD({ ...d, recording: e.target.value })} className="mt-1 h-11" /></div>}
        </div>}
      </ResponsiveModal>
      {mark && <Register s={mark} onClose={() => setMark(null)} />}
    </div>
  );
}

type Row = { id: string; name: string; startup: string | null; reply: string | null; attendance: string | null };
function Register({ s, onClose }: { s: CohortSession; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, error, refetch } = useQuery({ queryKey: ["cohort-register", s.id], queryFn: () => cohortCall<Row[]>("register", { session_id: s.id }), retry: false, staleTime: 0 });
  const [m, setM] = useState<Record<string, string>>({});
  useEffect(() => { if (data) setM(Object.fromEntries(data.filter((r) => r.attendance).map((r) => [r.id, r.attendance!]))); }, [data]);
  const save = useMutation({
    mutationFn: () => cohortCall("register", { session_id: s.id, marks: m }),
    onSuccess: () => { toast({ title: "Attendance saved" }); void qc.invalidateQueries({ queryKey: ["cohort"] }); void qc.invalidateQueries({ queryKey: ["cohort-register", s.id] }); onClose(); }, onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  return (
    <ResponsiveModal open onOpenChange={(o) => { if (!o) onClose(); }} title="Who came?" description={s.title}
      footer={<div className="flex w-full gap-2"><Button className="h-11 flex-1" disabled={save.isPending || !Object.keys(m).length} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save</Button><Button variant="outline" className="h-11" disabled={!data?.length} onClick={() => setM(Object.fromEntries(data!.map((r) => [r.id, m[r.id] ?? "present"])))}>The rest came</Button></div>}>
      {error ? <LoadError what="the list" onRetry={() => void refetch()} /> : !data ? <Loading what="the list" /> : !data.length ? <p className="pb-4 text-sm text-muted-foreground">No founders have joined yet.</p> : (
        <Card className="mb-4 divide-y divide-border/50 px-3">{data.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 py-2"><p className="min-w-0 flex-1 basis-40 text-sm"><b>{r.name}</b><span className="block text-xs text-muted-foreground">{r.startup}{r.reply === "not_going" ? " · said they can't make it" : r.reply === "going" ? " · said they're coming" : ""}</span></p>
            <div role="group" aria-label={`Attendance: ${r.name}`} className="flex gap-1">{MARKS.map(([k, l]) => <Button key={k} type="button" size="sm" className="h-10" variant={m[r.id] === k ? "default" : "outline"} aria-pressed={m[r.id] === k} onClick={() => setM({ ...m, [r.id]: k })}>{l}</Button>)}</div></div>))}</Card>)}
    </ResponsiveModal>
  );
}
