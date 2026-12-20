// ── Market › Co-investors: who would I be in a round with? (docs/MARKET_VISUAL_PLAN.md, Tab 3) ──
// With no fund (or ?fund=all): the whole market first (who invests together, the funds with
// the most partners, investors per round, who joins whose leads), so anyone can read it before
// they have a fund in mind. An investor who claimed a fund starts on it; "Whole market" goes back.
// A fund picker (?fund=<slug>), tiles, the
// network around the fund (15 partners, line thickness = rounds together, colour = who led;
// moves into place once; tap a partner for the rounds you shared), breakdowns and lists.
// Same filter bar as Deals, Pulse and Leads (the investor filter is the picker here).
import "@/styles/pulse.css";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, X } from "@/components/icons";
import { ExplorerFilters } from "@/components/market-intel/ExplorerFilters";
import { trackEvent } from "@/lib/funnel";
import { clean, explorer, filtersFromParams, paramsWithFilters, roundDate, usd, ROLE_LABEL, type Filters } from "@/lib/market-explorer";
import { pct, type Readiness } from "@/lib/market-pulse";
import type { LeadRef } from "@/lib/market-leads";
import {
  coinvestApi, coinvestReadiness, ledBy, networkTakeaway, overviewApi, overviewTakeaway, ring, type Coinvestors, type LedBy, type Partner,
} from "@/lib/market-coinvestors";
import { ChartFrame } from "./ChartFrame";
import { FocusChips } from "./PulseTab";
import { HeatGrid, PeriodBars } from "./LeadsCharts";

const PHONE_FIRST = 4;
const LED_COLOUR: Record<LedBy, string> = { fund: "var(--pv-1)", partner: "var(--pv-2)", both: "var(--pv-3)", neither: "var(--pv-none)" };
const profile = (slug: string) => `/market-intelligence/investor/${encodeURIComponent(slug)}`;

export function CoinvestorsTab() {
  const [params, setParams] = useSearchParams();
  const f = useMemo(() => filtersFromParams(params), [params]);
  const fundParam = params.get("fund");
  const whole = fundParam === "all";
  const [selected, setSelected] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const key = useMemo(() => { const { from: _a, to: _b, exits: _c, sort: _d, investor: _e, lead_only: _g, ...rest } = clean(f); return rest; }, [f]);
  const { data: c, isLoading, isFetching, error } = useQuery({
    queryKey: ["market-coinvestors", fundParam, key], queryFn: () => coinvestApi.get(fundParam, f), staleTime: 5 * 60_000, placeholderData: keepPreviousData,
    enabled: !whole,
  });
  useEffect(() => { trackEvent("market_coinvestors", { own: !fundParam, filters: Object.keys(key).length }); }, [fundParam, key]);
  useEffect(() => setSelected(null), [fundParam]);

  const set = (next: Filters) => setParams((cur) => { const n = paramsWithFilters(cur, clean({ ...next, investor: undefined, lead_only: undefined })); n.set("tab", "coinvestors"); return n; }, { replace: true });
  const pick = (slug: string | null) => setParams((cur) => { const n = new URLSearchParams(cur); if (slug) n.set("fund", slug); else n.delete("fund"); n.set("tab", "coinvestors"); return n; });

  const bar = (
    <>
      <ExplorerFilters f={{ ...f, investor: undefined, lead_only: undefined }} set={set} investorName={null} setInvestorName={() => undefined} pulse />
      <FocusChips f={{ ...f, investor: undefined, lead_only: undefined }} set={set} clearInvestor={() => undefined} investorName={null} />
    </>
  );
  if (whole) return (
    <div className="space-y-6 pulse-viz" data-testid="coinvestors">
      {bar}
      <FundPicker c={null} pick={pick} />
      <Overview f={f} filterKey={key} pick={pick} />
    </div>
  );
  if (isLoading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (error) return (
    <div className="space-y-4">
      <FundPicker c={null} pick={pick} />
      <Card className="p-6 text-sm text-muted-foreground">{/have that fund/i.test((error as Error).message) ? "We don't have that fund. Pick another." : "We couldn't load co-investors just now. Try again in a minute."}</Card>
    </div>
  );
  if (!c) return null;
  if (!c.fund) return (
    <div className="space-y-6 pulse-viz" data-testid="coinvestors">
      {bar}
      <FundPicker c={c} pick={pick} />
      <Overview f={f} filterKey={key} pick={pick} />
    </div>
  );

  const fund = c.fund;
  const t = c.tiles;
  const ready = coinvestReadiness(c);
  const partner = c.network.find((p) => p.slug === selected) ?? null;

  const breakdowns: { id: string; node: ReactNode; wide?: boolean }[] = [];
  const rankList = (id: string, question: string, rows: LeadRef[], n: number, how: string, empty: string, takeaway?: string | null) => breakdowns.push({ id, node: (
    <ChartFrame id={`co-${id}`} question={question} n={n} how={how} takeaway={takeaway}
      table={{ head: ["Fund", "Rounds"], rows: rows.map((r) => [r.name, r.rounds]) }}>
      <RankBars rows={rows} empty={empty} onPick={(slug) => (c.network.some((p) => p.slug === slug) ? setSelected(slug) : undefined)} />
    </ChartFrame>
  ) });
  rankList("follows", `When ${fund.name} leads, who joins?`, c.follows_its_leads, t.led,
    "Rounds the fund led where the other fund joined (any role but lead), all our years, for the filters above.", "It hasn't led a round with others in our records.",
    c.follows_its_leads[0] ? `${c.follows_its_leads[0].name} joined most often (${c.follows_its_leads[0].rounds}).` : null);
  rankList("leads", `When ${fund.name} joins, who led?`, c.leads_it_follows, t.rounds - t.led,
    "Rounds the fund joined without leading (n counts them all), and the fund the article names as lead where it names one.", "No round where it joined someone else's lead.",
    c.leads_it_follows[0] ? `It followed ${c.leads_it_follows[0].name} most often (${c.leads_it_follows[0].rounds}).` : null);
  const sizes = ["2", "3", "4", "5+"].map((k) => ({ period: k === "5+" ? "5 or more" : String(k), value: c.syndicate_size[k] ?? 0 }));
  const solo = c.syndicate_size["1"] ?? 0;
  breakdowns.push({ id: "size", node: (
    <ChartFrame id="co-size" question="How many investors are in its rounds?" n={t.rounds}
      takeaway={t.rounds ? `${pct((c.syndicate_size["5+"] ?? 0) / t.rounds)} of its rounds had 5 or more investors named.${solo ? ` ${solo} had it alone.` : ""}` : null}
      how="Investors the article names in each of the fund's rounds, the fund included. Articles don't always list every investor, so these are floors."
      table={{ head: ["Investors in the round", "Rounds"], rows: [["1 (alone)", solo], ...sizes.map((s) => [s.period, s.value] as [string, number])] }}>
      <PeriodBars kind="count" label="Rounds" rows={sizes} />
    </ChartFrame>
  ) });
  breakdowns.push({ id: "syndicates", node: (
    <ChartFrame id="co-syndicates" question="Which groups keep investing together?" n={c.syndicates.reduce((s, x) => s + x.rounds, 0)}
      takeaway={c.syndicates[0] ? `${fund.name}, ${c.syndicates[0].a} and ${c.syndicates[0].b}: ${c.syndicates[0].rounds} rounds together.` : null}
      how="Pairs of funds that were in at least two of this fund's rounds together, so groups of three that repeat."
      table={{ head: ["With", "And", "Rounds together"], rows: c.syndicates.map((s) => [s.a, s.b, s.rounds]) }}>
      {c.syndicates.length ? (
        <ul className="divide-y">
          {c.syndicates.map((s) => (
            <li key={s.a_slug + s.b_slug} className="min-h-11 flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 truncate"><Link to={profile(s.a_slug)} className="hover:underline">{s.a}</Link> + <Link to={profile(s.b_slug)} className="hover:underline">{s.b}</Link></span>
              <span className="tabular-nums text-xs text-muted-foreground shrink-0">{s.rounds} rounds</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">No group of three has repeated yet.</p>}
    </ChartFrame>
  ) });
  if (ready.stage.ok) breakdowns.push({ id: "stage", node: (
    <ChartFrame id="co-stage" question="Who does it invest with at each stage?" n={t.rounds}
      how="Top 5 partners per stage. Pre-Series A counts as Seed; Series B, C, D and growth are Series B+."
      table={{ head: ["Stage", "Fund", "Rounds"], rows: ["Seed", "Series A", "Series B+"].flatMap((s) => (c.by_stage[s] ?? []).map((r) => [s, r.name, r.rounds])) }}>
      <div className="grid grid-cols-3 gap-2">
        {["Seed", "Series A", "Series B+"].map((s) => (
          <div key={s} className="min-w-0">
            <p className="text-sm font-semibold min-h-8">{s}</p>
            <ol className="text-xs space-y-0.5">
              {(c.by_stage[s] ?? []).map((r) => <li key={r.slug}><Link to={profile(r.slug)} className="block truncate min-h-8 leading-8 hover:underline">{r.name} · {r.rounds}</Link></li>)}
              {!(c.by_stage[s] ?? []).length && <li className="text-muted-foreground">None</li>}
            </ol>
          </div>
        ))}
      </div>
    </ChartFrame>
  ) });
  if (ready.base.ok) breakdowns.push({ id: "base", node: (
    <ChartFrame id="co-base" question="Are its partners based in Africa or abroad?" n={c.fill.partners}
      how="Partners per year by their home country. Grey: not known yet."
      table={{ head: ["Year", "In Africa", "Abroad", "Not known"], rows: c.partner_base.map((y) => [y.year, y.african, y.foreign, y.unknown]) }}>
      <PeriodBars kind="share" label="Partners based in Africa" rows={c.partner_base.filter((y) => y.african + y.foreign > 0).map((y) => ({ period: String(y.year), value: Math.round((y.african / (y.african + y.foreign)) * 1000) / 10, n: y.african, of: y.african + y.foreign }))} />
    </ChartFrame>
  ) });
  if (c.grid.rows.length && c.grid.columns.length) breakdowns.push({ id: "grid", wide: true, node: (
    <ChartFrame id="co-grid" question="In this space, who joins whose leads?" n={c.grid.rows.reduce((s, r) => s + r.cells.reduce((a, b) => a + b, 0), 0)}
      how="For the filters above (not just this fund), the 8 funds that led most against the 8 that joined led rounds most, last 24 months. Each cell: rounds where the row fund led and the column fund joined. Tap a column to see that fund's partners."
      table={{ head: ["Lead", ...c.grid.columns.map((x) => x.label)], rows: c.grid.rows.map((r) => [r.name, ...r.cells]) }}>
      <HeatGrid grid={c.grid} dealsFor={(slug) => `/market-intelligence?tab=coinvestors&fund=${encodeURIComponent(slug)}`} onColumn={(slug) => pick(slug)} />
    </ChartFrame>
  ) });
  const small = breakdowns.filter((b) => !b.wide), wide = breakdowns.filter((b) => b.wide);
  const order = [...small, ...wide];
  const waiting = ([["stage", "Partners by stage"], ["base", "Partners in Africa or abroad"]] as const).filter(([k]) => !ready[k].ok);

  return (
    <div className="space-y-6 pulse-viz" data-testid="coinvestors" aria-busy={isFetching}>
      {bar}
      <FundPicker c={c} pick={pick} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="co-tiles">
        <Tile label="Funds it has invested alongside" value={t.partners.toLocaleString()} note={`in ${t.shared} of its ${t.rounds} rounds`} />
        <Tile label="Its rounds" value={t.rounds.toLocaleString()} note={`led ${t.led}`} />
        <Tile label="Most frequent partner" value={t.top?.name ?? "–"} small note={t.top ? `${t.top.rounds} ${t.top.rounds === 1 ? "round" : "rounds"} together` : undefined} />
        <Tile label="Rounds with a repeat partner" value={t.rounds ? pct(t.with_repeat / t.rounds) : "–"} note={`${t.with_repeat} of ${t.rounds}`} />
      </div>

      <ChartFrame id="co-network" question={`Who invests with ${fund.name}?`} n={t.rounds} takeaway={networkTakeaway(c)}
        how="The fund's 15 most frequent co-investors in startup rounds we have (all years, the filters above). Thicker line: more rounds together. Colour: who led those rounds, as the articles state it. Tap a fund for the rounds you shared."
        table={{ head: ["Fund", "Rounds together", `${fund.name} led`, "They led", "First", "Last"], rows: c.network.map((p) => [p.name, p.rounds, p.it_led, p.they_led, roundDate(p.first), roundDate(p.last)]) }}>
        {c.network.length ? <Network fund={fund.name} partners={c.network} selected={selected} onSelect={setSelected} /> : <p className="text-sm text-muted-foreground">No co-investor in our records for these filters.</p>}
        {partner && <SharedRounds fundId={fund.id} fundName={fund.name} partner={partner} onClose={() => setSelected(null)} />}
      </ChartFrame>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {small.map((b) => <div key={b.id} id={`co-${b.id}`} className={!more && order.indexOf(b) >= PHONE_FIRST ? "hidden md:block" : ""}>{b.node}</div>)}
        {waiting.length > 0 && (
          <Card className={`p-4 space-y-3 ${!more && order.length >= PHONE_FIRST ? "hidden md:block" : ""}`} data-testid="co-waiting">
            <h3 className="font-semibold">Coming as the data fills</h3>
            <p className="text-sm text-muted-foreground">These views appear when enough of this fund's rounds and partners have the data.</p>
            <ul className="space-y-3">{waiting.map(([k, name]) => <WaitRow key={k} name={name} r={ready[k]} />)}</ul>
          </Card>
        )}
      </div>
      {wide.map((b) => <div key={b.id} id={`co-${b.id}`} className={!more && order.indexOf(b) >= PHONE_FIRST ? "hidden md:block" : ""}>{b.node}</div>)}
      {!more && order.length + (waiting.length ? 1 : 0) > PHONE_FIRST && (
        <Button variant="outline" className="w-full h-11 md:hidden" onClick={() => setMore(true)} data-testid="co-more">
          Show {order.length - PHONE_FIRST + (waiting.length ? 1 : 0)} more signals
        </Button>
      )}

      <Card className="p-4 space-y-2" data-testid="co-new">
        <h3 className="font-semibold">New partners in {c.year}</h3>
        <p className="text-xs text-muted-foreground">Funds in a round with {fund.name} for the first time in our records this year.</p>
        {c.new_partners.length ? (
          <ul className="grid sm:grid-cols-2 gap-x-6 divide-y sm:divide-y-0">
            {c.new_partners.map((p) => (
              <li key={p.slug}><Link to={profile(p.slug)} className="min-h-12 flex flex-col justify-center text-sm hover:bg-muted rounded px-1">
                <span className="font-medium truncate">{p.name}</span>
                <span className="text-xs text-muted-foreground truncate">{p.company ?? "A round"} · {roundDate(p.first)}</span>
              </Link></li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No new partners this year.</p>}
      </Card>
    </div>
  );
}

// ── The whole market: who invests together (no fund picked) ──────────────────
function Overview({ f, filterKey, pick }: { f: Filters; filterKey: Record<string, unknown>; pick: (slug: string | null) => void }) {
  const { data: o, isLoading } = useQuery({
    queryKey: ["market-coinvest-overview", filterKey], queryFn: () => overviewApi(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData,
  });
  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!o) return <Card className="p-6 text-sm text-muted-foreground">We couldn't load the market just now. Try again in a minute.</Card>;
  const t = o.tiles;
  const sizes = ["2", "3", "4", "5+"].map((k) => ({ period: k === "5+" ? "5 or more" : k, value: o.syndicate_size[k] ?? 0 }));
  const solo = o.syndicate_size["1"] ?? 0;
  return (
    <section className="space-y-4" aria-labelledby="co-market-h" data-testid="co-overview">
      <div>
        <h2 id="co-market-h" className="text-lg font-semibold">Who invests together across the market</h2>
        <p className="text-sm text-muted-foreground">Startup rounds in the last 24 months for the filters above. A fund's vehicles count as the fund. Tap a fund to see its own partners.</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="co-overview-tiles">
        <Tile label="Rounds with 2+ investors" value={t.named ? pct(t.syndicated / t.named) : "–"} note={`${t.syndicated} of ${t.named} that name an investor`} />
        <Tile label="Investors in a typical round" value={t.median_investors != null ? String(Math.round(t.median_investors)) : "–"} note="median, as articles name them" />
        <Tile label="Funds in these rounds" value={t.funds.toLocaleString()} note={`${t.rounds} rounds`} />
        <Tile label="Pairs that came back together" value={t.repeat_pairs.toLocaleString()} note="in 2 or more rounds" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <ChartFrame id="co-pairs" question="Which funds invest together most?" n={t.syndicated} takeaway={overviewTakeaway(o)}
          how="Pairs of funds named in the same startup round, at least twice in 24 months. A round with several investors makes several pairs."
          table={{ head: ["Fund", "And", "Rounds together"], rows: o.pairs.map((x) => [x.a, x.b, x.rounds]) }}>
          {o.pairs.length ? (
            <ul className="divide-y">
              {o.pairs.map((x) => (
                <li key={x.a_slug + x.b_slug} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">
                    <button type="button" className="min-h-10 hover:underline" onClick={() => pick(x.a_slug)}>{x.a}</button> + <button type="button" className="min-h-10 hover:underline" onClick={() => pick(x.b_slug)}>{x.b}</button>
                  </span>
                  <span className="tabular-nums text-xs text-muted-foreground shrink-0">{x.rounds} rounds</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No pair has invested together twice yet for these filters.</p>}
        </ChartFrame>
        <ChartFrame id="co-connected" question="Which funds have the most partners?" n={t.rounds}
          takeaway={o.connected[0] ? `${o.connected[0].name} was in rounds with ${o.connected[0].partners} different funds.` : null}
          how="Different funds named alongside each fund in startup rounds, last 24 months. The well-connected funds are the ones most likely to bring others into a round."
          table={{ head: ["Fund", "Different partners", "Rounds"], rows: o.connected.map((x) => [x.name, x.partners, x.rounds]) }}>
          <RankBars rows={o.connected.map((x) => ({ name: x.name, slug: x.slug, rounds: x.partners }))} empty="No fund with partners yet." onPick={(slug) => pick(slug)} unit="partners" />
        </ChartFrame>
        <ChartFrame id="co-size-all" question="How many investors are in a round?" n={t.named}
          takeaway={t.named ? `${pct(solo / t.named)} of rounds name a single investor; ${pct((o.syndicate_size["5+"] ?? 0) / t.named)} name five or more.` : null}
          how="Investors the article names in each startup round. Articles don't always list every investor, so these are floors."
          table={{ head: ["Investors named", "Rounds"], rows: [["1", solo], ...sizes.map((x) => [x.period, x.value] as [string, number])] }}>
          <PeriodBars kind="count" label="Rounds" rows={[{ period: "1", value: solo }, ...sizes]} />
        </ChartFrame>
      </div>
      {o.grid.rows.length > 0 && o.grid.columns.length > 0 && (
        <ChartFrame id="co-grid-all" question="Who joins whose leads?" n={o.grid.rows.reduce((s, r) => s + r.cells.reduce((a, b) => a + b, 0), 0)}
          how="The 8 funds that led most against the 8 that joined led rounds most, last 24 months. Each cell: rounds where the row fund led and the column fund joined. Tap a column to see that fund's partners."
          table={{ head: ["Lead", ...o.grid.columns.map((x) => x.label)], rows: o.grid.rows.map((r) => [r.name, ...r.cells]) }}>
          <HeatGrid grid={o.grid} dealsFor={(slug) => `/market-intelligence?tab=coinvestors&fund=${encodeURIComponent(slug)}`} onColumn={(slug) => pick(slug)} />
        </ChartFrame>
      )}
    </section>
  );
}

// ── Picking a fund ───────────────────────────────────────────────────────────
function FundPicker({ c, pick }: { c: Coinvestors | null; pick: (slug: string | null) => void }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data: hits = [] } = useQuery({ queryKey: ["market-investor-search", debounced], queryFn: () => explorer.investors(debounced), enabled: debounced.length >= 2, staleTime: 60_000 });
  return (
    <Card className="p-4 space-y-3" data-testid="co-picker">
      {c?.fund ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Fund:</span>
          <Link to={profile(c.fund.slug)} className="font-semibold hover:underline">{c.fund.name}</Link>
          {c.own && c.own.slug !== c.fund.slug && <Button variant="outline" className="h-10" onClick={() => pick(null)}>Back to {c.own.name}</Button>}
          {c.own?.slug === c.fund.slug && <span className="text-xs text-muted-foreground">your fund</span>}
          <Button variant="outline" className="h-10" onClick={() => pick("all")}>Whole market</Button>
        </div>
      ) : (
        <div>
          <h2 className="font-semibold">Look at one fund</h2>
          <p className="text-sm text-muted-foreground">Search for a fund to see who it invests with, who joins its leads and whose leads it joins. Below: the whole market.</p>
        </div>
      )}
      <div className="relative max-w-md">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={c?.fund ? "Another fund" : "Fund name"} className="h-10" aria-label="Fund" maxLength={80} />
        {debounced.length >= 2 && q && (
          <ul className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-lg max-h-72 overflow-auto">
            {hits.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No fund by that name yet</li>}
            {hits.map((h) => (
              <li key={h.id}><button type="button" className="w-full text-left px-3 min-h-10 text-sm hover:bg-muted" onClick={() => { pick(h.slug); setQ(""); }}>
                {h.name} <span className="text-muted-foreground">· {h.rounds} rounds</span>
              </button></li>
            ))}
          </ul>
        )}
      </div>
      {!c?.fund && (c?.suggestions?.length ?? 0) > 0 && (
        <div>
          <p className="text-xs text-muted-foreground mb-1">Busiest funds in this space (last 2 years)</p>
          <div className="flex flex-wrap gap-2">
            {c!.suggestions!.map((s) => (
              <button key={s.slug} type="button" onClick={() => pick(s.slug)} className="min-h-10 rounded-full border px-3 text-sm hover:bg-muted">
                {s.name} <span className="text-muted-foreground">· {s.rounds}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

// ── The network ──────────────────────────────────────────────────────────────
// 330 units wide: at a 390px phone the labels stay ≥ 12px.
const W = 330, H = 290, CX = W / 2, CY = H / 2, R = 82;
const short = (s: string, n = 11) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
function Network({ fund, partners, selected, onSelect }: { fund: string; partners: Partner[]; selected: string | null; onSelect: (slug: string | null) => void }) {
  const [placed, setPlaced] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setPlaced(true)); return () => cancelAnimationFrame(t); }, []);
  const pts = ring(partners.length, CX, CY, R);
  const max = Math.max(1, ...partners.map((p) => p.rounds));
  const kinds = (["fund", "partner", "both", "neither"] as LedBy[]).filter((k) => partners.some((p) => ledBy(p) === k));
  const label: Record<LedBy, string> = { fund: `${short(fund, 20)} led`, partner: "They led", both: "Both have led", neither: "Neither named as lead" };
  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[520px] mx-auto block select-none overflow-visible" role="group" aria-label={`Co-investors of ${fund}`}>
        {partners.map((p, i) => {
          const on = selected === p.slug, dim = selected && !on;
          return (
            <line key={`l-${p.slug}`} x1={CX} y1={CY} x2={pts[i].x} y2={pts[i].y} className="pv-net"
              stroke={LED_COLOUR[ledBy(p)]} strokeWidth={1.5 + (p.rounds / max) * 5} strokeLinecap="round" style={{ opacity: placed ? (dim ? 0.25 : 0.9) : 0 }} />
          );
        })}
        <circle cx={CX} cy={CY} r={22} fill="var(--pv-ink)" />
        <text x={CX} y={CY + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--pv-surface)">{fund.slice(0, 3).toUpperCase()}</text>
        {partners.map((p, i) => {
          const { x, y, angle } = pts[i];
          const cos = Math.cos(angle), on = selected === p.slug;
          // Labels go outward and to the node's side, so the near-vertical ones at the top and
          // bottom don't run into each other; only a node straight up or down is centred.
          const mid = Math.abs(cos) < 0.05, side = cos >= 0 ? 1 : -1;
          const lx = mid ? x : x + (Math.abs(cos) < 0.5 ? side * 9 : cos * 14), ly = y + Math.sin(angle) * 14 + 4;
          const anchor = mid ? "middle" : side > 0 ? "start" : "end";
          return (
            <g key={p.slug} role="button" tabIndex={0} aria-pressed={on} aria-label={`${p.name}: ${p.rounds} rounds together`} className="cursor-pointer focus:outline-none"
              onClick={() => onSelect(on ? null : p.slug)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(on ? null : p.slug); } }}>
              <g className="pv-net" style={{ transform: `translate(${placed ? x - CX : 0}px, ${placed ? y - CY : 0}px)` }}>
                <circle cx={CX} cy={CY} r={20} fill="transparent" />
                <circle cx={CX} cy={CY} r={on ? 8 : 6} fill={LED_COLOUR[ledBy(p)]} stroke="var(--pv-surface)" strokeWidth={2} />
              </g>
              {placed && <text x={lx} y={ly} textAnchor={anchor} fontSize={12} fontWeight={on ? 700 : 400} fill="var(--pv-ink)">{short(p.name)} <tspan fill="var(--pv-ink-2)">{p.rounds}</tspan></text>}
            </g>
          );
        })}
      </svg>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {kinds.map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className="w-4 h-1 rounded" style={{ background: LED_COLOUR[k] }} />{label[k]}</span>)}
        <span>Thicker line: more rounds together</span>
      </p>
      <ul className="sr-only">{partners.map((p) => <li key={p.slug}>{p.name}: {p.rounds} rounds together</li>)}</ul>
    </div>
  );
}

function SharedRounds({ fundId, fundName, partner, onClose }: { fundId: string; fundName: string; partner: Partner; onClose: () => void }) {
  const { data = [], isLoading } = useQuery({ queryKey: ["shared-rounds", fundId, partner.id], queryFn: () => explorer.sharedRounds(fundId, partner.id), staleTime: 10 * 60_000 });
  return (
    <div className="rounded-md border p-3 space-y-2" data-testid="co-shared">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-sm">{fundName} and <Link to={profile(partner.slug)} className="hover:underline">{partner.name}</Link></p>
          <p className="text-xs text-muted-foreground">Every round we have with both, all filters off.</p>
        </div>
        <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : (
        <ul className="divide-y">
          {data.map((r) => (
            <li key={r.id}><Link to={`/market-intelligence?tab=deals&round=${r.id}`} className="min-h-12 flex items-center justify-between gap-3 text-sm hover:bg-muted rounded px-1">
              <span className="min-w-0">
                <span className="font-medium truncate block">{r.company}</span>
                <span className="text-xs text-muted-foreground">{[r.stage, roundDate(r.date)].filter(Boolean).join(" · ")} · {short(fundName, 18)}: {ROLE_LABEL[r.a_role] ?? r.a_role} · {short(partner.name, 18)}: {ROLE_LABEL[r.b_role] ?? r.b_role}</span>
              </span>
              <span className="shrink-0 tabular-nums">{usd(r.amount_usd)}</span>
            </Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Small pieces ─────────────────────────────────────────────────────────────
/** Ranked bars. With `unit` (the overview), tapping a name opens that fund here instead of its profile. */
function RankBars({ rows, empty, onPick, unit }: { rows: LeadRef[]; empty: string; onPick: (slug: string) => void; unit?: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.rounds));
  return (
    <ol className="space-y-0.5">
      {rows.map((r) => (
        <li key={r.slug}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 min-h-10">
            {unit
              ? <button type="button" onClick={() => onPick(r.slug)} className="truncate text-left text-sm hover:underline min-h-10">{r.name}</button>
              : <Link to={profile(r.slug)} onClick={() => onPick(r.slug)} className="truncate text-sm hover:underline">{r.name}</Link>}
            <span className="tabular-nums text-xs text-muted-foreground">{r.rounds}{unit ? ` ${unit}` : ""}</span>
            <span className="col-span-2 h-2 rounded-sm" style={{ width: `${(r.rounds / max) * 100}%`, background: "var(--pv-1)" }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Tile({ label, value, note, small }: { label: string; value: string; note?: string; small?: boolean }) {
  return (
    <Card className="p-3 sm:p-4 min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`${small ? "text-base leading-snug" : "text-2xl"} font-bold tabular-nums mt-1 break-words`}>{value}</p>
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
