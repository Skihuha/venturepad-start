// ── Market › Deals: the explorer ──────────────────────────────────────────────
// Every startup round and exit we can stand behind, filtered in the URL, summed up at
// the top (exits always counted apart), 20 at a time, each round opening a sheet with
// its sources. Save a search for a weekly email, export a CSV, copy the link, or ask
// us what the filters can't answer. Free while we test whether it's worth paying for.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BadgeCheck, Bookmark, Copy, Download, MessageCircle, TrendingUp } from "@/components/icons";
import { ExplorerFilters } from "@/components/market-intel/ExplorerFilters";
import { RoundSheet } from "@/components/market-intel/RoundSheet";
import { AskDialog, ExplorerYours, SaveSearchDialog } from "@/components/market-intel/ExplorerPanels";
import {
  explorer, filtersFromParams, paramsWithFilters, describe, summaryLine, coverageLine, usd, asWritten, roundDate, leads, others,
  toCsv, clean, COVERAGE_FROM, type ExploreResult, type ExploreRow, type Filters,
  stageText,
} from "@/lib/market-explorer";
import { trackEvent } from "@/lib/funnel";
import { nairobiDay } from "@/lib/tz";

const errText = (e: unknown) => (e instanceof Error && !/PGRST|violates|JWT|syntax|relation/.test(e.message) ? e.message : "That didn't work. Try again.");
const LAST_FULL_YEAR = Number(nairobiDay().slice(0, 4)) - 1;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Investors({ r, max = 3 }: { r: ExploreRow; max?: number }) {
  const l = leads(r), o = others(r);
  if (!r.investors.length) return <span className="text-muted-foreground">Investors not named</span>;
  const shown = [...l, ...o].slice(0, max);
  const more = r.investors.length - shown.length;
  return (
    <span>
      {shown.map((i, k) => (
        <span key={i.slug + k}>{k > 0 && ", "}
          <Link to={`/market-intelligence/investor/${encodeURIComponent(i.slug)}`} className="underline-offset-2 hover:underline" onClick={(e) => e.stopPropagation()}>{i.name}</Link>
          {i.role === "lead" && <span className="text-muted-foreground"> (lead)</span>}
        </span>
      ))}
      {more > 0 && <span className="text-muted-foreground"> +{more}</span>}
    </span>
  );
}

function Amount({ r }: { r: ExploreRow }) {
  const w = asWritten(r.amount_original, r.currency);
  return <span className="font-semibold whitespace-nowrap" title={w ? `As written: ${w}` : undefined}>{usd(r.amount_usd)}</span>;
}

function RowCard({ r, open }: { r: ExploreRow; open: () => void }) {
  return (
    // The company name is the button and stretches over the card; investor links sit above it.
    <li className="relative rounded-md border p-3 space-y-1 hover:bg-muted/40 focus-within:ring-2 focus-within:ring-ring" data-testid="explore-row">
        <div className="flex items-start justify-between gap-2">
          <button type="button" onClick={open} className="font-semibold text-left outline-none after:absolute after:inset-0">{r.company}</button>
          <Amount r={r} />
        </div>
        <div className="text-xs text-muted-foreground flex flex-wrap gap-x-2">
          {r.scope === "exit" ? <Badge variant="secondary" className="h-5">Exit</Badge> : <span>{stageText(r, true) ?? "Stage not stated"}</span>}
          <span>{roundDate(r.date_announced, r.date_precision)}</span>
          {r.country && <span>{r.country}</span>}
          {r.sectors[0] && <span>{r.sectors[0]}</span>}
          {r.confirmed && <span className="inline-flex items-center gap-0.5 text-primary"><BadgeCheck className="h-3 w-3" /> confirmed</span>}
        </div>
        <div className="text-sm [&_a]:relative [&_a]:z-10"><Investors r={r} /></div>
    </li>
  );
}

function RowTable({ rows, open }: { rows: ExploreRow[]; open: (id: string) => void }) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left">
          <tr><th className="p-2 font-medium">Date</th><th className="p-2 font-medium">Company</th><th className="p-2 font-medium">Round</th>
            <th className="p-2 font-medium text-right">Amount</th><th className="p-2 font-medium">Investors</th><th className="p-2 font-medium">Sources</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t hover:bg-muted/30 cursor-pointer" onClick={() => open(r.id)} data-testid="explore-row">
              <td className="p-2 whitespace-nowrap text-muted-foreground">{roundDate(r.date_announced, r.date_precision)}</td>
              <td className="p-2">
                <button type="button" className="font-medium text-left min-h-10 hover:underline" onClick={(e) => { e.stopPropagation(); open(r.id); }}>{r.company}</button>
                <div className="text-xs text-muted-foreground">{[r.country, r.sectors[0]].filter(Boolean).join(" · ")}</div>
              </td>
              <td className="p-2 whitespace-nowrap">{r.scope === "exit" ? <Badge variant="secondary">Exit</Badge> : stageText(r, true) ?? <span className="text-muted-foreground">Not stated</span>}
                {r.instrument && r.instrument !== "Equity" && <div className="text-xs text-muted-foreground">{r.instrument}</div>}</td>
              <td className="p-2 text-right"><Amount r={r} /></td>
              <td className="p-2"><Investors r={r} max={4} /></td>
              <td className="p-2 whitespace-nowrap text-muted-foreground">{r.sources}{r.confirmed && <BadgeCheck className="inline h-3.5 w-3.5 ml-1 text-primary" aria-label="Confirmed by the fund" />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Coverage: how many of a tracker's rounds we have for one year. */
function Coverage({ f }: { f: Filters }) {
  const single = f.from && f.to && f.from.slice(0, 4) === f.to.slice(0, 4) ? Number(f.from.slice(0, 4)) : null;
  const year = single ?? LAST_FULL_YEAR;
  const { data = [] } = useQuery({ queryKey: ["market-benchmarks", year], queryFn: () => explorer.benchmarks(year), staleTime: 60 * 60_000 });
  const best = data.find((b) => /disrupt/i.test(b.source) && b.their_count && b.ours) ?? data.find((b) => b.their_count && b.ours);
  const line = best ? coverageLine(year, best.ours!.count, best.their_count, best.source) : null;
  const early = (f.from ? Number(f.from.slice(0, 4)) : 0) < COVERAGE_FROM;
  if (!line && !early) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {line}{line && " "}
      {early && `Before ${COVERAGE_FROM} our coverage is thinner while we read older news. `}
      <Link to="/africa-funding#compare" className="underline">How we compare with other trackers</Link>
    </p>
  );
}

function Summary({ d, f, set }: { d: ExploreResult; f: Filters; set: (f: Filters) => void }) {
  const s = d.summary;
  const exits = f.exits ?? "include";
  const maxYear = Math.max(1, ...d.by_year.map((y) => y.rounds));
  return (
    <Card className="p-4 space-y-3" data-testid="explore-summary">
      <p className="text-lg font-semibold">{summaryLine(s, exits)}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {exits !== "only" && s.median_usd != null && <span>Median round {usd(s.median_usd)}</span>}
        {s.companies > 0 && <span>{s.companies.toLocaleString()} companies</span>}
        {s.first && s.last && <span>{roundDate(s.first)} – {roundDate(s.last)}</span>}
      </div>
      {exits === "include" && s.exits > 0 && (
        <p className="text-sm">
          Also {s.exits} {s.exits === 1 ? "exit" : "exits"}{s.exits_usd ? ` (${usd(s.exits_usd)} disclosed)` : ""}, listed but not added to the round totals.{" "}
          <button type="button" className="underline min-h-10" onClick={() => set({ ...f, exits: "exclude" })}>Leave exits out</button>
        </p>
      )}
      {exits === "exclude" && <p className="text-sm text-muted-foreground">Exits (acquisitions and listings) are left out. <button type="button" className="underline min-h-10" onClick={() => set({ ...f, exits: undefined })}>Show them</button></p>}
      {d.top_leads.length > 0 && exits !== "only" && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Led the most of these</p>
          <div className="flex flex-wrap gap-1.5">
            {d.top_leads.map((l) => (
              <Link key={l.id} to={`/market-intelligence/investor/${encodeURIComponent(l.slug)}`}
                className="inline-flex items-center h-10 px-3 rounded-full border text-sm hover:bg-muted">{l.name} <span className="ml-1 text-muted-foreground">{l.rounds}</span></Link>
            ))}
          </div>
        </div>
      )}
      {d.by_year.length > 1 && (
        <details className="text-sm">
          <summary className="cursor-pointer min-h-10 flex items-center text-muted-foreground">Rounds by year{d.by_stage.length ? " and stage" : ""}</summary>
          <table className="mt-2 w-full max-w-md text-sm">
            <tbody>
              {d.by_year.map((y) => (
                <tr key={y.year}>
                  <td className="py-1 pr-2 w-12">{y.year}</td>
                  <td className="py-1"><div className="h-3 rounded bg-primary/70" style={{ width: `${Math.max(2, (y.rounds / maxYear) * 100)}%` }} /></td>
                  <td className="py-1 pl-2 text-right whitespace-nowrap">{y.rounds} · {usd(y.usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.by_stage.length > 0 && <p className="mt-2 text-muted-foreground">{d.by_stage.map((b) => `${b.stage} ${b.rounds}`).join(" · ")}</p>}
        </details>
      )}
      <Coverage f={f} />
    </Card>
  );
}

export function DealsExplorer() {
  const [params, setParams] = useSearchParams();
  const f = useMemo(() => filtersFromParams(params), [params]);
  const key = JSON.stringify(clean(f));
  const roundId = params.get("round");
  const [investorName, setInvestorName] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);

  const set = (next: Filters) => setParams((p) => { const n = paramsWithFilters(p, clean(next)); n.set("tab", "deals"); n.delete("round"); return n; }, { replace: true });
  const openRound = (id: string) => { trackEvent("market_round", {}); setParams((p) => { const n = new URLSearchParams(p); n.set("round", id); return n; }); };
  const closeRound = () => setParams((p) => { const n = new URLSearchParams(p); n.delete("round"); return n; }, { replace: true });

  const q = useInfiniteQuery({
    queryKey: ["market-explore", key],
    queryFn: ({ pageParam }) => explorer.explore(f, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => { const seen = pages.reduce((n, p) => n + p.rows.length, 0); return seen < last.total && last.rows.length > 0 ? seen : undefined; },
    staleTime: 2 * 60_000,
  });
  const first = q.data?.pages[0];
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];

  useEffect(() => { trackEvent("market_explore", { filters: Object.keys(clean(f)).length }); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // The investor filter came from a link: name it from the list when we can.
  useEffect(() => {
    if (!f.investor) { setInvestorName(null); return; }
    const hit = first?.top_leads.find((l) => l.slug === f.investor) ?? rows.flatMap((r) => r.investors).find((i) => i.slug === f.investor);
    if (hit && !investorName) setInvestorName(hit.name);
  }, [f.investor, first]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = describe(f, { investor: investorName });
  const exp = useMutation({
    mutationFn: () => explorer.export(f),
    onSuccess: (r) => {
      trackEvent("market_export", { rows: r.count });
      if (!r.rows.length) { toast.info("No rounds match these filters"); return; }
      download(`african-rounds-${nairobiDay()}.csv`, toCsv(r.rows));
      toast.success(`${r.count.toLocaleString()} rows downloaded. ${r.left.toLocaleString()} of this month's ${r.limit.toLocaleString()} free rows left.`);
    },
    onError: (e) => toast.error(errText(e)),
  });
  const copy = async () => {
    const n = new URLSearchParams(params); n.delete("round");
    try { await navigator.clipboard.writeText(`${window.location.origin}/market-intelligence?${n.toString()}`); toast.success("Link copied. Anyone signed in sees the same rounds."); }
    catch { toast.error("Couldn't copy. Copy the address bar instead."); }
  };

  return (
    <div className="space-y-4" data-testid="deals-explorer">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Every African startup round we can source</h2>
        <p className="text-sm text-muted-foreground">Each round links to the articles it came from. Exits are counted apart. Free while we test it: tell us what's missing.</p>
      </div>
      <ExplorerFilters f={f} set={set} investorName={investorName} setInvestorName={setInvestorName} />

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-10 gap-2" onClick={() => setSaveOpen(true)} disabled={!Object.keys(clean({ ...f, sort: undefined })).length} title="Set a filter first" data-testid="save-search">
          <Bookmark className="h-4 w-4" /> Save search
        </Button>
        <Button variant="outline" className="h-10 gap-2" onClick={() => exp.mutate()} disabled={exp.isPending || !first?.total} data-testid="export-csv">
          <Download className="h-4 w-4" /> {exp.isPending ? "Preparing…" : "Export CSV"}
        </Button>
        <Button variant="outline" className="h-10 gap-2" onClick={copy}><Copy className="h-4 w-4" /> Copy link</Button>
        <Button variant="outline" className="h-10 gap-2" onClick={() => setAskOpen(true)}><MessageCircle className="h-4 w-4" /> Ask us</Button>
      </div>

      {q.isLoading && <div className="text-center py-16 text-muted-foreground text-sm animate-pulse">Loading rounds…</div>}
      {q.error && <Card className="p-6 text-sm">We couldn't load the rounds. {errText(q.error)} <Button variant="link" className="h-10" onClick={() => q.refetch()}>Try again</Button></Card>}
      {first && <Summary d={first} f={f} set={set} />}

      {first && first.total === 0 && (
        <div className="text-center py-16 bg-card border rounded-[8px] space-y-2">
          <TrendingUp className="h-10 w-10 text-muted-foreground mx-auto opacity-50" />
          <h3 className="font-semibold">No rounds match these filters</h3>
          <p className="text-sm text-muted-foreground">Try a wider amount or year, or <button type="button" className="underline" onClick={() => setAskOpen(true)}>ask us</button>: we may know of rounds we haven't sourced yet.</p>
        </div>
      )}

      {rows.length > 0 && <>
        <ul className="space-y-2 md:hidden">{rows.map((r) => <RowCard key={r.id} r={r} open={() => openRound(r.id)} />)}</ul>
        <div className="hidden md:block"><RowTable rows={rows} open={openRound} /></div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>Showing {rows.length.toLocaleString()} of {first!.total.toLocaleString()}</span>
          {q.hasNextPage && <Button variant="outline" className="h-11" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()} data-testid="explore-more">
            {q.isFetchingNextPage ? "Loading…" : `Show 20 more (${(first!.total - rows.length).toLocaleString()} left)`}</Button>}
        </div>
        <p className="text-xs text-muted-foreground">Missing a round, or something wrong? Open the round and press "Report an error", or <button type="button" className="inline-flex min-h-10 items-center underline" onClick={() => setAskOpen(true)}>tell us about a round we don't have</button>.</p>
      </>}

      <ExplorerYours f={f} />
      <SaveSearchDialog open={saveOpen} onOpenChange={setSaveOpen} f={f} name={name} />
      <AskDialog open={askOpen} onOpenChange={setAskOpen} f={f} />
      <RoundSheet id={roundId} onClose={closeRound} />
    </div>
  );
}
