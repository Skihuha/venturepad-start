// ── Portal › one startup: progress since day one, what they shared, notes and to-dos ──
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, FounderProgress, Loading, MilestoneList, NotShared, Section } from "@/components/cohort/Parts";
import { NoteList, ReportDialog, SharedReports, WriteBox } from "@/components/cohort/Notes";
import { LoadError } from "@/components/layout/LoadError";
import { useToast } from "@/hooks/use-toast";
import { cohortCall, CohortError, errorText, type Numbers, type People, type Point, POINT_NAME, type StartupView } from "@/lib/cohort";

const money = (n: number, cur: string) => `${cur} ${Number(n).toLocaleString("en-GB")}`;
const ROWS: [string, (n: Numbers) => string][] = [["Revenue last month", (n) => money(n.monthly_revenue, n.currency)], ["Paying customers", (n) => n.customers.toLocaleString("en-GB")], ["Staff (full + part time)", (n) => `${n.jobs_full} + ${n.jobs_part}`], ["Raised since the start", (n) => money(Number(n.raised_equity) + Number(n.raised_debt) + Number(n.raised_grant), n.currency)]];

export function StartupPage({ id }: { id: string }) {
  const { cohort } = useParams();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [report, setReport] = useState<string | null>(null);
  const { data: v, error, refetch } = useQuery({ queryKey: ["cohort", "startup", id], queryFn: () => cohortCall<StartupView>("startup", { startup_id: id }), retry: (n, e) => n < 1 && (e as CohortError).status >= 500 });
  // Only programme admins may read the people list; anyone else simply has no mentor picker.
  const people = useQuery({ queryKey: ["cohort", "people", cohort], queryFn: () => cohortCall<People>("people", { cohort_id: cohort }), retry: false });
  const refresh = () => qc.invalidateQueries({ queryKey: ["cohort"] });
  const assign = useMutation({ mutationFn: (x: { mentor_id: string; on: boolean }) => cohortCall("assign", { startup_id: id, ...x }), onSuccess: () => { toast({ title: "Saved" }); void refresh(); }, onError: (e) => toast({ title: errorText(e), variant: "destructive" }) });
  if (error) return (error as CohortError).status < 500 ? <Empty>We couldn't open this startup: it left the programme, or it isn't assigned to you. <Link className="font-semibold text-accent" to={`/portal/${cohort}/startups`}>All startups</Link></Empty> : <LoadError what="this startup" onRetry={() => void refetch()} />;
  if (!v) return <Loading what="this startup" />;
  const f0 = v.founders[0], points = (["baseline", "midpoint", "final"] as Point[]).filter((p) => v.numbers?.[p]);
  const mentors = (people.data?.can_edit ? people.data.members : []).filter((m) => m.role === "mentor"), assigned = new Set(v.mentors.map((m) => m.id));
  return (
    <div className="space-y-7">
      <div><Link to={`/portal/${cohort}/startups`} className="inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />All startups</Link>
        <h1 className="text-2xl font-extrabold">{v.name}</h1>
        <p className="text-sm text-muted-foreground">{v.founders.length ? [v.founders.map((f) => f.name).join(", "), f0.sector, f0.country].filter(Boolean).join(" · ") : "Invited, not joined yet"}{v.attendance.held > 0 && ` · ${v.attendance.attended} of ${v.attendance.held} sessions attended`}</p></div>
      {v.attention.length > 0 && <Card className="border-orange-500/40 p-4"><ul className="space-y-1 text-sm">{v.attention.map((a) => <li key={a.rule}>{a.reason}</li>)}</ul></Card>}
      {!v.founders.length ? <Empty>Their page fills up once they accept the invite.</Empty> : <>
        {v.founders.map((f) => <Section key={f.id} id={`progress-${f.id}`} title={v.founders.length > 1 ? `Since day one: ${f.name}` : "Since day one"}><FounderProgress f={f} own={false} /></Section>)}
        <div className="grid gap-7 lg:grid-cols-2">
          <Section id="notes" title="Notes and to-dos"><div className="space-y-3">{v.can_coach && <WriteBox startupId={v.id} running={v.cohort.status === "live"} onDone={refresh} />}<NoteList v={v} onChange={refresh} onOpenReport={setReport} /></div></Section>
          <Section id="steps" title="Milestones" aside={<span className="text-sm text-muted-foreground">{v.milestones.filter((m) => m.done_at).length} of {v.milestones.length} done</span>}><MilestoneList milestones={v.milestones} own={false} /></Section>
        </div>
        <Section id="reports" title="Full reports they shared"><SharedReports reports={v.reports} own={false} onOpen={setReport} /></Section>
        <Section id="numbers" title="Business numbers">
          {v.numbers === null ? <NotShared who={v.founders.length > 1 ? "The team" : f0.name.split(" ")[0]} /> : !points.length ? <Empty>Not filled in yet.</Empty> : (
            <Card className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th scope="col" className="px-4 py-3">Typed in by the founder</th>{points.map((p) => <th key={p} scope="col" className="px-4 py-3">{POINT_NAME[p]}</th>)}</tr></thead>
              <tbody>{ROWS.map(([l, get]) => <tr key={l} className="border-b border-border/50 last:border-0"><th scope="row" className="px-4 py-2.5 text-left font-normal text-muted-foreground">{l}</th>{points.map((p) => <td key={p} className="px-4 py-2.5 tabular-nums">{get(v.numbers![p]!)}</td>)}</tr>)}</tbody></table></Card>)}
        </Section>
      </>}
      {people.data?.can_edit && <Section id="mentors" title="Mentors">
        {!mentors.length ? <Empty>No mentors have joined yet. <Link className="font-semibold text-accent" to={`/portal/${cohort}/people`}>Invite one</Link></Empty> : <div className="flex flex-wrap gap-2">{mentors.map((m) => { const on = assigned.has(m.id); return <Button key={m.id} variant={on ? "secondary" : "outline"} aria-pressed={on} className="h-11" disabled={assign.isPending} onClick={() => assign.mutate({ mentor_id: m.id, on: !on })}>{m.name ?? m.email}{on ? " (assigned)" : ""}</Button>; })}</div>}
        <p className="mt-2 text-xs text-muted-foreground">A mentor sees only the startups assigned to them, and only what those founders share.</p></Section>}
      <ReportDialog shareId={report} v={v} onClose={() => setReport(null)} onChange={refresh} />
    </div>
  );
}
