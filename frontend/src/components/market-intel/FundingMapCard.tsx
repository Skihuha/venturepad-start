import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Map as MapIcon } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { apiClient } from "@/lib/api-client";
import { AfricaTileMap } from "@/components/market-intel/AfricaTileMap";

interface MapRow { iso2: string; name: string; deals_total: number; deals_12m: number; volume_usd: number; volume_12m_usd: number; companies: number }

function fmtUsd(n: number) {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${n}`;
}

const METRICS = [
  { value: "deals_12m", label: "Deals · 12 months", unit: "deals", money: false },
  { value: "deals_total", label: "Deals · all time", unit: "deals", money: false },
  { value: "volume_12m_usd", label: "$ raised · 12 months", unit: "raised", money: true },
  { value: "volume_usd", label: "$ raised · all time", unit: "raised", money: true },
] as const;

/** Where the money is going: published deals by country, on an Africa tile map. */
export function FundingMapCard() {
  const [metric, setMetric] = useState<(typeof METRICS)[number]["value"]>("deals_12m");
  const [, setSearchParams] = useSearchParams();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["market-intel-map"],
    queryFn: () => apiClient.get<{ countries: MapRow[] }>("/market-intel/map"),
    staleTime: 10 * 60_000,
  });
  const m = METRICS.find((x) => x.value === metric)!;
  const rows = useMemo(() => data?.countries ?? [], [data]);
  const mapData = useMemo(() => Object.fromEntries(rows.map((r) => [r.iso2, {
    value: r[metric],
    detail: `${r.companies} compan${r.companies === 1 ? "y" : "ies"}`,
  }])), [rows, metric]);
  const names = useMemo(() => Object.fromEntries(rows.map((r) => [r.iso2, r.name])), [rows]);

  // Clicking a country opens the deals list filtered to it.
  const openCountry = (iso: string) => setSearchParams({ tab: "deals", country: names[iso] ?? iso });

  return (
    <Card className="p-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <h2 className="font-semibold flex items-center gap-2"><MapIcon className="h-4 w-4" /> Funding map</h2>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Map metric">
          {METRICS.map((x) => (
            <button
              key={x.value}
              type="button"
              role="radio"
              aria-checked={metric === x.value}
              onClick={() => setMetric(x.value)}
              className={`text-xs px-2.5 py-1.5 rounded-full border ${metric === x.value ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>
      {isLoading ? (
        <div className="h-64 animate-pulse bg-muted rounded-[8px]" />
      ) : isError ? (
        <p className="text-sm text-muted-foreground">Couldn't load the map.</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No published deals yet.</p>
      ) : (
        <AfricaTileMap
          data={mapData}
          names={names}
          metricLabel={m.unit}
          formatValue={m.money ? fmtUsd : (v) => String(v)}
          onSelect={openCountry}
        />
      )}
    </Card>
  );
}
