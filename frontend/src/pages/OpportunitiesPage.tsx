import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, GraduationCap, Megaphone } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuthStore } from "@/stores/auth-store";
import { apiClient } from "@/lib/api-client";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import { toast } from "sonner";
import { InvestorDetailDialog } from "@/components/market-intel/InvestorDetailDialog";
import { InvestorCard, type Investor } from "@/components/market-intel/InvestorCard";

// ── Opportunities: everything time-bound and actionable ("apply by X") --
// split out of Market Intelligence so that page stays pure market data (deals,
// signals, investor/company research). Same underlying InvestorListing data
// (GET /investors/all), sliced three ways by category + whether there's a live
// application window open right now. ──────────────────────────────────────────
const VIEWS = [
  { value: "grants", label: "Grants & Calls", icon: Award },
  { value: "accelerators", label: "Accelerators", icon: GraduationCap },
  { value: "investor-calls", label: "Open Investor Calls", icon: Megaphone },
];

function sortByDeadline(items: Investor[]): Investor[] {
  return [...items].sort((a, b) => {
    if (!a.deadline && !b.deadline) return 0;
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });
}

function isOpenDeadline(deadline?: string | null): boolean {
  if (!deadline) return false;
  const d = new Date(deadline);
  return !isNaN(d.getTime()) && d.getTime() >= Date.now() - 24 * 60 * 60 * 1000; // grace for "today"
}

export default function OpportunitiesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get("tab") || "grants";
  const setActiveView = (view: string) => setSearchParams(view === "grants" ? {} : { tab: view });

  const user = useAuthStore((s) => s.user);
  const founderSector = ((user as any)?.sector ?? "").toLowerCase();
  const { addInvestor } = useInvestorCRMStore();
  const queryClient = useQueryClient();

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
    queryClient.setQueryData<{ items: Investor[]; source: string; total: number }>(["investors"], (old) => {
      if (!old) return old;
      return { ...old, items: old.items.map((i) => (i.id === id ? { ...i, ...updates } : i)) };
    });
  };

  const { data: apiData, isLoading, isError } = useQuery({
    queryKey: ["investors"],
    queryFn: () => apiClient.get<{ items: Investor[]; source: string; total: number }>("/investors/all"),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const allInvestors: Investor[] = apiData?.items || [];
  const grants = sortByDeadline(allInvestors.filter((inv) => inv.category === "grants"));
  const accelerators = sortByDeadline(allInvestors.filter((inv) => inv.category === "accelerators"));
  // Open Investor Calls: VC/angel listings with a live application deadline right
  // now -- distinct from Grants/Accelerators (their own tabs) and from general
  // Investor Finder browsing on Market Intelligence (research, not action).
  const investorCalls = sortByDeadline(
    allInvestors.filter((inv) => (inv.category === "vcs" || inv.category === "angels") && isOpenDeadline(inv.deadline))
  );

  const listByView: Record<string, Investor[]> = { grants, accelerators, "investor-calls": investorCalls };
  const emptyCopy: Record<string, { title: string; body: string }> = {
    grants: { title: "No open grants right now", body: "Check back soon for new grants and non-dilutive calls." },
    accelerators: { title: "No accelerator cohorts open", body: "Check back soon for new accelerator applications." },
    "investor-calls": { title: "No open investor calls right now", body: "Investors with a live application window will appear here." },
  };

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-12">
      <div>
        <h1 className="font-sans text-2xl lg:text-3xl font-bold">Opportunities</h1>
        <p className="text-muted-foreground mt-1">Grants, accelerator cohorts, and investor calls open for applications right now</p>
      </div>

      <Tabs value={activeView} onValueChange={setActiveView}>
        <TabsList className="w-full overflow-x-auto h-12 px-2 border justify-start">
          {VIEWS.map((v) => (
            <TabsTrigger key={v.value} value={v.value} className="px-4 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <v.icon className="h-3.5 w-3.5" /> {v.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {VIEWS.map((v) => (
          <TabsContent key={v.value} value={v.value} className="mt-8">
            {isLoading ? (
              <div className="text-center py-16 text-muted-foreground text-sm animate-pulse">Loading {v.label.toLowerCase()}…</div>
            ) : isError ? (
              <div className="text-center py-24 bg-card border rounded-[8px]">
                <v.icon className="h-12 w-12 text-destructive mx-auto mb-4 opacity-50" />
                <h3 className="text-lg font-semibold">Couldn't load {v.label.toLowerCase()}</h3>
                <p className="text-muted-foreground mt-1">Something went wrong on our end — try refreshing.</p>
              </div>
            ) : listByView[v.value].length === 0 ? (
              <div className="text-center py-24 bg-card border rounded-[8px]">
                <v.icon className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
                <h3 className="text-lg font-semibold">{emptyCopy[v.value].title}</h3>
                <p className="text-muted-foreground mt-1">{emptyCopy[v.value].body}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {listByView[v.value].map((inv) => (
                  <InvestorCard key={inv.id} inv={inv} founderSector={founderSector} addInvestorToCRM={handleAddToCRM} onViewDetails={handleViewDetails} />
                ))}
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
