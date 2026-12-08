import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Filter, X } from "@/components/icons";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

const STAGES = ["Pre-Seed", "Seed", "Pre-Series A", "Series A", "Series B", "Series C", "Growth", "Bridge", "Grant"];

interface InsightsOptions {
  available_countries: string[];
  available_wedge_sectors: string[];
}

// Sector/country/stage filters for the Deals and Companies tabs, backed by
// GET /market-intel/insights's already-computed available_countries/
// available_wedge_sectors (previously computed server-side and used by nothing).
// State lives in the URL (?sector=&country=&stage=) so it's shareable and survives
// a refresh, matching this page's existing ?tab= convention.
export function MarketIntelFilters({ showStage = true }: { showStage?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();

  const { data } = useQuery({
    queryKey: ["market-intel-insights-options"],
    queryFn: () => apiClient.get<InsightsOptions>("/market-intel/insights"),
    staleTime: 10 * 60_000,
  });

  const sector = searchParams.get("sector") || "";
  const country = searchParams.get("country") || "";
  const stage = searchParams.get("stage") || "";
  const hasFilters = !!(sector || country || stage);

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  const clearAll = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("sector");
    next.delete("country");
    next.delete("stage");
    setSearchParams(next);
  };

  const selectClass = "h-9 rounded-[6px] border border-input bg-background px-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      <select className={selectClass} value={sector} onChange={(e) => updateFilter("sector", e.target.value)}>
        <option value="">All Sectors</option>
        {(data?.available_wedge_sectors || []).map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>
      <select className={selectClass} value={country} onChange={(e) => updateFilter("country", e.target.value)}>
        <option value="">All Countries</option>
        {(data?.available_countries || []).map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      {showStage && (
        <select className={selectClass} value={stage} onChange={(e) => updateFilter("stage", e.target.value)}>
          <option value="">All Stages</option>
          {STAGES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      )}
      {hasFilters && (
        <Button size="sm" variant="ghost" className="h-9 gap-1 text-xs text-muted-foreground" onClick={clearAll}>
          <X className="h-3.5 w-3.5" /> Clear
        </Button>
      )}
    </div>
  );
}

export function useMarketIntelFilterParams() {
  const [searchParams] = useSearchParams();
  return {
    sector: searchParams.get("sector") || undefined,
    country: searchParams.get("country") || undefined,
    stage: searchParams.get("stage") || undefined,
  };
}
