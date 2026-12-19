// ── Market › Patterns: your alerts, CSV export and plan seats ─────────────────
// Alerts: 2 without a plan, more with one (server-checked). Export and seats come with a
// Market plan. Everything is checked again on the server; this only shows it.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SECTORS, COUNTRIES } from "@/lib/investor-agent";
import { dataPlan, toCsv, downloadCsv, type DataAlert } from "@/lib/data-plan";
import { nairobiDay } from "@/lib/tz";
import { supabaseUrl } from "@/lib/supabase";

const errText = (e: unknown) => (e instanceof Error && !/PGRST|violates|JWT|syntax/.test(e.message) ? e.message : "That didn't work. Try again.");
const KIND_LABEL: Record<DataAlert["kind"], string> = { sector: "Sector", country: "Country", investor: "Investor", company: "Company" };
const SELECT = "h-10 rounded-md border bg-background px-2 text-sm";

function Alerts({ limit }: { limit: number }) {
  const qc = useQueryClient();
  const { data: alerts = [] } = useQuery({ queryKey: ["data-alerts"], queryFn: dataPlan.alerts });
  const [kind, setKind] = useState<"sector" | "country">("sector");
  const [value, setValue] = useState("");
  const refresh = () => { qc.invalidateQueries({ queryKey: ["data-alerts"] }); qc.invalidateQueries({ queryKey: ["data-plan"] }); };
  const add = useMutation({ mutationFn: () => dataPlan.addAlert(kind, value), onSuccess: () => { setValue(""); refresh(); toast.success("Alert saved"); }, onError: (e) => toast.error(errText(e)) });
  const del = useMutation({ mutationFn: (id: string) => dataPlan.removeAlert(id), onSuccess: refresh, onError: (e) => toast.error(errText(e)) });
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Alerts <span className="text-sm font-normal text-muted-foreground">({alerts.length} of {limit})</span></h3>
      <p className="text-xs text-muted-foreground">One email a day when a new round matches. Follow an investor or company from its profile.</p>
      {alerts.length > 0 && (
        <ul className="divide-y text-sm">
          {alerts.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 min-h-10">
              <span><Badge variant="outline" className="mr-2">{KIND_LABEL[a.kind]}</Badge>{a.label}{a.lead_only ? " (when it leads)" : ""}</span>
              <Button variant="ghost" className="h-10" onClick={() => del.mutate(a.id)} aria-label={`Remove alert ${a.label}`}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      {alerts.length < limit && (
        <div className="flex flex-col sm:flex-row gap-2">
          <select className={SELECT} value={kind} onChange={(e) => { setKind(e.target.value as "sector" | "country"); setValue(""); }} aria-label="Alert on">
            <option value="sector">Sector</option><option value="country">Country</option>
          </select>
          <select className={`${SELECT} flex-1`} value={value} onChange={(e) => setValue(e.target.value)} aria-label="Which">
            <option value="">Choose…</option>
            {kind === "sector" ? SECTORS.map((s) => <option key={s} value={s}>{s}</option>) : COUNTRIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
          <Button className="h-10" disabled={!value || add.isPending} onClick={() => add.mutate()}>Add alert</Button>
        </div>
      )}
    </div>
  );
}

function Export({ limit, used }: { limit: number; used: number }) {
  const qc = useQueryClient();
  const [since, setSince] = useState("");
  const [country, setCountry] = useState("");
  const [sector, setSector] = useState("");
  const run = useMutation({
    mutationFn: () => dataPlan.export({ since, country, sector, max: Math.min(500, limit - used) }),
    onSuccess: (r) => {
      downloadCsv(`funding-rounds-${nairobiDay()}.csv`, toCsv(r.rows));
      toast.success(`${r.count} rounds exported · ${r.left} rows left this month`);
      qc.invalidateQueries({ queryKey: ["data-plan"] });
    },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">CSV export <span className="text-sm font-normal text-muted-foreground">({used} of {limit} rows used this month)</span></h3>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <Input type="date" value={since} onChange={(e) => setSince(e.target.value)} className="h-10" aria-label="From date" />
        <select className={SELECT} value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
          <option value="">All countries</option>{COUNTRIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        <select className={SELECT} value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
          <option value="">All sectors</option>{SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <Button className="h-10" disabled={run.isPending || used >= limit} onClick={() => run.mutate()}>Download CSV</Button>
      </div>
      <p className="text-xs text-muted-foreground">Newest first, up to 500 rows a file, every row with its sources.</p>
    </div>
  );
}

function Seats({ seats, emails }: { seats: number; emails: string[] }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const m = useMutation({
    mutationFn: ({ e, add }: { e: string; add: boolean }) => dataPlan.seat(e, add),
    onSuccess: () => { setEmail(""); qc.invalidateQueries({ queryKey: ["data-plan"] }); },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Seats <span className="text-sm font-normal text-muted-foreground">({emails.length + 1} of {seats})</span></h3>
      <p className="text-xs text-muted-foreground">Add a colleague's email; the seat works once they sign in with it.</p>
      <ul className="text-sm divide-y">
        {emails.map((e) => (
          <li key={e} className="flex justify-between items-center min-h-10">{e}
            <Button variant="ghost" className="h-10" onClick={() => m.mutate({ e, add: false })}>Remove</Button></li>
        ))}
      </ul>
      {emails.length + 1 < seats && (
        <div className="flex gap-2">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@fund.com" className="h-10" />
          <Button className="h-10" disabled={!/^\S+@\S+\.\S+$/.test(email) || m.isPending} onClick={() => m.mutate({ e: email, add: true })}>Add</Button>
        </div>
      )}
    </div>
  );
}

function ApiKeys() {
  const qc = useQueryClient();
  const { data: keys = [] } = useQuery({ queryKey: ["data-api-keys"], queryFn: dataPlan.keys });
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const make = useMutation({
    mutationFn: () => dataPlan.createKey(name.trim()),
    onSuccess: (r) => { setFresh(r.key); setName(""); qc.invalidateQueries({ queryKey: ["data-api-keys"] }); },
    onError: (e) => toast.error(errText(e)),
  });
  const revoke = useMutation({ mutationFn: (id: string) => dataPlan.revokeKey(id), onSuccess: () => qc.invalidateQueries({ queryKey: ["data-api-keys"] }), onError: (e) => toast.error(errText(e)) });
  const base = `${supabaseUrl}/functions/v1/data-api`;
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">API keys</h3>
      <p className="text-xs text-muted-foreground break-all">Read-only. Reference: <a href={`${base}/v1/openapi.json`} target="_blank" rel="noopener noreferrer" className="underline">{base}/v1/openapi.json</a></p>
      {fresh && (
        <div className="rounded-md border border-primary p-3 space-y-2 text-sm">
          <p className="font-semibold">Copy this key now — it won't be shown again.</p>
          <code className="block break-all text-xs bg-muted p-2 rounded">{fresh}</code>
          <div className="flex gap-2">
            <Button className="h-10" onClick={() => navigator.clipboard?.writeText(fresh).then(() => toast.success("Copied"))}>Copy</Button>
            <Button variant="outline" className="h-10" onClick={() => setFresh(null)}>Done</Button>
          </div>
        </div>
      )}
      <ul className="divide-y text-sm">
        {keys.map((k) => (
          <li key={k.id} className="flex justify-between items-center gap-2 min-h-10">
            <span>{k.name} <code className="text-xs text-muted-foreground">{k.prefix}…</code>
              <span className="text-xs text-muted-foreground"> · {k.last_used_at ? `used ${k.last_used_at.slice(0, 10)}` : "not used yet"}</span></span>
            <Button variant="ghost" className="h-10" onClick={() => revoke.mutate(k.id)}>Revoke</Button>
          </li>
        ))}
      </ul>
      {keys.length < 5 && (
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Key name, e.g. CRM sync" className="h-10" />
          <Button className="h-10" disabled={!name.trim() || make.isPending} onClick={() => make.mutate()}>Make a key</Button>
        </div>
      )}
    </div>
  );
}

export function DataPlanPanel() {
  const { data: plan } = useQuery({ queryKey: ["data-plan"], queryFn: dataPlan.get, staleTime: 60_000 });
  if (!plan) return null;
  return (
    <Card className="p-4 space-y-5" id="alerts" data-testid="data-plan">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-lg">{plan.plan ?? "Alerts and exports"}</h2>
        {plan.plan && plan.ends_at && <span className="text-xs text-muted-foreground">until {plan.ends_at.slice(0, 10)}{plan.is_owner === false ? " · a seat on a colleague's plan" : ""}</span>}
      </div>
      <Alerts limit={plan.alerts_limit} />
      {plan.export_limit > 0
        ? <Export limit={plan.export_limit} used={plan.export_used} />
        : <p className="text-sm text-muted-foreground">CSV exports, more alerts and team seats come with a Market plan. <Link to="/credits" className="underline">See plans</Link></p>}
      {plan.api && <ApiKeys />}
      {plan.is_owner && plan.seats > 1 && <Seats seats={plan.seats} emails={plan.seat_emails ?? []} />}
    </Card>
  );
}

/** "Follow" on an investor or company profile: an alert for its new rounds. */
export function FollowButton({ kind, id, leadOnly }: { kind: "investor" | "company"; id: string; leadOnly?: boolean }) {
  const qc = useQueryClient();
  const { data: alerts } = useQuery({ queryKey: ["data-alerts"], queryFn: dataPlan.alerts, staleTime: 60_000 });
  const mine = alerts?.find((a) => a.kind === kind && a.value === id);
  const m = useMutation({
    mutationFn: () => (mine ? dataPlan.removeAlert(mine.id) : dataPlan.addAlert(kind, id, !!leadOnly).then(() => undefined)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["data-alerts"] }); qc.invalidateQueries({ queryKey: ["data-plan"] });
      toast.success(mine ? "No more emails for this one" : "You'll get an email when it has a new round");
    },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <Button variant={mine ? "outline" : "secondary"} className="h-10" disabled={m.isPending || !alerts} onClick={() => m.mutate()} data-testid="follow">
      {mine ? "Following — stop" : "Follow new rounds"}
    </Button>
  );
}
