// ── Graph Explorer: walk the investor ↔ startup network ──────────────────────
// Start anywhere (search, or the most connected investor), click any node to
// re-centre on it and keep following the chain. Founders and investors only.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Network, Search, X, ChevronRight, Users2, Building2, UserRound, Link2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { NetworkGraph } from "@/components/graph/NetworkGraph";
import { TYPE_DOT } from "@/components/graph/ConnectionList";
import { graphApi, profilePath, INVESTOR_TYPE_SHORT, type GraphNode, type NodeType, type SearchHit } from "@/lib/graph";

const fmt = (n: number | undefined) => (n ?? 0).toLocaleString();
const dotFor = (type: NodeType, kind?: string) => (type === "company" ? TYPE_DOT.company : kind === "person" ? TYPE_DOT.angel : TYPE_DOT.investor);
const kindLabel = (n: { type: NodeType; kind?: string; sub?: string | null }) =>
  n.type === "company" ? "Startup" : n.kind === "person" ? "Angel" : INVESTOR_TYPE_SHORT[n.sub ?? ""] ?? "Investor";

type Crumb = { type: NodeType; id: string; name: string };

export default function GraphExplorerPage() {
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const focusType: NodeType | null = params.get("investor") ? "investor" : params.get("company") ? "company" : null;
  const focusId = params.get("investor") ?? params.get("company");
  const [hops, setHops] = useState<1 | 2>(2);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [trail, setTrail] = useState<Crumb[]>([]);

  const { data: overview } = useQuery({ queryKey: ["graph-overview"], queryFn: graphApi.overview, staleTime: 10 * 60_000 });

  // default focus: the most connected investor
  useEffect(() => {
    if (!focusId && overview?.top_investors?.[0]) {
      setParams({ investor: overview.top_investors[0].id }, { replace: true });
    }
  }, [focusId, overview, setParams]);

  const { data: hood, isLoading, isError, error } = useQuery({
    queryKey: ["graph-neighborhood", focusType, focusId, hops, "explorer"],
    queryFn: () => graphApi.neighborhood(focusType!, focusId!, hops, hops === 2 ? 45 : 80),
    enabled: !!focusType && !!focusId,
    staleTime: 10 * 60_000,
  });
  const center = hood?.nodes.find((n) => n.key === hood.center) ?? null;

  // keep a trail of the chain the user followed
  useEffect(() => {
    if (!center) return;
    setSelected(center);
    setTrail((t) => (t[t.length - 1]?.id === center.id ? t : [...t.filter((c) => c.id !== center.id), { type: center.type, id: center.id, name: center.name }].slice(-8)));
  }, [center?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusOn = (type: NodeType, id: string) => setParams({ [type]: id });

  return (
    <div className="max-w-6xl mx-auto w-full space-y-5 animate-fade-in pb-12">
      <Link to="/market-intelligence" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Market Intelligence
      </Link>

      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold flex items-center gap-2"><Network className="h-6 w-6 text-primary" /> Investor Graph</h1>
          <p className="text-muted-foreground mt-1 max-w-2xl">
            Who invests with whom, and in what. Click any investor, angel or startup to centre the map on it and keep following the chain.
          </p>
        </div>
        <GraphSearch onPick={(h) => focusOn(h.type, h.id)} />
      </div>

      {/* global numbers */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {[
          ["Investors", overview?.investors], ["Angels", overview?.angels], ["Startups", overview?.startups],
          ["Investments", overview?.investments], ["Co-investor pairs", overview?.coinvest_pairs], ["Angel affiliations", overview?.affiliations],
        ].map(([label, value]) => (
          <Card key={label as string} className="px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className="text-lg font-bold tabular-nums">{overview ? fmt(value as number) : "—"}</p>
          </Card>
        ))}
      </div>

      {/* trail */}
      {trail.length > 1 && (
        <nav aria-label="Path you followed" className="flex flex-wrap items-center gap-1 text-sm">
          {trail.map((c, i) => (
            <span key={c.id} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
              <button type="button" onClick={() => focusOn(c.type, c.id)}
                className={`rounded-full px-2.5 py-0.5 border ${c.id === focusId ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}>
                {c.name}
              </button>
            </span>
          ))}
        </nav>
      )}

      <div className="grid lg:grid-cols-[1fr_300px] gap-4 items-start">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground min-w-0 truncate">
              {center ? <>Centred on <span className="font-semibold text-foreground">{center.name}</span></> : "Loading…"}
            </p>
            <div className="inline-flex rounded-md border p-0.5 text-xs shrink-0" role="group" aria-label="Depth">
              {([1, 2] as const).map((h) => (
                <button key={h} type="button" onClick={() => setHops(h)} aria-pressed={hops === h}
                  className={`px-2.5 py-1 rounded ${hops === h ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                  {h === 1 ? "Direct" : "+ one step"}
                </button>
              ))}
            </div>
          </div>
          {isLoading || !hood ? (
            <div className="rounded-lg border bg-muted/40 animate-pulse" style={{ height: isMobile ? 380 : 560 }} aria-label="Loading graph" />
          ) : isError ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">{(error as any)?.detail ?? "Couldn't load the graph."}</Card>
          ) : (
            <NetworkGraph data={hood} height={isMobile ? 380 : 560} selectedKey={selected?.key}
              onSelect={(n) => { if (n.key === hood.center) setSelected(n); else focusOn(n.type, n.id); }} />
          )}
          {hood && (
            <p className="text-xs text-muted-foreground">
              {fmt(hood.totals.direct)} direct · {fmt(hood.totals.second)} one step away
              {hood.nodes.length - 1 < hood.totals.direct + hood.totals.second ? " · map shows the most connected; full lists on the profile" : ""}
            </p>
          )}
        </div>

        {/* selected node panel */}
        <Card className="p-4 space-y-3 lg:sticky lg:top-4">
          {selected ? (
            <>
              <div className="flex items-start gap-2">
                <span className="mt-1.5 h-3 w-3 rounded-full shrink-0" style={{ background: dotFor(selected.type, selected.kind) }} aria-hidden />
                <div className="min-w-0">
                  <p className="font-semibold leading-tight break-words">{selected.name}</p>
                  <p className="text-xs text-muted-foreground">{kindLabel(selected)}{selected.type === "company" && selected.sub ? ` · ${selected.sub}` : ""}</p>
                </div>
              </div>
              <p className="text-sm">
                <span className="font-semibold tabular-nums">{fmt(selected.degree)}</span>{" "}
                {selected.type === "company" ? "investors on record" : "startups on record"}
              </p>
              <div className="flex flex-col gap-2">
                <Button asChild size="sm"><Link to={profilePath(selected, selected.type)}>Open full profile</Link></Button>
                {selected.key !== hood?.center && (
                  <Button size="sm" variant="outline" onClick={() => focusOn(selected.type, selected.id)}>Centre the map here</Button>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">Profiles list every connection with its source (“Listed by the investor”, “Confirmed deal”, “Open data”…).</p>
            </>
          ) : <p className="text-sm text-muted-foreground">Select a node to see details.</p>}
        </Card>
      </div>

      {/* directory of hubs */}
      <div className="grid md:grid-cols-2 gap-4">
        <HubList title="Most connected investors" icon={Users2}
          rows={(overview?.top_investors ?? []).map((x) => ({ id: x.id, type: "investor" as const, kind: x.kind, name: x.name,
            meta: `${fmt(x.startups)} startups · ${fmt(x.co_investors)} co-investors` }))} onPick={focusOn} />
        <HubList title="Most connected startups" icon={Building2}
          rows={(overview?.top_startups ?? []).map((x) => ({ id: x.id, type: "company" as const, name: x.name, meta: `${fmt(x.investors)} investors` }))} onPick={focusOn} />
        <HubList title="Most active angels" icon={UserRound}
          rows={(overview?.top_angels ?? []).map((x) => ({ id: x.id, type: "investor" as const, kind: "person", name: x.name, meta: `${fmt(x.startups)} startups` }))} onPick={focusOn} />
        <Card className="p-4">
          <h2 className="font-semibold text-sm flex items-center gap-2 mb-2"><Link2 className="h-4 w-4" /> Strongest co-investor pairs</h2>
          <ul className="divide-y">
            {(overview?.strongest_pairs ?? []).map((p) => (
              <li key={p.a_slug + p.b_slug} className="py-2 text-sm flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  <Link to={profilePath({ slug: p.a_slug }, "investor")} className="hover:underline">{p.a}</Link>
                  <span className="text-muted-foreground"> + </span>
                  <Link to={profilePath({ slug: p.b_slug }, "investor")} className="hover:underline">{p.b}</Link>
                </span>
                <span className="text-xs text-muted-foreground shrink-0">{p.shared} together</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function HubList({ title, icon: Icon, rows, onPick }: {
  title: string; icon: typeof Users2;
  rows: { id: string; type: NodeType; kind?: string; name: string; meta: string }[];
  onPick: (type: NodeType, id: string) => void;
}) {
  return (
    <Card className="p-4">
      <h2 className="font-semibold text-sm flex items-center gap-2 mb-2"><Icon className="h-4 w-4" /> {title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => { onPick(r.type, r.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                className="w-full flex items-center gap-2 py-2 text-left hover:bg-muted/60 rounded-md -mx-2 px-2">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: dotFor(r.type, r.kind) }} aria-hidden />
                <span className="text-sm font-medium truncate flex-1">{r.name}</span>
                <span className="text-xs text-muted-foreground shrink-0">{r.meta}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function GraphSearch({ onPick }: { onPick: (h: SearchHit) => void }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const { data: hits, isFetching } = useQuery({
    queryKey: ["graph-search", debounced],
    queryFn: () => graphApi.search(debounced, 12),
    enabled: debounced.length >= 2,
    staleTime: 60_000,
  });
  const list = useMemo(() => hits ?? [], [hits]);
  return (
    <div ref={box} className="relative w-full lg:w-96">
      <label className="flex items-center gap-2 rounded-md border bg-card px-3 h-10 focus-within:ring-2 focus-within:ring-ring">
        <Search className="h-4 w-4 text-muted-foreground shrink-0" />
        <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
          placeholder="Search investors, angels, startups…" aria-label="Search the graph"
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
        {q && <button type="button" onClick={() => setQ("")} aria-label="Clear search"><X className="h-4 w-4 text-muted-foreground" /></button>}
      </label>
      {open && debounced.length >= 2 && (
        <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-lg max-h-80 overflow-y-auto">
          {isFetching && !list.length ? <p className="p-3 text-sm text-muted-foreground">Searching…</p>
            : !list.length ? <p className="p-3 text-sm text-muted-foreground">No match.</p>
            : list.map((h) => (
              <button key={h.type + h.id} type="button" onClick={() => { onPick(h); setOpen(false); setQ(""); }}
                className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-muted">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: dotFor(h.type, h.kind) }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium truncate">{h.name}</span>
                  <span className="block text-xs text-muted-foreground truncate">
                    {h.type === "company" ? "Startup" : h.kind === "person" ? "Angel" : INVESTOR_TYPE_SHORT[h.subtitle] ?? "Investor"}
                    {h.type === "company" && h.subtitle ? ` · ${h.subtitle}` : ""}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground shrink-0">{h.degree} links</span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
