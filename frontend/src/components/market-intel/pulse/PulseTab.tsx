// ── Market › Funding trends (?tab=pulse; docs/MARKET_VISUAL_PLAN.md, Tab 1 and §9) ─
// In the order an investor asks: what changed (tiles, "What changed"), how much is raised
// each month and at which stage (stacked by stage, or the total with its 3-month average),
// the latest and largest rounds, then "Where is the money going?", "What kind of rounds?"
// and exits. The filter bar is the Deals one (same URL keys), so a space set here frames
// Deals too. Tapping a part of a breakdown focuses the whole tab on it, with a chip to undo.
// A breakdown shows only when its data passes its bar (lib/market-pulse.ts readiness()).
import "@/styles/pulse.css";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { ArrowRight, Loader2, TrendingDown, TrendingUp, X } from "@/components/icons";
import { ExplorerFilters } from "@/components/market-intel/ExplorerFilters";
import { trackEvent } from "@/lib/funnel";
import {
  clean, filtersFromParams, paramsWithFilters, REGIONS, roundDate, usd, type Filters,
} from "@/lib/market-explorer";
import {
  BARS, change, focusFor, GROUPS, grouped, monthLabel, monthRange, pct, pulseApi, quarterLabel, readiness, stageShares, estNote, STAGE_STACK, updatedAgo, whatChanged,
  type Group, type Pulse, type PulseRound,
} from "@/lib/market-pulse";
import { ChartFrame } from "./ChartFrame";
import { CountrySparks, DebtEquity, MainChart, QuarterShare, SectorDumbbell, ShareChart, shareRows, Toggle, type ShareKind } from "./PulseCharts";
import { Heartbeat, PulseMap, SizeSwarm, StageStream } from "./Visuals";
import { mapTakeaway, visualsApi } from "@/lib/market-visuals";

type Section = "where" | "kind" | "exits";
const SECTIONS: { key: Section; title: string; sub: string }[] = [
  { key: "where", title: "Where is the money going?", sub: "Countries and sectors. Tap one to focus the page on it." },
  { key: "kind", title: "What kind of rounds?", sub: "Size, stage, instrument and who is raising for the first time." },
  { key: "exits", title: "Exits", sub: "Never counted in the round totals." },
];
const SEEN_KEY = "vp-pulse-seen";

export function PulseTab() {
  const [params, setParams] = useSearchParams();
  const f = useMemo(() => filtersFromParams(params), [params]);
  const [investorName, setInvestorName] = useState<string | null>(null);
  const [mode, setMode] = useState<"rounds" | "usd">("rounds");
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<"stage" | "total">("stage");
  const [hidden, setHidden] = useState<string[]>([]);
  const pulseKey = useMemo(() => { const { from: _a, to: _b, exits: _c, sort: _d, ...rest } = clean(f); return rest; }, [f]);
  const { data: p, isLoading, isFetching, error } = useQuery({
    queryKey: ["market-pulse", pulseKey], queryFn: () => pulseApi.get(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData,
  });
  const { data: st, isLoading: stLoading } = useQuery({
    queryKey: ["market-pulse-stages", pulseKey], queryFn: () => pulseApi.stages(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData,
  });
  const { data: vis, isLoading: visLoading } = useQuery({
    queryKey: ["market-visuals", pulseKey], queryFn: () => visualsApi(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData,
  });
  useEffect(() => { trackEvent("market_pulse", { filters: Object.keys(pulseKey).length }); }, [pulseKey]);

  // Rounds stored since the last visit pulse once (this device only).
  const seenAt = useRef<string | null>(null);
  useEffect(() => {
    try { seenAt.current = localStorage.getItem(SEEN_KEY); localStorage.setItem(SEEN_KEY, new Date().toISOString()); } catch { /* private mode */ }
  }, []);

  const set = (next: Filters) => setParams((cur) => { const n = paramsWithFilters(cur, clean(next)); n.set("tab", "pulse"); return n; }, { replace: true });
  const focus = (next: Filters | null, what: string) => { if (!next) return; trackEvent("market_focus", { what }); setPicked(null); set(next); };
  const dealsLink = (extra: Partial<Filters> = {}) => {
    const n = paramsWithFilters(new URLSearchParams(), clean({ ...f, ...extra }));
    n.set("tab", "deals");
    return `/market-intelligence?${n.toString()}`;
  };

  // All three load together; showing them one by one pushed the page down 450px under the reader.
  if (isLoading || stLoading || visLoading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (error || !p) return <Card className="p-6 text-sm text-muted-foreground">We couldn't load the market just now. Try again in a minute.</Card>;

  const ready = readiness(p);
  const changes = whatChanged(p, ready);
  const total = p.fill.rounds;
  const activeStage = GROUPS.stage.find((g) => g.members && f.stage?.length && g.members.length === f.stage.length && g.members.every((m) => f.stage!.includes(m)))?.key ?? null;
  const activeInstr = GROUPS.instrument.find((g) => g.instrument && g.instrument === f.instrument)?.key ?? null;
  const activeSize = GROUPS.size.find((g) => !g.none && g.min === f.min_usd && g.max === f.max_usd && (f.min_usd != null || f.max_usd != null))?.key ?? null;

  // ── Breakdowns, ready ones first ───────────────────────────────────────────
  const shareFrame = (kind: ShareKind, id: string, question: string, how: string, active: string | null) => {
    const groups = GROUPS[kind];
    const rows = shareRows(kind, p.quarters);
    const last4 = p.quarters.slice(-4);
    const n4 = last4.reduce((s, q) => s + q.rounds, 0);
    const by = groups.map((g) => last4.reduce((s, q) => s + (grouped(kind, q)[g.key] ?? 0), 0));
    const topI = by.reduce((bi, v, i) => (!groups[i].none && v > (by[bi] ?? -1) ? i : bi), groups.findIndex((g) => !g.none));
    const takeaway = n4 ? `${groups[topI].label} is the biggest share in the last 12 months: ${pct(by[topI] / n4)} of ${n4} rounds.` : null;
    return (
      <ChartFrame id={id} question={question} takeaway={takeaway} n={n4} how={how}
        table={{ head: ["Quarter", "Rounds", ...groups.map((g) => g.label)], rows: rows.map((r) => [String(r.quarter), Number(r.rounds), ...groups.map((g) => `${r[g.key]}%`)]) }}>
        <ShareChart kind={kind} quarters={p.quarters} active={active} onFocus={(g: Group) => focus(focusFor(kind, g, f), `${kind}:${g.key}`)} />
      </ChartFrame>
    );
  };

  const breakdowns: { id: string; node: ReactNode; section?: Section; wide?: boolean }[] = [];
  if (vis?.countries.length) {
    breakdowns.push({ id: "countries", section: "where", wide: true, node: (
      <ChartFrame id="countries" question="Where are the rounds, and where is it busy now?" n={vis.count_12m.rounds}
        takeaway={mapTakeaway(vis.countries)}
        how="Startup rounds in the last 12 months by the company's home country, one bubble each, sized by rounds. A ring pulses on countries with a round in the last 30 days. Tap a country to focus the tab on it."
        table={{ head: ["Country", "Rounds (12 months)", "Last 30 days", "Dollars disclosed"], rows: vis.countries.map((c) => [c.name, c.rounds, c.recent, usd(c.usd)]) }}>
        <PulseMap countries={vis.countries} active={f.country} onFocus={(c) => focus({ ...f, country: c }, "country")} />
      </ChartFrame>
    ) });
  } else if (p.countries.length) {
    breakdowns.push({ id: "countries", section: "where", node: (
      <ChartFrame id="countries" question="Where are the rounds?" n={p.countries.reduce((s, c) => s + c.rounds, 0)}
        takeaway={`${p.countries[0].name} had the most rounds in the last 12 months (${p.countries[0].rounds}).`}
        how="Startup rounds in the last 12 months by the company's home country, top 8. The line shows rounds per quarter over 24 months. Tap a country to focus the tab on it."
        table={{ head: ["Country", "Rounds (12 months)", "Dollars disclosed", ...p.quarters.map((q) => quarterLabel(q.quarter))], rows: p.countries.map((c) => [c.name, c.rounds, usd(c.usd), ...c.quarters]) }}>
        <CountrySparks countries={p.countries} active={f.country} onFocus={(c) => focus({ ...f, country: c }, "country")} />
      </ChartFrame>
    ) });
  }
  if (p.sectors.length) {
    const top = [...p.sectors].sort((a, b) => (b.recent - b.before) - (a.recent - a.before))[0];
    breakdowns.push({ id: "sectors", section: "where", node: (
      <ChartFrame id="sectors" question="Which sectors are heating up?" n={p.sectors.reduce((s, x) => s + x.recent + x.before, 0)}
        takeaway={top && top.recent > top.before ? `${top.sector} is up most: ${top.recent} rounds in the last 6 months against ${top.before} before.` : "No sector has grown in the last 6 months."}
        how="Rounds in the last 6 months against the 6 months before, for the 10 busiest sectors. A round with two sectors counts in both. Tap a sector to focus the tab on it."
        table={{ head: ["Sector", "6 months before", "Last 6 months"], rows: p.sectors.map((s) => [s.sector, s.before, s.recent]) }}>
        <SectorDumbbell sectors={p.sectors} active={f.sector} onFocus={(s) => focus({ ...f, sector: s }, "sector")} />
      </ChartFrame>
    ) });
  }
  if (vis && vis.dots.length >= 10) {
    const amounts = vis.dots.map((d) => d.amount_usd).sort((a, b) => a - b);
    const med = amounts[Math.floor(amounts.length / 2)];
    const noAmount = vis.count_12m.rounds - vis.count_12m.sized;
    breakdowns.push({ id: "size", wide: true, node: (
      <ChartFrame id="size" question="How big are the rounds?" n={vis.dots.length}
        takeaway={`Half the rounds with a published amount raised under ${usd(med)} in the last 12 months.${noAmount > 0 ? ` ${noAmount} more didn't publish one.` : ""}`}
        how={`Every startup round of the last 12 months that published an amount, one dot each, in US dollars at the announcement date, on a scale where each step is ten times the last. Colour is the stage as the article states it (grey when it doesn't; sizes aren't used to guess it here). ${noAmount} ${noAmount === 1 ? "round" : "rounds"} with no amount aren't shown. Tap a dot to open the round.`}
        table={{ head: ["Company", "Amount", "Stage", "Country", "Date"], rows: [...vis.dots].sort((a, b) => b.amount_usd - a.amount_usd).map((d) => [d.company, usd(d.amount_usd), d.stage, d.country ?? "", roundDate(d.date)]) }}>
        <SizeSwarm dots={vis.dots} />
      </ChartFrame>
    ) });
  } else breakdowns.push({ id: "size", node: shareFrame("size", "size", "How big are the rounds?",
    "Share of rounds per quarter in each size band, in US dollars at the announcement date. Rounds with no amount published are the grey band.", activeSize) });
  if (ready.lead.ok) breakdowns.push({ id: "lead", section: "where", node: shareFrame("lead", "lead", "Who leads: investors based in Africa or abroad?",
    "A round counts as led from Africa when any named lead is based in Africa. Grey: no lead named in the article, or the lead's base isn't known yet.", null) });
  breakdowns.push({ id: "first", node: (
    <ChartFrame id="first" question="How many companies are raising for the first time?" n={p.quarters.reduce((s, q) => s + q.rounds, 0)}
      takeaway={p.tiles.now.rounds ? `${pct(p.tiles.now.first_time / p.tiles.now.rounds)} of rounds in the last 90 days were the company's first on record.` : null}
      how="A round is a first when we have no earlier startup round for that company. Our records start thin before 2022, so some 'firsts' had earlier rounds we haven't found."
      table={{ head: ["Quarter", "Rounds", "First on record"], rows: p.quarters.map((q) => [quarterLabel(q.quarter), q.rounds, q.first_time]) }}>
      <QuarterShare quarters={p.quarters} value={(q) => q.first_time} label="First on record" />
    </ChartFrame>
  ) });
  if (ready.stage.ok) breakdowns.push({ id: "stage", node: shareFrame("stage", "stage", "Which stages are raising?",
    `Share of rounds per quarter by stage. Pre-Series A counts as Seed; Series B, C, D and growth rounds are Series B+. Grey: no stage stated and no amount to estimate from.${estNote(p.fill.stage_est)}`, activeStage) });
  if (ready.instrument.ok) breakdowns.push({ id: "instrument", node: shareFrame("instrument", "instrument", "How is the money coming in?",
    "Share of rounds per quarter by instrument as the article states it: equity, SAFE or convertible note, debt, grant. Grey: the article didn't say.", activeInstr) });
  if (ready.debt.ok) breakdowns.push({ id: "debt", node: (
    <ChartFrame id="debt" question="How much is debt against equity?" n={p.quarters.reduce((s, q) => s + q.rounds, 0)}
      how="Dollars disclosed per quarter in debt rounds and in equity, SAFE and note rounds. Rounds with no amount or no instrument aren't in either bar."
      table={{ head: ["Quarter", "Equity, SAFEs and notes", "Debt"], rows: p.quarters.map((q) => [quarterLabel(q.quarter), usd(q.equity_usd), usd(q.debt_usd)]) }}>
      <DebtEquity quarters={p.quarters} />
    </ChartFrame>
  ) });
  if (p.exits.length) breakdowns.push({ id: "exits", section: "exits", node: (
    <ChartFrame id="exits" question="Who exited?" n={p.exits.length} takeaway={`${p.exits.length} ${p.exits.length === 1 ? "exit" : "exits"} in 24 months. Exits are never in the round totals.`}
      how="Acquisitions, mergers and listings of African startups in the last 24 months, from the same news reading as rounds. We find fewer exits than rounds; this list is short on purpose."
      table={{ head: ["Company", "Date", "Amount"], rows: p.exits.map((e) => [e.company, roundDate(e.date), usd(e.amount_usd)]) }}>
      <ul className="divide-y">
        {p.exits.map((e) => (
          <li key={e.id}><Link to={`/market-intelligence?tab=deals&round=${e.id}`} className="min-h-11 flex items-center justify-between gap-2 text-sm hover:bg-muted rounded px-1">
            <span className="truncate">{e.company}</span><span className="text-xs text-muted-foreground shrink-0">{roundDate(e.date)} · {usd(e.amount_usd)}</span>
          </Link></li>
        ))}
      </ul>
    </ChartFrame>
  ) });
  const waiting = (["stage", "instrument", "debt", "lead"] as const).filter((k) => !ready[k].ok);

  const mainToggles = () => (
    <div className="flex flex-wrap justify-end gap-2 -mt-1">
      <Toggle<"stage" | "total"> label="Show" value={view} onChange={setView} options={[{ value: "stage", label: "By stage" }, { value: "total", label: "Total" }]} />
      <Toggle<"rounds" | "usd"> label="Measure" value={mode} onChange={setMode} options={[{ value: "rounds", label: "Rounds" }, { value: "usd", label: "Dollars" }]} />
    </div>
  );
  const pickedMonth = () => {
    const m = picked ? p.months.find((x) => x.month === picked) : null;
    return m ? (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/60 px-3 py-1 text-sm" data-testid="pulse-picked">
        <span>{monthLabel(m.month)}: {m.rounds} {m.rounds === 1 ? "round" : "rounds"}{m.sized ? `, ${usd(m.usd)} disclosed` : ""}</span>
        <Link to={dealsLink(monthRange(m.month))} className="min-h-10 inline-flex items-center gap-1 font-medium text-primary hover:underline">See these rounds <ArrowRight className="h-4 w-4" /></Link>
      </div>
    ) : null;
  };

  return (
    <div className="space-y-6 pulse-viz" data-testid="pulse" aria-busy={isFetching}>
      <ExplorerFilters f={f} set={set} investorName={investorName} setInvestorName={setInvestorName} pulse />
      <FocusChips f={f} set={set} clearInvestor={() => setInvestorName(null)} investorName={investorName} />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground" data-testid="pulse-fresh">
        <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden />{updatedAgo(p.updated_at) ?? "No rounds yet"}</span>
        <a href="#pulse-new" className="min-h-10 inline-flex items-center font-medium text-foreground hover:underline">{p.new_this_week} {p.new_this_week === 1 ? "round" : "rounds"} added this week</a>
        <span>· Last 24 months, startup rounds; exits counted apart</span>
      </div>

      {vis && vis.weeks.length > 0 && (
        <ChartFrame id="heartbeat" question="Is the market moving this week?" n={vis.weeks.reduce((s, w) => s + w.rounds, 0)}
          takeaway={null}
          how="Startup rounds per Nairobi week (Monday to Sunday) over the last 52 weeks, by the date the round was announced. This week is still filling in as articles are read. The strip below scrolls the newest rounds; point at it to stop it."
          table={{ head: ["Week starting", "Rounds", "Dollars disclosed"], rows: vis.weeks.map((w) => [roundDate(w.week), w.rounds, usd(w.usd)]) }}>
          <Heartbeat weeks={vis.weeks} newest={p.newest} />
        </ChartFrame>
      )}

      <Tiles p={p} />

      {changes.length > 0 && (
        <Card className="p-4 space-y-2" data-testid="pulse-changed">
          <h2 className="font-semibold">What changed</h2>
          <ul className="space-y-1.5 text-sm">
            {changes.map((c) => (
              <li key={c.text}><a href={`#pulse-${c.chart === "months" ? "main" : c.chart}`} className="hover:underline">{c.text}</a></li>
            ))}
          </ul>
        </Card>
      )}

      <div id="pulse-main">
        {view === "stage" && st ? (() => {
          const last12 = st.months.slice(-12);
          const sh = stageShares(last12, mode);
          const stated = sh.filter((x) => x.stage !== "Not stated" && x.stage !== "Other");
          const top = stated.reduce((a, b) => (b.value > a.value ? b : a), stated[0]);
          const none = sh.find((x) => x.stage === "Not stated");
          const takeaway = top?.value ? `${top.stage} is the busiest stage in the last 12 months: ${pct(top.share)} of ${mode === "rounds" ? "rounds" : "dollars disclosed"}.${none?.share ? ` ${pct(none.share)} had no stage stated or estimated.` : ""}` : null;
          return (
            <ChartFrame id="main" question={mode === "rounds" ? "How many rounds each month, and at which stage?" : "How many dollars each month, and at which stage?"} n={total}
              takeaway={takeaway}
              how={`Startup rounds by the month they were announced, split by stage, drawn as a stream: the thicker a colour, the more of that stage. Pre-Series A counts as Seed; Series B, C, D and growth are Series B+. Grey: no stage stated and no amount to estimate from${mode === "usd" ? "; dollars only where an amount was published" : ""}. Tap a stage below to hide it, a month to see its rounds.${estNote(p.fill.stage_est)}`}
              table={{ head: ["Month", ...STAGE_STACK], rows: st.months.map((m) => [monthLabel(m.month), ...STAGE_STACK.map((k) => (mode === "rounds" ? m.rounds[k] ?? 0 : usd(m.usd[k] ?? 0)))]) }}>
              {mainToggles()}
              <StageStream stages={st} mode={mode} onPick={setPicked} hidden={hidden}
                onToggle={(k) => setHidden((h) => (h.includes(k) ? h.filter((x) => x !== k) : h.length < STAGE_STACK.length - 1 ? [...h, k] : h))} />
              {pickedMonth()}
            </ChartFrame>
          );
        })() : (
          <ChartFrame id="main" question={mode === "rounds" ? "How many rounds each month?" : "How many dollars each month?"} n={total}
            takeaway={mainTakeaway(p, mode)}
            how={mode === "rounds"
              ? "Startup rounds by the month they were announced. The dashed line is the 3-month average. The last month is still filling in as articles are read. Tap a month to see its rounds."
              : `Dollars disclosed by month, in US dollars at the announcement date. ${pct(total ? p.months.reduce((s, m) => s + m.sized, 0) / total : 0)} of rounds published an amount; the rest aren't in the line.`}
            table={{ head: ["Month", "Rounds", "With an amount", "Dollars disclosed", "Exits"], rows: p.months.map((m) => [monthLabel(m.month), m.rounds, m.sized, usd(m.usd), m.exits]) }}>
            {mainToggles()}
            <MainChart months={p.months} mode={mode} picked={picked} onPick={setPicked} />
            {pickedMonth()}
          </ChartFrame>
        )}
      </div>

      <section className="space-y-3" aria-labelledby="pulse-latest-h">
        <h2 id="pulse-latest-h" className="text-lg font-semibold">Latest rounds</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <RoundList id="pulse-new" title="New rounds" rows={p.newest} seenAt={seenAt.current} see={dealsLink()} />
          <RoundList id="pulse-largest" title="Largest rounds this month" rows={p.largest} empty="No round with a published amount in the last 30 days." see={dealsLink({ sort: "amount", from: p.today && shift(p.today, -30) })} />
        </div>
      </section>

      {SECTIONS.map((sec) => {
        const items = breakdowns.filter((b) => (b.section ?? "kind") === sec.key);
        const wait = sec.key === "kind" && waiting.length > 0;
        if (!items.length && !wait) return null;
        return (
          <section key={sec.key} className="space-y-3" aria-labelledby={`pulse-${sec.key}-h`}>
            <div>
              <h2 id={`pulse-${sec.key}-h`} className="text-lg font-semibold">{sec.title}</h2>
              <p className="text-sm text-muted-foreground">{sec.sub}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {items.map((b) => <div key={b.id} id={`pulse-${b.id}`} className={b.wide ? "md:col-span-2 lg:col-span-3" : undefined}>{b.node}</div>)}
              {wait && <Waiting keys={waiting} ready={ready} />}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const shift = (day: string, days: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

function mainTakeaway(p: Pulse, mode: "rounds" | "usd"): string | null {
  const full = p.months.slice(0, -1);
  if (!full.length) return null;
  const val = (m: (typeof full)[number]) => (mode === "rounds" ? m.rounds : m.usd);
  const best = full.reduce((a, b) => (val(b) > val(a) ? b : a));
  const last3 = full.slice(-3).reduce((s, m) => s + val(m), 0), prev3 = full.slice(-6, -3).reduce((s, m) => s + val(m), 0);
  const c = change(last3, prev3);
  const busiest = `The busiest month was ${monthLabel(best.month)} (${mode === "rounds" ? `${best.rounds} rounds` : usd(best.usd)}).`;
  return c && c !== "same" && c !== "new" ? `${busiest} The last three full months are ${c} on the three before.` : busiest;
}

// ── Tiles: last 90 days against the 90 before ────────────────────────────────
export function Tiles({ p }: { p: Pulse }) {
  const { now, before } = p.tiles;
  const tiles = [
    { label: "Rounds, last 90 days", value: now.rounds.toLocaleString(), c: change(now.rounds, before.rounds), n: null },
    { label: "Dollars disclosed", value: usd(now.usd), c: change(now.usd, before.usd), n: `in ${now.sized} of ${now.rounds} rounds` },
    { label: "Median round", value: now.median != null ? usd(now.median) : "–", c: now.sized >= BARS.few && before.sized >= BARS.few ? change(now.median, before.median) : null, n: `n = ${now.sized}` },
    { label: "Raising for the first time", value: now.first_time.toLocaleString(), c: change(now.first_time, before.first_time), n: now.rounds ? `${pct(now.first_time / now.rounds)} of rounds` : null },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="pulse-tiles">
      {tiles.map((t) => {
        const up = t.c?.startsWith("+"), down = t.c?.startsWith("−");
        return (
          <Card key={t.label} className="p-3 sm:p-4 min-w-0">
            <p className="text-xs text-muted-foreground">{t.label}</p>
            <p className="text-2xl font-semibold tabular-nums mt-1">{t.value}</p>
            <p className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-x-1">
              {t.c && <span className="inline-flex items-center gap-0.5 font-medium text-foreground">
                {up ? <TrendingUp className="h-3.5 w-3.5" /> : down ? <TrendingDown className="h-3.5 w-3.5" /> : null}{t.c === "same" ? "No change" : t.c === "new" ? "New" : t.c}
              </span>}
              {t.c && <span>vs 90 days before</span>}
              {t.n && <span className="w-full">{t.n}</span>}
            </p>
          </Card>
        );
      })}
    </div>
  );
}

// ── Chips for each filter set, × to remove it ────────────────────────────────
export function FocusChips({ f, set, clearInvestor, investorName }: { f: Filters; set: (f: Filters) => void; clearInvestor: () => void; investorName: string | null }) {
  const chips: { label: string; drop: Partial<Filters> }[] = [];
  if (f.country) chips.push({ label: REGIONS.find((r) => r.value === f.country)?.label ?? f.country, drop: { country: undefined } });
  if (f.sector) chips.push({ label: f.sector, drop: { sector: undefined } });
  if (f.stage?.length) chips.push({ label: GROUPS.stage.find((g) => g.members?.length === f.stage!.length && g.members.every((m) => f.stage!.includes(m)))?.label ?? f.stage.join(", "), drop: { stage: undefined } });
  if (f.instrument) chips.push({ label: f.instrument, drop: { instrument: undefined } });
  if (f.min_usd != null || f.max_usd != null) chips.push({ label: `${f.min_usd != null ? usd(f.min_usd) : "$0"}–${f.max_usd != null ? usd(f.max_usd + 1) : "any"}`, drop: { min_usd: undefined, max_usd: undefined } });
  if (f.investor) chips.push({ label: `${f.lead_only ? "Led by" : "With"} ${investorName ?? f.investor}`, drop: { investor: undefined, lead_only: undefined } });
  if (f.q) chips.push({ label: `"${f.q}"`, drop: { q: undefined } });
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-2" aria-label="Focus" data-testid="pulse-chips">
      {chips.map((c) => (
        <button key={c.label} type="button" onClick={() => { if ("investor" in c.drop) clearInvestor(); set({ ...f, ...c.drop }); }}
          className="min-h-10 inline-flex items-center gap-1.5 rounded-full border bg-muted/60 pl-3 pr-2 text-sm hover:bg-muted" aria-label={`Remove ${c.label}`}>
          {c.label} <X className="h-4 w-4" />
        </button>
      ))}
    </div>
  );
}

// ── Charts that wait for the data fill ───────────────────────────────────────
function Waiting({ keys, ready, className }: { keys: ("stage" | "instrument" | "debt" | "lead")[]; ready: ReturnType<typeof readiness>; className?: string }) {
  const names = { stage: "By stage", instrument: "By instrument", debt: "Debt against equity", lead: "Led from Africa or abroad" };
  return (
    <Card className={`p-4 space-y-3 ${className ?? ""}`} data-testid="pulse-waiting">
      <h3 className="font-semibold">Coming as the data fills</h3>
      <p className="text-sm text-muted-foreground">We are reading the articles again to record stage and instrument, and looking up where lead investors are based. These charts appear when enough rounds have them.</p>
      <ul className="space-y-3">
        {keys.map((k) => (
          <li key={k} className="space-y-1">
            <div className="flex justify-between text-sm"><span>{names[k]}</span><span className="tabular-nums text-muted-foreground">{pct(ready[k].share)} of {pct(ready[k].bar)}</span></div>
            <div className="h-2 rounded-full bg-muted overflow-hidden" role="progressbar" aria-valuenow={Math.round(ready[k].share * 100)} aria-valuemin={0} aria-valuemax={Math.round(ready[k].bar * 100)} aria-label={names[k]}>
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (ready[k].share / ready[k].bar) * 100)}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">{ready[k].why}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ── Lists ────────────────────────────────────────────────────────────────────
export function RoundList({ id, title, rows, see, empty, seenAt }: { id: string; title: string; rows: PulseRound[]; see: string; empty?: string; seenAt?: string | null }) {
  return (
    <Card className="p-4 space-y-2" id={id} data-testid={id}>
      <h3 className="font-semibold">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty ?? "No rounds yet."}</p> : (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.id}>
              <Link to={`/market-intelligence?tab=deals&round=${r.id}`}
                className={`min-h-12 flex items-center justify-between gap-3 text-sm hover:bg-muted rounded px-1 ${r.new && seenAt ? "pv-new" : ""}`}>
                <span className="min-w-0">
                  <span className="font-medium truncate block">{r.company}</span>
                  <span className="text-xs text-muted-foreground">{[r.stage, r.country, roundDate(r.date)].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="shrink-0 tabular-nums text-right">
                  {usd(r.amount_usd)}
                  {r.new && <span className="block text-xs font-medium text-primary">Added this week</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to={see} className="min-h-10 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">See all in Deals <ArrowRight className="h-4 w-4" /></Link>
    </Card>
  );
}
