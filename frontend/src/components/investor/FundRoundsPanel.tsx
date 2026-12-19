// ── Investor dashboard: "Your rounds in our data" (claimed funds only) ───────
// The fund confirms the rounds it was in ("confirmed by the fund" on company pages),
// reports one that is wrong, or adds one we don't have (with a public link; a person
// checks it before it goes in). Give to get: 5 confirmed or 2 added in 90 days → Market
// Pro free for 30 days, renewed while the fund keeps contributing (give_to_get_grant).
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/lib/supabase";
import { companyHref } from "@/lib/profile-links";
import { usd } from "@/lib/investor-insights";
import { COUNTRIES } from "@/lib/investor-agent";
import { trust, type FundRound } from "@/lib/data-trust";
import { nairobiDay } from "@/lib/tz";
import { ReportError } from "@/components/market-intel/ReportError";

const errText = (e: unknown) => (e instanceof Error && !/PGRST|violates|JWT|syntax/.test(e.message) ? e.message : "That didn't work. Check the fields and try again.");
const SELECT = "h-10 rounded-md border bg-background px-2 text-sm";
const STAGE_OPTIONS = ["Pre-Seed", "Seed", "Series A", "Series B", "Series C", "Series D+", "Growth", "Bridge", "Debt", "Grant"];

function Row({ r }: { r: FundRound }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => trust.confirm(r.deal_id, r.investor_id, !r.confirmed),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fund-my-rounds"] }),
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <li className="py-2 flex flex-col sm:flex-row sm:items-center gap-2 text-sm">
      <div className="flex-1 min-w-0">
        <Link to={companyHref(r.company_slug)} className="font-medium hover:underline">{r.company}</Link>
        <span className="text-muted-foreground"> · {r.stage ?? "round"} · {usd(r.amount_usd)} · {r.date ?? "date not known"} · {r.role.replace("_", " ")}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <ReportError kind="deal" id={r.deal_id} label={`${r.company}, ${r.stage ?? "round"}`} compact />
        <Button variant={r.confirmed ? "outline" : "default"} className="h-10" disabled={m.isPending} onClick={() => m.mutate()}>
          {r.confirmed ? "Confirmed — undo" : "We were in this round"}
        </Button>
      </div>
    </li>
  );
}

function AddRound({ funds }: { funds: { id: string; name: string }[] }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ investor: funds[0]?.id ?? "", company: "", date: "", stage: "", amount: "", currency: "USD", role: "participant", country: "", source: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const ready = f.investor && f.company.trim().length >= 2 && f.date && /^https?:\/\/\S+\.\S+/.test(f.source.trim());
  const m = useMutation({
    mutationFn: () => trust.submitRound({ ...f, amount: f.amount ? Number(f.amount) : null }),
    onSuccess: () => {
      toast.success("Thank you — a person will check it against the link");
      setF({ ...f, company: "", date: "", stage: "", amount: "", source: "" });
      qc.invalidateQueries({ queryKey: ["fund-submissions"] });
    },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <div className="space-y-2 border-t pt-3">
      <h3 className="font-semibold text-sm">Add a round we don't have</h3>
      <p className="text-xs text-muted-foreground">Give a public link that shows it (your announcement, portfolio page or an article). We check it before it goes in, and it cites that link.</p>
      <div className="grid sm:grid-cols-2 gap-2">
        {funds.length > 1 && <select className={SELECT} value={f.investor} onChange={set("investor")} aria-label="Fund">{funds.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
        <Input value={f.company} onChange={set("company")} maxLength={120} placeholder="Company" className="h-10" />
        <Input type="date" value={f.date} max={nairobiDay()} onChange={set("date")} className="h-10" aria-label="Date announced" />
        <select className={SELECT} value={f.stage} onChange={set("stage")} aria-label="Round"><option value="">Round (if known)</option>{STAGE_OPTIONS.map((s) => <option key={s}>{s}</option>)}</select>
        <select className={SELECT} value={f.role} onChange={set("role")} aria-label="Your role">
          <option value="lead">We led</option><option value="participant">We joined</option><option value="follow_on">Follow-on</option>
          <option value="debt_provider">We lent</option><option value="grant_maker">We gave a grant</option>
        </select>
        <div className="flex gap-2">
          <Input type="number" min={0} value={f.amount} onChange={set("amount")} placeholder="Round size (optional)" className="h-10" />
          <select className={`${SELECT} w-24`} value={f.currency} onChange={set("currency")} aria-label="Currency">{["USD", "EUR", "GBP", "KES", "NGN", "ZAR", "EGP", "GHS"].map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <select className={SELECT} value={f.country} onChange={set("country")} aria-label="Company country"><option value="">Company country</option>{COUNTRIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        <Input value={f.source} onChange={set("source")} placeholder="Link: https://…" className="h-10 sm:col-span-2" />
      </div>
      <Button className="h-10" disabled={!ready || m.isPending} onClick={() => m.mutate()}>Send for checking</Button>
    </div>
  );
}

export function FundRoundsPanel() {
  const { data: funds = [] } = useQuery({
    queryKey: ["my-claimed-funds"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];
      const { data } = await supabase.from("investors").select("id, name").eq("claimed_by", user.id);
      return (data ?? []) as { id: string; name: string }[];
    },
    staleTime: 300_000,
  });
  const { data = [] } = useQuery({ queryKey: ["fund-my-rounds"], queryFn: trust.myRounds, staleTime: 60_000, enabled: funds.length > 0 });
  const { data: subs = [] } = useQuery({ queryKey: ["fund-submissions"], queryFn: trust.mySubmissions, enabled: funds.length > 0 });
  const [n, setN] = useState(20);
  if (!funds.length) return null;
  const confirmed = data.filter((r) => r.confirmed).length;
  return (
    <Card className="p-4 space-y-3" data-testid="fund-rounds">
      <h2 className="font-semibold">Your rounds in our data</h2>
      <p className="text-sm text-muted-foreground">
        {confirmed} of {data.length} confirmed. Confirmed rounds show "confirmed by the fund" on company pages.
        Confirm 5 rounds or add 2 that we approve within 90 days and your team gets Market Pro free for 30 days, renewed while you keep going.
      </p>
      <ul className="divide-y">{data.slice(0, n).map((r) => <Row key={`${r.deal_id}:${r.investor_id}`} r={r} />)}</ul>
      {data.length > n && <Button variant="outline" className="h-10 w-full" onClick={() => setN(n + 20)}>Show 20 more ({data.length - n} left)</Button>}
      <AddRound funds={funds} />
      {subs.length > 0 && (
        <div className="space-y-1 border-t pt-3">
          <h3 className="font-semibold text-sm">Rounds you sent</h3>
          <ul className="text-sm divide-y">
            {subs.slice(0, 20).map((s) => (
              <li key={s.id} className="py-2 flex flex-wrap justify-between gap-2">
                <span>{s.company_name} · {s.stage ?? "round"} · {s.round_date}</span>
                <span><Badge variant={s.status === "approved" ? "default" : "outline"}>{s.status === "pending" ? "being checked" : s.status}</Badge>
                  {s.decision_note && <span className="text-xs text-muted-foreground ml-2">{s.decision_note}</span>}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
