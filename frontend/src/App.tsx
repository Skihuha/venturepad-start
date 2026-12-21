import { OfflineBanner } from "@/components/layout/OfflineBanner";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { cloudMe } from "@/lib/cloud-me";
import { lazy, Suspense, useRef } from "react";
import { reloadIfStale } from "@/lib/app-version";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { BrowserRouter, Route, Routes, Navigate, useParams, useLocation } from "react-router-dom";
import { dataroomTokenFrom } from "@/lib/auth-redirect";
import { paymentReturnPath } from "@/lib/billing";
import { countWaClick } from "@/lib/this-week";
import { PARKED, mvpHref } from "@/lib/mvp";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "./pages/NotFound";
import { useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import { recordLoginHistoryOnce } from "@/lib/login-history";
import { sendWelcomeEmailOnce } from "@/lib/welcome-email";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { GoogleOneTap } from "@/components/auth/GoogleOneTap";
import { useAnalytics } from "@/hooks/use-analytics";
import { investorHref, companyHref } from "@/lib/profile-links";

// Lazy-loaded module pages
const Index = lazy(() => import("./pages/Index"));
// The signed-in shell (nav, Gee, tour) loads only when a signed-in page is opened, so
// visitors to the homepage don't download it.
const AppLayout = lazy(() => import("@/components/layout/AppLayout").then((m) => ({ default: m.AppLayout })));
const SHELL_FALLBACK = <div className="min-h-screen flex items-center justify-center text-muted-foreground animate-pulse">Loading…</div>;
const ProductsPage = lazy(() => import("./pages/ProductsPage"));
const AuthPage = lazy(() => import("./pages/AuthPage"));
const WelcomePage = lazy(() => import("./pages/WelcomePage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const FounderDnaPage = lazy(() => import("./pages/FounderDnaPage"));
const DeckPage = lazy(() => import("./pages/DeckPage"));
const DeckDoctorPage = lazy(() => import("./pages/DeckDoctorPage"));
const DeckRewritePage = lazy(() => import("./pages/DeckRewritePage"));
const SharedReviewPage = lazy(() => import("./pages/SharedReviewPage"));
const InvestorAgentPage = lazy(() => import("./pages/InvestorAgentPage"));
const SimulationPage = lazy(() => import("./pages/SimulationPage"));
const CompanyProfilePage = lazy(() => import("./pages/CompanyProfilePage"));
const InvestorProfilePage = lazy(() => import("./pages/InvestorProfilePage"));
const AdminLatencyPage = lazy(() => import("./pages/AdminLatencyPage"));
const AdminSimulatorPage = lazy(() => import("./pages/AdminSimulatorPage"));
const MarketIntelligencePage = lazy(() => import("./pages/MarketIntelligencePage"));
const GraphExplorerPage = lazy(() => import("./pages/GraphExplorerPage"));
const OpportunitiesPage = lazy(() => import("./pages/OpportunitiesPage"));
const AdvisorDashboardPage = lazy(() => import("./pages/AdvisorDashboardPage"));
const AdvisorPanelPage = lazy(() => import("./pages/AdvisorPanelPage"));
const AdvisorsPage = lazy(() => import("./pages/AdvisorsPage"));
const AdvisorApplyPage = lazy(() => import("./pages/AdvisorApplyPage"));
const DealRoomPage = lazy(() => import("./pages/DealRoomPage"));
const AdminDashboardPage = lazy(() => import("./pages/AdminDashboardPage"));
const AdminFunnelPage = lazy(() => import("./pages/AdminFunnelPage"));
const AdminEmailPage = lazy(() => import("./pages/AdminEmailPage"));
const UnsubscribePage = lazy(() => import("./pages/UnsubscribePage"));
const AdminInvestorScraperPage = lazy(() => import("./pages/AdminInvestorScraperPage"));
const AccountSettingsPage = lazy(() => import("./pages/AccountSettingsPage"));
const ProjectKnowledgePage = lazy(() => import("./pages/ProjectKnowledgePage"));
const DataRoomViewPage = lazy(() => import("./pages/DataRoomViewPage"));

/** "/?d=<token>" is an investor link (the host only serves "/" on a fresh load); otherwise the home page. */
/** Parked (post-MVP) screens forward to the closest MVP screen; see lib/mvp.ts. */
function MvpGate({ path, children }: { path: string; children: React.ReactNode }) {
  const { search } = useLocation();
  if (!(path in PARKED)) return <>{children}</>;
  const tab = new URLSearchParams(search).get("tab");
  return <Navigate to={mvpHref(tab ? `${path}?tab=${tab}` : path)} replace />;
}

function HomeOrDataroom() {
  const { search } = useLocation();
  // Back from Paystack checkout. Paystack returns to "/" (the host serves only "/" on a
  // full page load), so send the founder on to the page they paid from.
  const ref = new URLSearchParams(search).get("reference") ?? "";
  if (ref.startsWith("vp_")) return <Navigate to={`${paymentReturnPath()}${search}`} replace />;
  // From the WhatsApp channel: "/?wa=<post>" (the host serves only "/" on a full page load).
  const wa = new URLSearchParams(search).get("wa");
  if (wa) { countWaClick(wa); return <Navigate to="/this-week" replace />; }
  return dataroomTokenFrom(search) ? <DataRoomViewPage /> : <Index />;
}
const DataRoomPrivacyPage = lazy(() => import("./pages/DataRoomPrivacyPage"));
const CreditsPage = lazy(() => import("./pages/CreditsPage"));
const SolutionsPage = lazy(() => import("./pages/SolutionsPage"));
const RunwayCalculatorPage = lazy(() => import("./pages/RunwayCalculatorPage"));
const DilutionCalculatorPage = lazy(() => import("./pages/DilutionCalculatorPage"));
const InvestorCRMPage = lazy(() => import("./pages/InvestorCRMPage"));
const ToolboxPage = lazy(() => import("./pages/ToolboxPage"));
const GroupSessionsPage = lazy(() => import("./pages/GroupSessionsPage"));
const PublicEventsPage = lazy(() => import("./pages/PublicEventsPage"));
const ThisWeekPage = lazy(() => import("./pages/ThisWeekPage"));
const MethodologyPage = lazy(() => import("./pages/MethodologyPage"));
const AfricaFundingPage = lazy(() => import("./pages/AfricaFundingPage"));
const InvoicePage = lazy(() => import("./pages/InvoicePage"));
const GeePage = lazy(() => import("./pages/GeePage"));
const GeeUninstalledPage = lazy(() => import("./pages/GeeUninstalledPage"));
const GeeTryPage = lazy(() => import("./pages/GeeTryPage"));
const GeeHelperPage = lazy(() => import("./pages/GeeHelperPage"));
const ToolPreviewPage = lazy(() => import("./pages/ToolPreviewPage"));
const ReferralPage = lazy(() => import("./pages/ReferralPage"));
const AdvisorInsightsPage = lazy(() => import("./pages/AdvisorInsightsPage"));
const CohortDashboardPage = lazy(() => import("./pages/CohortDashboardPage"));
const AuthCallbackPage = lazy(() => import("./pages/AuthCallbackPage"));
const TermsPage = lazy(() => import("./pages/TermsPage"));
const PrivacyPage = lazy(() => import("./pages/PrivacyPage"));
// Advisors have one home (the panel); founders keep their advisor-requests page here.
function AdvisorHomeSwitch() {
  const role = useAuthStore((st) => st.user?.role);
  return role === "advisor" ? <Navigate to="/advisor/panel" replace /> : <AdvisorDashboardPage />;
}
const CompleteProfilePage = lazy(() => import("./pages/CompleteProfilePage"));
const CompleteAdvisorApplicationPage = lazy(() => import("./pages/CompleteAdvisorApplicationPage"));
const CompleteInvestorApplicationPage = lazy(() => import("./pages/CompleteInvestorApplicationPage"));
const InvestorDashboardPage = lazy(() => import("./pages/InvestorDashboardPage"));

// Exported so auth transitions outside this file (e.g. AuthPage.tsx re-login as
// a different account without going through AppLayout's logout) can clear
// per-user cached data too -- queryKeys like ["accountSettings"] aren't scoped
// by user id.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 0,                    // No retries — fail immediately and show error state.
                                   // Users can manually refresh; this avoids 25-second wait.
      staleTime: 30_000,
      refetchOnWindowFocus: false, // Prevent surprise re-fetches when tab regains focus
    },
  },
});

// Agent0 renders inside AppLayout when authenticated, PublicLayout when not logged in.
// This means the sidebar stays visible when a logged-in founder navigates to /agent0.
function Agent0LayoutRoute() {
  const user = useAuthStore((s) => s.user);
  const content = (
    <Suspense fallback={<PageSkeleton full />}>
      <FounderDnaPage />
    </Suspense>
  );
  if (user) {
    return <Suspense fallback={SHELL_FALLBACK}><AppLayout>{content}</AppLayout></Suspense>;
  }
  return <PublicLayout>{content}</PublicLayout>;
}

function RedirectToCompanyProfile() {
  const { id } = useParams();
  return <Navigate to={companyHref(id ?? "")} replace />;
}

function AppRoutes() {
  return (
    <Suspense fallback={<PageSkeleton full />}>
      <Routes>
        <Route path="/dashboard" element={<ProtectedRoute allowedRoles={["founder"]}><DashboardPage /></ProtectedRoute>} />
        <Route path="/deck" element={<ProtectedRoute allowedRoles={["founder"]}><DeckDoctorPage /></ProtectedRoute>} />
        <Route path="/deck/review" element={<ProtectedRoute allowedRoles={["founder"]}><DeckDoctorPage /></ProtectedRoute>} />
        <Route path="/deck/review/classic" element={<Navigate to="/deck/review" replace />} />
        <Route path="/deck/rewrite" element={<ProtectedRoute allowedRoles={["founder"]}><DeckRewritePage /></ProtectedRoute>} />
        <Route path="/deck/build" element={<MvpGate path="/deck/build"><ProtectedRoute allowedRoles={["founder"]}><DeckPage /></ProtectedRoute></MvpGate>} />
        <Route path="/investor-agent" element={<ProtectedRoute allowedRoles={["founder"]}><InvestorAgentPage /></ProtectedRoute>} />
        <Route path="/simulation" element={<ProtectedRoute allowedRoles={["founder"]}><SimulationPage /></ProtectedRoute>} />
        <Route path="/pitch" element={<Navigate to={mvpHref("/pitch")} replace />} />
        {/* Pitch Master, DIY King and the prompt library were removed (Dec 2026); old links forward. */}
        <Route path="/voice" element={<MvpGate path="/voice"><Navigate to="/pitch?tab=voice" replace /></MvpGate>} />
        <Route path="/video" element={<MvpGate path="/video"><Navigate to="/pitch?tab=video" replace /></MvpGate>} />
        <Route path="/runway" element={<MvpGate path="/runway"><ProtectedRoute allowedRoles={["founder"]}><RunwayCalculatorPage /></ProtectedRoute></MvpGate>} />
        <Route path="/dilution" element={<MvpGate path="/dilution"><ProtectedRoute allowedRoles={["founder"]}><DilutionCalculatorPage /></ProtectedRoute></MvpGate>} />
        <Route path="/toolbox" element={<MvpGate path="/toolbox"><ProtectedRoute allowedRoles={["founder"]}><ToolboxPage /></ProtectedRoute></MvpGate>} />
        {/* /investors merged into /market-intelligence (Phase 2 full consolidation) — kept as
            redirects so old bookmarks/shared links still resolve. */}
        <Route path="/investors" element={<Navigate to="/market-intelligence" replace />} />
        <Route path="/investors/company/:id" element={<RedirectToCompanyProfile />} />
        <Route path="/market-intelligence" element={<ProtectedRoute allowedRoles={["founder", "advisor", "investor", "admin"]}><MarketIntelligencePage /></ProtectedRoute>} />
        {/* The investor graph and its profiles: founders and investors (decision 2026-12-02) */}
        <Route path="/market-intelligence/graph" element={<ProtectedRoute allowedRoles={["founder", "advisor", "investor", "admin"]}><GraphExplorerPage /></ProtectedRoute>} />
        {/* Profiles: ?slug= / ?id= form survives a refresh on the static host; the
            :param form keeps working for in-app navigation and old links. */}
        <Route path="/market-intelligence/company" element={<ProtectedRoute allowedRoles={["founder", "advisor", "investor", "admin"]}><CompanyProfilePage /></ProtectedRoute>} />
        <Route path="/market-intelligence/company/:id" element={<ProtectedRoute allowedRoles={["founder", "advisor", "investor", "admin"]}><CompanyProfilePage /></ProtectedRoute>} />
        <Route path="/market-intelligence/investor" element={<ProtectedRoute allowedRoles={["founder", "advisor", "investor", "admin"]}><InvestorProfilePage /></ProtectedRoute>} />
        <Route path="/market-intelligence/investor/:slug" element={<ProtectedRoute allowedRoles={["founder", "advisor", "investor", "admin"]}><InvestorProfilePage /></ProtectedRoute>} />
        {/* Grants/Accelerators/Open Investor Calls -- split out of Market Intelligence
            so that page stays pure market data. */}
        <Route path="/opportunities" element={<ProtectedRoute allowedRoles={["founder"]}><OpportunitiesPage /></ProtectedRoute>} />
        {/* Advisor marketplace — founders browse experts */}
        <Route path="/advisor/dashboard" element={<ProtectedRoute allowedRoles={["advisor", "founder"]}><AdvisorHomeSwitch /></ProtectedRoute>} />
        <Route path="/investor/dashboard" element={<ProtectedRoute allowedRoles={["investor"]}><InvestorDashboardPage /></ProtectedRoute>} />
        {/* Founder-side advisor discovery */}
        <Route path="/advisors" element={<ProtectedRoute allowedRoles={["founder"]}><AdvisorsPage /></ProtectedRoute>} />
        {/* Advisor command centre — advisors manage their own work */}
        <Route path="/advisor/panel" element={<ProtectedRoute allowedRoles={["advisor"]}><AdvisorPanelPage /></ProtectedRoute>} />
        <Route path="/prompts" element={<Navigate to={mvpHref("/prompts")} replace />} />
        <Route path="/skills"  element={<Navigate to={mvpHref("/skills")} replace />} />
        <Route path="/gee/helper" element={<ProtectedRoute allowedRoles={["founder"]}><GeeHelperPage /></ProtectedRoute>} />
        <Route path="/crm"     element={<ProtectedRoute allowedRoles={["founder"]}><InvestorCRMPage /></ProtectedRoute>} />
        <Route path="/diy"     element={<Navigate to={mvpHref("/diy")} replace />} />
        <Route path="/term-sheet" element={<ProtectedRoute allowedRoles={["founder"]}><DealRoomPage /></ProtectedRoute>} />
        <Route path="/guide"   element={<Navigate to="/tools" replace />} />
        <Route path="/admin/dashboard" element={<ProtectedRoute allowedRoles={["admin"]}><AdminDashboardPage /></ProtectedRoute>} />
        <Route path="/admin/funnel" element={<ProtectedRoute allowedRoles={["admin"]}><AdminFunnelPage /></ProtectedRoute>} />
        <Route path="/admin/email" element={<ProtectedRoute allowedRoles={["admin"]}><AdminEmailPage /></ProtectedRoute>} />
        <Route path="/admin/latency" element={<ProtectedRoute allowedRoles={["admin"]}><AdminLatencyPage /></ProtectedRoute>} />
        <Route path="/admin/simulator" element={<ProtectedRoute allowedRoles={["admin"]}><AdminSimulatorPage /></ProtectedRoute>} />
        <Route path="/admin/investors/scraper" element={<ProtectedRoute allowedRoles={["admin"]}><AdminInvestorScraperPage /></ProtectedRoute>} />
        <Route path="/admin/prompts/workflow" element={<Navigate to={mvpHref("/admin/prompts/workflow")} replace />} />
        <Route path="/account/settings" element={<ProtectedRoute><AccountSettingsPage /></ProtectedRoute>} />
        <Route path="/credits" element={<ProtectedRoute allowedRoles={["founder", "advisor", "investor", "admin"]}><CreditsPage /></ProtectedRoute>} />
        <Route path="/billing/invoice" element={<ProtectedRoute allowedRoles={["founder", "advisor", "investor", "admin"]}><InvoicePage /></ProtectedRoute>} />
        <Route path="/project" element={<ProtectedRoute allowedRoles={["founder"]}><ProjectKnowledgePage /></ProtectedRoute>} />
        <Route path="/sessions" element={<ProtectedRoute><GroupSessionsPage /></ProtectedRoute>} />
        <Route path="/referrals" element={<MvpGate path="/referrals"><ProtectedRoute allowedRoles={["founder"]}><ReferralPage /></ProtectedRoute></MvpGate>} />
        <Route path="/insights" element={<ProtectedRoute><AdvisorInsightsPage /></ProtectedRoute>} />
        <Route path="/portal" element={<ProtectedRoute><CohortDashboardPage /></ProtectedRoute>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

function GlobalTracking() {
  useAnalytics();
  // A new release came out while this tab was open: load it on this navigation.
  const loc = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    reloadIfStale(loc.pathname + loc.search + loc.hash);
  }, [loc.pathname, loc.search, loc.hash]);
  return null;
}

const App = () => {
  useEffect(() => {

    // Hydrates the auth store from a Supabase session.
    // Tries to get the authoritative role from our backend /auth/me endpoint.
    //
    // Supabase fires onAuthStateChange's INITIAL_SESSION *and* resolves the
    // manual getSession() call below for the same session on every page
    // load, so this legitimately runs 2-3 times concurrently for one page
    // load. These calls race, and — since they're identical in-flight
    // requests — the platform (browser/dev-proxy) can abort all but one,
    // with no guarantee the surviving one is the "latest" by any ordering.
    // So: trust ANY successful /auth/me response unconditionally, and never
    // let a failed/aborted/non-OK attempt from another call downgrade a
    // role the store has already confirmed.
    const hydrateUser = async (session: any) => {
      // Guard: session.user might be null in edge cases
      if (!session?.user || !session?.access_token) {
        queryClient.clear();
        useAuthStore.getState().logout();
        return;
      }

      // Guard against racing AuthCallbackPage's own role provisioning. This
      // listener mounts before any route (App is the root component), so on
      // a fresh Google signup its /auth/me call below reaches the backend
      // BEFORE AuthCallbackPage's updateUser({data: fullData}) has pushed the
      // real role (investor/advisor) into the session — our backend then
      // permanently provisions a brand-new user as the "founder" default the
      // instant it first sees them, and no later updateUser() call can undo
      // that (existing users keep whatever role our DB already assigned,
      // regardless of what the JWT's metadata says). Concretely: an investor
      // signing up via Google would silently become a founder and land on
      // the founder onboarding form. While vp_pending_oauth_data/role is
      // still staged, AuthCallbackPage owns applying it and resolving the
      // authoritative role — this listener just sets the optimistic guess
      // and steps aside instead of racing ahead.
      const hasPendingOAuthSignup =
        sessionStorage.getItem("vp_pending_oauth_data") ||
        sessionStorage.getItem("vp_pending_oauth_role");
      if (hasPendingOAuthSignup) {
        const metaUser = {
          id: session.user.id,
          email: session.user.email || "",
          // Optimistic guess is ALWAYS the least-privileged role. user_metadata is
          // user-editable; the real role arrives from /auth/me (user_roles).
          role: "founder",
          full_name: session.user.user_metadata?.full_name || "New User",
          founder_type: session.user.user_metadata?.founder_type || "for_profit",
          sector: session.user.user_metadata?.sector || "",
          stage: session.user.user_metadata?.stage || "",
          country: session.user.user_metadata?.country || "",
        };
        apiClient.setTokenProvider(() => session.access_token);
        useAuthStore.getState().setUser(metaUser as any, session.access_token, false);
        return;
      }

      // If the authenticated user changed since the last hydration (switching
      // accounts in the same tab without a hard page reload), every cached
      // query is keyed WITHOUT a user id (e.g. ["readiness"], ["sessions"]) —
      // so without this, the new user would see the previous user's dashboard
      // data (readiness score, Founder DNA report, etc.) until each query's
      // staleTime happened to expire. Clear the whole cache on user switch.
      const previousUserId = useAuthStore.getState().user?.id;
      if (previousUserId && previousUserId !== session.user.id) {
        queryClient.clear();
      }

      const token = session.access_token;
      apiClient.setTokenProvider(() => token);

      // Build user object from Supabase metadata as the immediate fallback
      const metaUser = {
        id: session.user.id,
        email: session.user.email || "",
        role: "founder", // least-privileged guess until /auth/me confirms
        full_name: session.user.user_metadata?.full_name || "New User",
        founder_type: session.user.user_metadata?.founder_type || "for_profit",
        sector: session.user.user_metadata?.sector || "",
        stage: session.user.user_metadata?.stage || "",
        country: session.user.user_metadata?.country || "",
      };

      // Set immediately so the UI doesn't block waiting for the backend.
      // roleConfirmed stays false until /auth/me lands below — ProtectedRoute
      // won't bounce a role-gated route on this guess alone.
      useAuthStore.getState().setUser(metaUser as any, token, false);

      // ── Background prefetch heavy data so pages feel instant ──────────────
      // Fire-and-forget: errors are silently ignored (they'll retry on page mount)
      setTimeout(() => {
        queryClient.prefetchQuery({
          queryKey: ["investors"],
          queryFn: () => apiClient.get<any>("/investors/all"),
          staleTime: 5 * 60_000,
        }).catch(() => {});
        queryClient.prefetchQuery({
          queryKey: ["advisorDirectory"],
          queryFn: () => apiClient.get<any>("/advisor/directory"),
          staleTime: 5 * 60_000,
        }).catch(() => {});
        queryClient.prefetchQuery({
          queryKey: ["simulationPersonas", "all"],
          queryFn: () => apiClient.get<any>("/simulation/personas"),
          staleTime: 5 * 60_000,
        }).catch(() => {});
      }, 2000); // 2s delay so auth/dashboard requests go first

      // Then upgrade with authoritative DB role (auto-provisions user if new).
      // Hard 5-second timeout so a slow/down backend never hangs the UI.
      try {
        let resp = await cloudMe();
        for (const delayMs of [1000, 2500]) {
          if (resp.ok) break;
          await new Promise((r) => setTimeout(r, delayMs));
          resp = await cloudMe();
        }
        if (resp.ok) {
          const me = await resp.json();
          useAuthStore.getState().setUser({
            ...metaUser,
            role: me.role || metaUser.role,
            full_name: me.full_name || metaUser.full_name,
          } as any, token, true);
        } else if (!useAuthStore.getState().roleConfirmed) {
          // Role lookup kept failing. Fall back to the least-privileged role
          // ("founder"), never to user_metadata — unless another concurrent
          // call has already confirmed the real role.
          useAuthStore.getState().setUser(metaUser as any, token, true);
        }
      } catch {
        // Backend unreachable, timed out, or this specific fetch got aborted
        // (identical concurrent requests can cause the platform to abort all
        // but one — that's normal here, not a sign this was "the stale one").
        // Same reasoning as above: don't downgrade an already-confirmed role.
        if (!useAuthStore.getState().roleConfirmed) {
          useAuthStore.getState().setUser(metaUser as any, token, true);
        }
      }
    };

    // 1. Resolve existing session on page load
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.access_token) {
        hydrateUser(session);
      } else {
        useAuthStore.getState().logout();
      }
    }).catch(() => {
      // Supabase unreachable — ensure we exit loading state
      useAuthStore.getState().logout();
    });

    // 2. Listen for subsequent sign-in / sign-out / token-refresh events.
    //    SIGNED_IN fires after exchangeCodeForSession() completes on the callback page.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event as string) === "SIGNED_OUT" || (event as string) === "USER_DELETED") {
        queryClient.clear();
        useAuthStore.getState().logout();
      } else if (session?.access_token) {
        if (event === "SIGNED_IN") { recordLoginHistoryOnce(session); sendWelcomeEmailOnce(session.user?.id); }
        // The session's two-step level can change on any of these.
        if (event !== "INITIAL_SESSION") queryClient.invalidateQueries({ queryKey: ["aal"] });
        // Covers: INITIAL_SESSION, SIGNED_IN, TOKEN_REFRESHED, USER_UPDATED, MFA_CHALLENGE_VERIFIED
        hydrateUser(session);
      } else if (event !== "INITIAL_SESSION") {
        // Only logout if it's not just an initial empty session check
        queryClient.clear();
        useAuthStore.getState().logout();
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <OfflineBanner />
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <ScrollToTop />
          <GlobalTracking />
          <GoogleOneTap />
          <Routes>
            {/* Public routes — no layout */}
            <Route path="/" element={
              <Suspense fallback={<PageSkeleton full />}>
                <HomeOrDataroom />
              </Suspense>
            } />
            <Route path="/tools" element={
              <Suspense fallback={<PageSkeleton full />}>
                <ToolPreviewPage />
              </Suspense>
            } />
            <Route path="/tools/:slug" element={
              <Suspense fallback={<PageSkeleton full />}>
                <ToolPreviewPage />
              </Suspense>
            } />
            <Route path="/unsubscribe" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <UnsubscribePage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/r/:token" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <SharedReviewPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/africa-funding" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <AfricaFundingPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/methodology" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <MethodologyPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/this-week" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <ThisWeekPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/events" element={
              <PublicLayout>
                <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-muted-foreground animate-pulse">Loading events...</div>}>
                  <PublicEventsPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/products" element={
              <Suspense fallback={<PageSkeleton full />}>
                <ProductsPage />
              </Suspense>
            } />
            <Route path="/login" element={
              <Suspense fallback={<PageSkeleton full />}>
                <AuthPage />
              </Suspense>
            } />
            <Route path="/auth" element={
              <Suspense fallback={<PageSkeleton full />}>
                <AuthPage />
              </Suspense>
            } />
            {/* OAuth callback — must be public, no layout, no ProtectedRoute */}
            <Route path="/auth/callback" element={
              <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-muted-foreground animate-pulse">Completing sign-in…</div>}>
                <AuthCallbackPage />
              </Suspense>
            } />
            {/* Supabase confirms email itself (sign-in code / link); the old token page is gone. */}
            <Route path="/verify-email" element={<Navigate to="/auth" replace />} />
            {/* Gee says hello on a first visit (homepage Start buttons, once per device). */}
            <Route path="/welcome" element={<Suspense fallback={<PageSkeleton full />}><WelcomePage /></Suspense>} />
            <Route path="/agent0" element={<Agent0LayoutRoute />} />
            <Route path="/solutions/:audience" element={
              <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-muted-foreground animate-pulse">Loading solutions...</div>}>
                <SolutionsPage />
              </Suspense>
            } />
            <Route path="/advisor/apply" element={
              <PublicLayout>
                <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-muted-foreground animate-pulse">Loading application page...</div>}>
                  <AdvisorApplyPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/terms" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <TermsPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/gee" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <GeePage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/gee/try" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <GeeTryPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/gee/uninstalled" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <GeeUninstalledPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/privacy" element={
              <PublicLayout>
                <Suspense fallback={<PageSkeleton full />}>
                  <PrivacyPage />
                </Suspense>
              </PublicLayout>
            } />
            <Route path="/complete-profile" element={
              <ProtectedRoute allowedRoles={["founder"]}>
                <Suspense fallback={<PageSkeleton full />}>
                  <CompleteProfilePage />
                </Suspense>
              </ProtectedRoute>
            } />
            <Route path="/complete-advisor-application" element={
              <ProtectedRoute allowedRoles={["advisor"]}>
                <Suspense fallback={<PageSkeleton full />}>
                  <CompleteAdvisorApplicationPage />
                </Suspense>
              </ProtectedRoute>
            } />
            <Route path="/complete-investor-application" element={
              <ProtectedRoute allowedRoles={["investor"]}>
                <Suspense fallback={<PageSkeleton full />}>
                  <CompleteInvestorApplicationPage />
                </Suspense>
              </ProtectedRoute>
            } />

            {/* Investor view of a shared deck / data room: public, and no app chrome
                (investors must never see the founder's navigation, chat or account menu). */}
            <Route path="/dataroom/:token" element={
              <Suspense fallback={<PageSkeleton full />}>
                <DataRoomViewPage />
              </Suspense>
            } />
            <Route path="/dataroom-privacy" element={
              <Suspense fallback={<PageSkeleton full />}>
                <DataRoomPrivacyPage />
              </Suspense>
            } />

            {/* App routes — with sidebar layout */}
            <Route path="/*" element={
              <Suspense fallback={SHELL_FALLBACK}>
                <AppLayout>
                  <AppRoutes />
                </AppLayout>
              </Suspense>
            } />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
