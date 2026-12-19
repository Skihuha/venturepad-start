// ── Investor profile: what its rounds show ───────────────────────────────────
// Status (active / slowing / quiet), round sizes it joined (with n), follow-on rate,
// who it follows and who follows it, portfolio outcomes and fund vehicles. Built on the
// server from published rounds (lib/investor-insights.ts); every count opens to names.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Info } from "@/components/icons";
import { investorHref, companyHref } from "@/lib/profile-links";
import { insights, rate, STATUS_LABEL, usd, type PeerRef, type InvestorInsights as InsightData } from "@/lib/investor-insights";
import { explorer, roundDate, ROLE_LABEL } from "@/lib/market-explorer";
import { trackEvent } from "@/lib/funnel";

type CoInvestor = InsightData["co_investors"][number];

/** One co-investor; opening it lists the rounds the two were in together. */
function CoInvestorRow({ me, c }: { me: string; c: CoInvestor }) {
  const [open, setOpen] = useState(false);
  const { data: rounds, isLoading } = useQuery({
    queryKey: ["shared-rounds", me, c.id], queryFn: () => explorer.sharedRounds(me, c.id), enabled: open, staleTime: 10 * 60_000,
  });
  return (
    <li className="py-1">
      <div className="flex items-center justify-between gap-2">
        <Link to={investorHref(c.slug)} className="hover:underline truncate min-h-10 flex items-center font-medium">{c.name}</Link>
        <button type="button" aria-expanded={open} className="shrink-0 min-h-10 px-2 text-sm text-muted-foreground underline tabular-nums"
          onClick={() => { if (!open) trackEvent("market_coinvest", {}); setOpen(!open); }}>
          {c.rounds} {c.rounds === 1 ? "round" : "rounds"}{c.you_led ? ` · this one led ${c.you_led}` : ""}{c.they_led ? ` · they led ${c.they_led}` : ""}
        </button>
      </div>
      {open && (
        <ul className="ml-3 border-l pl-3 space-y-1 text-sm">
          {isLoading && <li className="text-muted-foreground">Loading…</li>}
          {rounds?.map((r) => (
            <li key={r.id}>
              <Link to={`/market-intelligence?tab=deals&round=${r.id}`} className="underline">{r.company}</Link>
              <span className="text-muted-foreground"> · {r.stage ?? "round"} · {roundDate(r.date)}{r.amount_usd != null ? ` · ${usd(r.amount_usd)}` : ""}
                {" · "}this one: {ROLE_LABEL[r.a_role] ?? r.a_role}, {c.name}: {ROLE_LABEL[r.b_role] ?? r.b_role}</span>
            </li>
          ))}
          {rounds && rounds.length === 0 && <li className="text-muted-foreground">No published round left with both.</li>}
        </ul>
      )}
    </li>
  );
}

function Names({ rows, count }: { rows: (PeerRef & { times?: number; rounds?: number })[]; count: (r: PeerRef & { times?: number; rounds?: number }) => number }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex justify-between gap-2">
          <Link to={investorHref(r.slug)} className="hover:underline truncate min-h-10 flex items-center">{r.name}</Link>
          <span className="tabular-nums text-muted-foreground shrink-0 flex items-center">{count(r)}×</span>
        </li>
      ))}
    </ul>
  );
}

export function InvestorInsights({ investorId }: { investorId: string }) {
  const { data: q } = useQuery({ queryKey: ["investor-insights", investorId], queryFn: () => insights.investor(investorId), staleTime: 10 * 60_000 });
  if (!q) return null;
  const st = STATUS_LABEL[q.status];
  const fo = q.follow_on ? rate(q.follow_on.raised, q.follow_on.n) : null;
  const local = q.per_year.reduce((a, y) => a + y.local, 0), foreign = q.per_year.reduce((a, y) => a + y.foreign, 0);

  return (
    <section aria-labelledby="insights-h" className="space-y-3">
      <h2 id="insights-h" className="font-semibold">What its rounds show</h2>
      {q.is_vehicle_of && (
        <p className="text-sm">A fund of <Link className="underline" to={investorHref(q.is_vehicle_of.slug)}>{q.is_vehicle_of.name}</Link>; these numbers are the firm's.</p>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Pace</p>
          <p className="text-lg font-bold mt-1">{st.label}</p>
          <p className="text-xs text-muted-foreground">{q.rounds_90d} rounds in 90 days · {q.rounds_12m} in 12 months</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Round size joined</p>
          <p className="text-lg font-bold mt-1">{q.round_size?.n ? usd(q.round_size.median) : "–"}</p>
          <p className="text-xs text-muted-foreground">
            {q.round_size?.n ? `median, middle half ${usd(q.round_size.p25)}–${usd(q.round_size.p75)} · n = ${q.round_size.n}` : "no round with a known size"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Seed companies that raised again</p>
          <p className="text-lg font-bold mt-1">{fo ?? "–"}</p>
          <p className="text-xs text-muted-foreground">backed at seed since 2021, next round within 24 months</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Home vs abroad</p>
          <p className="text-lg font-bold mt-1">{local + foreign ? `${local} / ${foreign}` : "–"}</p>
          <p className="text-xs text-muted-foreground">rounds in its HQ country / elsewhere (where both are known)</p>
        </Card>
      </div>

      {(q.follows.length > 0 || q.followed_by.length > 0) && (
        <div className="grid md:grid-cols-2 gap-4">
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-2">Joins rounds led by</h3>
            {q.follows.length ? <Names rows={q.follows} count={(r) => r.times ?? 0} /> : <p className="text-sm text-muted-foreground">None on record.</p>}
          </Card>
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-2">Joins its rounds when it leads</h3>
            {q.followed_by.length ? <Names rows={q.followed_by} count={(r) => r.times ?? 0} /> : <p className="text-sm text-muted-foreground">None on record.</p>}
          </Card>
        </div>
      )}

      {q.co_investors.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold">Co-invests most with</h3>
          <p className="text-xs text-muted-foreground mb-2">Investors in the same rounds. Tap the count to see the rounds and who led.</p>
          <ul className="divide-y">{q.co_investors.slice(0, 10).map((c) => <CoInvestorRow key={c.id} me={investorId} c={c} />)}</ul>
        </Card>
      )}

      {q.outcomes.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold mb-2">Its companies afterwards</h3>
          <ul className="divide-y text-sm">
            {q.outcomes.slice(0, 20).map((o) => (
              <li key={o.company_id} className="py-2 flex flex-col sm:flex-row sm:justify-between gap-1">
                <span><Link to={companyHref(o.slug)} className="font-medium hover:underline">{o.name}</Link>
                  <span className="text-muted-foreground"> · {o.stage ?? "round"} {o.first_on?.slice(0, 4)}</span></span>
                <span className="text-muted-foreground">
                  {o.raised_again
                    ? `${o.next_stage ?? "Next round"} ${o.months_after != null ? `after ${Math.round(o.months_after)} months` : ""}${o.next_lead ? `, led by ${o.next_lead}` : ""}${o.came_back ? " · came back" : ""}`
                    : "no later round on record"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {q.vehicles.length > 0 && (
        <p className="text-sm"><span className="text-muted-foreground">Funds counted here: </span>
          {q.vehicles.map((v, i) => <span key={v.id}><Link to={investorHref(v.slug)} className="underline">{v.name}</Link>{i < q.vehicles.length - 1 ? ", " : ""}</span>)}
        </p>
      )}
      <p className="text-xs text-muted-foreground flex items-start gap-1">
        <Info className="h-3 w-3 mt-0.5 shrink-0" />
        From published rounds with a cited source, rebuilt nightly. Round size is the whole round, not this investor's cheque. <Badge variant="outline" className="ml-1">{st.hint}</Badge>
      </p>
    </section>
  );
}
