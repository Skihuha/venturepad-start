// ── Investor Home › Your market ──────────────────────────────────────────────
// The Market read through the investor's own thesis (lib/investor-home.ts): their stages, and
// one of their sectors and places at a time (chips): four tiles (last 90 days against the 90
// before), then the Market itself on the same filters. The charts live there, not here.
import "@/styles/pulse.css";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ArrowRight, Loader2 } from "@/components/icons";
import { clean, paramsWithFilters, type Filters } from "@/lib/market-explorer";
import { pulseApi } from "@/lib/market-pulse";
import { homeFilters, thesisSpace, type Option } from "@/lib/investor-home";
import { Tiles } from "@/components/market-intel/pulse/PulseTab";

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

  const { data: p, isLoading } = useQuery({ queryKey: ["market-pulse", key], queryFn: () => pulseApi.get(f), staleTime: 5 * 60_000, placeholderData: keepPreviousData });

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
          <Tiles p={p} />
          <div className="flex flex-wrap gap-2">
            {([["pulse", "Funding trends"], ["deals", "New rounds"], ["leads", "Who leads here"], ["coinvestors", "Who invests together"]] as const).map(([tab, label]) => (
              <Button key={tab} asChild variant="outline" className="h-10 gap-1"><Link to={link(tab, f)}>{label} <ArrowRight className="h-4 w-4" /></Link></Button>
            ))}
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
