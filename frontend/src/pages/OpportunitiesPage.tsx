import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, GraduationCap, Megaphone, HeartHandshake, RefreshCw, CheckCircle2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuthStore } from "@/stores/auth-store";
import { apiClient } from "@/lib/api-client";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import { toast } from "sonner";
import { InvestorDetailDialog } from "@/components/market-intel/InvestorDetailDialog";
import { InvestorCard, type Investor } from "@/components/market-intel/InvestorCard";
import { OpportunityFilters, EMPTY_FILTERS, type OpportunityFilterState } from "@/components/market-intel/OpportunityFilters";

// ── Opportunities: everything time-bound and actionable ("apply by X") --
// split out of Market Intelligence so that page stays pure market data (deals,
// signals, investor/company research). Backed by GET /investors/opportunities --
// purpose-built for this page (no pagination cap, server-side ranking/filtering),
// distinct from /investors/all which powers Market Intelligence's Investor Finder. ──
const VIEWS = [
  { value: "grants", label: "Grants & Calls", icon: Award },
  { value: "accelerators", label: "Accelerators", icon: GraduationCap },
  { value: "investor-calls", label: "Open Investor Calls", icon: Megaphone },
  { value: "impact", label: "Impact Investors", icon: HeartHandshake },
];

const emptyCopy: Record<string, { title: string; body: string }> = {
  grants: { title: "No open grants right now", body: "Check back soon for new grants and non-dilutive calls. Listings without direct application forms are filtered out." },
  accelerators: { title: "No accelerator cohorts open", body: "Check back soon for new accelerator applications. Listings without direct application forms are filtered out." },
  "investor-calls": { title: "No open investor calls right now", body: "Investors with a verified live intake portal will appear here." },
  impact: { title: "No impact opportunities matched", body: "Try clearing filters — impact opportunities span non-dilutive grants, venture funds, and angel networks." },
};

interface OpportunitiesResponse { items: Investor[]; total: number; }

export default function OpportunitiesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get("tab") || "grants";
  const setActiveView = (view: string) => setSearchParams(view === "grants" ? {} : { tab: view });

  const user = useAuthStore((s) => s.user);
  const founderSector = ((user as any)?.sector ?? "").toLowerCase();
  const { addInvestor } = useInvestorCRMStore();
  const queryClient = useQueryClient();

  const [filters, setFilters] = useState<OpportunityFilterState>(EMPTY_FILTERS);

  const handleAddToCRM = (inv: Investor) => {
    addInvestor({
      name: inv.contact_name || inv.name,
      organization: inv.organization,
      stageId: "lead",
      email: inv.contact_email,
      website: inv.website,
      investor_listing_id: inv.id,
    });
    toast.success(`${inv.contact_name || inv.name} added to your CRM`);
  };

  const [selectedInvestor, setSelectedInvestor] = useState<Investor | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const handleViewDetails = (inv: Investor) => {
    setSelectedInvestor(inv);
    setDetailOpen(true);
  };
  const handleEnriched = (id: string, updates: Partial<Investor>) => {
    setSelectedInvestor((prev) => (prev && prev.id === id ? { ...prev, ...updates } : prev));
    queryClient.invalidateQueries({ queryKey: ["opportunities"] });
  };

  // Unfiltered-by-country/sector fetch for the active tab -- drives the filter
  // dropdown option lists so they always reflect what's actually in this view,
  // not whatever's left after the user already filtered.
  const { data: unfilteredData } = useQuery({
    queryKey: ["opportunities", activeView, "facets"],
    queryFn: () => apiClient.get<OpportunitiesResponse>("/investors/opportunities", { category: activeView }),
    staleTime: 5 * 60_000,
  });
  const countries = useMemo(() => {
    const set = new Set<string>();
    (unfilteredData?.items || []).forEach((inv) => inv.geography_focus?.forEach((g) => set.add(g)));
    return Array.from(set).sort();
  }, [unfilteredData]);
  const sectors = useMemo(() => {
    const set = new Set<string>();
    (unfilteredData?.items || []).forEach((inv) => inv.sector_focus_json?.forEach((s) => set.add(s)));
    return Array.from(set).sort();
  }, [unfilteredData]);

  const { data: apiData, isLoading, isError } = useQuery({
    queryKey: ["opportunities", activeView, filters],
    queryFn: () =>
      apiClient.get<OpportunitiesResponse>("/investors/opportunities", {
        category: activeView,
        country: filters.country || undefined,
        sector: filters.sector || undefined,
        rolling: filters.rolling || undefined,
      }),
    staleTime: 2 * 60_000,
    retry: 1,
  });

  const items = apiData?.items || [];
  // Backend already ranks deadline-soonest-first then rolling-basis after --
  // split into two labeled groups here purely for the section headers.
  const deadlineItems = items.filter((i) => i.deadline);
  const rollingItems = items.filter((i) => !i.deadline && i.is_rolling);
  const ActiveIcon = VIEWS.find((v) => v.value === activeView)?.icon ?? Award;
  const activeLabel = VIEWS.find((v) => v.value === activeView)?.label ?? "";

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">Opportunities</h1>
          <p className="text-muted-foreground mt-1">Grants, accelerator cohorts, and investor calls — ranked by deadline, closest first</p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0 self-start sm:self-auto">
          <CheckCircle2 className="h-3.5 w-3.5" /> Direct Application Links Only
        </div>
      </div>

      <Tabs value={activeView} onValueChange={setActiveView}>
        <TabsList className="w-full overflow-x-auto h-12 px-2 border justify-start">
          {VIEWS.map((v) => (
            <TabsTrigger key={v.value} value={v.value} className="px-4 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <v.icon className="h-3.5 w-3.5" /> {v.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="mt-6">
          <OpportunityFilters filters={filters} onChange={setFilters} countries={countries} sectors={sectors} />
        </div>

        {VIEWS.map((v) => (
          <TabsContent key={v.value} value={v.value} className="mt-8">
            {activeView !== v.value ? null : isLoading ? (
              <div className="text-center py-16 text-muted-foreground text-sm animate-pulse">Loading {v.label.toLowerCase()}…</div>
            ) : isError ? (
              <div className="text-center py-24 bg-card border rounded-[8px]">
                <ActiveIcon className="h-12 w-12 text-destructive mx-auto mb-4 opacity-50" />
                <h3 className="text-lg font-semibold">Couldn't load {v.label.toLowerCase()}</h3>
                <p className="text-muted-foreground mt-1">Something went wrong on our end — try refreshing.</p>
              </div>
            ) : items.length === 0 ? (
              <div className="text-center py-24 bg-card border rounded-[8px]">
                <ActiveIcon className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
                <h3 className="text-lg font-semibold">{emptyCopy[v.value]?.title || "Nothing here yet"}</h3>
                <p className="text-muted-foreground mt-1">{emptyCopy[v.value]?.body}</p>
              </div>
            ) : (
              <div className="space-y-10">
                {deadlineItems.length > 0 && (
                  <div>
                    {rollingItems.length > 0 && (
                      <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">Ranked by Deadline</h2>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {deadlineItems.map((inv) => (
                        <InvestorCard key={inv.id} inv={inv} founderSector={founderSector} addInvestorToCRM={handleAddToCRM} onViewDetails={handleViewDetails} />
                      ))}
                    </div>
                  </div>
                )}
                {rollingItems.length > 0 && (
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-1.5">
                      <RefreshCw className="h-3 w-3" /> Always Accepting Applications
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {rollingItems.map((inv) => (
                        <InvestorCard key={inv.id} inv={inv} founderSector={founderSector} addInvestorToCRM={handleAddToCRM} onViewDetails={handleViewDetails} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <InvestorDetailDialog
        investor={selectedInvestor}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onAddToCRM={handleAddToCRM}
        onEnriched={handleEnriched}
      />
    </div>
  );
}
