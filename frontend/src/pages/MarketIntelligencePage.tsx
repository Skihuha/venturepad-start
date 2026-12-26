import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/PageHeader";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Network, ArrowRight } from "@/components/icons";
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
  { value: "deals", label: "Deals", blurb: "Every African startup round we can source, with who led it and where it was reported." },
  { value: "pulse", label: "Funding trends", blurb: "How much is raised each month, at which stage, where and in which sectors." },
  { value: "leads", label: "Lead investors", blurb: "Who leads rounds, at which stage, where and how often." },
  { value: "coinvestors", label: "Co-investors", blurb: "Who invests together, and who joins whose leads." },
  { value: "patterns", label: "Reports", blurb: "Monthly reports and the market's patterns, each with how many rounds it rests on." },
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
    <div className="space-y-6">
      <PageHeader tool="market" title={isInvestor ? view.label : "Market"}
        description={isInvestor ? view.blurb : "African startup rounds, who leads them and who invests together."}
        actions={<>
          <Button asChild variant="outline" className="hidden md:inline-flex"><Link to="/market-intelligence/graph">Investor graph</Link></Button>
          <Button asChild variant="ghost" className="hidden md:inline-flex"><Link to="/africa-funding">Public summary</Link></Button>
        </>} />

      {/* Phones: lead with "who fits me", the graph is a power-user tool */}
      <div className={isFounder ? "md:hidden grid grid-cols-[1fr_auto] gap-2" : "hidden"}>
        <Link to="/investor-agent" className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 min-h-[48px] text-sm font-semibold">
          Find the investors who fit you <ArrowRight className="h-4 w-4 text-primary shrink-0" />
        </Link>
        <Link to="/market-intelligence/graph" aria-label="Investor graph" className="flex items-center justify-center rounded-lg border bg-card px-4 min-h-[48px]">
          <Network className="h-5 w-5" />
        </Link>
      </div>

      {/* ── View tabs ────────────────────────────────────────────────────── */}
      <Tabs value={activeView} onValueChange={setActiveView}>
        <TabsList className={isInvestor ? "hidden" : undefined}>
          {MARKET_VIEWS.map((v) => (
            <TabsTrigger key={v.value} value={v.value}>
              {v.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* ── Deals: the explorer ─────────────────────────────────────── */}
        <TabsContent value="deals" className={isInvestor ? "mt-0" : undefined}>
          {activeView === "deals" && <DealsExplorer />}
        </TabsContent>

        {/* ── Pulse: what's moving now ────────────────────────────────── */}
        <TabsContent value="pulse" className={isInvestor ? "mt-0" : undefined}>
          {activeView === "pulse" && <PulseTab />}
        </TabsContent>

        {/* ── Leads: who sets the terms ───────────────────────────────── */}
        <TabsContent value="leads" className={isInvestor ? "mt-0" : undefined}>
          {activeView === "leads" && <LeadsTab />}
        </TabsContent>

        {/* ── Co-investors: who would I be in a round with ──────────────── */}
        <TabsContent value="coinvestors" className={isInvestor ? "mt-0" : undefined}>
          {activeView === "coinvestors" && <CoinvestorsTab />}
        </TabsContent>

        {/* ── Patterns + monthly report ───────────────────────────────── */}
        <TabsContent value="patterns" className={isInvestor ? "mt-0 space-y-8" : "space-y-8"}>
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
