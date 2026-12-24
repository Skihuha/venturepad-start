// ── My programme (/programme) ────────────────────────────────────────────────
// A founder's hub or accelerator cohort: what to do next, sessions, notes and to-dos, their
// progress since day one, business numbers, shared reports, and what the programme can see.
import { useEffect, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GeeTasks } from "@/components/g/GeeTasks";
import { DayBar, Empty, FounderProgress, Loading, MilestoneList, Section, SessionCard } from "@/components/cohort/Parts";
import { NoteList, ReportDialog, SharedReports, WriteBox } from "@/components/cohort/Notes";
import { LoadError } from "@/components/layout/LoadError";
import { SharingSwitches } from "./JoinPage";
import { G_COHORT } from "@/content/g-copy";
import { useToast } from "@/hooks/use-toast";
import { UNIT_LABEL, type Unit } from "@/lib/billing";
import { ALWAYS_SEEN, cohortCall, currentCohort, daysApart, errorText, fmtDay, type Milestone, type Numbers, type Point, POINT_NAME, type Scope, type StartupView, useMyCohorts } from "@/lib/cohort";

export default function ProgrammePage() {
  const { hash } = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const mine = useMyCohorts();
  const c = currentCohort(mine.data);
  const { data: v, error, refetch } = useQuery({ queryKey: ["cohort", "home", c?.id], queryFn: () => cohortCall<StartupView>("home", { cohort_id: c!.id }), enabled: !!c, retry: 1 });
  const [report, setReport] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["cohort"] });
  const act = useMutation({
    mutationFn: (x: { action: string; body: Record<string, unknown>; say?: string }) => cohortCall(x.action, x.body),
    onSuccess: (_d, x) => { if (x.say) toast({ title: x.say }); void refresh(); },
    onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  // Links from emails and notifications point at a part of the page.
  useEffect(() => { if (v && hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [!!v, hash]); // eslint-disable-line react-hooks/exhaustive-deps

  if (mine.isError) return <Page><LoadError what="your programme" onRetry={() => void mine.refetch()} /></Page>;
  if (!mine.data) return <Page><Loading what="your programme" /></Page>;
  if (!c) return currentCohort(mine.data, true) ? <Navigate to="/portal" replace /> : <Page><h1 className="text-2xl font-extrabold">My programme</h1><Empty>{G_COHORT.empty}</Empty></Page>;
  if (error) return <Page><LoadError what="your programme" onRetry={() => void refetch()} /></Page>;
  if (!v) return <Page><Loading what="your programme" /></Page>;

  const h = v.cohort, me = v.founders.find((f) => f.me)!, over = h.status === "ended";
  const sessions = (v.sessions ?? []).filter((s) => s.status !== "cancelled");
  const next = sessions.filter((s) => Date.parse(s.at) + s.minutes * 60_000 > Date.now()), past = sessions.filter((s) => !next.includes(s)).reverse();
  const shared = new Set(v.reports.map((r) => r.report_id));
  const decks = me.progress?.decks ?? [], pitches = me.progress?.pitches ?? [];
  const canShare = [...decks.slice(-1).map((d) => ({ kind: "deck", id: d.id, label: `Latest deck review${d.score != null ? ` (${d.score})` : ""}` })), ...pitches.slice(-1).map((p) => ({ kind: "sim", id: p.id, label: `${POINT_NAME[p.key]} pitch debrief${p.score != null ? ` (${p.score})` : ""}` }))].filter((x) => !shared.has(x.id));
  const team = v.staff ?? [];
  return (
    <Page>
      <header className="space-y-3">
        <div><p className="text-sm font-semibold text-muted-foreground">{h.hub}</p><h1 className="text-2xl font-extrabold tracking-tight">{h.name}</h1></div>
        <DayBar c={h} />
        <p className="text-sm text-muted-foreground">{v.name}{v.mentors.length ? ` · Your mentor: ${v.mentors.map((m) => m.name).join(", ")}` : team.length ? ` · Run by ${team.filter((s) => s.role === "admin").map((s) => s.name).join(", ")}` : ""}{v.attendance.held ? ` · ${v.attendance.attended} of ${v.attendance.held} sessions attended` : ""}</p>
        {over && <Card className="p-4 text-sm">This programme has ended. Your account, reviews and tracker stay yours. {h.hub} sees nothing new from here; what it saw stays until {fmtDay(h.access_until)}, or until you leave.</Card>}
      </header>

      {!over && <GeeTasks />}

      <Section id="steps" title="Your steps" aside={<span className="text-sm text-muted-foreground">{v.milestones.filter((m) => m.done_at).length} of {v.milestones.length} done</span>}>
        <MilestoneList milestones={v.milestones} own={!over} busy={act.isPending && act.variables?.action === "tick" ? String(act.variables.body.id) : null} onTick={(m: Milestone, done) => act.mutate({ action: "tick", body: { what: "milestone", id: m.id, done } })} />
      </Section>

      <Section id="sessions" title="Sessions">
        {!next.length && <Empty>{over ? "No more sessions." : "Nothing planned yet. New sessions show here and reach you by email the day before."}</Empty>}
        <div className="grid gap-3 md:grid-cols-2">{next.slice(0, 6).map((s) => (
          <SessionCard key={s.id} s={s} tz={h.time_zone}>
            {(["going", "not_going"] as const).map((r) => <Button key={r} variant="outline" className={cn("h-11", s.my_reply === r && "border-accent text-accent")} aria-pressed={s.my_reply === r} disabled={act.isPending} onClick={() => act.mutate({ action: "reply", body: { session_id: s.id, reply: r } })}>{s.my_reply === r && <Check className="mr-1.5 h-4 w-4" />}{r === "going" ? "I'm coming" : "Can't make it"}</Button>)}
          </SessionCard>))}</div>
        {past.length > 0 && <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Past sessions ({past.length})</summary><div className="grid gap-3 md:grid-cols-2">{past.slice(0, 20).map((s) => <SessionCard key={s.id} s={s} tz={h.time_zone}>{s.my_attendance && <span className="self-center text-sm text-muted-foreground">{s.my_attendance === "absent" ? "You were marked absent" : s.my_attendance === "late" ? "You came late" : "You were there"}</span>}</SessionCard>)}</div></details>}
      </Section>

      <Section id="notes" title="Notes and to-dos">
        <div className="space-y-3"><NoteList v={v} onChange={refresh} onOpenReport={setReport} />{h.status === "live" && <WriteBox startupId={v.id} own onDone={refresh} />}</div>
      </Section>

      <Section id="progress" title="Your progress since day one"><FounderProgress f={me} own /></Section>

      <Section id="numbers" title="Your business numbers">
        <p className="mb-2 text-sm text-muted-foreground">You type these in at the start, halfway and at the end. They show what changed for the business, not only for the deck.{!me.sharing.numbers && " You haven't shared them, so only you see them."}</p>
        <NumbersForm key={JSON.stringify(v.numbers)} v={v} over={over} onSaved={refresh} />
      </Section>

      <Section id="reports" title="Reports you shared">
        <SharedReports reports={v.reports} own onOpen={setReport} onStop={(r) => act.mutate({ action: "share_report", body: { cohort_id: h.id, kind: r.kind, report_id: r.report_id, on: false }, say: "Not shared any more" })} />
        {!over && canShare.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{canShare.map((x) => <Button key={x.id} variant="outline" className="h-11" disabled={act.isPending} onClick={() => act.mutate({ action: "share_report", body: { cohort_id: h.id, kind: x.kind, report_id: x.id }, say: "Shared. Your programme's admins and your mentor can open it." })}>Share: {x.label}</Button>)}</div>}
      </Section>

      <Section id="sharing" title={`What ${h.hub} can see`}>
        <SharingSwitches value={me.sharing} disabled={act.isPending} onChange={(s: Scope, on) => act.mutate({ action: "share", body: { cohort_id: h.id, scope: s, on }, say: on ? "Shared" : "Switched off. They can't see it any more." })} />
        <p className="mt-2 text-sm text-muted-foreground">{ALWAYS_SEEN}</p>
        <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Who opened your page</summary>
          {v.opened?.length ? <ul className="text-sm">{v.opened.map((o, i) => <li key={i} className="border-b border-border/40 py-1.5">{o.name} opened your {o.what}, {fmtDay(o.at)}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nobody yet. Every time someone from the programme opens your page or a report, it's listed here.</p>}</details>
      </Section>

      {v.package && !over && <Section id="package" title="Paid by your programme">
        <Card className="p-4 text-sm"><ul className="grid gap-1 sm:grid-cols-2">{(Object.keys(UNIT_LABEL) as Unit[]).filter((u) => v.package!.allowances[u] > 0).map((u) => <li key={u}><b className="tabular-nums">{Math.max(0, v.package!.allowances[u] - (v.package!.used[u] ?? 0))}</b> of {v.package!.allowances[u]} {UNIT_LABEL[u].many} left</li>)}</ul>
          <p className="mt-2 text-muted-foreground">Shared by everyone in {v.name}, until {fmtDay(h.end_date)}. Used before anything you bought yourself. <Link to="/credits" className="font-semibold text-accent">All my packages</Link></p></Card>
      </Section>}

      <Button variant="ghost" className="h-11 text-muted-foreground" onClick={() => setLeaving(true)}>Leave this programme</Button>
      <ReportDialog shareId={report} v={v} onClose={() => setReport(null)} onChange={refresh} />
      <Dialog open={leaving} onOpenChange={setLeaving}><DialogContent>
        <DialogHeader><DialogTitle>Leave {h.name}?</DialogTitle><DialogDescription>{h.hub} stops seeing your work at once, your shared reports close and the package it paid for ends{v.founders.length > 1 ? " for you; your co-founders keep it" : ""}. Your account, reviews and tracker stay yours. To come back you'd need a new invite.</DialogDescription></DialogHeader>
        <DialogFooter className="gap-2"><Button variant="outline" className="h-11" onClick={() => setLeaving(false)}>Stay</Button>
          <Button variant="destructive" className="h-11" disabled={act.isPending} onClick={() => act.mutate({ action: "leave", body: { cohort_id: h.id }, say: "You've left the programme" }, { onSuccess: () => { setLeaving(false); void qc.invalidateQueries({ queryKey: ["cohorts"] }); void qc.invalidateQueries({ queryKey: ["billing"] }); } })}>Leave</Button></DialogFooter>
      </DialogContent></Dialog>
    </Page>
  );
}

const Page = ({ children }: { children: React.ReactNode }) => <div className="mx-auto max-w-5xl space-y-7 px-3 py-4 pb-24 sm:px-6 sm:py-8" data-testid="programme-page">{children}</div>;

const FIELDS = [["monthly_revenue", "Revenue last month"], ["customers", "Paying customers"], ["jobs_full", "Full-time staff"], ["jobs_part", "Part-time staff"]] as const;
const RAISED = [["raised_equity", "Equity raised"], ["raised_debt", "Loans raised"], ["raised_grant", "Grants won"]] as const;
const CURRENCIES = ["USD", "KES", "UGX", "TZS", "RWF", "NGN", "GHS", "ZAR", "EGP", "XOF", "ETB", "ZMW", "EUR", "GBP"];

function NumbersForm({ v, over, onSaved }: { v: StartupView; over: boolean; onSaved: () => void }) {
  const { toast } = useToast();
  // Opens on the point that's due (from two weeks before), otherwise on the last one saved.
  const due = v.milestones.filter((m) => m.kind === "numbers" && m.point).sort((a, b) => a.due_on.localeCompare(b.due_on));
  const soon = due.filter((m) => daysApart(v.cohort.today, m.due_on) <= 14);
  const now = soon.find((m) => !v.numbers?.[m.point!])?.point ?? soon[soon.length - 1]?.point ?? "baseline";
  const [point, setPoint] = useState<Point>(now);
  const saved = v.numbers?.[point], from = saved ?? v.numbers?.midpoint ?? v.numbers?.baseline;
  const [f, setF] = useState<Record<string, string>>({});
  const val = (k: keyof Numbers) => f[k] ?? (from ? String(from[k]) : k === "currency" ? "USD" : k.startsWith("raised") ? "0" : "");
  const points = due.map((m) => m.point!);
  const save = useMutation({
    mutationFn: () => cohortCall("numbers", { cohort_id: v.cohort.id, numbers: { point, currency: val("currency"), ...Object.fromEntries([...FIELDS, ...RAISED].map(([k]) => [k, val(k).replace(/[\s,]/g, "")])) } }),
    onSuccess: () => { toast({ title: "Numbers saved" }); onSaved(); }, onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  return (
    <Card className="space-y-4 p-4">
      {points.length > 1 && <div role="group" aria-label="Which point" className="flex flex-wrap gap-2">{points.map((p) => <Button key={p} type="button" size="sm" variant={p === point ? "default" : "outline"} aria-pressed={p === point} className="h-10" onClick={() => { setPoint(p); setF({}); }}>{POINT_NAME[p]}{v.numbers?.[p] ? " (saved)" : ""}</Button>)}</div>}
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><Label htmlFor="num-currency">Currency</Label><select id="num-currency" disabled={over} value={val("currency")} onChange={(e) => setF({ ...f, currency: e.target.value })} className="mt-1 flex h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm">{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</select></div>
          {FIELDS.map(([k, l]) => <NumField key={k} id={k} label={l} value={val(k)} disabled={over} onChange={(x) => setF({ ...f, [k]: x })} />)}
        </div>
        {point !== "baseline" && <fieldset><legend className="text-sm font-semibold">Money raised since the programme started</legend>
          <div className="mt-1 grid gap-3 sm:grid-cols-3">{RAISED.map(([k, l]) => <NumField key={k} id={k} label={l} value={val(k)} disabled={over} onChange={(x) => setF({ ...f, [k]: x })} />)}</div></fieldset>}
        {!over && <Button type="submit" className="h-11" disabled={save.isPending}>{save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{saved ? "Save changes" : `Save my ${POINT_NAME[point].toLowerCase()} numbers`}</Button>}
        {saved && <span className="ml-3 text-sm text-muted-foreground">Last saved {fmtDay(saved.created_at)}</span>}
      </form>
    </Card>
  );
}
const NumField = ({ id, label, value, onChange, disabled }: { id: string; label: string; value: string; onChange: (v: string) => void; disabled: boolean }) => (
  <div><Label htmlFor={`num-${id}`}>{label}</Label><Input id={`num-${id}`} inputMode="decimal" required disabled={disabled} pattern="[0-9 ,]*[.]?[0-9]*" title="A number; 0 is fine" value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 h-11" /></div>
);
