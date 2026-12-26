// ── Market › Leads: who sets the terms in my space? (docs/MARKET_VISUAL_PLAN.md, Tab 2) ──
// Same layout and filter bar as Pulse. Tiles, the lead ranking (bars split by stage once
// stage passes its bar), breakdowns three to a row (four on phones, then "Show n more"),
// then lists: most active this quarter, new leads, gone quiet. Tapping a fund opens its led
// rounds in Deals; tapping a country, sector or stage focuses the tab. Nothing is compared
// with the year before: our sources changed, and a change would show our reading, not the market.
import "@/styles/pulse.css";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2 } from "@/components/icons";
import { ExplorerFilters } from "@/components/market-intel/ExplorerFilters";
import { trackEvent } from "@/lib/funnel";
import { clean, filtersFromParams, paramsWithFilters, roundDate, usd, type Filters } from "@/lib/market-explorer";
import { estNote, pct, quarterLabel, type PulseQuarter, type Readiness } from "@/lib/market-pulse";
import {
  leadsApi, leadsReadiness, LEAD_STAGES, rankingTakeaway, STAGE_MEMBERS, TYPE_LABEL, type LeadRef, type Leads,
} from "@/lib/market-leads";
import { ChartFrame } from "./ChartFrame";
import { FocusChips } from "./PulseTab";
import { ShareChart } from "./PulseCharts";
import { HeatGrid, PeriodBars, Ranking, SizeDots } from "./LeadsCharts";
import { LeadBubbles, TYPE_GROUP } from "./Visuals";

const PHONE_FIRST = 4;

export function LeadsTab() {
  const [params, setParams] = useSearchParams();
  const f = useMemo(() => filtersFromParams(params), [params]);
  const [investorName, setInvestorName] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const key = useMemo(() => { const { from: _a, to: _b, exits: _c, sort: _d, ...rest } = clean(f); return rest; }, [f]);
  const { data: l, isLoading, isFetching, error } = useQuery({
    queryKey: ["market-leads", key], queryFn: () => leadsApi.get(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData,
  });
  useEffect(() => { trackEvent("market_leads", { filters: Object.keys(key).length }); }, [key]);

  const set = (next: Filters) => setParams((cur) => { const n = paramsWithFilters(cur, clean(next)); n.set("tab", "leads"); return n; }, { replace: true });
  const focus = (next: Filters, what: string) => { trackEvent("market_focus", { what: `leads:${what}` }); set(next); };
  const dealsFor = (slug: string) => {
    const n = paramsWithFilters(new URLSearchParams(), clean({ ...f, investor: slug, lead_only: true, from: shift(l?.today, -365) }));
    n.set("tab", "deals");
    return `/market-intelligence?${n.toString()}`;
  };

  if (isLoading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (error || !l) return <Card className="p-6 text-sm text-muted-foreground">We couldn't load the leads just now. Try again in a minute.</Card>;

  const ready = leadsReadiness(l);
  const t = l.tiles;

  // ── Breakdowns, ready ones first ───────────────────────────────────────────
  const breakdowns: { id: string; node: ReactNode; wide?: boolean }[] = [];
  const conc = l.concentration.filter((c) => c.slots > 0);
  if (conc.length) {
    const last = conc[conc.length - 1];
    breakdowns.push({ id: "concentration", node: (
      <ChartFrame id="leads-concentration" question="How concentrated is leading?" n={last.slots}
        takeaway={`In ${last.year} the 5 busiest leads held ${pct(last.top5 / last.slots)} of the ${last.slots} leads, across ${last.leads} funds.`}
        how="Each year: the share of all leads (a fund leading a round) held by that year's 5 busiest leads. A low share means many funds each lead a few rounds. Years before 2022 have thin coverage and aren't shown."
        table={{ head: ["Year", "Leads", "Funds", "Top 5", "Top 5 share"], rows: conc.map((c) => [c.year, c.slots, c.leads, c.top5, pct(c.top5 / c.slots)]) }}>
        <PeriodBars kind="share" label="Top 5 share" rows={conc.map((c) => ({ period: String(c.year), value: Math.round((c.top5 / c.slots) * 1000) / 10, n: c.top5, of: c.slots }))} />
      </ChartFrame>
    ) });
  }
  if (l.sizes.length) breakdowns.push({ id: "sizes", wide: true, node: (
    <ChartFrame id="leads-sizes" question="What size rounds does each fund lead?" n={l.sizes.reduce((s, r) => s + r.amounts.length, 0)}
      takeaway={(() => { const m = l.sizes.filter((r) => r.median != null && r.amounts.length >= 3).sort((a, b) => (b.median ?? 0) - (a.median ?? 0))[0]; return m ? `${m.name} leads the largest rounds of these funds: median ${usd(m.median)} (${m.amounts.length} rounds).` : null; })()}
      how="The rounds each of the busiest leads led in the last 2 years, where an amount was published, on a log scale from $100K to $500M. The bar is the median."
      table={{ head: ["Fund", "Led (2 years)", "With an amount", "Median"], rows: l.sizes.map((r) => [r.name, r.led, r.amounts.length, usd(r.median)]) }}>
      <SizeDots rows={l.sizes} dealsFor={dealsFor} />
    </ChartFrame>
  ) });
  if (l.by_country.columns.length && l.by_country.rows.length) breakdowns.push({ id: "countries", wide: true, node: (
    <ChartFrame id="leads-countries" question="Where does each fund lead?" n={t.slots}
      how="Rounds each of the 10 busiest leads led in the last 12 months, by the company's home country (the 8 busiest countries; 5 on phones). Tap a country to focus the tab on it."
      table={{ head: ["Fund", ...l.by_country.columns.map((c) => c.label)], rows: l.by_country.rows.map((r) => [r.name, ...r.cells]) }}>
      <HeatGrid grid={l.by_country} dealsFor={dealsFor} active={f.country} onColumn={(c) => focus({ ...f, country: c }, "country")} />
    </ChartFrame>
  ) });
  if (l.by_sector.columns.length && l.by_sector.rows.length) breakdowns.push({ id: "sectors", wide: true, node: (
    <ChartFrame id="leads-sectors" question="Which sectors does each fund lead in?" n={t.slots}
      how="Rounds each of the 10 busiest leads led in the last 12 months, by the company's sectors (the 8 busiest; 5 on phones). A company in two sectors counts in both. Tap a sector to focus the tab on it."
      table={{ head: ["Fund", ...l.by_sector.columns.map((c) => c.label)], rows: l.by_sector.rows.map((r) => [r.name, ...r.cells]) }}>
      <HeatGrid grid={l.by_sector} dealsFor={dealsFor} active={f.sector} onColumn={(s) => focus({ ...f, sector: s }, "sector")} />
    </ChartFrame>
  ) });
  breakdowns.push({ id: "new", node: (
    <ChartFrame id="leads-new" question="How many funds led for the first time?" n={l.quarters.reduce((s, q) => s + q.new_leads, 0)}
      takeaway="First lead in our records. Our older years are thinner, so recent quarters include funds that led before we were reading."
      how="Funds whose first lead in this space, in our records, fell in each quarter. As older years fill in, some of these move back."
      table={{ head: ["Quarter", "Funds leading for the first time"], rows: l.quarters.map((q) => [quarterLabel(q.quarter), q.new_leads]) }}>
      <PeriodBars kind="count" label="First lead in our records" rows={l.quarters.map((q) => ({ period: quarterLabel(q.quarter).replace(" 20", " '"), value: q.new_leads }))} />
    </ChartFrame>
  ) });
  if (ready.stage.ok) breakdowns.push({ id: "stage", node: <PerStage l={l} f={f} focus={focus} dealsFor={dealsFor} /> });
  if (ready.type.ok) breakdowns.push({ id: "type", node: <ByType l={l} /> });
  if (ready.base.ok) {
    const qs: PulseQuarter[] = l.quarters.map((q) => ({ quarter: q.quarter, rounds: q.with_lead, lead: q.lead, stage: {}, instrument: {}, size: {}, first_time: 0, equity_usd: 0, debt_usd: 0, exits: 0 }));
    breakdowns.push({ id: "base", node: (
      <ChartFrame id="leads-base" question="Are leads based in Africa or abroad?" n={l.fill.led_rounds}
        how="Of rounds with a named lead, the share where any lead is based in Africa, per quarter. Grey: the lead's home country isn't known yet."
        table={{ head: ["Quarter", "Rounds with a lead", "Led from Africa", "Led from abroad"], rows: l.quarters.map((q) => [quarterLabel(q.quarter), q.with_lead, q.lead["African lead"] ?? 0, q.lead["Foreign lead"] ?? 0]) }}>
        <ShareChart kind="lead" quarters={qs} onFocus={() => undefined} />
      </ChartFrame>
    ) });
  }
  const small = breakdowns.filter((b) => !b.wide), wide = breakdowns.filter((b) => b.wide);
  // Phones show these first four (small charts first, then the grids).
  const order = [...small, ...wide];
  const waiting = ([["stage", "Top leads per stage"], ["type", "Leads by investor type"], ["base", "Led from Africa or abroad"]] as const).filter(([k]) => !ready[k].ok);

  return (
    <div className="space-y-6 pulse-viz" data-testid="leads" aria-busy={isFetching}>
      <ExplorerFilters f={f} set={set} investorName={investorName} setInvestorName={setInvestorName} pulse />
      <FocusChips f={f} set={set} clearInvestor={() => setInvestorName(null)} investorName={investorName} />
      <p className="text-sm text-muted-foreground">Leads named in the article, last 12 months, startup rounds. A fund's vehicles count as the fund.</p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="leads-tiles">
        <Tile label="Funds that led a round" value={t.leads.toLocaleString()} note={`${t.slots} leads in ${t.with_lead} rounds`} />
        <Tile label="Rounds with a named lead" value={pct(t.rounds ? t.with_lead / t.rounds : 0)} note={`${t.with_lead} of ${t.rounds} rounds`} />
        <Tile label="Top 5 leads' share" value={pct(t.slots ? t.top5_slots / t.slots : 0)} note={`${t.top5_slots} of ${t.slots} leads`} />
        <Tile label={`First lead in our records, ${t.year}`} value={t.new_this_year.toLocaleString()} note="Includes funds that led before our records begin" />
      </div>

      {l.ranking.length >= 3 && (
        <ChartFrame id="leads-bubbles" question="Who are the lead investors, and what kind are they?" n={t.with_lead}
          takeaway={rankingTakeaway(l)}
          how="One bubble per fund that led a round in the last 12 months, as the article names the lead (co-leads each count), sized by rounds led. Colour is the kind of investor; grey where we don't know it yet. Fund vehicles count as their fund. Tap a bubble for the fund's profile."
          table={{ head: ["Fund", "Rounds led", "Kind of investor"], rows: l.ranking.map((r) => [r.name, r.rounds, (TYPE_GROUP[r.type] ?? TYPE_GROUP.other).label]) }}>
          <LeadBubbles rows={l.ranking.slice(0, 30)} />
        </ChartFrame>
      )}

      <ChartFrame id="leads-ranking" question="Who led the most rounds?" n={t.with_lead} takeaway={rankingTakeaway(l)}
        how={`Rounds each fund led in the last 12 months, where the article names it as lead (co-leads each count). ${ready.stage.ok ? "Each bar is split by the round's stage." : "Bars split by stage once 80% of led rounds have a stage."} Tap a fund to see its rounds.${estNote(l.fill.stage_est)}`}
        table={{ head: ["Fund", "Rounds led", "Dollars disclosed", ...LEAD_STAGES, "Not stated"], rows: l.ranking.map((r) => [r.name, r.rounds, usd(r.usd), ...LEAD_STAGES.map((s) => r.stages[s] ?? 0), r.stages["Not stated"] ?? 0]) }}>
        {l.ranking.length ? <Ranking rows={l.ranking} split={ready.stage.ok} dealsFor={dealsFor} /> : <p className="text-sm text-muted-foreground">No round with a named lead for these filters.</p>}
      </ChartFrame>

      {/* Small charts three to a row, then the grids and size dots two to a row. Phones: the
          first four in this order, then "Show n more signals". */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {small.map((b) => (
          <div key={b.id} id={`leads-${b.id}`} className={!more && order.indexOf(b) >= PHONE_FIRST ? "hidden md:block" : ""}>{b.node}</div>
        ))}
        {waiting.length > 0 && (
          <Card className={`p-4 space-y-3 ${!more && order.length >= PHONE_FIRST ? "hidden md:block" : ""}`} data-testid="leads-waiting">
            <h3 className="font-semibold">Coming as the data fills</h3>
            <p className="text-sm text-muted-foreground">We are recording stages, investor types and where funds are based. These views appear when enough leads have them.</p>
            <ul className="space-y-3">{waiting.map(([k, name]) => <WaitRow key={k} name={name} r={ready[k]} />)}</ul>
          </Card>
        )}
      </div>
      {wide.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {wide.map((b) => (
            <div key={b.id} id={`leads-${b.id}`} className={!more && order.indexOf(b) >= PHONE_FIRST ? "hidden md:block" : ""}>{b.node}</div>
          ))}
        </div>
      )}
      {!more && breakdowns.length + (waiting.length ? 1 : 0) > PHONE_FIRST && (
        <Button variant="outline" className="w-full h-11 md:hidden" onClick={() => setMore(true)} data-testid="leads-more">
          Show {breakdowns.length - PHONE_FIRST + (waiting.length ? 1 : 0)} more signals
        </Button>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <RefList id="leads-quarter" title={`Most active this quarter`} rows={l.this_quarter} dealsFor={dealsFor} empty="No leads yet this quarter."
          detail={(r) => `${r.rounds} ${r.rounds === 1 ? "round" : "rounds"}`} />
        <RefList id="leads-newlist" title="New leads (12 months)" rows={l.new_leads} dealsFor={dealsFor} empty="No new leads in 12 months."
          detail={(r) => `First: ${(r as Leads["new_leads"][number]).company ?? "a round"} · ${roundDate((r as Leads["new_leads"][number]).first)}`} />
        <RefList id="leads-quiet" title="Gone quiet" rows={l.gone_quiet} dealsFor={(slug) => dealsForAll(f, slug)} empty="No fund that led twice has gone quiet."
          detail={(r) => `${r.rounds} led · last ${roundDate((r as Leads["gone_quiet"][number]).last)}`} note="Led at least twice, nothing in 12 months." />
      </div>
    </div>
  );
}

const shift = (day: string | null | undefined, days: number) => {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
};
/** A fund's led rounds in Deals, all years (for gone-quiet funds). */
function dealsForAll(f: Filters, slug: string) {
  const n = paramsWithFilters(new URLSearchParams(), clean({ ...f, investor: slug, lead_only: true }));
  n.set("tab", "deals");
  return `/market-intelligence?${n.toString()}`;
}

function Tile({ label, value, note, change }: { label: string; value: string; note?: string; change?: string | null }) {
  return (
    <Card className="p-3 sm:p-4 min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums mt-1">{value}</p>
      {change && <p className="text-xs font-medium mt-1">{change}</p>}
      {note && <p className="text-xs text-muted-foreground mt-1">{note}</p>}
    </Card>
  );
}

function WaitRow({ name, r }: { name: string; r: Readiness }) {
  return (
    <li className="space-y-1">
      <div className="flex justify-between text-sm"><span>{name}</span><span className="tabular-nums text-muted-foreground">{pct(r.share)} of {pct(r.bar)}</span></div>
      <div className="h-2 rounded-full bg-muted overflow-hidden" role="progressbar" aria-label={name} aria-valuenow={Math.round(r.share * 100)} aria-valuemin={0} aria-valuemax={Math.round(r.bar * 100)}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (r.share / r.bar) * 100)}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">{r.why}</p>
    </li>
  );
}

function RefList({ id, title, rows, dealsFor, detail, empty, note }: {
  id: string; title: string; rows: LeadRef[]; dealsFor: (slug: string) => string; detail: (r: LeadRef) => string; empty: string; note?: string;
}) {
  return (
    <Card className="p-4 space-y-2" id={id} data-testid={id}>
      <h3 className="font-semibold">{title}</h3>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.slug}>
              <Link to={dealsFor(r.slug)} className="min-h-12 flex flex-col justify-center text-sm hover:bg-muted rounded px-1">
                <span className="font-medium truncate">{r.name}</span>
                <span className="text-xs text-muted-foreground truncate">{detail(r)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ── Shown once their data passes the bar ─────────────────────────────────────
function PerStage({ l, f, focus, dealsFor }: { l: Leads; f: Filters; focus: (f: Filters, what: string) => void; dealsFor: (slug: string) => string }) {
  return (
    <ChartFrame id="leads-stage" question="Who leads at each stage?" n={l.fill.led_rounds}
      how={`Top 5 leads per stage in the last 12 months. Pre-Series A counts as Seed; Series B, C, D and growth rounds are Series B+. Tap a stage to focus the tab on it.${estNote(l.fill.stage_est)}`}
      table={{ head: ["Stage", "Fund", "Rounds led"], rows: LEAD_STAGES.flatMap((s) => (l.per_stage[s] ?? []).map((r) => [s, r.name, r.rounds])) }}>
      <div className="grid grid-cols-2 gap-3">
        {LEAD_STAGES.map((s) => (
          <div key={s} className="min-w-0">
            <button type="button" className="min-h-10 text-sm font-semibold hover:underline" onClick={() => focus({ ...f, stage: STAGE_MEMBERS[s] }, `stage:${s}`)}>{s}</button>
            <ol className="text-xs space-y-0.5">
              {(l.per_stage[s] ?? []).map((r) => <li key={r.slug}><Link to={dealsFor(r.slug)} className="flex justify-between gap-1 min-h-8 items-center hover:underline"><span className="truncate">{r.name}</span><span className="tabular-nums text-muted-foreground">{r.rounds}</span></Link></li>)}
              {!(l.per_stage[s] ?? []).length && <li className="text-muted-foreground">None yet</li>}
            </ol>
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

function ByType({ l }: { l: Leads }) {
  const rows = Object.entries(l.by_type).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((s, [, n]) => s + n, 0);
  const max = Math.max(1, ...rows.map(([, n]) => n));
  return (
    <ChartFrame id="leads-type" question="What kind of investors lead?" n={total}
      how="Leads in the last 12 months by the lead's type. Types come from the fund's name and website, and from the articles; 'Not known yet' are still to be typed."
      table={{ head: ["Type", "Leads", "Share"], rows: rows.map(([k, n]) => [TYPE_LABEL[k] ?? k, n, pct(n / total)]) }}>
      <ul className="space-y-1">
        {rows.map(([k, n]) => (
          <li key={k} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 min-h-8 text-sm">
            <span className="truncate">{TYPE_LABEL[k] ?? k}</span>
            <span className="h-3 rounded-sm" style={{ width: `${(n / max) * 100}%`, background: k === "unknown" ? "var(--pv-none)" : "var(--pv-1)" }} />
            <span className="tabular-nums text-xs text-muted-foreground">{pct(n / total)}</span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}

