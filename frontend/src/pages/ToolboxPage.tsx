import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import {
  TrendingDown, PieChart as PieIcon, Scale, Layers, Landmark,
  BarChart2, Users, GitCompare, ChevronRight, Wrench, BookOpen,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HowToButton } from "@/components/ui/HowToButton";

// Import sub-components
import { RunwayCalculator } from "@/components/tools/RunwayCalculator";
import { DilutionSimulator } from "@/components/tools/DilutionSimulator";
import { SAFECalculator } from "@/components/tools/SAFECalculator";
import { ConvertibleNoteCalculator } from "@/components/tools/ConvertibleNoteCalculator";
import { LoanCalculator } from "@/components/tools/LoanCalculator";
import { VentureCalculator } from "@/components/tools/VentureCalculator";
import { CapTableCalculator } from "@/components/tools/CapTableCalculator";
import { CompareCalculator } from "@/components/tools/CompareCalculator";

// ── Tab definitions ──────────────────────────────────────────────────────────
type TabId = "runway" | "dilution" | "safe" | "note" | "loan" | "venture" | "captable" | "compare";

const TABS: { id: TabId; label: string; icon: React.ElementType; color: string; description: string }[] = [
  { id: "runway",   label: "Runway",             icon: TrendingDown, color: "text-brand-500",   description: "Cash survival & burn projection" },
  { id: "dilution", label: "Dilution Sim",       icon: PieIcon,      color: "text-blue-500",    description: "Equity split & round impact" },
  { id: "safe",     label: "SAFE Calculator",    icon: Scale,        color: "text-primary",     description: "Model SAFE note conversion & ownership" },
  { id: "note",     label: "Convertible Note",   icon: Layers,       color: "text-rose-500",    description: "Debt converting to equity with interest" },
  { id: "loan",     label: "Loan Calculator",    icon: Landmark,     color: "text-red-500",     description: "Amortisation schedule & interest cost" },
  { id: "venture",  label: "Venture Fund",       icon: BarChart2,    color: "text-violet-500",  description: "Fund economics, carry & LP returns" },
  { id: "captable", label: "Cap Table",          icon: Users,        color: "text-emerald-500", description: "Equity ownership & dilution waterfall" },
  { id: "compare",  label: "Compare",            icon: GitCompare,   color: "text-cyan-500",    description: "SAFE vs Loan vs Equity side-by-side" },
];

const EMBEDDED_TABS = TABS.filter(t => t.id !== "venture");

interface PinnedScenario {
  label: string;
  tab: string;
  metrics: { name: string; value: string }[];
  pinnedAt: string;
}

/** `embedded`: shown inside the Deal Room — no page header, no Venture Fund calculator (that's for fund managers). */
export default function ToolboxPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabs = embedded ? EMBEDDED_TABS : TABS;
  const tabParam = searchParams.get("tab") as TabId | null;
  const [activeTab, setActiveTab] = useState<TabId>(
    tabParam && tabs.some(t => t.id === tabParam) ? tabParam : "safe"
  );
  const [pinnedScenarios, setPinnedScenarios] = useState<PinnedScenario[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [vaultCtx, setVaultCtx] = useState<Record<string, string>>({});

  // Sync when URL param changes
  useEffect(() => {
    const p = searchParams.get("tab") as TabId | null;
    if (p && tabs.some(t => t.id === p)) setActiveTab(p);
  }, [searchParams, tabs]);

  // Vault pre-fill
  useEffect(() => {
    import("@/lib/api-client").then(({ apiClient }) => {
      apiClient.get<any>("/vault/identity")
        .then(data => {
          if (data) {
            setVaultCtx({
              startup_name: data.startup_name || "",
              fundraising_ask: data.fundraising_ask_usd || "",
              stage: data.stage || "",
            });
          }
        })
        .catch(() => {});
    });
  }, []);

  // Global pin handler — calculators call window.__pinScenario(metrics)
  useEffect(() => {
    (window as any).__pinScenario = (metrics: { name: string; value: string }[], label?: string) => {
      setPinnedScenarios(prev => {
        if (prev.length >= 4) return prev;
        const count = prev.length + 1;
        return [...prev, {
          label: label || `Scenario ${count} · ${TABS.find(t => t.id === activeTab)?.label || activeTab}`,
          tab: activeTab,
          metrics,
          pinnedAt: new Date().toISOString(),
        }];
      });
      setShowCompare(true);
    };
    return () => { delete (window as any).__pinScenario; };
  }, [activeTab]);

  const handleTabChange = (id: TabId) => {
    setActiveTab(id);
    // Keep other params (the Deal Room embeds this page with ?mode=tools).
    setSearchParams((prev) => { const next = new URLSearchParams(prev); next.set("tab", id); return next; }, { replace: true });
  };

  return (
    <div className={cn("max-w-6xl mx-auto space-y-8 animate-fade-in", pinnedScenarios.length > 0 && "pb-40")}>
      {/* Header */}
      {!embedded && <div className="rounded-[8px] border bg-gradient-to-br from-card to-muted/30 flex flex-col md:flex-row overflow-hidden shadow-sm">
        <div className="flex-1 p-4 sm:p-6 space-y-3 sm:space-y-4">
          <div className="flex items-start gap-3 sm:gap-4">
            <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-[8px] bg-brand-500/10 flex items-center justify-center shrink-0">
              <Wrench className="h-5 w-5 sm:h-6 sm:w-6 text-brand-500" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-sans text-xl sm:text-2xl font-black">Financial Workbench</h1>
                <span className="text-xs font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-500">8 Calculators</span>
                <HowToButton agentId="toolbox" size="sm" />
              </div>
              <p className="text-xs sm:text-sm font-semibold mt-0.5 text-brand-600 dark:text-brand-400">
                Model your financing decisions before you sign anything
              </p>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-2xl">
            Real-time financial calculators for founders. Model SAFE notes, loan repayments, venture fund economics,
            and cap table dilution — then compare all three financing instruments side-by-side. Pin scenarios to compare two versions of the same deal. Every chart updates live as you type.
          </p>
        </div>
      </div>}

      {/* Tab bar */}
      <div className="flex gap-1.5 sm:gap-2 overflow-x-auto pb-2 -mb-2 mobile-scroll-x">
        {tabs.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button aria-pressed={!!isActive}
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                "flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-[8px] border text-xs sm:text-sm font-bold whitespace-nowrap transition-all shrink-0",
                isActive
                  ? "bg-card border-primary shadow-sm text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
              )}
            >
              <Icon className={cn("h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0", isActive ? tab.color : "text-muted-foreground")} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Vault context banner */}
      {vaultCtx.startup_name && (activeTab === "runway" || activeTab === "safe" || activeTab === "dilution") && (
        <div className="flex items-center gap-3 px-4 py-2.5 rounded-[8px] bg-primary/5 border border-primary/20">
          <BookOpen className="h-4 w-4 text-primary shrink-0" />
          <p className="text-xs text-muted-foreground">
            <span className="font-bold text-foreground">{vaultCtx.startup_name}</span> context loaded from your Vault.
            {vaultCtx.fundraising_ask ? ` Target raise: ${vaultCtx.fundraising_ask}.` : ""}
            {" "}Your saved inputs are pre-loaded below.
          </p>
        </div>
      )}

      {/* Tab content */}
      <div>
        {activeTab === "runway"   && <RunwayCalculator />}
        {activeTab === "dilution" && <DilutionSimulator />}
        {activeTab === "safe"     && <SAFECalculator />}
        {activeTab === "note"     && <ConvertibleNoteCalculator />}
        {activeTab === "loan"     && <LoanCalculator />}
        {activeTab === "venture"  && !embedded && <VentureCalculator />}
        {activeTab === "captable" && <CapTableCalculator />}
        {activeTab === "compare"  && <CompareCalculator />}
      </div>

      {/* ── Scenario comparison strip ── */}
      {pinnedScenarios.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-50 bg-card border-t border-border shadow-none">
          <div className="max-w-6xl mx-auto px-6 py-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-primary" />
                <span className="text-sm font-bold">Scenario Comparison</span>
                <span className="text-xs text-muted-foreground">({pinnedScenarios.length} pinned — max 4)</span>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setPinnedScenarios([])}>Clear All</Button>
                <Button aria-label={showCompare ? "Hide comparison" : "Show comparison"} size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setShowCompare(!showCompare)}>
                  <ChevronRight className={cn("h-4 w-4 transition-transform", showCompare ? "rotate-90" : "-rotate-90")} />
                </Button>
              </div>
            </div>
            {showCompare && (
              <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${pinnedScenarios.length}, 1fr)` }}>
                {pinnedScenarios.map((s, idx) => (
                  <div key={idx} className="space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-primary truncate">{s.label}</span>
                      <button onClick={() => setPinnedScenarios(prev => prev.filter((_, i) => i !== idx))}
                        className="text-xs text-muted-foreground hover:text-destructive shrink-0 ml-1">✕</button>
                    </div>
                    <div className="space-y-1">
                      {s.metrics.map((m, mi) => (
                        <div key={mi} className="flex justify-between text-xs gap-2">
                          <span className="text-muted-foreground truncate">{m.name}</span>
                          <span className="font-bold shrink-0">{m.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
