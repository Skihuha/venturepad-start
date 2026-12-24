// ── Portal › Report: what changed between the start and the end, for the hub's own funders ──
// Counts and medians from what founders share. A median shows only from five startups, so nobody
// can be picked out; each number says how many startups it comes from.
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Loading, Section } from "@/components/cohort/Parts";
import { LoadError } from "@/components/layout/LoadError";
import { cohortCall, fmtDay, type Overview, type Report, reportCsv } from "@/lib/cohort";
import { downloadCsv } from "@/lib/data-plan";

const Change = ({ title, g, unit }: { title: string; g: { n: number; start?: number; end?: number }; unit: string }) => (
  <Card className="p-4"><p className="text-xs font-semibold text-muted-foreground">{title}</p>
    {g.start != null && g.end != null ? <><p className="mt-1 text-2xl font-extrabold tabular-nums">{g.start} → {g.end}</p><p className="text-xs text-muted-foreground">{unit}, {g.n} startups</p></> : <><p className="mt-1 text-lg font-bold">Too few to say</p><p className="text-xs text-muted-foreground">Needs 5 startups with a start and an end; {g.n} so far</p></>}</Card>
);
export function ReportPage({ v }: { v: Overview }) {
  const { data: r, error, refetch } = useQuery({ queryKey: ["cohort", "report", v.cohort.id], queryFn: () => cohortCall<Report>("report", { cohort_id: v.cohort.id }) });
  if (error) return <LoadError what="the report" onRetry={() => void refetch()} />;
  if (!r) return <Loading what="the report" />;
  const a = r.attendance, inv = r.group.investors, n = (x: number | null | undefined) => x ?? "–";
  return (
    <div className="space-y-7 print:text-black" data-testid="cohort-report">
      <div className="flex flex-wrap items-center gap-2"><h1 className="mr-auto text-xl font-extrabold">{v.cohort.status === "ended" ? "What changed" : "What has changed so far"}</h1>
        <Button variant="outline" className="h-11 gap-1.5 print:hidden" onClick={() => downloadCsv(`${v.cohort.name.replace(/[^\w-]+/g, "-")}-report.csv`, reportCsv(r))}><Download className="h-4 w-4" />Spreadsheet (CSV)</Button>
        <Button variant="outline" className="h-11 gap-1.5 print:hidden" onClick={() => window.print()}><Printer className="h-4 w-4" />Print or save as PDF</Button></div>
      <p className="text-sm text-muted-foreground">{r.total} startups took part; {r.sharing} share their progress and are in the scores below. {v.cohort.status !== "ended" && `Final numbers come in around ${fmtDay(v.cohort.end_date)}.`}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Change title="Deck score, middle startup" g={r.group.deck} unit="Out of 100" /><Change title="Pitch score, middle startup" g={r.group.pitch} unit="Out of 100" /><Change title="Full-time jobs, all together" g={{ n: r.group.jobs.n, start: r.group.jobs.full_start, end: r.group.jobs.full_end }} unit={r.group.jobs.part_end != null ? `Part time ${r.group.jobs.part_start} → ${r.group.jobs.part_end}` : "Full and part time"} />
        <Card className="p-4"><p className="text-xs font-semibold text-muted-foreground">Investors</p>{inv.contacted != null ? <><p className="mt-1 text-2xl font-extrabold tabular-nums">{inv.contacted} contacted</p><p className="text-xs text-muted-foreground">{inv.met} met, {inv.term_sheets} term sheets; {inv.n} startups</p></> : <><p className="mt-1 text-lg font-bold">Too few to say</p><p className="text-xs text-muted-foreground">Needs 5 startups sharing their tracker; {inv.n} so far</p></>}</Card>
      </div>
      <Section id="raised" title="Money raised during the programme">{r.group.raised.length ? <Card className="divide-y divide-border/50 px-4 text-sm">{r.group.raised.map((x) => <p key={x.currency} className="py-3"><b>{x.currency} {(Number(x.equity) + Number(x.debt) + Number(x.grant)).toLocaleString("en-GB")}</b> from {x.n} startups: {Number(x.equity).toLocaleString("en-GB")} equity, {Number(x.debt).toLocaleString("en-GB")} loans, {Number(x.grant).toLocaleString("en-GB")} grants</p>)}</Card> : <Card className="p-4 text-sm text-muted-foreground">Shows once enough founders have typed in and shared their end numbers. Different currencies are never added together.</Card>}</Section>
      <Section id="startups" title="Startup by startup"><Card className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground">{["Startup", "Deck", "Pitch", "Milestones", "Contacted", "Met"].map((h) => <th key={h} scope="col" className="px-4 py-3">{h}</th>)}</tr></thead>
        <tbody>{r.startups.map((s) => <tr key={s.id} className="border-b border-border/50 last:border-0"><th scope="row" className="px-4 py-2.5 text-left">{s.name}</th>{s.shares ? <><td className="px-4 py-2.5 tabular-nums">{n(s.deck_start)} → {n(s.deck_end)}</td><td className="px-4 py-2.5 tabular-nums">{n(s.pitch_start)} → {n(s.pitch_end)}</td></> : <td colSpan={2} className="px-4 py-2.5 text-muted-foreground">Not shared</td>}<td className="px-4 py-2.5 tabular-nums">{s.milestones}</td><td className="px-4 py-2.5 tabular-nums">{n(s.contacted)}</td><td className="px-4 py-2.5 tabular-nums">{n(s.met)}</td></tr>)}</tbody></table></Card></Section>
      <Section id="how" title="How this is counted"><ul className="ml-5 list-disc space-y-1 text-sm text-muted-foreground">
        <li>Deck scores come from Deck Doctor: the first review in the programme and the latest.</li><li>Pitch scores come from the programme pitches: the same investor, stage, difficulty and weights at the start and the end. Only a founder's first try counts.</li>
        <li>Scores are given by software and are a guide, not a measurement: a few points up or down can be chance.</li><li>Business numbers are typed in by founders and not checked by VenturePrep.</li><li>"Middle startup" is the median. It shows only from five startups.</li><li>The change can't be put down to the programme alone: there is no comparison group.</li>
        <li>{a.sessions ? `${a.present} of ${a.marks} attendance marks were "came" or "late", over ${a.sessions} ${a.sessions === 1 ? "session" : "sessions"}.` : "No attendance marked yet."}</li></ul></Section>
    </div>
  );
}
