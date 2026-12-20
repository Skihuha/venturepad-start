// ── Investor Home › Your market ──────────────────────────────────────────────
// The Market read through the investor's own thesis (lib/investor-home.ts): their stages, and
// one of their sectors and places at a time (chips). Tiles (last 90 days against the 90
// before), rounds per month by stage, the newest rounds and who leads in that space, with a
// way into Deals, Funding trends and Lead investors on the same filters.
import "@/styles/pulse.css";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { ArrowRight, Loader2 } from "@/components/icons";
import { clean, paramsWithFilters, usd, type Filters } from "@/lib/market-explorer";
import { estNote, pulseApi } from "@/lib/market-pulse";
import { leadsApi } from "@/lib/market-leads";
import { homeFilters, thesisSpace, type Option } from "@/lib/investor-home";
import { RoundList, Tiles } from "@/components/market-intel/pulse/PulseTab";
import { Heartbeat, StageStream } from "@/components/market-intel/pulse/Visuals";
import { visualsApi } from "@/lib/market-visuals";
import { ChartFrame } from "@/components/market-intel/pulse/ChartFrame";

type Thesis = { target_sectors?: string[] | null; target_stages?: string[] | null; target_geographies?: string[] | null };

const link = (tab: string, f: Filters) => {
  const n = paramsWithFilters(new URLSearchParams(), clean(f));
  n.set("tab", tab);
  return `/market-intelligence?${n.toString()}`;
};

export function YourMarket({ thesis, onEdit }: { thesis?: Thesis | null; onEdit: () => void }) {
  const space = useMemo(() => thesisSpace(thesis), [thesis]);
  const [sector, setSector] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const sec = sector ?? space.sectors[0]?.value ?? null;
  const plc = place ?? (space.places.length === 1 ? space.places[0].value : null);
  const f = useMemo(() => homeFilters(space, sec, plc), [space, sec, plc]);
  const key = JSON.stringify(f);
  const [hidden, setHidden] = useState<string[]>([]);

  const { data: p, isLoading } = useQuery({ queryKey: ["market-pulse", key], queryFn: () => pulseApi.get(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData });
  const { data: st } = useQuery({ queryKey: ["market-pulse-stages", key], queryFn: () => pulseApi.stages(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData });
  const { data: vis } = useQuery({ queryKey: ["market-visuals", key], queryFn: () => visualsApi(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData });
  const { data: l } = useQuery({ queryKey: ["market-leads", key], queryFn: () => leadsApi.get(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData });

  const noThesis = !space.sectors.length && !space.places.length && !space.stages.length;
  const parts = [space.sectors.find((s) => s.value === sec)?.label, space.stageLabels.join(", "), space.places.find((x) => x.value === plc)?.label ?? "All of Africa"].filter(Boolean);

  return (
    <section className="space-y-4 pulse-viz" aria-labelledby="ym-h" data-testid="your-market">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 id="ym-h" className="text-lg font-semibold">Your market</h2>
          <p className="text-sm text-muted-foreground">
            {noThesis ? "All African startup rounds. Set your thesis to see your own space." : parts.join(" · ")}
          </p>
        </div>
        {noThesis && <button type="button" onClick={onEdit} className="min-h-10 text-sm font-medium text-primary hover:underline">Set your thesis</button>}
      </div>

      {(space.sectors.length > 1 || space.places.length > 0) && (
        <div className="space-y-2">
          {space.sectors.length > 1 && <Chips label="Sector" options={space.sectors} value={sec} onChange={setSector} />}
          {space.places.length > 0 && <Chips label="Where" options={[{ label: "All of Africa", value: "" }, ...space.places]} value={plc ?? ""} onChange={(v) => setPlace(v || "")} />}
        </div>
      )}

      {isLoading || !p ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div> : (
        <>
          {vis && vis.weeks.length > 0 && (
            <ChartFrame id="ym-pulse" question="Is your space moving this week?" n={vis.weeks.reduce((s, w) => s + w.rounds, 0)}
              how="Startup rounds in your space per Nairobi week over the last 52 weeks. This week is still filling in. The strip scrolls the newest rounds; point at it to stop it."
              table={{ head: ["Week starting", "Rounds"], rows: vis.weeks.map((w) => [w.week, w.rounds]) }}>
              <Heartbeat weeks={vis.weeks} newest={p.newest.slice(0, 10)} />
            </ChartFrame>
          )}
          <Tiles p={p} />
          {st && (
            <ChartFrame id="ym-stage" question="How many rounds each month, and at which stage?" n={p.fill.rounds}
              how={`Startup rounds in your space by the month they were announced, split by stage. Grey: no stage stated and no amount to estimate from.${estNote(p.fill.stage_est)} Tap a stage to hide it.`}
              table={{ head: ["Month", "Rounds"], rows: p.months.map((m) => [m.month, m.rounds]) }}>
              <StageStream stages={st} mode="rounds" hidden={hidden} height={220}
                onToggle={(k) => setHidden((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]))} />
            </ChartFrame>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <RoundList id="ym-new" title="New rounds in your space" rows={p.newest.slice(0, 6)} see={link("deals", f)} />
            <Card className="p-4 space-y-2" data-testid="ym-leads">
              <h3 className="font-semibold">Who leads in your space</h3>
              <p className="text-xs text-muted-foreground">Rounds led in the last 12 months, as the articles name the lead.</p>
              {!l ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : l.ranking.length ? (
                <ol className="divide-y">
                  {l.ranking.slice(0, 6).map((r) => (
                    <li key={r.slug}>
                      <Link to={`/market-intelligence/investor/${encodeURIComponent(r.slug)}`} className="min-h-12 flex items-center justify-between gap-3 text-sm hover:bg-muted rounded px-1">
                        <span className="font-medium truncate">{r.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{r.rounds} led{r.usd ? ` · ${usd(r.usd)}` : ""}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-muted-foreground">No named lead in this space in the last 12 months.</p>}
              <Link to={link("leads", f)} className="min-h-10 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">All lead investors <ArrowRight className="h-4 w-4" /></Link>
            </Card>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={link("pulse", f)} className="min-h-10 inline-flex items-center gap-1 rounded-md border px-3 text-sm font-medium hover:bg-muted">Funding trends for this space <ArrowRight className="h-4 w-4" /></Link>
            <Link to={link("coinvestors", f)} className="min-h-10 inline-flex items-center gap-1 rounded-md border px-3 text-sm font-medium hover:bg-muted">Who invests together here <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </>
      )}
    </section>
  );
}

function Chips({ label, options, value, onChange }: { label: string; options: Option[]; value: string | null; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      <span className="text-xs text-muted-foreground w-14 shrink-0">{label}</span>
      {options.map((o) => (
        <button key={o.value || "all"} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`min-h-10 rounded-full border px-3 text-sm ${value === o.value ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
