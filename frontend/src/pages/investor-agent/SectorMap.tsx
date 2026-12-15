// Investor Match: companies like yours that raised lately, and who backed them.
import { useState } from "react";
import { Building2, TrendingUp } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { type AgentResult, countryName, type Criteria, type Preview, monthYearOf, type Peer, peerText, type SectorMapRow } from "@/lib/investor-agent";
import { host } from "./shared";

// ── Companies like yours ───────────────────────────────────────────────────
export function groupTitle(r: AgentResult, prev: AgentResult | undefined, cr: Criteria): string | null {
  const g = (x: AgentResult) => x.tier == null ? 0 : x.tier <= 2 ? 1 : x.tier === 3 ? 3 : 4;
  if (prev && g(prev) === g(r)) return null;
  if (g(r) === 1) return `Backed ${cr.sector} companies like yours`;
  if (g(r) === 3) return "Backed sectors next to yours";
  if (g(r) === 4) return `Say they invest in ${cr.sector}`;
  return null;
}

export function PeerBlock({ peers, near }: { peers: Peer[]; near: boolean }) {
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30 p-3 space-y-1.5" data-testid="agent-peers">
      <h3 className="text-sm font-semibold flex items-center gap-1.5"><Building2 className="h-4 w-4" /> {near ? "Companies they backed in sectors next to yours" : "Companies like yours they backed"}</h3>
      <ul className="space-y-1">
        {peers.slice(0, 5).map((p) => (
          <li key={p.name} className="text-sm flex flex-wrap items-baseline gap-x-2">
            <span>{peerText(p)}</span>
            {p.source && <a href={p.source} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline min-h-[24px]">{p.date ? "the round" : "their portfolio"} ({host(p.source)})</a>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Free, before the list: the companies like yours that raised lately (names of investors come with the list). */
export function MapTeaser({ preview, cr }: { preview: Preview; cr: Criteria }) {
  const same = (preview.sector_map ?? []).filter((m) => !m.near);
  const backers = preview.backers ?? 0;
  if (!same.length && !backers) return null;
  const years = cr.years ?? 3;
  return (
    <p className="text-xs text-muted-foreground" data-testid="agent-map-teaser">
      {same.length > 0 && <>{same.length} {cr.sector} compan{same.length === 1 ? "y" : "ies"} like yours raised in the last {years} years ({same.slice(0, 4).map((m) => m.company).join(", ")}{same.length > 4 ? "…" : ""}). </>}
      {backers > 0 && <><b className="text-foreground">{backers}</b> investor{backers === 1 ? " has" : "s have"} backed companies like yours — they come first in your list.</>}
    </p>
  );
}

export function SectorMap({ rows, cr }: { rows: SectorMapRow[]; cr: Criteria }) {
  const [all, setAll] = useState(false);
  const same = rows.filter((m) => !m.near);
  const near = rows.filter((m) => m.near);
  const years = cr.years ?? 3;
  const where = cr.country ? countryName(cr.country) : "Africa";
  const Row = ({ m }: { m: SectorMapRow }) => (
    <li className="py-2 border-t first:border-t-0 space-y-1">
      <div className="text-sm flex flex-wrap items-baseline gap-x-2">
        <b>{m.company}</b>
        <span className="text-muted-foreground">{[m.country ? countryName(m.country) : null, m.round, m.amount, monthYearOf(m.date)].filter(Boolean).join(" · ")}</span>
        {m.source && <a href={m.source} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground hover:underline">source</a>}
      </div>
      {m.investors.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {m.investors.map((i) => (
            <span key={i.id} className={cn("rounded-full border px-2 py-0.5 text-xs", i.in_list ? "border-primary bg-primary/10 font-medium" : "bg-background")}>
              {i.name}{i.lead ? " · led" : ""}
            </span>
          ))}
        </div>
      )}
    </li>
  );
  const shownSame = all ? same : same.slice(0, 5);
  return (
    <Card className="p-4 space-y-2" data-testid="agent-sector-map">
      <h2 className="font-semibold flex items-center gap-1.5"><TrendingUp className="h-4 w-4" /> Who backs {cr.sector} now</h2>
      <p className="text-sm text-muted-foreground">
        Companies like yours that raised in the last {years} years{cr.country ? `, ${where} first` : ""}, and every investor in those rounds.
        Highlighted names are in your lists. These investors have already said yes to {cr.sector} — that's why they come first.
      </p>
      {same.length ? <ul>{shownSame.map((m) => <Row key={m.company} m={m} />)}</ul>
        : <p className="text-sm">We have no {cr.sector} rounds in {where} from the last {years} years yet. Try 5 years, or "anywhere in Africa".</p>}
      {all && near.length > 0 && (
        <>
          <h3 className="text-sm font-semibold pt-2">Sectors next to yours</h3>
          <ul>{near.map((m) => <Row key={m.company} m={m} />)}</ul>
        </>
      )}
      {(same.length > 5 || near.length > 0) && (
        <Button variant="ghost" size="sm" className="min-h-[40px] -ml-2" onClick={() => setAll(!all)} data-testid="agent-map-more">
          {all ? "Show less" : `Show all${near.length ? ` (and ${near.length} in sectors next to yours)` : ""}`}
        </Button>
      )}
    </Card>
  );
}
