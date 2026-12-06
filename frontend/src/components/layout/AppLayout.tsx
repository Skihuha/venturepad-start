import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import * as React from "react";
import {
  LayoutDashboard, Brain, Layers2, Target, AudioWaveform,
  Building2, UserCheck, BookOpen, Shield, Settings, Network,
  Coins, BarChart3, Briefcase, Sparkles, Sun, Moon, Database,
  ChevronDown, ChevronUp, ChevronRight, Palette, MonitorCheck, X, LogOut, Zap, Crown,
  TrendingDown, PieChart, Wrench, Scale, Landmark, Users, Gift, Newspaper, PenLine, Award
} from "lucide-react";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadBilling, timeLeft } from "@/lib/billing";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { NotificationDropdown } from "@/components/layout/NotificationDropdown";
import { supabase } from "@/lib/supabase";
import { useNavigate } from "react-router-dom";
import { LayoutOnboarding } from "@/components/onboarding/LayoutOnboarding";
import { FeatureGate } from "@/components/onboarding/FeatureGate";
import { VentureChat } from "@/components/layout/VentureChat";
import { WhatsAppButton } from "@/components/layout/WhatsAppButton";
import GlobalTour, { TOUR_DONE_KEY } from "@/components/layout/GlobalTour";
import { useTourStore } from "@/stores/tour-store";
import { NetworkBackground } from "@/components/graph/NetworkBackground";
import { wakePythonApi } from "@/lib/backend-config";
import { useGraphFocus } from "@/stores/graph-focus-store";
import { useIdleLogout } from "@/hooks/use-idle-logout";
import { FEATURE_REGISTRY, filterByEnabled } from "@/lib/feature-registry";
import { isParked } from "@/lib/mvp";

import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarRail,
  SidebarSeparator
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";

// ═══════════════════════════════════════════════════════════════════
// FILE: AppLayout.tsx
// PURPOSE: Root authenticated layout — sidebar/pill nav, theme switcher, tour trigger, modal renders
// KEY SECTIONS: (auto-generated — grep "SECTION:" to find line numbers)
//   • Theme hook & layout preference hook
//   • Navigation items definition (founderNav, agentTools, advisorNav, adminNav)
//   • CreditsBalance, AgentsDropdown, ToolboxDropdown helper components
//   • Main AppLayout component state
//   • Auth / onboarding effects (tour trigger logic)
//   • renderNavItems function
//   • Sidebar layout render
//   • Top bar render
//   • Page content / pill nav render
//   • Modal renders (LayoutOnboarding, GlobalTour)
// EXTERNAL DEPS: useAuthStore, useTourStore, supabase auth, react-query creditsBalance, lucide-react
// ═══════════════════════════════════════════════════════════════════

// ── SECTION: Theme Hook & Layout Preference Hook ──────────────────────────────
const THEMES = ["dark", "light", "solarized"] as const;
type Theme = typeof THEMES[number];

const THEME_LABELS: Record<Theme, string> = {
  dark: "Dark",
  light: "Light",
  solarized: "Solarized",
};

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    return (localStorage.getItem("vp-theme") as Theme) || "dark";
  });

  useEffect(() => {
    const root = document.documentElement;
    // Clear out old themes that might still be in localStorage
    root.classList.remove("light", "dark", "solarized", "pistachio", "midnight-espresso");
    root.classList.add(theme);
    localStorage.setItem("vp-theme", theme);
  }, [theme]);

  const toggle = () => {
    setTheme(prev => {
      const idx = THEMES.indexOf(prev);
      return THEMES[(idx + 1) % THEMES.length];
    });
  };

  return { theme, setTheme, toggle };
}

// ── Layout Preference ──────────────────────────────────────────────────────
type LayoutPref = "sidebar" | "pill";
function useLayoutPref() {
  const [layout, setLayout] = useState<LayoutPref>(() => {
    return (localStorage.getItem("vp-layout") as LayoutPref) || "pill";
  });

  useEffect(() => {
    localStorage.setItem("vp-layout", layout);
  }, [layout]);

  return { layout, setLayout };
}

// ── SECTION: Navigation Items Definition ─────────────────────────────────────
interface NavItem { label: string; href: string; icon: React.ElementType; key?: string; alwaysOn?: boolean; }

// Derived from the shared feature registry (frontend/src/lib/feature-registry.ts) --
// the one source of truth for both this nav and the first-login FeaturePicker, so
// they can never drift out of sync with each other.
// Includes "toolbox" group too -- the Toolbox entry is rendered via a dedicated
// dropdown special-case in renderNavItems, but it still needs to be a member of
// allNav for that special-case (and filterByEnabled's gating) to ever fire.
const founderNav: NavItem[] = FEATURE_REGISTRY.filter((f) => f.group === "nav" || f.group === "toolbox");

const agentTools = FEATURE_REGISTRY.filter((f) => f.group === "agents");

const advisorNav: NavItem[] = [
  { label: "My Panel",         href: "/advisor/panel",            icon: BarChart3     },
  { label: "Optimize Profile", href: "/advisor/panel?tab=profile",icon: PenLine       },
  { label: "Insights",         href: "/advisor/panel?tab=insights",icon: BookOpen     },
  { label: "Events",         href: "/sessions",                 icon: Users         },
];

const adminNav: NavItem[] = [
  { label: "Console",   href: "/admin/dashboard",         icon: Shield    },
  { label: "Investors", href: "/admin/investors/scraper", icon: Building2 },
  { label: "Prompts",   href: "/admin/prompts/workflow",  icon: Sparkles  },
  { label: "Simulator", href: "/admin/simulator",         icon: Target    },
  { label: "Library",   href: "/prompts",                 icon: BookOpen  },
];

const investorNav: NavItem[] = [
  { label: "Dashboard", href: "/investor/dashboard", icon: LayoutDashboard },
];

function useNavItems(user: any, enabledFeatures: string[] | null | undefined) {
  const allNav =
    user?.role === "admin"    ? adminNav    :
    user?.role === "advisor"  ? advisorNav  :
    user?.role === "investor" ? investorNav :
    filterByEnabled(founderNav, enabledFeatures);
  // Parked (post-MVP) screens never show in any role's nav: see lib/mvp.ts.
  const visibleNav = allNav.filter((i) => !isParked(i.href));
  const agents = user?.role === "founder" ? filterByEnabled(agentTools, enabledFeatures) : agentTools;
  return { allNav: visibleNav, agents };
}

// ── SECTION: Helper Components (CreditsBalance, AgentsDropdown, ToolboxDropdown)
function CreditsBalance() {
  const { data } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, staleTime: 60_000, retry: false });
  if (!data) return <span className="tabular-nums">—</span>;
  const pass = data.passes[data.passes.length - 1];
  if (pass) return <span className="tabular-nums">{timeLeft(pass.ends_at)}</span>;
  return <span className="tabular-nums">{data.credits > 0 ? `${data.credits} credits` : "Get access"}</span>;
}

// ── Agents Dropdown ────────────────────────────────────────────────────────
function AgentsDropdown({ 
  agents, 
  isActive, 
  theme, 
  isSidebar = false 
}: { 
  agents: any[], 
  isActive: boolean, 
  theme: Theme,
  isSidebar?: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* Must match EXACTLY the same structure as regular nav <Link> items */}
        <button
          className={cn(
            "flex flex-col items-center justify-center gap-[3px] px-2.5 sm:px-3 py-1.5 sm:py-2.5 rounded-[80px] transition-all duration-200 shrink-0 outline-none focus:outline-none tour-journey-pulse",
            isSidebar
              ? cn(
                  "w-full flex-row justify-start gap-4 px-4 py-3 rounded-[8px] mb-1 border-l-2",
                  isActive
                    ? "bg-accent/15 border-accent text-accent font-bold"
                    : cn(
                        "border-transparent",
                        theme === "dark"
                          ? "text-white/50 hover:text-white/85 hover:bg-white/5"
                          : theme === "solarized"
                            ? "text-[#657b83]/70 hover:text-[#073642] hover:bg-[#eee8d5]"
                            : "text-black/45 hover:text-black/75 hover:bg-black/5"
                      )
                )
              : isActive
                ? "text-black"
                : theme === "dark"
                  ? "text-white/40 hover:text-white/80 hover:bg-white/5"
                  : theme === "solarized"
                    ? "text-[#657b83]/60 hover:text-[#657b83] hover:bg-[#eee8d5]"
                    : "text-black/35 hover:text-black/70 hover:bg-black/5"
          )}
          style={!isSidebar && isActive ? {
            background: "hsl(var(--accent))",
            boxShadow:  "0 2px 12px hsl(46 91% 53% / 0.45)",
          } : {}}
        >
          <Sparkles className={isSidebar ? "h-5 w-5" : "h-[18px] w-[18px]"} />
          <span className={cn("font-semibold leading-none tracking-wide",
            isSidebar ? "text-sm flex-1" : "text-[8px] sm:text-[9px]"
          )}>
            Agents
          </span>
          {isSidebar && <ChevronDown className="ml-auto h-4 w-4 opacity-50" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent 
        side={isSidebar ? "right" : "top"} 
        align={isSidebar ? "start" : "center"} 
        className="w-56 p-2 rounded-[8px] bg-card border-border/40 shadow-none animate-in fade-in zoom-in-95 duration-200"
      >
        <DropdownMenuLabel className="text-[10px] font-black uppercase tracking-widest text-muted-foreground px-2 py-1">
          Specialized Agents
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-border/10" />
        {agents.map((agent) => (
          <DropdownMenuItem key={agent.href} asChild className="p-0 focus:bg-transparent">
            <Link 
              to={agent.href}
              className="flex items-center gap-3 p-2.5 rounded-[8px] hover:bg-primary/10 transition-colors group cursor-pointer"
            >
              <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                <agent.icon className="h-5 w-5 text-primary" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{agent.label}</span>
                <span className="text-[10px] text-muted-foreground leading-none">{agent.description}</span>
              </div>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ── Toolbox Dropdown ───────────────────────────────────────────────────────
const toolboxItems = [
  { label: "Runway Calculator", href: "/toolbox?tab=runway",   icon: TrendingDown, description: "Cash survival & burn projection",          color: "text-brand-500" },
  { label: "Dilution Sim",      href: "/toolbox?tab=dilution", icon: PieChart,     description: "Equity split & round impact",              color: "text-blue-500" },
  { label: "SAFE Calculator",   href: "/toolbox?tab=safe",     icon: Scale,        description: "Model SAFE note conversion & ownership",   color: "text-primary" },
  { label: "Loan Calculator",   href: "/toolbox?tab=loan",     icon: Landmark,     description: "Amortisation schedule & interest cost",    color: "text-red-500" },
  { label: "Venture Fund",      href: "/toolbox?tab=venture",  icon: BarChart3,    description: "Fund economics, carry & LP returns",       color: "text-violet-500" },
  { label: "Cap Table",         href: "/toolbox?tab=captable", icon: Briefcase,    description: "Equity ownership & dilution waterfall",    color: "text-emerald-500" },
  { label: "Compare All",       href: "/toolbox?tab=compare",  icon: Zap,          description: "SAFE vs Loan vs Equity side-by-side",      color: "text-cyan-500" },
];

function ToolboxDropdown({ isActive, theme, isSidebar = false }: { isActive: boolean; theme: Theme; isSidebar?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            "flex flex-col items-center justify-center gap-[3px] px-2.5 sm:px-3 py-1.5 sm:py-2.5 rounded-[80px] transition-all duration-200 shrink-0 outline-none focus:outline-none",
            isSidebar
              ? cn(
                  "w-full flex-row justify-start gap-4 px-4 py-3 rounded-[8px] mb-1 border-l-2",
                  isActive
                    ? "bg-accent/15 border-accent text-accent font-bold"
                    : cn(
                        "border-transparent",
                        theme === "dark"
                          ? "text-white/50 hover:text-white/85 hover:bg-white/5"
                          : theme === "solarized"
                            ? "text-[#657b83]/70 hover:text-[#073642] hover:bg-[#eee8d5]"
                            : "text-black/45 hover:text-black/75 hover:bg-black/5"
                      )
                )
              : isActive
                ? "text-black"
                : theme === "dark"
                  ? "text-white/40 hover:text-white/80 hover:bg-white/5"
                  : theme === "solarized"
                    ? "text-[#657b83]/60 hover:text-[#657b83] hover:bg-[#eee8d5]"
                    : "text-black/35 hover:text-black/70 hover:bg-black/5"
          )}
          style={!isSidebar && isActive ? {
            background: "hsl(var(--accent))",
            boxShadow:  "0 2px 12px hsl(46 91% 53% / 0.45)",
          } : {}}
        >
          <Wrench className={isSidebar ? "h-5 w-5" : "h-[18px] w-[18px]"} />
          <span className={cn("font-semibold leading-none tracking-wide",
            isSidebar ? "text-sm flex-1" : "text-[8px] sm:text-[9px]"
          )}>
            Toolbox
          </span>
          {isSidebar && <ChevronDown className="ml-auto h-4 w-4 opacity-50" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={isSidebar ? "right" : "top"}
        align={isSidebar ? "start" : "center"}
        className="w-60 p-2 rounded-[8px] bg-card border-border/40 shadow-none animate-in fade-in zoom-in-95 duration-200"
      >
        <DropdownMenuLabel className="text-[10px] font-black uppercase tracking-widest text-muted-foreground px-2 py-1">
          Founder Toolbox
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-border/10" />
        {toolboxItems.map((item) => (
          <DropdownMenuItem key={item.href} asChild className="p-0 focus:bg-transparent">
            <Link
              to={item.href}
              className="flex items-center gap-3 p-2.5 rounded-[8px] hover:bg-primary/10 transition-colors group cursor-pointer"
            >
              <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                <item.icon className={cn("h-5 w-5", item.color)} />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{item.label}</span>
                <span className="text-[10px] text-muted-foreground leading-none">{item.description}</span>
              </div>
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="bg-border/10 mt-1" />
        <DropdownMenuItem asChild className="p-0 focus:bg-transparent">
          <Link to="/toolbox" className="flex items-center gap-2 px-2.5 py-2 rounded-[8px] hover:bg-primary/10 transition-colors text-xs font-bold text-muted-foreground hover:text-foreground">
            <Wrench className="h-3.5 w-3.5" /> Open Full Toolbox
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ── SECTION: Component State & Auth / Onboarding Effects ─────────────────────
export function AppLayout({ children }: { children: React.ReactNode }) {
  useIdleLogout();
  const location = useLocation();
  const navigate  = useNavigate();
  const user      = useAuthStore((s) => s.user);
  // Wake the Python API in the background while the user is signed in, so
  // agents (simulation, Deck Doctor, voice…) don't wait for a cold start.
  useEffect(() => {
    if (!user) return;
    wakePythonApi();
    const t = setInterval(wakePythonApi, 10 * 60_000);
    return () => clearInterval(t);
  }, [user]);
  const { theme, setTheme, toggle: toggleTheme } = useTheme();
  const { startTour } = useTourStore();
  const { layout, setLayout } = useLayoutPref();
  const queryClient = useQueryClient();
  const [showPrefModal, setShowPrefModal] = useState(false);
  const [showFeatureGate, setShowFeatureGate] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);

  // Feature-picker gating (frontend/src/lib/feature-registry.ts) -- nav filtering
  // (filterByEnabled) still fails OPEN on null/undefined/error, since a founder
  // must never get an empty nav from a fetch glitch. But reaching the app at all
  // is now gated separately below: a founder whose enabled_features is genuinely
  // null (never chosen) is blocked by FeatureGate before this query's state can
  // even matter for rendering.
  const { data: accountSettings } = useQuery({
    queryKey: ["accountSettings"],
    queryFn: () => apiClient.get<{ enabled_features?: string[] | null }>("/account/settings"),
    enabled: !!user && user.role === "founder",
    staleTime: 60_000,
  });
  const enabledFeatures = accountSettings?.enabled_features;

  useEffect(() => {
    if (!user) return;
    const layoutDone = localStorage.getItem("vp-onboarding-done");
    if (!layoutDone) {
      // First ever session on this browser — theme/layout wizard first; it decides
      // what happens next (feature gate or tour) in its own onComplete below.
      setShowPrefModal(true);
      return;
    }
    if (user.role === "founder" && accountSettings === undefined) {
      // Still waiting on the account fetch -- don't decide anything yet.
      return;
    }
    const featuresPending = user.role === "founder" && accountSettings?.enabled_features == null;
    if (featuresPending) {
      // Covers the case a browser already completed the layout wizard once but
      // this particular account has never chosen its features (e.g. a second
      // account signed into an already-onboarded browser).
      setShowFeatureGate(true);
      return;
    }
    const tourDone = localStorage.getItem(TOUR_DONE_KEY);
    if (!tourDone) {
      setTimeout(() => startTour("welcome", accountSettings?.enabled_features), 800);
    }
  }, [user, accountSettings, startTour]);

  const handleRestartTour = () => {
    localStorage.removeItem(TOUR_DONE_KEY);
    startTour("welcome", enabledFeatures);
  };

  const handleLogout = async () => {
    // React Query's cache is keyed like ["accountSettings"], not scoped per-user --
    // without clearing it here, logging into a DIFFERENT account in the same tab
    // (no hard reload) could serve the PREVIOUS account's cached enabled_features,
    // nav prefs, etc. for up to staleTime before a background refetch corrects it.
    queryClient.clear();
    navigate("/", { replace: true });
    // Wait a brief moment for the page to unmount and transition to a public route
    setTimeout(async () => {
      await supabase.auth.signOut({ scope: "local" }); // this browser only; other devices stay signed in
    }, 100);
  };

  const { allNav, agents } = useNavItems(user, enabledFeatures);

  // ── SECTION: renderNavItems Function ─────────────────────────────────────────
  const renderNavItems = (isSidebar: boolean = false) => {
    const items = allNav.map((item) => {
      // Support hrefs with ?tab= params (e.g. /advisor/panel?tab=profile)
      const [hrefPath, hrefQuery] = item.href.split("?");
      const hrefParams = hrefQuery ? new URLSearchParams(hrefQuery) : null;
      const isActive =
        (location.pathname === hrefPath &&
          (!hrefParams ||
            [...hrefParams.entries()].every(([k, v]) => new URLSearchParams(location.search).get(k) === v)
          )
        ) ||
        (!hrefQuery && hrefPath.length > 1 && location.pathname.startsWith(hrefPath + "/"));
      const Icon = item.icon;

      // Special case: Toolbox — rendered as dropdown with all 5 calculators
      if (item.label === "Toolbox" && user?.role === "founder") {
        const toolboxActive = location.pathname === "/toolbox";
        return (
          <ToolboxDropdown key="toolbox" isActive={toolboxActive} theme={theme} isSidebar={isSidebar} />
        );
      }

      return (
        <Link
          key={item.href}
          to={item.href}
          data-tour={`nav-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
          className={cn(
            "flex flex-col items-center justify-center gap-[3px] px-2.5 sm:px-3 py-1.5 sm:py-2.5 rounded-[80px] transition-all duration-200 shrink-0",
            isSidebar
              ? cn(
                  "w-full flex-row justify-start gap-4 px-4 py-3 rounded-[8px] mb-1 border-l-2",
                  isActive
                    ? "bg-accent/15 border-accent text-accent font-bold"
                    : cn(
                        "border-transparent",
                        theme === "dark"
                          ? "text-white/50 hover:text-white/85 hover:bg-white/5"
                          : theme === "solarized"
                            ? "text-[#657b83]/70 hover:text-[#073642] hover:bg-[#eee8d5]"
                            : "text-black/45 hover:text-black/75 hover:bg-black/5"
                      )
                )
              : isActive
                ? "text-black"
                : theme === "dark"
                  ? "text-white/40 hover:text-white/80 hover:bg-white/5"
                  : theme === "solarized"
                    ? "text-[#657b83]/60 hover:text-[#073642] hover:bg-[#eee8d5]"
                    : "text-black/35 hover:text-black/70 hover:bg-black/5"
          )}
          style={!isSidebar && isActive ? {
            background: "hsl(var(--accent))",
            boxShadow:  "0 2px 12px hsl(46 91% 53% / 0.45)",
          } : {}}
        >
          <Icon className={isSidebar ? "h-5 w-5" : "h-[18px] w-[18px]"} />
          <span className={cn("font-semibold leading-none tracking-wide", isSidebar ? "text-sm" : "text-[8px] sm:text-[9px]")}>
            {item.label}
          </span>
        </Link>
      );
    });

    // Agents dropdown is independent of any single nav item's toggle state --
    // it shows whenever the founder has enabled at least one agent, regardless
    // of whether Vault (or anything else) is also on.
    if (user?.role === "founder" && agents.length > 0) {
      const agentsActive = agents.some((a) => location.pathname.startsWith(a.href));
      items.push(
        <AgentsDropdown key="agents-group" agents={agents} isActive={agentsActive} theme={theme} isSidebar={isSidebar} />
      );
    }

    return items;
  };

  return (
    <>
      <SidebarProvider defaultOpen={true}>
        <div className="min-h-screen flex w-full bg-background text-foreground transition-colors duration-300 relative">
          
          {/* Global background: the VenturePrep investor ↔ startup network
              (founders, investors, admins); the decorative weave for everyone else */}
          <NetworkBackground />

          {/* ── SECTION: Sidebar Layout Render ─────────────────────────────────── */}
          {layout === "sidebar" && user && (
            <Sidebar
              collapsible="icon"
              className="border-r border-sidebar-border shadow-[12px_0_32px_-8px_rgba(0,0,0,0.10)] dark:shadow-[12px_0_32px_-8px_rgba(0,0,0,0.45)]"
            >
              <SidebarHeader className="p-6">
                <Link to="/dashboard" className="transition-opacity hover:opacity-80 relative inline-block">
                  <div className="absolute -inset-2 bg-accent/10 blur-xl rounded-full pointer-events-none" />
                  <VenturePrepLogo size="md" />
                </Link>
              </SidebarHeader>
              <SidebarSeparator className="mx-4 opacity-10" />
              <SidebarContent className="px-3 py-4">
                <SidebarGroup>
                  <SidebarGroupLabel className="px-4 text-[10px] font-black uppercase tracking-widest text-muted-foreground/60 mb-2">
                    Venture Console
                  </SidebarGroupLabel>
                  <SidebarGroupContent className="space-y-0.5">
                    {renderNavItems(true)}
                  </SidebarGroupContent>
                </SidebarGroup>
              </SidebarContent>
              <SidebarFooter className="p-4 gap-2">
                <div className="px-4 pb-2">
                  <Link
                    to="/credits"
                    className="flex items-center gap-2 text-xs font-bold text-accent bg-accent/10 p-2.5 rounded-[8px] border border-accent/20 hover:bg-accent/15 hover:border-accent/30 transition-colors"
                    style={{ boxShadow: "0 2px 10px hsl(46 91% 53% / 0.12)" }}
                  >
                    <Coins className="h-4 w-4" />
                    <CreditsBalance />
                  </Link>
                </div>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      size="lg"
                      className="rounded-[8px] border border-border/30 bg-secondary/40 hover:bg-secondary/70 hover:border-border/50 transition-colors"
                      onClick={handleLogout}
                    >
                      <div className="h-8 w-8 rounded-lg bg-accent/15 flex items-center justify-center font-black text-accent shrink-0">
                        {user?.full_name?.[0]?.toUpperCase()}
                      </div>
                      <div className="flex flex-col text-left min-w-0">
                        <span className="text-sm font-bold truncate max-w-[120px]">{user?.full_name}</span>
                        <span className="text-[10px] text-muted-foreground">Sign Out</span>
                      </div>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarFooter>
              <SidebarRail />
            </Sidebar>
          )}

          <SidebarInset className="flex flex-col flex-1 min-w-0 bg-transparent">
            {/* ── SECTION: Top Bar Render ─────────────────────────────────────── */}
            <header
              className="sticky top-0 left-0 right-0 z-50 h-14 flex items-center justify-between px-3 sm:px-4 border-b border-border/40"
              style={{
                background:   "hsl(var(--background) / 0.8)",
                backdropFilter: "blur(12px)",
                WebkitBackdropFilter: "blur(12px)",
              }}
            >
              <div className="flex items-center gap-2 sm:gap-4 min-w-0">
                {layout === "sidebar" && user && <SidebarTrigger className="h-9 w-9 bg-secondary/50 rounded-lg hover:bg-accent/10 hover:text-accent shrink-0" />}
                <Link to="/dashboard" className={cn("hover:opacity-80 transition-opacity flex items-center shrink-0", layout === "sidebar" ? "md:hidden" : "")}>
                  <VenturePrepLogo size="md" />
                </Link>
              </div>

              {/* Right actions */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Explore the network (brings the background graph to the front) */}
                {user && ["founder", "investor", "admin"].includes(user.role) && (
                  <button
                    onClick={() => useGraphFocus.getState().openExplore()}
                    className="h-9 px-2 sm:px-3 rounded-[8px] flex items-center gap-1.5 border border-border bg-secondary/30 text-muted-foreground hover:text-accent hover:border-accent/30 transition-all shadow-sm"
                    title="Explore the VenturePrep network"
                    aria-label="Explore the VenturePrep network"
                  >
                    <Network className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-[10px] font-black uppercase tracking-wider hidden sm:block">Network</span>
                  </button>
                )}

                {/* Tutorials button — re-fires GlobalTour */}
                <button
                  onClick={handleRestartTour}
                  className="h-9 px-2 sm:px-3 rounded-[8px] flex items-center gap-1.5 border border-border bg-secondary/30 text-muted-foreground hover:text-primary hover:border-primary/30 transition-all shadow-sm"
                  title="Replay platform walkthrough"
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-[10px] font-black uppercase tracking-wider hidden sm:block">Tutorials</span>
                </button>

                {/* Theme toggle — cycles all 5 themes */}
                <button
                  onClick={toggleTheme}
                  className="h-9 px-2 sm:px-3 rounded-[8px] flex items-center gap-1.5 border border-border bg-secondary/30 text-muted-foreground hover:text-accent hover:border-accent/30 transition-all shadow-sm"
                  title={`Theme: ${THEME_LABELS[theme]} — click to cycle`}
                >
                  {theme === "light" ? <Sun className="h-3.5 w-3.5" />
                    : theme === "dark" ? <Moon className="h-3.5 w-3.5" />
                    : <Palette className="h-3.5 w-3.5" />
                  }
                  <span className="text-[10px] font-black uppercase tracking-wider hidden sm:block">{THEME_LABELS[theme]}</span>
                </button>

                {/* Notifications */}
                <NotificationDropdown />

                <button
                  onClick={handleLogout}
                  className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-[8px] text-xs font-bold border border-red-500/20 bg-red-500/5 text-red-500 hover:bg-red-500/10 transition-all"
                  title="Sign Out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>

                <button
                  onClick={handleLogout}
                  className="h-9 w-9 rounded-[8px] flex items-center justify-center text-xs font-bold border border-border bg-secondary/30 text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-all md:hidden shrink-0"
                >
                  {user?.full_name?.[0]?.toUpperCase() || "U"}
                </button>
              </div>
            </header>

            {/* ── Context Status Bar (Founder Only) ── */}
            {user?.role === "founder" && location.pathname !== "/project" && (
              <div className="px-3 sm:px-4 md:px-6 pt-3">
                <div className="flex items-center gap-2 md:gap-3 px-3 py-2 rounded-[8px] bg-accent/5 border border-accent/10 group cursor-pointer hover:bg-accent/10 transition-all overflow-hidden" onClick={() => navigate("/project")}>
                   <Database className="h-3.5 w-3.5 text-accent animate-pulse shrink-0" />
                   <span className="text-[10px] font-black uppercase tracking-widest text-accent/80 shrink-0 hidden sm:block">Context Active</span>
                   <div className="h-1 w-1 rounded-full bg-accent/40 hidden sm:block" />
                   <span className="text-[10px] sm:text-xs font-medium text-muted-foreground truncate">Agents grounded in your Vault identity.</span>
                   <ChevronRight className="h-3 w-3 ml-auto opacity-0 group-hover:opacity-100 transition-opacity shrink-0 hidden sm:block" />
                </div>
              </div>
            )}

            {/* ── SECTION: Page Content & Pill Nav Render ─────────────────────── */}
            <main className={cn("flex-1 overflow-x-hidden relative z-10 w-full min-w-0", layout === "pill" ? "pb-28 sm:pb-32" : "pb-12")}>
              <div className="px-3 sm:px-4 md:px-8 py-3 sm:py-4 md:py-6 relative max-w-full">
                 {children}
              </div>
            </main>

            {/* ── Pill Layout ── */}
            {layout === "pill" && user && (
              <div className="pill-nav-wrap fixed bottom-2 sm:bottom-4 left-0 right-0 z-50 flex justify-center px-2 sm:px-3 pointer-events-none" style={{ bottom: "max(12px, env(safe-area-inset-bottom, 12px))" }}>
                {navCollapsed ? (
                  <button
                    onClick={() => setNavCollapsed(false)}
                    className="pointer-events-auto flex items-center justify-center h-10 px-4 rounded-full border bg-card shadow-lg hover:border-primary/50 transition-all duration-300 animate-in fade-in slide-in-from-bottom-3"
                    style={{
                      background: theme === "dark"
                        ? "linear-gradient(180deg, #1a1a1a 0%, #0d0d0d 100%)"
                        : theme === "solarized"
                          ? "linear-gradient(180deg, #fdf6e3 0%, #eee8d5 100%)"
                          : "linear-gradient(180deg, #ffffff 0%, #f5f5f5 100%)",
                      border: "1px solid hsl(var(--border) / 0.5)",
                    }}
                  >
                    <ChevronUp className="h-4 w-4 text-primary mr-1.5 animate-pulse" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Show Navigation</span>
                  </button>
                ) : (
                  <nav
                    className="pointer-events-auto pill-nav-scroll flex items-center gap-0.5 px-2 py-1.5 sm:py-2 animate-in fade-in slide-in-from-bottom-3 touch-pan-x"
                    style={{
                      background:   theme === "dark"
                        ? "linear-gradient(180deg, #1a1a1a 0%, #0d0d0d 100%)"
                        : theme === "solarized"
                          ? "linear-gradient(180deg, #fdf6e3 0%, #eee8d5 100%)"
                          : "linear-gradient(180deg, #ffffff 0%, #f5f5f5 100%)",
                      borderRadius: "100px",
                      border:       "1px solid hsl(var(--border) / 0.5)",
                      boxShadow:    theme === "dark"
                        ? "0 16px 48px rgba(0,0,0,0.6), 0 0 0 1px hsl(46 91% 53% / 0.08)"
                        : "0 8px 32px rgba(0,0,0,0.12), 0 0 0 1px hsl(46 91% 53% / 0.06)",
                      overflowX:    "auto",
                      maxWidth:     "calc(100vw - 16px)",
                    }}
                  >
                    {renderNavItems(false)}
                    
                    {/* Collapse Button */}
                    <button
                      onClick={() => setNavCollapsed(true)}
                      className={cn(
                        "flex flex-col items-center justify-center gap-[3px] px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-[80px] transition-all duration-200 shrink-0 outline-none focus:outline-none hover:bg-red-500/10 group"
                      )}
                      title="Collapse Navigation"
                    >
                      <ChevronDown className="h-[18px] w-[18px] text-red-500/70 group-hover:text-red-500 transition-colors" />
                      <span className="text-[8px] sm:text-[9px] font-semibold leading-none tracking-wide text-red-500/70 group-hover:text-red-500 transition-colors">
                        Hide
                      </span>
                    </button>
                  </nav>
                )}
              </div>
            )}
            
          </SidebarInset>
        </div>
      </SidebarProvider>

      {/* ── SECTION: Modal Renders (LayoutOnboarding, GlobalTour) */}
      <WhatsAppButton />
      <VentureChat />
      <GlobalTour />

      
      {showPrefModal && (
        <LayoutOnboarding onComplete={(t, l) => {
          setTheme(t as Theme);
          setLayout(l as LayoutPref);
          localStorage.setItem("vp-onboarding-done", "true");
          setShowPrefModal(false);
          // Founders who haven't chosen features yet go to the mandatory gate
          // next; everyone else goes straight to the tour (if unseen).
          if (user?.role === "founder" && accountSettings?.enabled_features == null) {
            setShowFeatureGate(true);
          } else if (!localStorage.getItem(TOUR_DONE_KEY)) {
            setTimeout(() => startTour("welcome", accountSettings?.enabled_features), 600);
          }
        }} />
      )}

      {showFeatureGate && (
        <FeatureGate onComplete={(features) => {
          setShowFeatureGate(false);
          queryClient.invalidateQueries({ queryKey: ["accountSettings"] });
          if (!localStorage.getItem(TOUR_DONE_KEY)) {
            setTimeout(() => startTour("welcome", features), 600);
          }
        }} />
      )}
    </>
  );
}
