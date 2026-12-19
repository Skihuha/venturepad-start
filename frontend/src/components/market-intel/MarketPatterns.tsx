// ── Market patterns (Market › Patterns) ──────────────────────────────────────
// One card per pattern: a plain sentence from its own numbers, then the rows. Bars are a
// single hue with the number written beside them (the row is the table view); n is always
// shown and small counts are marked. Lists show 20 at a time.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Info } from "@/components/icons";
import { investorHref } from "@/lib/profile-links";
import { usd } from "@/lib/investor-insights";
import { ReportError } from "@/components/market-intel/ReportError";
import { patterns, headline, fewNote, PATTERN_KEYS, PATTERN_TITLE, type PatternKey, type Patterns, type Ref } from "@/lib/market-patterns";

const PAGE = 20;

function Paged<T>({ rows, render, empty = "Nothing on record yet." }: { rows: T[]; render: (r: T, i: number) => ReactNode; empty?: string }) {
  const [n, setN] = useState(PAGE);
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <>
      <ul className="divide-y text-sm">{rows.slice(0, n).map(render)}</ul>
      {rows.length > n && (
        <Button variant="outline" className="h-10 mt-2 w-full" onClick={() => setN(n + PAGE)}>Show 20 more ({rows.length - n} left)</Button>
      )}
    </>
  );
}

/** Horizontal bar, one hue; the value is printed next to it, never only in the colour. */
function Bar({ value, max, label, title }: { value: number; max: number; label: string; title: string }) {
  const w = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="flex items-center gap-2 min-w-0" title={title}>
      <div className="flex-1 h-3 bg-muted rounded-[4px] overflow-hidden" aria-hidden>
        <div className="h-full bg-primary rounded-[4px]" style={{ width: `${w}%` }} />
      </div>
      <span className="text-xs tabular-nums w-24 text-right shrink-0">{label}</span>
    </div>
  );
}

const Inv = ({ r }: { r: Ref }) => <Link to={investorHref(r.slug)} className="hover:underline font-medium">{r.name}</Link>;
const Few = ({ n }: { n: number }) => { const t = fewNote(n); return t ? <span className="text-xs text-muted-foreground"> · {t}</span> : null; };

function Body<K extends PatternKey>({ k, r }: { k: K; r: Patterns[K] }) {
  switch (k) {
    case "lead_follower": {
      const rows = (r as Patterns["lead_follower"]).rows;
      return <Paged rows={rows} render={(x, i) => (
        <li key={i} className="py-2 flex flex-wrap justify-between gap-x-3 min-h-10 items-center">
          <span><Inv r={{ name: x.lead, slug: x.lead_slug }} /> <span className="text-muted-foreground">led, then</span> <Inv r={{ name: x.follower, slug: x.follower_slug }} /></span>
          <span className="text-muted-foreground tabular-nums">{x.times} times · last {x.last_on?.slice(0, 7) ?? "—"}</span>
        </li>)} />;
    }
    case "syndicates":
      return <Paged rows={(r as Patterns["syndicates"]).rows} render={(x, i) => (
        <li key={i} className="py-2 flex flex-wrap justify-between gap-x-3">
          <span>{x.members.map((m, j) => <span key={m.slug}><Inv r={m} />{j < x.members.length - 1 ? ", " : ""}</span>)}</span>
          <span className="text-muted-foreground tabular-nums">{x.rounds} rounds together</span>
        </li>)} />;
    case "graduation": {
      const g = r as Patterns["graduation"];
      const max = Math.max(...g.rows.map((x) => x.n), 1);
      return <>
        <p className="text-xs text-muted-foreground mb-2">Companies whose first round on record was Pre-Seed or Seed, at least two years ago.</p>
        <Paged rows={g.rows} render={(x) => (
          <li key={x.country} className="py-2 grid grid-cols-[3rem_1fr] gap-2 items-center">
            <span className="font-medium">{x.country}</span>
            <div><Bar value={x.graduated} max={max} label={`${x.graduated} of ${x.n}`} title={`${x.country}: ${x.graduated} of ${x.n} raised a Series A or later`} />
              <span className="text-xs text-muted-foreground">{x.median_months != null ? `median ${x.median_months} months` : "none yet"}</span><Few n={x.n} /></div>
          </li>)} />
      </>;
    }
    case "lead_market":
      return <Paged rows={(r as Patterns["lead_market"]).rows} render={(x, i) => (
        <li key={i} className="py-2">
          <p className="font-medium">{x.country} · {x.sector} · {x.stage} <span className="text-muted-foreground font-normal">({x.rounds} rounds)</span></p>
          <p className="text-muted-foreground">{x.leads.map((l, j) => <span key={l.slug}><Inv r={l} /> {l.rounds}{j < x.leads.length - 1 ? ", " : ""}</span>)}</p>
        </li>)} />;
    case "local_foreign": {
      const by = new Map<string, { local: number; foreign: number }>();
      for (const x of (r as Patterns["local_foreign"]).rows.filter((y) => y.year >= new Date().getFullYear() - 5)) {
        const c = by.get(x.country) ?? { local: 0, foreign: 0 }; c.local += x.local; c.foreign += x.foreign; by.set(x.country, c);
      }
      const rows = [...by.entries()].map(([country, v]) => ({ country, ...v, n: v.local + v.foreign })).sort((a, b) => b.n - a.n);
      return <>
        <p className="text-xs text-muted-foreground mb-2">Led rounds in the last five years; the bar is the share led from the company's own country.</p>
        <Paged rows={rows} render={(x) => (
          <li key={x.country} className="py-2 grid grid-cols-[3rem_1fr] gap-2 items-center">
            <span className="font-medium">{x.country}</span>
            <div><Bar value={x.local} max={x.n} label={`${x.local} of ${x.n} local`} title={`${x.country}: ${x.local} local leads, ${x.foreign} foreign`} /><Few n={x.n} /></div>
          </li>)} />
      </>;
    }
    case "momentum": {
      const m = r as Patterns["momentum"];
      return <div className="grid md:grid-cols-3 gap-4">
        <div><h4 className="text-sm font-semibold mb-1">Speeding up</h4>
          <Paged rows={m.speeding_up} render={(x) => <li key={x.slug} className="py-2"><Inv r={x} /> <span className="text-muted-foreground">{x.r90} in 90 days (usually {x.quarterly_before})</span></li>} /></div>
        <div><h4 className="text-sm font-semibold mb-1">Going quiet</h4>
          <Paged rows={m.going_quiet} render={(x) => <li key={x.slug} className="py-2"><Inv r={x} /> <span className="text-muted-foreground">none in 90 days (usually {x.quarterly_before})</span></li>} /></div>
        <div><h4 className="text-sm font-semibold mb-1">New names</h4>
          <Paged rows={m.new_names} render={(x) => <li key={x.slug} className="py-2"><Inv r={x} /> <span className="text-muted-foreground">first seen {x.first_on}</span></li>} /></div>
      </div>;
    }
    case "fund_cycle":
      return <Paged rows={(r as Patterns["fund_cycle"]).rows} render={(x, i) => (
        <li key={i} className="py-2 flex flex-wrap justify-between gap-x-3">
          <span><Inv r={x} /> · <a href={x.url} target="_blank" rel="noopener noreferrer" className="underline">{x.fund}</a>{x.amount_usd ? ` · ${usd(x.amount_usd)}` : ""}</span>
          <span className="text-muted-foreground tabular-nums">{x.announced_on ?? "date not stated"} · {x.rounds_since} rounds since</span>
        </li>)} />;
    case "round_sizes": {
      const rows = (r as Patterns["round_sizes"]).rows.filter((x) => x.median != null && x.year >= new Date().getFullYear() - 6);
      const stages = ["Pre-Seed", "Seed", "Series A", "Series B"];
      return <div className="space-y-4">{stages.map((s) => {
        const sr = rows.filter((x) => x.stage === s);
        if (!sr.length) return null;
        const max = Math.max(...sr.map((x) => x.p75 ?? x.median ?? 0), 1);
        return <div key={s}><h4 className="text-sm font-semibold mb-1">{s}</h4>
          <ul className="text-sm space-y-1">{sr.map((x) => (
            <li key={x.year} className="grid grid-cols-[3rem_1fr] gap-2 items-center">
              <span className="tabular-nums">{x.year}</span>
              <div><Bar value={x.median ?? 0} max={max} label={usd(x.median)} title={`${s} ${x.year}: middle half ${usd(x.p25)}–${usd(x.p75)}, ${x.sized} of ${x.rounds} rounds with a size`} />
                <span className="text-xs text-muted-foreground">middle half {usd(x.p25)}–{usd(x.p75)} · {x.sized} of {x.rounds} with a size</span><Few n={x.sized} /></div>
            </li>))}</ul></div>;
      })}</div>;
    }
    case "time_between": {
      const t = r as Patterns["time_between"];
      const row = (label: string, n: number, m: number | null) => (
        <li key={label} className="py-2 flex justify-between gap-3"><span>{label}</span><span className="text-muted-foreground tabular-nums">{m != null ? `${m} months` : "—"} · {n} companies<Few n={n} /></span></li>);
      return <div className="grid md:grid-cols-2 gap-4">
        <div><h4 className="text-sm font-semibold mb-1">By sector</h4><Paged rows={t.by_sector} render={(x) => row(x.sector, x.n, x.median_months)} /></div>
        <div><h4 className="text-sm font-semibold mb-1">By country</h4><Paged rows={t.by_country} render={(x) => row(x.country, x.n, x.median_months)} /></div>
      </div>;
    }
    case "instruments": {
      const rows = (r as Patterns["instruments"]).rows;
      return <ul className="text-sm space-y-1">{rows.map((x) => (
        <li key={x.year} className="grid grid-cols-[3rem_1fr] gap-2 items-center">
          <span className="tabular-nums">{x.year}</span>
          <div><Bar value={x.debt + x.grant} max={x.rounds} label={`${x.debt + x.grant} of ${x.rounds}`} title={`${x.year}: ${x.debt} debt, ${x.grant} grants, ${x.equity} equity, ${x.unknown} not stated`} />
            <span className="text-xs text-muted-foreground">{x.debt} debt · {x.grant} grants · {x.equity} equity · {x.unknown} not stated</span><Few n={x.rounds} /></div>
        </li>))}</ul>;
    }
    case "demand_supply":
      return <>
        <p className="text-xs text-muted-foreground mb-2">Founders on VenturePrep by sector (shown only where there are 5 or more), next to investors who joined a round in that sector in the last 12 months.</p>
        <Paged rows={(r as Patterns["demand_supply"]).rows} render={(x) => (
          <li key={x.sector} className="py-2 flex flex-wrap justify-between gap-x-3">
            <span className="font-medium">{x.sector}</span>
            <span className="text-muted-foreground tabular-nums">{x.founders} founders · {x.investors} investors · {x.rounds} rounds</span>
          </li>)} />
      </>;
  }
  return null;
}

function PatternCard({ k }: { k: PatternKey }) {
  const { data, isLoading, isError } = useQuery({ queryKey: ["market-pattern", k], queryFn: () => patterns.get(k), staleTime: 3_600_000 });
  const line = data ? headline(k, data.result) : null;
  return (
    <Card className="p-4 space-y-3" data-testid={`pattern-${k}`} id={`pattern-${k}`}>
      <h3 className="font-semibold">{PATTERN_TITLE[k]}</h3>
      {isLoading ? <p className="text-sm text-muted-foreground animate-pulse">Loading…</p>
        : isError ? <p className="text-sm text-muted-foreground">Couldn't load this pattern.</p>
        : !data ? <p className="text-sm text-muted-foreground">Not built yet; it is rebuilt every night.</p>
        : <>
          {line && <p className="text-sm">{line}</p>}
          <Body k={k} r={data.result} />
          <ReportError kind="pattern" id={k} label={PATTERN_TITLE[k]} compact />
        </>}
    </Card>
  );
}

export function MarketPatterns() {
  return (
    <section className="space-y-4">
      <p className="text-xs text-muted-foreground flex items-start gap-1">
        <Info className="h-3 w-3 mt-0.5 shrink-0" />
        <span>From published rounds with a cited source, back to 2015, rebuilt every night. Each number shows how many rounds or companies it comes from. <Link to="/methodology" className="underline">How we collect this data</Link></span>
      </p>
      <nav className="flex gap-2 overflow-x-auto scrollbar-none pb-1" aria-label="Patterns">
        {PATTERN_KEYS.map((k) => (
          <a key={k} href={`#pattern-${k}`} className="shrink-0 rounded-full border px-3 min-h-10 inline-flex items-center text-xs hover:bg-muted">{PATTERN_TITLE[k]}</a>
        ))}
      </nav>
      {PATTERN_KEYS.map((k) => <PatternCard key={k} k={k} />)}
      <p className="text-xs text-muted-foreground">Who knows whom: <Link to="/market-intelligence/graph" className="underline">investor graph</Link></p>
    </section>
  );
}
