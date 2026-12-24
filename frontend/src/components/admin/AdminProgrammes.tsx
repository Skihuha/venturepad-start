// ── Admin › Programmes: hubs' cohorts, set up and watched from here ──────────
// VenturePrep sees how a cohort runs (who joined, used, cost, invites that failed), never a
// founder's deck, pitch or tracker: those are the founder's to share with their programme.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { Switch } from "@/components/ui/switch";
import { InviteBox, InviteList, MemberList } from "@/components/cohort/InvitePeople";
import { Empty, Loading, Section } from "@/components/cohort/Parts";
import { LoadError } from "@/components/layout/LoadError";
import { useToast } from "@/hooks/use-toast";
import { UNIT_LABEL, type Unit } from "@/lib/billing";
import { type AdminCohort, cohortCall, errorText, fmtDay, type People } from "@/lib/cohort";
import { callFunction } from "@/lib/routes/shared";
import { supabase } from "@/lib/supabase";
import { nairobiDay } from "@/lib/tz";

const UNITS: Unit[] = ["deck", "meeting", "investor", "dna", "gee"];
const ZONES = ["Africa/Nairobi", "Africa/Kampala", "Africa/Dar_es_Salaam", "Africa/Kigali", "Africa/Addis_Ababa", "Africa/Lagos", "Africa/Accra", "Africa/Johannesburg", "Africa/Lusaka", "Africa/Cairo", "Africa/Dakar", "Africa/Abidjan", "Africa/Casablanca"];
const STATUS: Record<string, string> = { draft: "Not started", live: "Running", ended: "Ended", archived: "Closed" };
type Saved = { email: string; kind: string; name: string };

export function AdminProgrammes() {
  const [making, setMaking] = useState(false), [open, setOpen] = useState<string | null>(null);
  const { data, error, refetch } = useQuery({ queryKey: ["admin-cohorts"], queryFn: () => cohortCall<{ cohorts: AdminCohort[] }>("admin_list").then((r) => r.cohorts), retry: 1 });
  if (error) return <LoadError what="programmes" onRetry={() => void refetch()} />;
  if (!data) return <Loading what="programmes" />;
  const now = data.find((c) => c.id === open);
  return (
    <div className="space-y-8" data-testid="admin-programmes">
      <Section id="cohorts" title="Programmes" aside={<Button className="h-10" onClick={() => setMaking(true)}>New cohort</Button>}>
        <p className="mb-3 text-sm text-muted-foreground">Set a cohort up, invite its programme admin, and they take it from there. You see how it runs, not founders' decks, pitches or trackers.</p>
        {!data.length ? <Empty>No cohorts yet. Try the whole flow with a test cohort first.</Empty> : <div className="grid gap-3 lg:grid-cols-2">{data.map((c) => <CohortCard key={c.id} c={c} onOpen={() => setOpen(c.id)} />)}</div>}
      </Section>
      <TestCohort onMade={() => void refetch()} />
      <TasksSwitch />
      {making && <NewCohort onClose={() => setMaking(false)} onMade={(id) => { setMaking(false); void refetch(); setOpen(id); }} />}
      {now && <Manage c={now} onClose={() => setOpen(null)} />}
    </div>
  );
}

function CohortCard({ c, onOpen }: { c: AdminCohort; onOpen: () => void }) {
  const used = UNITS.filter((u) => c.used[u]).map((u) => `${c.used[u]} ${c.used[u] === 1 ? UNIT_LABEL[u].one : UNIT_LABEL[u].many}`);
  return (
    <Card className="space-y-2 p-4" data-testid="admin-cohort">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="font-bold">{c.name}</p><p className="text-sm text-muted-foreground">{c.hub} · {fmtDay(c.start_date)} to {fmtDay(c.end_date)}</p></div><div className="flex gap-1">{c.is_test && <Badge variant="outline">Test</Badge>}<Badge variant={c.status === "live" ? "default" : "outline"}>{STATUS[c.status]}</Badge></div></div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
        {([["Startups", `${c.startups} of ${c.max_startups}`], ["Founders", c.founders], ["Share progress", c.sharing], ["Started the baseline", c.baseline_done], ["Worked in 7 days", c.active_7d], ["Team opened pages, 7 days", c.staff_opens_7d]] as const).map(([l, x]) => <div key={l}><dt className="text-xs text-muted-foreground">{l}</dt><dd className="font-semibold tabular-nums">{x}</dd></div>)}
      </dl>
      <p className="text-sm text-muted-foreground">Used: {used.join(", ") || "nothing yet"}. {c.model_calls} model calls{c.model_cost != null ? `, about $${Number(c.model_cost).toFixed(2)}${c.model_priced < c.model_calls ? ` for the ${c.model_priced} with a price` : ""}` : c.model_calls ? " (no cost: set model prices in Funnel)" : ""}.</p>
      {!c.admins && <p className="text-sm font-semibold text-orange-500">No programme admin yet: invite one.</p>}
      {c.invites_failed > 0 && <p className="text-sm font-semibold text-destructive">{c.invites_failed} {c.invites_failed === 1 ? "invite email" : "invite emails"} didn't go.</p>}
      <Button variant="outline" className="h-10" onClick={onOpen}>Manage</Button>
    </Card>
  );
}

function NewCohort({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const today = nairobiDay();
  const [f, setF] = useState({ hub: "", name: "", start_date: today, end_date: "", time_zone: "Africa/Nairobi", country: "", contact_email: "", max_startups: "25" });
  const [two, setTwo] = useState(true);
  const make = useMutation({ mutationFn: () => cohortCall<{ cohort_id: string }>("create", { cohort: { ...f, max_startups: Number(f.max_startups), require_two_step: two } }), onSuccess: (r) => onMade(r.cohort_id) });
  const field = (k: keyof typeof f, label: string, type = "text") => <div><Label htmlFor={`nc-${k}`}>{label}</Label><Input id={`nc-${k}`} type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="mt-1 h-11" /></div>;
  return (
    <ResponsiveModal open onOpenChange={(o) => { if (!o) onClose(); }} title="New cohort" description="It starts as a draft with a ready-made plan. The programme admin can change the plan."
      footer={<div className="w-full space-y-2">{make.error && <p role="alert" className="text-sm text-destructive">{errorText(make.error)}</p>}<Button className="h-11 w-full" disabled={make.isPending || !f.hub.trim() || !f.name.trim() || !f.end_date} onClick={() => make.mutate()}>{make.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Make the cohort</Button></div>}>
      <div className="grid gap-3 pb-4 sm:grid-cols-2">{field("hub", "Hub or accelerator")}{field("name", "Cohort name")}{field("start_date", "Starts", "date")}{field("end_date", "Ends", "date")}
        <div><Label htmlFor="nc-tz">Time zone</Label><select id="nc-tz" value={f.time_zone} onChange={(e) => setF({ ...f, time_zone: e.target.value })} className="mt-1 h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm">{ZONES.map((z) => <option key={z}>{z}</option>)}</select></div>
        {field("max_startups", "Places for startups", "number")}{field("country", "Country (optional)")}{field("contact_email", "Hub's contact email (optional)", "email")}
        <div className="flex items-center gap-3 sm:col-span-2"><Switch id="nc-two" checked={two} onCheckedChange={setTwo} /><Label htmlFor="nc-two">Programme admins must use two-step sign-in</Label></div></div>
    </ResponsiveModal>
  );
}

function Manage({ c, onClose }: { c: AdminCohort; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const people = useQuery({ queryKey: ["cohort", "people", c.id], queryFn: () => cohortCall<People>("people", { cohort_id: c.id }) });
  const [f, setF] = useState({ start_date: c.start_date, end_date: c.end_date, max_startups: String(c.max_startups) });
  const [packs, setPacks] = useState<Record<string, string>>(Object.fromEntries(UNITS.map((u) => [u, String(c.allowances[u] ?? 0)])));
  const [sure, setSure] = useState<"end" | "archive" | "delete" | null>(null);
  const act = useMutation({
    mutationFn: (x: { action: string; body?: Record<string, unknown>; say: string }) => cohortCall<{ emails?: number; tasks?: number }>(x.action, { cohort_id: c.id, ...x.body }),
    onSuccess: (r, x) => { toast({ title: x.say, description: x.action === "test_run" ? Object.entries(r).map(([k, n]) => `${k}: ${typeof n === "object" ? JSON.stringify(n) : n}`).join(", ") : undefined }); setSure(null); void qc.invalidateQueries({ queryKey: ["admin-cohorts"] }); void qc.invalidateQueries({ queryKey: ["cohort"] }); if (x.action === "delete") onClose(); },
    onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  const change = (changes: Record<string, unknown>, say = "Saved") => act.mutate({ action: "update", body: { changes }, say });
  const running = c.status === "draft" || c.status === "live";
  const SURE = { end: ["End this cohort?", "The programme sees nothing new from founders after today, the packages stop and the report uses today's work as the end.", "End it"], archive: ["Close this cohort?", "The programme's team can no longer open it. You can still delete it.", "Close it"], delete: ["Delete this cohort for good?", "Removes invites, notes, sessions, shared-report links and business numbers. Founders keep their accounts, reviews and trackers. This can't be undone.", "Delete it"] } as const;
  return (
    <ResponsiveModal open onOpenChange={(o) => { if (!o) onClose(); }} title={c.name} description={`${c.hub} · ${STATUS[c.status]}${c.is_test ? " · test cohort" : ""}`}>
      <div className="space-y-6 pb-6" data-testid="admin-cohort-manage">
        {running && <Section id="adm-invite" title="Invite the programme's team"><InviteBox cohortId={c.id} onlyStaff /></Section>}
        {people.data && people.data.invites.length > 0 && <Section id="adm-waiting" title="Waiting to join"><InviteList invites={people.data.invites} /></Section>}
        <Section id="adm-people" title="People">{people.error ? <LoadError what="the people" onRetry={() => void people.refetch()} /> : !people.data ? <Loading what="the people" /> : people.data.members.length ? <MemberList p={people.data} /> : <Empty>Nobody has joined yet.</Empty>}</Section>
        {running && <Section id="adm-limits" title="Dates and limits"><Card className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-3"><Field id="m-start" label="Starts" type="date" v={f.start_date} on={(x) => setF({ ...f, start_date: x })} /><Field id="m-end" label="Ends" type="date" v={f.end_date} on={(x) => setF({ ...f, end_date: x })} /><Field id="m-max" label="Startups" type="number" v={f.max_startups} on={(x) => setF({ ...f, max_startups: x })} /></div>
          <p className="text-sm font-semibold">What each startup gets</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{UNITS.map((u) => <Field key={u} id={`m-${u}`} label={UNIT_LABEL[u].many} type="number" v={packs[u]} on={(x) => setPacks({ ...packs, [u]: x })} />)}</div>
          <Button variant="outline" className="h-11" disabled={act.isPending} onClick={() => change({ start_date: f.start_date, end_date: f.end_date, max_startups: Number(f.max_startups), allowances: Object.fromEntries(UNITS.map((u) => [u, Number(packs[u]) || 0])) })}>Save</Button>
          <div className="flex items-center gap-3 border-t border-border/50 pt-3"><Switch id="m-two" checked={c.require_two_step} disabled={act.isPending} onCheckedChange={(on) => change({ require_two_step: on })} /><Label htmlFor="m-two">Programme admins must use two-step sign-in</Label></div>
          <div className="flex items-center gap-3"><Switch id="m-gee" checked={c.mygee_on} disabled={act.isPending} onCheckedChange={(on) => change({ mygee_on: on })} /><Label htmlFor="m-gee">MyGee prepares work for this cohort</Label></div></Card></Section>}
        {c.is_test && c.status === "live" && <Section id="adm-test" title="Send this test cohort's emails now"><div className="flex flex-wrap gap-2">{([["daily", "Session reminders"], ["weekly", "Monday email"], ["friday", "Friday email"]] as const).map(([job, l]) => <Button key={job} variant="outline" className="h-11" disabled={act.isPending} onClick={() => act.mutate({ action: "test_run", body: { job }, say: `${l}: sent to the test inboxes` })}>{l}</Button>)}</div><p className="mt-2 text-xs text-muted-foreground">They go to your inbox, at the +vp- addresses. Real cohorts get them on schedule.</p></Section>}
        <Section id="adm-status" title="Where it stands"><div className="flex flex-wrap gap-2">
          {c.status === "draft" && <Button className="h-11" disabled={act.isPending} onClick={() => change({ status: "live" }, "The cohort is running")}>Start it</Button>}
          {c.status === "live" && <Button variant="outline" className="h-11" onClick={() => setSure("end")}>End it</Button>}
          {c.status === "ended" && <><Button variant="outline" className="h-11" disabled={act.isPending} onClick={() => change({ status: "live" }, "Running again")}>Open it again</Button><Button variant="outline" className="h-11" onClick={() => setSure("archive")}>Close it</Button></>}
          {(c.status === "archived" || c.is_test) && <Button variant="ghost" className="h-11 text-destructive" onClick={() => setSure("delete")}>Delete</Button>}</div></Section>
      </div>
      <Dialog open={!!sure} onOpenChange={(o) => { if (!o) setSure(null); }}><DialogContent>{sure && <><DialogHeader><DialogTitle>{SURE[sure][0]}</DialogTitle><DialogDescription>{SURE[sure][1]}</DialogDescription></DialogHeader><DialogFooter className="gap-2"><Button variant="outline" className="h-11" onClick={() => setSure(null)}>Go back</Button><Button variant="destructive" className="h-11" disabled={act.isPending} onClick={() => (sure === "delete" ? act.mutate({ action: "delete", say: "Deleted" }) : change({ status: sure === "end" ? "ended" : "archived" }, sure === "end" ? "Ended" : "Closed"))}>{SURE[sure][2]}</Button></DialogFooter></>}</DialogContent></Dialog>
    </ResponsiveModal>
  );
}
const Field = ({ id, label, type, v, on }: { id: string; label: string; type: string; v: string; on: (v: string) => void }) => <div><Label htmlFor={id} className="text-xs">{label}</Label><Input id={id} type={type} min={type === "number" ? 0 : undefined} value={v} onChange={(e) => on(e.target.value)} className="mt-1 h-11" /></div>;

function TestCohort({ onMade }: { onMade: () => void }) {
  const [email, setEmail] = useState(""), [password, setPassword] = useState("");
  const make = useMutation({
    mutationFn: async () => { try { return await callFunction<{ cohort_id: string; accounts: Saved[] }>("admin-users", { action: "test_cohort", email, password }, "The test cohort couldn't be made. Try again."); } catch (e) { throw new Error((e as { detail?: string }).detail ?? "The test cohort couldn't be made."); } },
    onSuccess: () => { setPassword(""); onMade(); },
  });
  return (
    <Section id="test-cohort" title="Test cohort"><Card className="space-y-3 p-4">
      <p className="text-sm">Makes a running cohort with eight accounts you can sign in to: a programme admin, a mentor and six founders with made-up scores, trackers and sessions. Their emails arrive in your own inbox. Making it again starts it over with the new password. Test accounts are left out of analytics and can't contact real people.</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); make.mutate(); }}>
        <div className="w-full sm:w-64"><Label htmlFor="tc-email">An inbox you can open</Label><Input id="tc-email" type="email" required autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 h-11" /></div>
        <div className="w-full sm:w-64"><Label htmlFor="tc-pass">Password for all eight (10+)</Label><Input id="tc-pass" type="text" required minLength={10} maxLength={72} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 h-11" /></div>
        <Button type="submit" className="h-11" disabled={make.isPending}>{make.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Make the test cohort</Button>
      </form>
      {make.error && <p role="alert" className="text-sm text-destructive">{errorText(make.error)}</p>}
      {make.data && <div role="status"><p className="text-sm font-semibold">Ready. Sign in with any of these and the password you chose:</p><ul className="mt-1 divide-y divide-border/50 text-sm">{make.data.accounts.map((a) => <li key={a.email} className="flex flex-wrap justify-between gap-x-4 py-1.5"><span className="break-all font-mono">{a.email}</span><span className="text-muted-foreground">{a.kind.replace("Cohort", "").trim()}: {a.name}</span></li>)}</ul></div>}
    </Card></Section>
  );
}

function TasksSwitch() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data } = useQuery({ queryKey: ["gee-tasks-on"], queryFn: async () => { const { data } = await supabase.from("app_settings").select("value").eq("key", "gee_tasks_on").maybeSingle(); return data ? data.value !== false && String(data.value) !== "false" : true; } });
  const set = useMutation({ mutationFn: async (on: boolean) => { const { error } = await supabase.rpc("admin_set_setting", { _key: "gee_tasks_on", _value: on } as never); if (error) throw new Error(error.message); }, onSuccess: () => { toast({ title: "Saved" }); void qc.invalidateQueries({ queryKey: ["gee-tasks-on"] }); }, onError: (e) => toast({ title: errorText(e), variant: "destructive" }) });
  return (
    <Section id="tasks-switch" title="MyGee's prepared work"><Card className="flex items-start gap-3 p-4"><div className="flex-1"><Label htmlFor="gee-tasks-on">MyGee prepares work for people to say yes to</Label><p className="text-sm text-muted-foreground">Follow-ups, reminders, check-ins and sessions, for every founder and programme team. Switch it off and nothing new is prepared anywhere.</p></div><Switch id="gee-tasks-on" checked={data ?? true} disabled={data === undefined || set.isPending} onCheckedChange={(on) => set.mutate(on)} /></Card></Section>
  );
}
