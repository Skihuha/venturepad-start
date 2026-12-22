import { Filter, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { REGION_FILTERS } from "@/lib/opportunities-cloud";

export interface OpportunityFilterState {
  country: string;
  sector: string;
  rolling: "" | "true" | "false";
}

export const EMPTY_FILTERS: OpportunityFilterState = { country: "", sector: "", rolling: "" };

interface OpportunityFiltersProps {
  filters: OpportunityFilterState;
  onChange: (filters: OpportunityFilterState) => void;
  countries: string[];
  sectors: string[];
}

const ROLLING_OPTIONS: { value: OpportunityFilterState["rolling"]; label: string }[] = [
  { value: "", label: "All" },
  { value: "false", label: "Has Deadline" },
  { value: "true", label: "Rolling Basis" },
];

export function OpportunityFilters({ filters, onChange, countries, sectors }: OpportunityFiltersProps) {
  const hasActiveFilters = filters.country || filters.sector || filters.rolling;

  return (
    <div className="flex flex-wrap items-center gap-3 p-4 bg-card border rounded-[8px]">
      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground shrink-0">
        <Filter className="h-3.5 w-3.5" /> Filter
      </span>

      <select
        value={filters.country}
        onChange={(e) => onChange({ ...filters, country: e.target.value })}
        aria-label="Where you are"
        className="text-sm px-3 py-1.5 h-10 md:h-auto rounded-md border bg-background max-w-full"
      >
        <option value="">All Countries</option>
        <optgroup label="Regions">
          {REGION_FILTERS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </optgroup>
        <optgroup label="Countries">
        {countries.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
        </optgroup>
      </select>

      <select
        value={filters.sector}
        onChange={(e) => onChange({ ...filters, sector: e.target.value })}
        aria-label="Sector"
        className="text-sm px-3 py-1.5 h-10 md:h-auto rounded-md border bg-background"
      >
        <option value="">All Sectors</option>
        {sectors.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>

      <div className="flex items-center gap-1 rounded-md border p-0.5">
        {ROLLING_OPTIONS.map((opt) => (
          <button aria-pressed={filters.rolling === opt.value}
            key={opt.value}
            onClick={() => onChange({ ...filters, rolling: opt.value })}
            className={cn(
              "text-xs font-semibold px-2.5 py-1 rounded transition-colors",
              filters.rolling === opt.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {hasActiveFilters && (
        <button
          onClick={() => onChange(EMPTY_FILTERS)}
          className="flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-destructive transition-colors ml-auto"
        >
          <X className="h-3.5 w-3.5" /> Clear
        </button>
      )}
    </div>
  );
}
