// ── Admin: funnel, tool feedback, excluded accounts ──────────────────────────
// Reads admin_funnel() (team and excluded accounts left out), tool_feedback and
// analytics_excluded. Admins only (RLS + the RPC check the role too).
import { sourceLabel } from "@/lib/traffic-source";
import { ROLE_GOALS, type Audience } from "@/lib/role-goals";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ThumbsUp, ThumbsDown, Trash2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import AgentUsageCard from "@/components/admin/AgentUsageCard";
import AdminDnaQuality from "@/components/admin/AdminDnaQuality";
import { AdminGeeFeedback } from "@/components/admin/AdminGeeFeedback";
import { GOALS, HEARD_FROM } from "@/lib/goals";

/** "investor:find_deals" → "Investor: Find deals that fit my thesis". */
const roleGoalLabel = (key: string): string | null => {
  const [aud, g] = key.split(":");
  const hit = ROLE_GOALS[aud as Audience]?.find((x) => x.key === g);
  return hit ? `${aud.charAt(0).toUpperCase()}${aud.slice(1)}: ${hit.label}` : null;
};

const STEPS: { event: string; label: string }[] = [
  { event: "home_visit", label: "Visited the homepage" },
  { event: "sample_viewed", label: "Saw a tool sample" },
  { event: "dna_started", label: "Started Founder DNA" },
  { event: "dna_done", label: "Finished Founder DNA" },
  { event: "signup_step", label: "Started sign-up" },
  { event: "signup_done", label: "Finished sign-up" },
  { event: "goal_set", label: "Told MyGee their goal (first sign-in)" },
  { event: "tool_open", label: "Opened a tool" },
  { event: "first_result", label: "Got a first result" },
  { event: "paywall_seen", label: "Opened the buying window" },
  { event: "checkout_started", label: "Started paying" },
  { event: "paid", label: "Paid" },
  { event: "paid_again", label: "Bought again" },
];
// MyGee (the browser extension and the web application helper): recorded by the gee API
const GEE_STEPS: { event: string; label: string }[] = [
  { event: "gee_signed_in", label: "Signed in to MyGee" },
  { event: "gee_analysed", label: "Read an opportunity with MyGee" },
  { event: "gee_drafted", label: "Got a drafted answer" },
  { event: "gee_inserted", label: "Inserted an answer" },
  { event: "gee_submitted", label: "Marked an application submitted" },
];
// The extension's first steps after install (1.2.0): sent once each, with the minutes since install.
const GEE_FIRST_STEPS: { event: string; label: string }[] = [
  { event: "gee_installed", label: "Installed and signed in" },
  { event: "gee_welcome_done", label: "Finished the welcome tab" },
  { event: "gee_first_help", label: "MyGee came up in an answer box" },
  { event: "gee_first_insert", label: "Put a first answer in" },
  { event: "gee_application_filled", label: "Filled a whole application" },
];
const PERIODS = [7, 30, 90];

type Row = { event: string; people: number; total: number };

export default function AdminFunnelPage() {
  const qc = useQueryClient();
  const [days, setDays] = useState(30);
  const [newId, setNewId] = useState("");
  const [note, setNote] = useState("");

  const funnel = useQuery({
    queryKey: ["admin-funnel", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_funnel" as never, { _since: new Date(Date.now() - days * 86_400_000).toISOString() } as never);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  // What new founders came for and how they found us (founder_goals, counts only).
  const goals = useQuery({
    queryKey: ["admin-goal-mix", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_goal_mix" as never, { _since: new Date(Date.now() - days * 86_400_000).toISOString() } as never);
      if (error) throw error;
      return (data ?? []) as { kind: "goal" | "heard_from"; key: string; people: number }[];
    },
  });
  const feedback = useQuery({
    queryKey: ["admin-tool-feedback"],
    queryFn: async () => {
      const { data, error } = await supabase.from("tool_feedback" as never).select("tool, useful, comment, created_at").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as { tool: string; useful: boolean; comment: string | null; created_at: string }[];
    },
  });
  const excluded = useQuery({
    queryKey: ["admin-excluded"],
    queryFn: async () => {
      const { data, error } = await supabase.from("analytics_excluded" as never).select("user_id, note, created_at").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as { user_id: string; note: string | null; created_at: string }[];
    },
  });

  // Where visits and sign-ups came from (lib/traffic-source.ts, admin_traffic_sources).
  const sources = useQuery({
    queryKey: ["admin-traffic-sources", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_traffic_sources" as never, { _since: new Date(Date.now() - days * 86_400_000).toISOString() } as never);
      if (error) throw error;
      return (data ?? []) as { source: string; visits: number; signups: number; top_page: string | null }[];
    },
  });

  // Median minutes from install to each first step (admin_gee_timing).
  const timing = useQuery({
    queryKey: ["admin-gee-timing", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_gee_timing" as never, { _since: new Date(Date.now() - days * 86_400_000).toISOString() } as never);
      if (error) throw error;
      return (data ?? []) as { event: string; people: number; median_min: number | null }[];
    },
  });
  const byEvent = new Map((funnel.data ?? []).map((r) => [r.event, r]));
  const minutes = new Map((timing.data ?? []).map((r) => [r.event, r.median_min]));
  const perTool = new Map<string, { yes: number; no: number }>();
  for (const f of feedback.data ?? []) {
    const t = perTool.get(f.tool) ?? { yes: 0, no: 0 };
    if (f.useful) t.yes++; else t.no++;
    perTool.set(f.tool, t);
  }

  const addExcluded = async () => {
    const id = newId.trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return;
    await supabase.from("analytics_excluded" as never).insert({ user_id: id, note: note.trim() || null } as never);
    setNewId(""); setNote("");
    qc.invalidateQueries({ queryKey: ["admin-excluded"] });
    qc.invalidateQueries({ queryKey: ["admin-funnel"] });
  };
  const removeExcluded = async (id: string) => {
    await supabase.from("analytics_excluded" as never).delete().eq("user_id", id);
    qc.invalidateQueries({ queryKey: ["admin-excluded"] });
    qc.invalidateQueries({ queryKey: ["admin-funnel"] });
  };

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-6 pb-24 space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight">Funnel</h1>
        <p className="text-sm text-muted-foreground">People (signed-in users, or browser sessions before sign-in) who reached each step. Admins and excluded accounts are left out.</p>
      </div>

      <div className="flex gap-2" role="group" aria-label="Period">
        {PERIODS.map((d) => (
          <Button key={d} size="sm" variant={d === days ? "default" : "outline"} className="h-10" onClick={() => setDays(d)}>Last {d} days</Button>
        ))}
      </div>

      <Card className="p-4 sm:p-5" data-testid="admin-funnel">
        {funnel.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : funnel.error ? (
          <p className="text-sm text-destructive">Couldn't load the funnel: {(funnel.error as Error).message}</p>
        ) : (
          <Steps steps={STEPS} byEvent={byEvent} />
        )}
      </Card>

      <Card className="p-4 sm:p-5 space-y-3" data-testid="admin-traffic-sources">
        <h2 className="font-bold">Where people come from</h2>
        <p className="text-sm text-muted-foreground">Visits by the site that sent them, and sign-ups by the first site we saw on that device. Counted from the day this card shipped; apps that hide the sender show as "direct".</p>
        {sources.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : sources.error ? (
          <p className="text-sm text-destructive">Couldn't load sources: {(sources.error as Error).message}</p>
        ) : !sources.data?.length ? <p className="text-sm text-muted-foreground">No visits recorded in this period yet.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="py-2 pr-3 font-medium">From</th><th className="py-2 pr-3 font-medium">Visits</th><th className="py-2 pr-3 font-medium">Sign-ups</th><th className="py-2 font-medium">Most opened first</th></tr></thead>
            <tbody>{sources.data.map((r) => <tr key={r.source} className="border-t border-border/50"><td className="py-2 pr-3 font-semibold">{sourceLabel(r.source)}</td><td className="py-2 pr-3 tabular-nums">{r.visits}</td><td className="py-2 pr-3 tabular-nums">{r.signups}</td><td className="py-2">{r.top_page ?? ""}</td></tr>)}</tbody>
          </table></div>
        )}
      </Card>

      <Card className="p-4 sm:p-5 space-y-3" data-testid="admin-funnel-gee">
        <h2 className="font-bold">MyGee</h2>
        {funnel.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : funnel.error ? null : <Steps steps={GEE_STEPS} byEvent={byEvent} />}
      </Card>

      <Card className="p-4 sm:p-5 space-y-3" data-testid="admin-funnel-gee-first">
        <h2 className="font-bold">MyGee extension: first steps after install</h2>
        <p className="text-sm text-muted-foreground">People who reached each step once, and the median time from install.</p>
        {funnel.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : funnel.error ? null : <Steps steps={GEE_FIRST_STEPS} byEvent={byEvent} minutes={minutes} />}
      </Card>

      <AdminGeeFeedback days={days} />

      <AdminDnaQuality days={days} />

      <Card className="p-4 sm:p-5 space-y-3" data-testid="admin-goal-mix">
        <h2 className="font-bold">What founders came for, and how they found us</h2>
        {goals.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : goals.error ? (
          <p className="text-sm text-destructive">Couldn't load goals: {(goals.error as Error).message}</p>
        ) : !goals.data?.length ? <p className="text-sm text-muted-foreground">No goals set in this period yet.</p> : (
          <div className="grid sm:grid-cols-2 gap-4">
            {(["goal", "heard_from"] as const).map((kind) => (
              <ul key={kind} className="space-y-1 text-sm">
                <li className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{kind === "goal" ? "Goal" : "Found us through"}</li>
                {goals.data.filter((r) => r.kind === kind).map((r) => (
                  <li key={r.key} className="flex justify-between gap-3">
                    <span>{(kind === "goal" ? GOALS : HEARD_FROM).find((x) => x.key === r.key)?.label ?? roleGoalLabel(r.key) ?? (r.key === "not_said" ? "Didn't say" : r.key)}</span>
                    <span className="font-semibold tabular-nums">{r.people}</span>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        )}
      </Card>

      <AgentUsageCard days={days} />

      <Card className="p-4 sm:p-5 space-y-3" data-testid="admin-feedback">
        <h2 className="font-bold">Was this useful? (last 200 answers)</h2>
        {feedback.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : !feedback.data?.length ? (
          <p className="text-sm text-muted-foreground">No answers yet.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {[...perTool.entries()].map(([tool, t]) => (
                <span key={tool} className="text-xs rounded-full border border-border px-2.5 py-1">
                  {tool}: <ThumbsUp className="h-3 w-3 inline" /> {t.yes} · <ThumbsDown className="h-3 w-3 inline" /> {t.no}
                </span>
              ))}
            </div>
            <ul className="divide-y divide-border">
              {feedback.data.filter((f) => f.comment).slice(0, 30).map((f, i) => (
                <li key={i} className="py-2 text-sm">
                  <span className={cn("font-bold", f.useful ? "text-green-600" : "text-destructive")}>{f.useful ? "Useful" : "Not useful"}</span>
                  <span className="text-muted-foreground"> · {f.tool} · {new Date(f.created_at).toLocaleDateString()}</span>
                  <p>{f.comment}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card className="p-4 sm:p-5 space-y-3" data-testid="admin-excluded">
        <h2 className="font-bold">Accounts left out of the numbers</h2>
        <p className="text-sm text-muted-foreground">Admins are always left out. Add test or team accounts by user ID.</p>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input value={newId} onChange={(e) => setNewId(e.target.value)} placeholder="User ID" className="h-11" />
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (e.g. test account)" className="h-11" />
          <Button className="h-11" onClick={addExcluded} disabled={!/^[0-9a-f-]{36}$/i.test(newId.trim())}>Add</Button>
        </div>
        <ul className="divide-y divide-border">
          {(excluded.data ?? []).map((e) => (
            <li key={e.user_id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0"><span className="font-mono text-xs break-all">{e.user_id}</span>{e.note ? <span className="text-muted-foreground"> · {e.note}</span> : null}</span>
              <Button size="icon" variant="ghost" className="h-10 w-10" aria-label="Remove" onClick={() => removeExcluded(e.user_id)}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

const fmtMin = (m: number) => m < 60 ? `${Math.round(m)} min` : m < 2880 ? `${Math.round(m / 6) / 10} h` : `${Math.round(m / 1440)} days`;

function Steps({ steps, byEvent, minutes }: { steps: { event: string; label: string }[]; byEvent: Map<string, Row>; minutes?: Map<string, number | null> }) {
  const top = Math.max(1, ...steps.map((s) => Number(byEvent.get(s.event)?.people ?? 0)));
  return (
    <ol className="space-y-2.5">
      {steps.map((s, i) => {
        const n = Number(byEvent.get(s.event)?.people ?? 0);
        const prev = i > 0 ? Number(byEvent.get(steps[i - 1].event)?.people ?? 0) : 0;
        return (
          <li key={s.event}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{s.label}{minutes?.get(s.event) != null ? <span className="text-muted-foreground text-xs"> · median {fmtMin(Number(minutes.get(s.event)))} after install</span> : null}</span>
              <span className="tabular-nums font-bold">{n}{i > 0 && prev > 0 ? <span className="font-normal text-muted-foreground text-xs"> · {Math.round((n / prev) * 100)}% of previous</span> : null}</span>
            </div>
            <div className="h-2 rounded-full bg-border mt-1"><div className="h-full rounded-full bg-accent" style={{ width: `${(n / top) * 100}%` }} /></div>
          </li>
        );
      })}
    </ol>
  );
}
