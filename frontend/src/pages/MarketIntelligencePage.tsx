import { Link, Navigate, useSearchParams } from "react-router-dom";
import { TrendingUp, Newspaper, Target, Users2, Network, ArrowRight, Activity } from "@/components/icons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DealsExplorer } from "@/components/market-intel/DealsExplorer";
import { PulseTab } from "@/components/market-intel/pulse/PulseTab";
import { LeadsTab } from "@/components/market-intel/pulse/LeadsTab";
import { CoinvestorsTab } from "@/components/market-intel/pulse/CoinvestorsTab";
import { MarketPatterns } from "@/components/market-intel/MarketPatterns";
import { MonthlyReports } from "@/components/market-intel/MonthlyReports";
import { DataPlanPanel } from "@/components/market-intel/DataPlanPanel";
import { useAuthStore } from "@/stores/auth-store";
import { filtersFromParams, paramsWithFilters } from "@/lib/market-explorer";

// ── Market: five views over the same rounds and filters (kept in the URL):
//   Deals (the explorer: every round with its sources, DealsExplorer.tsx),
//   Funding trends (?tab=pulse, pulse/PulseTab.tsx), Lead investors (?tab=leads, LeadsTab.tsx),
//   Co-investors (?tab=coinvestors&fund=, CoinvestorsTab.tsx) and Reports (?tab=patterns:
//   monthly reports and patterns). Investors reach each view from the menu, so the page shows
//   no tab strip for them; founders and advisors have one "Market" menu item and the strip.
// Old tabs: signals → trends, reports (news list) → Reports, finder → Investor Match,
// companies → "Raising like you" on the Funding page. ─────────────────────────────────
const MARKET_VIEWS = [
  { value: "deals", label: "Deals", icon: TrendingUp, blurb: "Every African startup round we can source, with who led it and where it was reported." },
  { value: "pulse", label: "Funding trends", icon: Activity, blurb: "How much is raised each month, at which stage, where and in which sectors." },
  { value: "leads", label: "Lead investors", icon: Target, blurb: "Who leads rounds, at which stage, where and how often." },
  { value: "coinvestors", label: "Co-investors", icon: Users2, blurb: "Who invests together, and who joins whose leads." },
  { value: "patterns", label: "Reports", icon: Newspaper, blurb: "Monthly reports and the market's patterns, each with how many rounds it rests on." },
];
const OLD_TABS: Record<string, string> = { signals: "pulse", reports: "patterns" };

// ── Main component ───────────────────────────────────────────────────────────
export default function MarketIntelligencePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get("tab") || "deals";
  // The filters (country, sector, stage…) stay in the URL across the data views; the
  // open round doesn't.
  const setActiveView = (view: string) => setSearchParams((p) => {
    const keep = ["deals", "pulse", "leads", "coinvestors"].includes(view) ? paramsWithFilters(new URLSearchParams(), filtersFromParams(p)) : new URLSearchParams();
    if (view !== "deals") keep.set("tab", view);
    if (view === "coinvestors" && p.get("fund")) keep.set("fund", p.get("fund")!);
    return keep;
  });
  const user = useAuthStore((s) => s.user);
  const isFounder = (user?.role ?? "founder") === "founder";
  const isInvestor = user?.role === "investor";
  const view = MARKET_VIEWS.find((v) => v.value === activeView) ?? MARKET_VIEWS[0];

  if (OLD_TABS[activeView]) {
    const keep = new URLSearchParams(searchParams);
    keep.set("tab", OLD_TABS[activeView]);
    return <Navigate to={`/market-intelligence?${keep.toString()}`} replace />;
  }
  // The Investor Finder moved to its own agent.
  if (activeView === "finder") return <Navigate to="/investor-agent" replace />;
  // Similar companies now lives on the Funding page.
  if (activeView === "companies") {
    const keep = new URLSearchParams(searchParams);
    keep.set("tab", "raising");
    return <Navigate to={`/opportunities?${keep.toString()}`} replace />;
  }

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-12">
      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">{isInvestor ? view.label : "Market"}</h1>
          <p className="text-muted-foreground mt-1">{isInvestor ? view.blurb : "Every African startup round we can source: trends, who leads and who invests together."}</p>
        </div>
        <div className="hidden md:flex gap-2 shrink-0">
        <Link to="/africa-funding" className="inline-flex items-center justify-center rounded-md border px-4 h-10 text-sm font-semibold hover:bg-muted">
          Public summary
        </Link>
        <Link to="/market-intelligence/graph"
          className="hidden md:inline-flex items-center justify-center gap-2 rounded-md border px-4 h-10 text-sm font-semibold hover:bg-muted shrink-0">
          <Network className="h-4 w-4" /> Investor graph
        </Link>
        </div>
      </div>

      {/* Phones: lead with "who fits me", the graph is a power-user tool */}
      <div className={isFounder ? "md:hidden grid grid-cols-[1fr_auto] gap-2" : "hidden"}>
        <Link to="/investor-agent" className="flex items-center justify-between gap-2 rounded-[8px] border-2 border-primary/30 bg-primary/5 px-4 min-h-[52px] text-sm font-semibold">
          Find the investors who fit you <ArrowRight className="h-4 w-4 text-primary shrink-0" />
        </Link>
        <Link to="/market-intelligence/graph" aria-label="Investor graph" className="flex items-center justify-center rounded-[8px] border px-4 min-h-[52px]">
          <Network className="h-5 w-5" />
        </Link>
      </div>

      {/* ── View tabs ────────────────────────────────────────────────────── */}
      <Tabs value={activeView} onValueChange={setActiveView}>
        <TabsList className={isInvestor ? "hidden" : "w-full overflow-x-auto h-12 px-2 border justify-start mobile-scroll-x touch-pan-x scrollbar-none flex scroll-fade-x"}>
          {MARKET_VIEWS.map((v) => (
            <TabsTrigger key={v.value} value={v.value} className="px-3.5 sm:px-4 gap-1.5 shrink-0 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-xs sm:text-sm">
              <v.icon className="h-3.5 w-3.5" /> {v.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* ── Deals: the explorer ─────────────────────────────────────── */}
        <TabsContent value="deals" className={isInvestor ? "mt-0" : "mt-8"}>
          {activeView === "deals" && <DealsExplorer />}
        </TabsContent>

        {/* ── Pulse: what's moving now ────────────────────────────────── */}
        <TabsContent value="pulse" className={isInvestor ? "mt-0" : "mt-8"}>
          {activeView === "pulse" && <PulseTab />}
        </TabsContent>

        {/* ── Leads: who sets the terms ───────────────────────────────── */}
        <TabsContent value="leads" className={isInvestor ? "mt-0" : "mt-8"}>
          {activeView === "leads" && <LeadsTab />}
        </TabsContent>

        {/* ── Co-investors: who would I be in a round with ──────────────── */}
        <TabsContent value="coinvestors" className={isInvestor ? "mt-0" : "mt-8"}>
          {activeView === "coinvestors" && <CoinvestorsTab />}
        </TabsContent>

        {/* ── Patterns + monthly report ───────────────────────────────── */}
        <TabsContent value="patterns" className={isInvestor ? "mt-0 space-y-8" : "mt-8 space-y-8"}>
          {activeView === "patterns" && <>
            <DataPlanPanel />
            <MonthlyReports admin={user?.role === "admin"} />
            <MarketPatterns />
          </>}
        </TabsContent>


      </Tabs>

    </div>
  );
}
