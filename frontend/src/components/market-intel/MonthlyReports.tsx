// ── Monthly market report (Market › Patterns, under the patterns) ────────────
// Drafted from the month's published rounds by an admin, read by a person, then
// published. Everyone with graph access sees published reports; admins also see
// drafts and the buttons. The server checks the role on every call.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { investorHref, companyHref } from "@/lib/profile-links";
import { usd } from "@/lib/investor-insights";
import { patterns, type MarketReport } from "@/lib/market-patterns";
import { humanDetail } from "@/lib/human-error";
const humanError = (e: unknown) => humanDetail(e instanceof Error ? e.message : "", 400);

export const monthLabel = (m: string) =>
  new Date(`${m.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Africa/Nairobi" });
/** "Q1 2026" for a quarter starting 2026-01-01; the month's name otherwise. */
export const periodLabel = (m: string, period: "month" | "quarter" = "month") =>
  period === "quarter" ? `Q${Math.floor((Number(m.slice(5, 7)) - 1) / 3) + 1} ${m.slice(0, 4)}` : monthLabel(m);

/** "up 20% on last month" — null when there is no earlier figure to compare with. */
export function change(now: number, before: number | null | undefined, what: string): string | null {
  if (!before) return null;
  const p = Math.round(((now - before) / before) * 100);
  return p === 0 ? `the same as ${what}` : `${p > 0 ? "up" : "down"} ${Math.abs(p)}% on ${what}`;
}

function Report({ r, admin }: { r: MarketReport; admin: boolean }) {
  const b = r.body;
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const publish = useMutation({
    mutationFn: () => patterns.publish(r.month, note, r.period ?? "month"),
    onSuccess: () => { toast.success("Published"); qc.invalidateQueries({ queryKey: ["market-reports"] }); },
    onError: (e) => toast.error(humanError(e)),
  });
  const q = r.period === "quarter";
  const vsPrev = change(b.rounds, b.previous_month?.rounds, q ? "the quarter before" : "the month before");
  const vsYear = change(b.rounds, b.same_month_last_year?.rounds, "a year earlier");
  return (
    <Card className="p-4 space-y-3" data-testid="market-report">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{periodLabel(r.month, r.period)}</h3>
        {r.status === "draft" && <Badge variant="outline">Draft — only admins see this</Badge>}
      </div>
      <p className="text-sm">
        {b.rounds} published rounds{b.sized ? `, ${usd(b.usd)} across the ${b.sized} with a known size` : ""}.
        {[vsPrev, vsYear].filter(Boolean).length ? ` Rounds ${[vsPrev, vsYear].filter(Boolean).join(", ")}.` : ""}
      </p>
      <div className="grid sm:grid-cols-2 gap-4 text-sm">
        {b.by_country.length > 0 && <div><h4 className="font-semibold mb-1">Countries</h4>
          <ul>{b.by_country.map((x) => <li key={x.country} className="flex justify-between"><span>{x.country}</span><span className="text-muted-foreground tabular-nums">{x.rounds} · {usd(x.usd || null)}</span></li>)}</ul></div>}
        {b.by_sector.length > 0 && <div><h4 className="font-semibold mb-1">Sectors</h4>
          <ul>{b.by_sector.map((x) => <li key={x.sector} className="flex justify-between"><span>{x.sector}</span><span className="text-muted-foreground tabular-nums">{x.rounds} · {usd(x.usd || null)}</span></li>)}</ul></div>}
        {b.largest.length > 0 && <div><h4 className="font-semibold mb-1">Largest rounds</h4>
          <ul>{b.largest.map((x) => <li key={x.slug} className="flex justify-between gap-2"><Link to={companyHref(x.slug)} className="hover:underline">{x.company}</Link><span className="text-muted-foreground tabular-nums">{usd(x.usd)}{x.stage ? ` · ${x.stage}` : ""}</span></li>)}</ul></div>}
        {b.top_leads.length > 0 && <div><h4 className="font-semibold mb-1">Most rounds led</h4>
          <ul>{b.top_leads.map((x) => <li key={x.slug} className="flex justify-between gap-2"><Link to={investorHref(x.slug)} className="hover:underline">{x.name}</Link><span className="text-muted-foreground tabular-nums">{x.rounds}</span></li>)}</ul></div>}
      </div>
      {b.new_funds.length > 0 && <p className="text-sm"><span className="font-semibold">New funds: </span>
        {b.new_funds.map((f, i) => <span key={f.url}><a href={f.url} target="_blank" rel="noopener noreferrer" className="underline">{f.name} — {f.fund}</a>{f.usd ? ` (${usd(f.usd)})` : ""}{i < b.new_funds.length - 1 ? "; " : ""}</span>)}</p>}
      {r.note && <p className="text-sm text-muted-foreground">{r.note}</p>}
      {admin && r.status === "draft" && (
        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to readers (optional)" maxLength={2000} className="h-10" />
          <Button className="h-10 shrink-0" disabled={publish.isPending} onClick={() => publish.mutate()}>Publish</Button>
        </div>
      )}
    </Card>
  );
}

/** First day of last month, in Nairobi. */
function lastMonth(): string {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Africa/Nairobi" }));
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1));
  return d.toISOString().slice(0, 10);
}

export function MonthlyReports({ admin }: { admin: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["market-reports"], queryFn: patterns.reports, staleTime: 600_000 });
  const [month, setMonth] = useState(lastMonth().slice(0, 7));
  const [period, setPeriod] = useState<"month" | "quarter">("month");
  const draft = useMutation({
    mutationFn: () => patterns.draft(`${month}-01`, period),
    onSuccess: () => { toast.success("Draft ready — read it, then publish"); qc.invalidateQueries({ queryKey: ["market-reports"] }); },
    onError: (e) => toast.error(humanError(e)),
  });
  const [n, setN] = useState(6);
  const rows = data ?? [];
  return (
    <section className="space-y-4">
      <h2 className="font-semibold text-lg">Monthly and quarterly reports</h2>
      {admin && (
        <Card className="p-4 flex flex-col sm:flex-row gap-2 sm:items-center">
          <span className="text-sm">Draft the report for the</span>
          <select className="h-10 rounded-md border bg-background px-2 text-sm" value={period} onChange={(e) => setPeriod(e.target.value as "month" | "quarter")} aria-label="Month or quarter">
            <option value="month">month</option><option value="quarter">quarter containing</option>
          </select>
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-10 sm:w-44" />
          <Button variant="outline" className="h-10" disabled={draft.isPending || !month} onClick={() => draft.mutate()}>Build draft</Button>
        </Card>
      )}
      {isLoading ? <p className="text-sm text-muted-foreground animate-pulse">Loading…</p>
        : !rows.length ? <p className="text-sm text-muted-foreground">No report published yet. Each month's report goes up once a person has checked it.</p>
        : <>
          {rows.slice(0, n).map((r) => <Report key={`${r.month}:${r.period ?? "month"}`} r={r} admin={admin} />)}
          {rows.length > n && <Button variant="outline" className="h-10 w-full" onClick={() => setN(n + 6)}>Earlier reports</Button>}
        </>}
    </section>
  );
}
