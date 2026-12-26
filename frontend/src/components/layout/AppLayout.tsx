import { trackEvent } from "@/lib/funnel";
import { AppSearch } from "@/components/layout/AppSearch";
import { clearDeviceData } from "@/lib/device-data";
import { lazy, Suspense, useCallback, useRef, useState, useEffect } from "react";
import { useTheme, THEME_LABELS, type Theme } from "@/lib/theme";
import { Link, useLocation } from "react-router-dom";
import * as React from "react";
import { LayoutDashboard, Mail, Layers2, Target, AudioWaveform, Building2, UserCheck, BookOpen, Shield, Settings, Network, Coins, BarChart3, Briefcase, Sun, Moon, Smartphone, Database, ChevronDown, ChevronUp, ChevronRight, Palette, MonitorCheck, X, LogOut, Crown, TrendingDown, PieChart, Wrench, Scale, Landmark, Users, Gift, Newspaper, PenLine, Award, FileText, GitCompare, TrendingUp, Activity, Users2 } from "@/components/icons";
import { navActive } from "@/lib/nav-active";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { loadBilling, packageSummary } from "@/lib/billing";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { NotificationDropdown } from "@/components/layout/NotificationDropdown";
import { supabase } from "@/lib/supabase";
import { useNavigate } from "react-router-dom";
import { WhatsNext } from "@/components/tools/WhatsNext";
import { toolForPath } from "@/lib/tools";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { RoleOnboarding } from "@/components/onboarding/RoleOnboarding";
import { audienceFor, useUserGoal, type Audience } from "@/lib/role-goals";
import { GeePointer } from "@/components/g/GeePointer";

/** If the video's code can't download, the walk runs instead: never a broken page over a tour. */
class ErrorBoundaryQuiet extends React.Component<{ onFail: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

/** Set once a person has had (or skipped) "Show me around"; kept from the old tour so nobody sees it twice. */
const TOUR_DONE_KEY = "vp_platform_tour_done";
import { useFounderGoal } from "@/lib/goals";
import { MobileTabBar } from "@/components/layout/MobileTabBar";
import { VentureChat } from "@/components/layout/VentureChat";
import { WhatsAppButton } from "@/components/layout/WhatsAppButton";
import { GeeFollower } from "@/components/g/GeeFollower";
import { walkWithGee } from "@/components/g/GeePointer";
import { GEE_TOUR_EVENT, tourStops } from "@/lib/gee-walk";
import { isWalkthroughDue, walkthroughDue, walkthroughSeen } from "@/lib/walkthrough";
// The one-minute video (its player and icons load only when it opens)
const WalkthroughVideo = lazy(() => import("@/components/walkthrough/WalkthroughVideo"));
import { NetworkBackground } from "@/components/graph/NetworkBackground";
import { useGraphFocus } from "@/stores/graph-focus-store";
import { useIdleLogout } from "@/hooks/use-idle-logout";
import { FEATURE_REGISTRY, DEFAULT_ENABLED_KEYS, filterByEnabled } from "@/lib/feature-registry";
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
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, SidebarGroup, SidebarGroupContent, SidebarInset, SidebarRail, SidebarSeparator } from "@/components/ui/sidebar";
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
//   • Modal renders (OnboardingFlow, GeePointer, GeeFollower)
// EXTERNAL DEPS: useAuthStore, supabase auth, react-query creditsBalance, @/components/icons
// ═══════════════════════════════════════════════════════════════════

// ── SECTION: Theme Hook & Layout Preference Hook ──────────────────────────────
// Themes live in lib/theme (light, dark, match phone).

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
interface NavItem { label: string; href: string; icon: React.ElementType; key?: string; alwaysOn?: boolean; onHome?: boolean; /** phone tab label */ short?: string }

// Derived from the shared feature registry (frontend/src/lib/feature-registry.ts) --
// the one source of truth for both this nav and the first-login FeaturePicker, so
// they can never drift out of sync with each other.
// Includes "toolbox" group too -- the Toolbox entry is rendered via a dedicated
// dropdown special-case in renderNavItems, but it still needs to be a member of
// allNav for that special-case (and filterByEnabled's gating) to ever fire.
const founderNav: NavItem[] = FEATURE_REGISTRY.filter((f) => f.group === "nav" || f.group === "toolbox");

const agentTools = FEATURE_REGISTRY.filter((f) => f.group === "agents");

const advisorNav: NavItem[] = [
  { label: "Panel",            href: "/advisor/panel",            icon: BarChart3, key: "my-panel" },
  { label: "Profile",          href: "/advisor/panel?tab=profile",icon: PenLine       },
  { label: "Insights",         href: "/advisor/panel?tab=insights",icon: BookOpen     },
  { label: "Market",           href: "/market-intelligence",       icon: BarChart3, key: "market-intel" },
  { label: "Events",         href: "/sessions",                 icon: Users         },
];

const adminNav: NavItem[] = [
  { label: "Console",   href: "/admin/dashboard",         icon: Shield    },
  { label: "Funnel",    href: "/admin/funnel",            icon: BarChart3 },
  { label: "Email",     href: "/admin/email",             icon: Mail },
  { label: "Investors", href: "/admin/investors/scraper", icon: Building2 },
  { label: "Simulator", href: "/admin/simulator",         icon: Target    },
];

// Investors: the Market views are the menu itself (no tab strip on the page). Phones show
// Home · Deals · Trends and put the rest under More.
const investorNav: NavItem[] = [
  { label: "Home", short: "Home", href: "/investor/dashboard", icon: LayoutDashboard, key: "investor-home" },
  { label: "Deals", short: "Deals", href: "/market-intelligence?tab=deals", icon: TrendingUp, key: "market-deals" },
  { label: "Funding trends", short: "Trends", href: "/market-intelligence?tab=pulse", icon: Activity, key: "market-trends" },
  { label: "Lead investors", href: "/market-intelligence?tab=leads", icon: Target, key: "market-leads" },
  { label: "Co-investors", href: "/market-intelligence?tab=coinvestors", icon: Users2, key: "market-coinvestors" },
  { label: "Reports", href: "/market-intelligence?tab=patterns", icon: Newspaper, key: "market-reports" },
  { label: "Investor graph", href: "/market-intelligence/graph", icon: Network, key: "market-graph", onHome: true },
];

function useNavItems(user: any, enabledFeatures: string[] | null | undefined) {
  const allNav =
    user?.role === "admin"    ? adminNav    :
    user?.role === "advisor"  ? advisorNav  :
    user?.role === "investor" ? investorNav :
    filterByEnabled(founderNav, enabledFeatures);
  // Parked (post-MVP) screens never show in any role's nav: see lib/mvp.ts.
  const visibleNav = allNav.filter((i) => !isParked(i.href));
  // The bar keeps only the daily things; the rest (tracker, advisors, events) sit on Home.
  const barNav = visibleNav.filter((i) => !(i as { onHome?: boolean }).onHome);
  const agents = user?.role === "founder" ? filterByEnabled(agentTools, enabledFeatures) : agentTools;
  return { allNav: visibleNav, barNav, agents };
}

/** One look for every item in the bar and the sidebar: links and menus alike. */
function navItemClass(active: boolean, sidebar: boolean) {
  return cn(
    "flex shrink-0 items-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    sidebar ? "mb-1 w-full gap-3 rounded-lg px-3 py-2.5" : "flex-col justify-center gap-[3px] rounded-full px-2.5 py-1.5 sm:px-3 sm:py-2.5",
    active
      ? (sidebar ? "bg-accent/15 font-semibold text-accent" : "bg-accent text-accent-foreground")
      : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
  );
}

// ── SECTION: Helper Components (CreditsBalance, AgentsDropdown, ToolboxDropdown)
function CreditsBalance() {
  const { data } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, staleTime: 60_000, retry: false });
  if (!data) return <span className="tabular-nums">—</span>;
  return <span className="tabular-nums">{packageSummary(data).long}</span>;
}

/** The account behind the initial: who is signed in, settings and signing out. */
function AccountMenu({ name, email, onLogout }: { name: string; email: string; onLogout: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Your account" data-testid="account-menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border text-sm font-semibold text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {name[0]?.toUpperCase() || "U"}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-semibold">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="min-h-[40px] cursor-pointer"><Link to="/account/settings"><Settings className="mr-2 h-4 w-4" /> Account settings</Link></DropdownMenuItem>
        <DropdownMenuItem onSelect={onLogout} className="min-h-[40px] cursor-pointer"><LogOut className="mr-2 h-4 w-4" /> Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Header chip: what's left and for how long, always visible (P3). */
function PackageChip() {
  const { data } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, staleTime: 60_000, retry: false });
  if (!data) return null;
  const sum = packageSummary(data);
  return (
    <Link to="/credits" data-testid="package-chip" title={sum.long}
      className={cn("h-9 px-2.5 rounded-lg flex items-center gap-1.5 border text-xs font-semibold max-w-[150px] sm:max-w-[240px] shrink-0 transition-colors",
        sum.active ? "border-accent/30 bg-accent/10 text-accent hover:bg-accent/15" : "border-border bg-secondary/30 text-muted-foreground hover:text-foreground")}>
      <Coins className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate sm:hidden">{sum.short}</span>
      <span className="truncate hidden sm:inline">{sum.long}</span>
    </Link>
  );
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
          data-tour="nav-agents"
          className={navItemClass(isActive, isSidebar)}
        >
          <Layers2 className={isSidebar ? "h-5 w-5" : "h-[18px] w-[18px]"} />
          <span className={cn("font-semibold leading-none ",
            isSidebar ? "text-sm flex-1" : "text-xs"
          )}>
            Agents
          </span>
          {isSidebar && <ChevronDown className="ml-auto h-4 w-4 opacity-50" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent 
        side={isSidebar ? "right" : "top"} 
        align={isSidebar ? "start" : "center"} 
        className="w-56 p-2 rounded-lg bg-card border-border/40 shadow-none animate-in fade-in zoom-in-95 duration-200"
      >
        <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground px-2 py-1">
          Agents
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-border/10" />
        {agents.map((agent) => (
          <DropdownMenuItem key={agent.href} asChild className="p-0 focus:bg-transparent">
            <Link 
              to={agent.href}
              className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-primary/10 transition-colors group cursor-pointer"
            >
              <div className="shrink-0 text-muted-foreground">
                <agent.icon className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-foreground">{agent.label}</span>
                <span className="text-xs text-muted-foreground leading-none">{agent.description}</span>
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
  { label: "Runway Calculator", href: "/toolbox?tab=runway",   icon: TrendingDown, description: "Cash survival & burn projection" },
  { label: "Dilution Sim",      href: "/toolbox?tab=dilution", icon: PieChart,     description: "Equity split & round impact" },
  { label: "SAFE Calculator",   href: "/toolbox?tab=safe",     icon: Scale,        description: "Model SAFE note conversion & ownership" },
  { label: "Loan Calculator",   href: "/toolbox?tab=loan",     icon: Landmark,     description: "Amortisation schedule & interest cost" },
  { label: "Venture Fund",      href: "/toolbox?tab=venture",  icon: BarChart3,    description: "Fund economics, carry & LP returns" },
  { label: "Cap Table",         href: "/toolbox?tab=captable", icon: Briefcase,    description: "Equity ownership & dilution waterfall" },
  { label: "Compare All",       href: "/toolbox?tab=compare",  icon: GitCompare,          description: "SAFE vs Loan vs Equity side-by-side" },
];

function ToolboxDropdown({ isActive, theme, isSidebar = false }: { isActive: boolean; theme: Theme; isSidebar?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={navItemClass(isActive, isSidebar)}
        >
          <Wrench className={isSidebar ? "h-5 w-5" : "h-[18px] w-[18px]"} />
          <span className={cn("font-semibold leading-none ",
            isSidebar ? "text-sm flex-1" : "text-xs"
          )}>
            Toolbox
          </span>
          {isSidebar && <ChevronDown className="ml-auto h-4 w-4 opacity-50" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={isSidebar ? "right" : "top"}
        align={isSidebar ? "start" : "center"}
        className="w-60 p-2 rounded-lg bg-card border-border/40 shadow-none animate-in fade-in zoom-in-95 duration-200"
      >
        <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground px-2 py-1">
          Toolbox
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-border/10" />
        {toolboxItems.map((item) => (
          <DropdownMenuItem key={item.href} asChild className="p-0 focus:bg-transparent">
            <Link
              to={item.href}
              className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-primary/10 transition-colors group cursor-pointer"
            >
              <div className="shrink-0 text-muted-foreground">
                <item.icon className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-foreground">{item.label}</span>
                <span className="text-xs text-muted-foreground leading-none">{item.description}</span>
              </div>
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="bg-border/10 mt-1" />
        <DropdownMenuItem asChild className="p-0 focus:bg-transparent">
          <Link to="/toolbox" className="flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-primary/10 transition-colors text-xs font-semibold text-muted-foreground hover:text-foreground">
            <Wrench className="h-3.5 w-3.5" /> Open the toolbox
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Pages that need every pixel: boards, graphs and admin tables. The rest share one column. */
const FULL_WIDTH = /^\/(crm|admin|market-intelligence\/graph|simulation\/room)/;

// ── SECTION: Component State & Auth / Onboarding Effects ─────────────────────
export function AppLayout({ children }: { children: React.ReactNode }) {
  const { warning: idleWarning, stay } = useIdleLogout();
  const location = useLocation();
  const navigate  = useNavigate();
  const user      = useAuthStore((s) => s.user);
  const { theme: themePref, resolved: theme, setTheme, toggle: toggleTheme } = useTheme();
  const { layout, setLayout } = useLayoutPref();
  const queryClient = useQueryClient();
  const [showWelcome, setShowWelcome] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);

  // Feature-picker gating (frontend/src/lib/feature-registry.ts) -- nav filtering
  // (filterByEnabled) still fails OPEN on null/undefined/error, since a founder
  // must never get an empty nav from a fetch glitch. But reaching the app at all
  // is now gated separately below: a founder whose enabled_features is genuinely
  // null (never chosen) gets every feature switched on (first-run defaults) before this query's state can
  // even matter for rendering.
  const { data: accountSettings } = useQuery({
    queryKey: ["accountSettings"],
    queryFn: () => apiClient.get<{ enabled_features?: string[] | null }>("/account/settings"),
    enabled: !!user && user.role === "founder",
    staleTime: 60_000,
  });
  const enabledFeatures = accountSettings?.enabled_features;
  // The founder's goal (founder_goals): set in the first-sign-in interview.
  const { data: founderGoal, isFetched: goalFetched, isError: goalError } = useFounderGoal(!!user && user.role === "founder");
  // Investors, accelerators and advisors answer MyGee's questions too (user_goals).
  const otherRole = !!user && (user.role === "investor" || user.role === "advisor");
  const { data: userGoal, isFetched: userGoalFetched, isError: userGoalError } = useUserGoal(otherRole);
  const { data: invProfile, isFetched: invFetched } = useQuery({
    queryKey: ["investorProfile"],
    queryFn: () => apiClient.get<{ investor_type?: string | null }>("/investor/profile"),
    enabled: !!user && user.role === "investor", retry: false,
  });
  const [roleWelcome, setRoleWelcome] = useState<Audience | null>(null);
  // "Show me around": founders get MyGee's one-minute video beside the cursor; other roles, and
  // founders whose browser can't load it, get MyGee walking across the menus for their role.
  const [tourVideo, setTourVideo] = useState<{ via: "auto" | "replay"; at: { x: number; y: number } | null } | null>(null);
  const cursor = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const on = (e: PointerEvent) => { if (e.pointerType === "mouse") cursor.current = { x: e.clientX, y: e.clientY }; };
    document.addEventListener("pointermove", on, { passive: true });
    return () => document.removeEventListener("pointermove", on);
  }, []);
  const openTourVideo = useCallback((via: "auto" | "replay") => {
    if (user?.id) walkthroughSeen(user.id);
    setTourVideo({ via, at: cursor.current });
  }, [user?.id]);
  const startTour = () => {
    if (user?.role === "founder") { openTourVideo("replay"); return; }
    startWalk();
  };
  const startWalk = () => {
    try { localStorage.setItem(TOUR_DONE_KEY, "1"); } catch { /* storage blocked */ }
    walkWithGee({ id: "tour", stops: tourStops({ role: user?.role, phone: window.matchMedia("(max-width: 767px)").matches, goal: founderGoal }) });
  };

  // First run: no layout wizard, no cursor animation, no feature picker.
  // Defaults are dark + pill menu (changeable in Settings) and every feature on.
  // Founders get MyGee's short goal interview (OnboardingFlow) once; other
  // roles get the short role tour once.
  const saveDefaultFeatures = useMutation({
    mutationFn: () => apiClient.put("/account/settings", { enabled_features: DEFAULT_ENABLED_KEYS }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["accountSettings"] }),
  });
  useEffect(() => {
    if (!user) return;
    if (!localStorage.getItem("vp-onboarding-done")) localStorage.setItem("vp-onboarding-done", "true");
    if (user.role === "founder") {
      if (accountSettings === undefined) return; // wait for the account fetch
      if (accountSettings?.enabled_features == null && !saveDefaultFeatures.isPending && !saveDefaultFeatures.isSuccess) {
        saveDefaultFeatures.mutate();
      }
      if (!goalFetched || goalError) return; // wait for the goal: a founder who set one on another device skips it
      // Every founder needs a goal (it can't be skipped); the server row decides, not this device.
      if (!founderGoal) {
        walkthroughDue(user.id); // a new founder: MyGee's video plays when they reach Home
        const t = setTimeout(() => setShowWelcome(true), 400);
        return () => clearTimeout(t);
      }
      return;
    }
    if (otherRole) {
      if (!userGoalFetched || userGoalError || (user.role === "investor" && !invFetched)) return;
      if (!userGoal) {
        const aud = audienceFor(user.role, invProfile?.investor_type) as Audience | null;
        if (aud) { const t = setTimeout(() => setRoleWelcome(aud), 400); return () => clearTimeout(t); }
      }
    }
    if (user.role === "admin" && !localStorage.getItem(TOUR_DONE_KEY)) {
      const t = setTimeout(startTour, 800);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, accountSettings, goalFetched, founderGoal, userGoalFetched, userGoal, invFetched]);

  // A new founder's first time on Home, after the goal questions: the video opens by itself, once.
  useEffect(() => {
    if (user?.role !== "founder" || !founderGoal || showWelcome || location.pathname !== "/dashboard" || !isWalkthroughDue(user.id)) return;
    const t = setTimeout(() => {
      if (!document.querySelector('[role="dialog"][data-state="open"]')) openTourVideo("auto");
    }, 1200);
    return () => clearTimeout(t);
  }, [user?.id, user?.role, founderGoal, showWelcome, location.pathname, openTourVideo]);

  const handleRestartTour = () => startTour();
  // "Show me around" from Ask MyGee's "Need a hand?" (it doesn't know the role or goal)
  useEffect(() => {
    const on = () => startTour();
    window.addEventListener(GEE_TOUR_EVENT, on);
    return () => window.removeEventListener(GEE_TOUR_EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role, founderGoal]);

  const handleLogout = async () => {
    // React Query's cache is keyed like ["accountSettings"], not scoped per-user --
    // without clearing it here, logging into a DIFFERENT account in the same tab
    // (no hard reload) could serve the PREVIOUS account's cached enabled_features,
    // nav prefs, etc. for up to staleTime before a background refetch corrects it.
    queryClient.clear();
    clearDeviceData();
    navigate("/", { replace: true });
    // Wait a brief moment for the page to unmount and transition to a public route
    setTimeout(async () => {
      await supabase.auth.signOut({ scope: "local" }); // this browser only; other devices stay signed in
    }, 100);
  };

  const { allNav, barNav, agents } = useNavItems(user, enabledFeatures);
  // Founder tool pages end with "What's next"; their top is layout/PageHeader.
  const activeTool = user?.role === "founder" ? toolForPath(location.pathname) : undefined;
  const toolSlug = activeTool?.slug;
  useEffect(() => { if (toolSlug) trackEvent("tool_open", { tool: toolSlug }); }, [toolSlug]);

  // ── SECTION: renderNavItems Function ─────────────────────────────────────────
  const renderNavItems = (isSidebar: boolean = false) => {
    const items = barNav.map((item) => {
      // Hrefs may carry ?tab= params (e.g. /advisor/panel?tab=profile): lib/nav-active.ts
      const isActive = navActive(location.pathname, location.search, item.href, barNav.map((i) => i.href));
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
          aria-current={isActive ? "page" : undefined}
          data-tour={`nav-${item.key ?? item.label.toLowerCase().replace(/\s+/g, "-")}`}
          className={navItemClass(isActive, isSidebar)}
        >
          <Icon className={isSidebar ? "h-5 w-5" : "h-[18px] w-[18px]"} />
          <span className={cn("font-semibold leading-none ", isSidebar ? "text-sm" : "text-xs")}>
            {item.label}
          </span>
        </Link>
      );
    });

    // Home first, then Agents (what founders come here for), then the rest.
    // Agents dropdown is independent of any single nav item's toggle state --
    // it shows whenever the founder has enabled at least one agent, regardless
    // of whether Vault (or anything else) is also on.
    if (user?.role === "founder" && agents.length > 0) {
      const agentsActive = agents.some((a) => location.pathname.startsWith(a.href));
      const homeAt = barNav.findIndex((i) => i.href === "/dashboard");
      items.splice(homeAt + 1, 0,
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
              className="border-r border-sidebar-border"
            >
              <SidebarHeader className="p-6">
                <Link to="/dashboard" className="transition-opacity hover:opacity-80 relative inline-block">
                  <VenturePrepLogo size="md" />
                </Link>
              </SidebarHeader>
              <SidebarSeparator className="mx-4 opacity-10" />
              <SidebarContent className="px-3 py-4">
                <SidebarGroup>
                  <SidebarGroupContent className="space-y-0.5">
                    {renderNavItems(true)}
                  </SidebarGroupContent>
                </SidebarGroup>
              </SidebarContent>
              <SidebarFooter className="p-4 gap-2">
                <div className="px-4 pb-2">
                  <Link
                    to="/credits"
                    className="flex items-center gap-2 text-xs font-semibold text-accent bg-accent/10 p-2.5 rounded-lg border border-accent/20 hover:bg-accent/15 hover:border-accent/30 transition-colors"
                  >
                    <Coins className="h-4 w-4" />
                    <CreditsBalance />
                  </Link>
                </div>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      size="lg"
                      className="rounded-lg border border-border/30 bg-secondary/40 hover:bg-secondary/70 hover:border-border/50 transition-colors"
                      onClick={handleLogout}
                    >
                      <div className="h-8 w-8 rounded-lg bg-accent/15 flex items-center justify-center font-semibold text-accent shrink-0">
                        {user?.full_name?.[0]?.toUpperCase()}
                      </div>
                      <div className="flex flex-col text-left min-w-0">
                        <span className="text-sm font-semibold truncate max-w-[120px]">{user?.full_name}</span>
                        <span className="text-xs text-muted-foreground">Sign out</span>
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
              className="sticky top-0 left-0 right-0 z-50 h-16 flex items-center justify-between px-3 sm:px-4 border-b border-border/40"
              style={{
                background:   "hsl(var(--background) / 0.8)",
                backdropFilter: "blur(12px)",
                WebkitBackdropFilter: "blur(12px)",
              }}
            >
              <div className="flex items-center gap-2 sm:gap-4 min-w-0">
                {layout === "sidebar" && user && <SidebarTrigger className="h-9 w-9 bg-secondary/50 rounded-lg hover:bg-accent/10 hover:text-accent shrink-0" />}
                <Link to="/dashboard" aria-label="VenturePrep home" className={cn("hover:opacity-80 transition-opacity flex items-center shrink-0 min-h-[40px]", layout === "sidebar" ? "md:hidden" : "")}>
                  <VenturePrepLogo size="md" />
                </Link>
              </div>

              {/* Right actions */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Explore the network (brings the background graph to the front) */}
                {user && ["founder", "investor", "admin"].includes(user.role) && (
                  <button
                    onClick={() => useGraphFocus.getState().openExplore()}
                    className="h-9 px-2 sm:px-3 rounded-lg hidden md:flex items-center gap-1.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground transition-colors"
                    title="Explore the VenturePrep network"
                    aria-label="Explore the VenturePrep network"
                  >
                    <Network className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-xs font-semibold hidden xl:block">Network</span>
                  </button>
                )}

                {/* Tutorials button: MyGee walks across the menus again ("Show me around") */}
                <button
                  onClick={handleRestartTour}
                  className="h-9 px-2 sm:px-3 rounded-lg hidden md:flex items-center gap-1.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground transition-colors"
                  title="MyGee shows you around"
                  aria-label="Tutorials: MyGee shows you around"
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-xs font-semibold hidden xl:block">Tutorials</span>
                </button>

                {/* Theme toggle: dark, light, match phone */}
                <button
                  onClick={toggleTheme}
                  className="h-9 px-2 sm:px-3 rounded-lg hidden md:flex items-center gap-1.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground transition-colors"
                  title={`Theme: ${THEME_LABELS[themePref]}. Click to change`}
                  aria-label={`Theme: ${THEME_LABELS[themePref]}. Change theme`}
                >
                  {themePref === "light" ? <Sun className="h-3.5 w-3.5" />
                    : themePref === "dark" ? <Moon className="h-3.5 w-3.5" />
                    : <Smartphone className="h-3.5 w-3.5" />
                  }
                </button>

                <AppSearch founder={user?.role === "founder"} />
                {user?.role === "founder" && <PackageChip />}

                {/* Notifications */}
                <NotificationDropdown />

                <AccountMenu name={user?.full_name ?? ""} email={user?.email ?? ""} onLogout={handleLogout} />
              </div>
            </header>

            {/* ── SECTION: Page Content & Pill Nav Render ─────────────────────── */}
            <main id="main" tabIndex={-1} className={cn("outline-none flex-1 overflow-x-hidden relative z-10 w-full min-w-0 pb-[calc(88px+env(safe-area-inset-bottom,0px))]", layout === "pill" ? "md:pb-32" : "md:pb-12")}>
              <div className={cn("relative mx-auto w-full px-3 py-4 sm:px-4 md:px-8 md:py-6", !FULL_WIDTH.test(location.pathname) && "max-w-6xl")}>
                 {children}
                 {activeTool && <WhatsNext tool={activeTool} />}
              </div>
            </main>

            {/* ── Pill Layout ── */}
            {layout === "pill" && user && (
              <div className="pill-nav-wrap fixed bottom-2 sm:bottom-4 left-0 right-0 z-50 hidden md:flex justify-center px-2 sm:px-3 pointer-events-none" style={{ bottom: "max(12px, env(safe-area-inset-bottom, 12px))" }}>
                {navCollapsed ? (
                  <button
                    onClick={() => setNavCollapsed(false)}
                    className="pointer-events-auto flex h-10 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-semibold text-muted-foreground shadow-lg hover:text-foreground"
                  >
                    <ChevronUp className="h-4 w-4" /> Show menu
                  </button>
                ) : (
                  <nav
                    aria-label="Main"
                    className="pointer-events-auto pill-nav-scroll flex max-w-[calc(100vw-16px)] touch-pan-x items-center gap-0.5 overflow-x-auto rounded-full border border-border bg-card px-2 py-1.5 shadow-lg"
                  >
                    {renderNavItems(false)}
                    
                    <button type="button" onClick={() => setNavCollapsed(true)} aria-label="Hide the menu" className={navItemClass(false, false)}>
                      <ChevronDown className="h-[18px] w-[18px]" />
                      <span className="text-xs font-semibold leading-none">Hide</span>
                    </button>
                  </nav>
                )}
              </div>
            )}
            
          </SidebarInset>
        </div>
      </SidebarProvider>

      {/* ── SECTION: Modal Renders (OnboardingFlow, GeePointer, GeeFollower) */}
      {user && (
        <MobileTabBar
          role={user.role}
          nav={allNav}
          agents={agents}
          themeLabel={THEME_LABELS[themePref]}
          onToggleTheme={toggleTheme}
          onTour={handleRestartTour}
          onLogout={handleLogout}
        />
      )}
      <aside aria-label="Talk to a person"><WhatsAppButton /></aside>
      <VentureChat aboveTabBar={!!user} />
      {user && <GeePointer />}
      {user && <GeeFollower />}
      {tourVideo && user?.role === "founder" && (
        <ErrorBoundaryQuiet onFail={() => { setTourVideo(null); startWalk(); }}>
          <Suspense fallback={null}>
            <WalkthroughVideo via={tourVideo.via} cursor={tourVideo.at} onClose={() => setTourVideo(null)} onFail={() => { setTourVideo(null); startWalk(); }} />
          </Suspense>
        </ErrorBoundaryQuiet>
      )}

      
      <Dialog open={idleWarning} onOpenChange={(o) => { if (!o) stay(); }}>
        <DialogContent className="max-w-sm" data-testid="idle-warning">
          <DialogHeader>
            <DialogTitle>Still there?</DialogTitle>
            <DialogDescription>You haven't used VenturePrep for a few minutes. To keep your account safe, we'll sign you out in under a minute.</DialogDescription>
          </DialogHeader>
          <DialogFooter><Button className="h-11" onClick={stay}>Stay signed in</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      {roleWelcome && user && (
        <RoleOnboarding
          userId={user.id}
          firstName={(user.full_name || "").split(" ")[0]}
          startAudience={roleWelcome}
          investorType={invProfile?.investor_type ?? null}
          onTour={localStorage.getItem(TOUR_DONE_KEY) ? undefined : () => setTimeout(startTour, 400)}
          onClose={() => setRoleWelcome(null)}
        />
      )}
      {showWelcome && user && (
        <OnboardingFlow
          userId={user.id}
          firstName={(user.full_name || "").split(" ")[0]}
          onTour={() => setTimeout(startTour, 400)}
          onClose={() => setShowWelcome(false)}
        />
      )}
    </>
  );
}
