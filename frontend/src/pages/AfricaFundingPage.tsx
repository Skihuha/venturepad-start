// ── /africa-funding (public): the market in one page, signed out ──────────────
// The last 12 full months from published rounds (exits counted apart), how complete we
// think we are (recall checks), every tracker's yearly number next to ours counted the
// same way, and the published monthly reports. All numbers come from the database
// (market_public_headline, market_benchmarks, market_public_reports); nothing here is typed in.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { usd, roundDate } from "@/lib/market-explorer";
import { periodLabel } from "@/components/market-intel/MonthlyReports";
import { trackEvent } from "@/lib/funnel";
import { useAuthStore } from "@/stores/auth-store";

interface Headline {
  from: string; to: string; rounds: number; usd: number; sized: number; median_seed: number | null; median_series_a: number | null;
  exits: number; exits_usd: number; investors: number; recall: { checks: number; found: number };
  in_window?: number; checked?: number; duplicates_open?: number;
}

/** Totals are shown once 90% of the window's rounds have had their scope checked. */
export const READY_SHARE = 0.9;
export const headlineReady = (h: Pick<Headline, "in_window" | "checked">) =>
  !h.in_window || (h.checked ?? 0) / h.in_window >= READY_SHARE;
interface BenchRow {
  year: number; source: string; url: string; definition: string | null; note: string | null;
  their_count: number | null; their_unit: string; their_usd: number | null; ours: { count: number; usd: number; unit: string } | null;
}
interface PublicReport {
  month: string; period: "month" | "quarter"; note: string | null;
  body: {
    rounds: number; sized: number; usd: number;
    by_country: { country: string; rounds: number; usd: number }[]; by_sector: { sector: string; rounds: number; usd: number }[];
    largest: { company: string; usd: number; stage: string | null }[]; top_leads: { name: string; rounds: number }[];
    exits?: { count: number; usd: number };
  };
}

const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  return data as unknown as T;
};

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">{label}</p>
      <p className="text-2xl font-bold mt-1 tabular-nums">{value}</p>
      {note && <p className="text-xs text-muted-foreground mt-1">{note}</p>}
    </Card>
  );
}

function Compare() {
  const { data = [] } = useQuery({ queryKey: ["public-benchmarks"], queryFn: () => rpc<BenchRow[]>("market_benchmarks", { _year: null }), staleTime: 60 * 60_000 });
  const years = useMemo(() => [...new Set(data.map((b) => b.year))].sort((a, b) => b - a), [data]);
  const [year, setYear] = useState<number | null>(null);
  const y = year ?? years[0];
  const rows = data.filter((b) => b.year === y);
  if (!data.length) return null;
  return (
    <section id="compare" className="space-y-3 scroll-mt-20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">How we compare with other trackers</h2>
        <select className="h-10 rounded-md border bg-background px-2 text-sm" value={y} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
          {years.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
      </div>
      <p className="text-sm text-muted-foreground">Each tracker counts differently. Under each one's own rule we count our rounds the same way, so the two numbers can be compared. Where we have fewer, we are still adding.</p>
      <div className="space-y-3">
        {rows.map((b) => (
          <Card key={b.source} className="p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <a href={b.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline inline-flex items-center gap-1 min-h-10">{b.source} <ExternalLink className="h-3.5 w-3.5" /></a>
            </div>
            {b.definition && <p className="text-sm text-muted-foreground">Counts: {b.definition}</p>}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">{b.source}</p>
                <p className="font-semibold tabular-nums">{b.their_count != null ? `${b.their_count.toLocaleString()} ${b.their_unit}` : "–"}</p>
                {b.their_usd != null && <p className="tabular-nums">{usd(b.their_usd)}</p>}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Us, counted the same way</p>
                <p className="font-semibold tabular-nums">{b.ours ? `${b.ours.count.toLocaleString()} ${b.ours.unit}` : "Not comparable"}</p>
                {b.ours && <p className="tabular-nums">{usd(b.ours.usd)}</p>}
              </div>
            </div>
            {b.note && <p className="text-xs text-muted-foreground">{b.note}</p>}
          </Card>
        ))}
      </div>
    </section>
  );
}

function Reports() {
  const { data = [] } = useQuery({ queryKey: ["public-reports"], queryFn: () => rpc<PublicReport[]>("market_public_reports", { _limit: 6 }), staleTime: 60 * 60_000 });
  if (!data.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">Monthly and quarterly reports</h2>
      {data.map((r) => (
        <Card key={r.month + r.period} className="p-4 space-y-3">
          <h3 className="font-semibold">{periodLabel(r.month, r.period)}</h3>
          <p className="text-sm">
            {r.body.rounds} startup rounds{r.body.sized ? `, ${usd(r.body.usd)} across the ${r.body.sized} with a known size` : ""}.
            {r.body.exits?.count ? ` Also ${r.body.exits.count} ${r.body.exits.count === 1 ? "exit" : "exits"}, counted apart.` : ""}
          </p>
          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            {r.body.by_country.length > 0 && <div><h4 className="font-semibold mb-1">Countries</h4>
              <ul>{r.body.by_country.slice(0, 5).map((x) => <li key={x.country} className="flex justify-between"><span>{x.country}</span><span className="text-muted-foreground tabular-nums">{x.rounds} · {usd(x.usd || null)}</span></li>)}</ul></div>}
            {r.body.by_sector.length > 0 && <div><h4 className="font-semibold mb-1">Sectors</h4>
              <ul>{r.body.by_sector.slice(0, 5).map((x) => <li key={x.sector} className="flex justify-between"><span>{x.sector}</span><span className="text-muted-foreground tabular-nums">{x.rounds} · {usd(x.usd || null)}</span></li>)}</ul></div>}
            {r.body.largest.length > 0 && <div><h4 className="font-semibold mb-1">Largest rounds</h4>
              <ul>{r.body.largest.slice(0, 5).map((x) => <li key={x.company} className="flex justify-between gap-2"><span>{x.company}</span><span className="text-muted-foreground tabular-nums">{usd(x.usd)}{x.stage ? ` · ${x.stage}` : ""}</span></li>)}</ul></div>}
            {r.body.top_leads.length > 0 && <div><h4 className="font-semibold mb-1">Most rounds led</h4>
              <ul>{r.body.top_leads.slice(0, 5).map((x) => <li key={x.name} className="flex justify-between gap-2"><span>{x.name}</span><span className="text-muted-foreground tabular-nums">{x.rounds}</span></li>)}</ul></div>}
          </div>
          {r.note && <p className="text-sm text-muted-foreground">{r.note}</p>}
        </Card>
      ))}
    </section>
  );
}

export default function AfricaFundingPage() {
  const signedIn = !!useAuthStore((s) => s.user);
  const { data: h, error } = useQuery({ queryKey: ["public-headline"], queryFn: () => rpc<Headline>("market_public_headline"), staleTime: 60 * 60_000 });
  useEffect(() => { trackEvent("market_public_view", { signed_in: signedIn }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const end = h ? new Date(new Date(`${h.to}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10) : null;
  const cta = signedIn
    ? <Button asChild className="h-11"><Link to="/market-intelligence">Open Deals</Link></Button>
    : <Button asChild className="h-11"><Link to="/login?signup=1">Sign up free to explore every round</Link></Button>;
  return (
    <div className="max-w-4xl mx-auto w-full px-4 py-10 space-y-10" data-testid="africa-funding">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold">African startup funding, round by round</h1>
        <p className="text-muted-foreground">Every round we can source from news, fund websites and funds themselves, each one linked to the articles it came from. Acquisitions and listings are counted apart from funding rounds.</p>
        <div className="flex flex-wrap gap-2">{cta}<Button asChild variant="outline" className="h-11"><Link to="/methodology">How we collect it</Link></Button></div>
      </header>

      {error && <p className="text-sm text-muted-foreground">The numbers didn't load. Refresh to try again.</p>}
      {h && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold">The last 12 months</h2>
          <p className="text-sm text-muted-foreground">{roundDate(h.from)} to {end ? roundDate(end) : ""}, from published rounds.</p>
          {headlineReady(h) ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <Stat label="Startup rounds" value={h.rounds.toLocaleString()} note={`${h.sized.toLocaleString()} with a known amount`} />
              <Stat label="Disclosed" value={usd(h.usd)} note="sum of rounds with a known amount" />
              <Stat label="Investors in them" value={h.investors.toLocaleString()} />
              <Stat label="Median seed round" value={h.median_seed != null ? usd(h.median_seed) : "–"} />
              <Stat label="Median Series A" value={h.median_series_a != null ? usd(h.median_series_a) : "–"} />
              <Stat label="Exits (apart)" value={h.exits.toLocaleString()} note={h.exits_usd ? `${usd(h.exits_usd)} disclosed` : "acquisitions and listings"} />
            </div>
          ) : (
            <Card className="p-4 space-y-1" data-testid="headline-checking">
              <p className="font-semibold">Totals are being checked</p>
              <p className="text-sm text-muted-foreground">We are checking every round in this period: is it a startup round, an exit, or not startup funding at all, and is it reported twice? {(h.checked ?? 0).toLocaleString()} of {(h.in_window ?? 0).toLocaleString()} checked so far. The totals appear here when the check is done.</p>
            </Card>
          )}
          {h.recall.checks >= 10 && (
            <p className="text-sm">How complete: of {h.recall.checks.toLocaleString()} rounds that other trackers named publicly, we had {h.recall.found.toLocaleString()} ({Math.round((h.recall.found / h.recall.checks) * 100)}%). We check this every night and add the ones we missed.</p>
          )}
        </section>
      )}

      <Compare />
      <Reports />

      <Card className="p-5 space-y-3 bg-primary/5 border-primary/20">
        <h2 className="text-lg font-bold">See the rounds behind these numbers</h2>
        <p className="text-sm text-muted-foreground">Filter by country, sector, stage, amount and investor. See who led, who joined, who co-invests with whom, and the article behind every fact. Save a search and get new rounds by email. Free while we build it with the people who use it.</p>
        {cta}
      </Card>
    </div>
  );
}
