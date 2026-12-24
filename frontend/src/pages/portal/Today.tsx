// ── Portal › Today: who needs a hand, what MyGee drafted, what's next, how the group is doing ──
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GeeTasks } from "@/components/g/GeeTasks";
import { Empty, Section } from "@/components/cohort/Parts";
import { useToast } from "@/hooks/use-toast";
import { type Attention, cohortCall, errorText, fmtWhen, type Overview, zoneName } from "@/lib/cohort";

const RULE: Record<Attention["rule"], string> = { help: "Asked for help", baseline: "Not started", late: "Behind plan", quiet: "Gone quiet", stuck: "Stuck" };

export function Today({ v }: { v: Overview }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const c = v.cohort, g = v.group, base = `/portal/${c.id}`, admin = v.role === "admin";
  // One line per startup: its most pressing reason first (the server sorts them).
  const byStartup = v.attention.filter((a, i, l) => l.findIndex((b) => b.startup_id === a.startup_id) === i);
  const done = useMutation({
    mutationFn: (a: Attention) => cohortCall("handled", { startup_id: a.startup_id, rule: a.rule }),
    onSuccess: () => { toast({ title: "Off the list for a week" }); void qc.invalidateQueries({ queryKey: ["cohort"] }); }, onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  const next = v.sessions.filter((s) => s.status === "scheduled" && Date.parse(s.at) + s.minutes * 60_000 > Date.now()).slice(0, 2);
  const toMark = v.sessions.filter((s) => s.status === "scheduled" && Date.parse(s.at) < Date.now() && s.marked === 0).slice(-1)[0];
  return (
    <div className="space-y-7">
      <h1 className="sr-only">Today</h1>
      <Section id="attention" title="May need a hand" aside={byStartup.length > 5 && <Button variant="ghost" className="h-10" onClick={() => setAll(!all)} aria-expanded={all}>{all ? "Show five" : `See all ${byStartup.length}`}</Button>}>
        {!byStartup.length ? <Empty>{g.joined ? "Nobody stands out today. Startups show here when they ask for help, fall behind, go quiet for two weeks or miss the same slide three times." : admin ? <>No founders have joined yet. <Link to={`${base}/people`} className="font-semibold text-accent">Invite them</Link></> : "No founders have joined yet."}</Empty> : (
          <Card className="divide-y divide-border/50 px-4">
            {byStartup.slice(0, all ? undefined : 5).map((a) => {
              const more = v.attention.filter((b) => b.startup_id === a.startup_id).length - 1;
              return (
                <div key={a.startup_id} className="flex flex-wrap items-center gap-2 py-3" data-testid={`attention-${a.rule}`}>
                  <Link to={`${base}/startups/${a.startup_id}`} className="min-w-0 flex-1 basis-60 hover:text-accent"><p className="text-sm font-bold">{a.startup} <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">{RULE[a.rule]}</span></p><p className="text-sm text-muted-foreground">{a.reason}{more > 0 && ` (+${more} more)`}</p></Link>
                  <Button asChild variant="outline" className="h-10"><Link to={`${base}/startups/${a.startup_id}`}>Open</Link></Button>
                  <Button variant="ghost" className="h-10 gap-1" disabled={done.isPending} onClick={() => done.mutate(a)} aria-label={`Dealt with: ${a.startup}`}><Check className="h-4 w-4" />Dealt with</Button>
                </div>
              );
            })}
          </Card>
        )}
      </Section>

      <GeeTasks cohort={c.id} />

      <Section id="next" title="Next sessions" aside={admin && <Button asChild variant="ghost" className="h-10"><Link to={`${base}/sessions`}>Plan a session</Link></Button>}>
        {toMark && <Card className="mb-2 flex flex-wrap items-center justify-between gap-2 border-accent/40 p-3 text-sm">Who came to "{toMark.title}"?<Button asChild className="h-10"><Link to={`${base}/sessions`}>Mark attendance</Link></Button></Card>}
        {!next.length ? <Empty>Nothing planned.</Empty> : <Card className="divide-y divide-border/50 px-4">{next.map((s) => <p key={s.id} className="py-3 text-sm"><b>{s.title}</b><span className="block text-muted-foreground">{fmtWhen(s.at, c.time_zone)}, {zoneName(c.time_zone)} · {s.going} coming</span></p>)}</Card>}
      </Section>

      <Section id="group" title={v.role === "admin" ? "The group since day one" : "Your startups since day one"}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Startups in" value={`${g.joined} of ${g.startups}`} note={g.invited_only ? `${g.invited_only} invited, not joined` : `${g.sharing_progress} share their progress`} />
          <Stat label="Milestones done" value={g.milestones_total ? `${Math.round((g.milestones_done / g.milestones_total) * 100)}%` : "None yet"} note={`${g.milestones_done} of ${g.milestones_total}, all startups`} />
          <Stat label="Middle deck score" value={g.deck_now == null ? "Too few" : `${g.deck_first ?? "?"} → ${g.deck_now}`} note={g.deck_now == null ? `Shows from 5 startups; ${g.deck_n} so far` : `First to latest, ${g.deck_n} startups`} />
          <Stat label="Investors contacted" value={!g.tracker_n ? "Not shared" : g.contacted == null ? "Too few" : String(g.contacted)} note={g.contacted == null && g.tracker_n ? `Shows from 5 startups; ${g.tracker_n} so far` : g.tracker_n ? `${g.met ?? 0} met, ${g.tracker_n} startups` : "No founder shares their tracker"} />
        </div>
        {(v.teach.length > 0 || v.teach_pitch.length > 0) && <p className="mt-3 text-sm"><b>Worth teaching together:</b> {[...v.teach.map((t) => `${t.slide.toLowerCase()} (missing from ${t.n} decks)`), ...v.teach_pitch.map((t) => `${t.subject.toLowerCase()} (weak in ${t.n} pitches)`)].slice(0, 4).join(", ")}.</p>}
      </Section>
    </div>
  );
}
const Stat = ({ label, value, note }: { label: string; value: string; note: string }) => <Card className="p-4"><p className="text-xs font-semibold text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p><p className="text-xs text-muted-foreground">{note}</p></Card>;
