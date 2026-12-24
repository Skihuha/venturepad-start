import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "@/stores/auth-store";
import { useAal, useAdminMfaRequired } from "@/lib/two-step";
import { TwoStepChallenge } from "@/components/auth/TwoStepChallenge";
interface ProtectedRouteProps {
  children: React.ReactNode;
  /** If provided, only users with these roles can access this route */
  allowedRoles?: string[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isLoading, isAuthenticated, roleConfirmed } = useAuthStore();
  const location = useLocation();

  // Wait until App.tsx has finished resolving the Supabase session
  if (isLoading) return <PageSkeleton />;

  // Not logged in → go to login, remembering where they tried to go
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Logged in but wrong role for this route → bounce to their correct home.
  // Until roleConfirmed is true, user.role is only a guess from Supabase's
  // JWT metadata, which goes stale the moment an admin promotes someone via
  // PATCH /admin/users/{id}/role (DB-only, doesn't touch the JWT) — bouncing
  // on that guess is exactly what sent promoted admins back to the founder
  // dashboard on every login and page refresh. Show the loading state a beat
  // longer instead of acting on a role that might flip once /auth/me lands.
  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    if (!roleConfirmed) {
      return <PageSkeleton />;
    }
    const fallback =
      user.role === "admin"    ? "/admin/dashboard" :
      user.role === "advisor"  ? "/advisor/panel" :
      user.role === "investor" ? "/investor/dashboard" :
      user.role === "programme" ? "/portal" :
      "/dashboard";
    return <Navigate to={fallback} replace />;
  }

  return <TwoStepGate adminRoute={!!allowedRoles && allowedRoles.length === 1 && allowedRoles[0] === "admin"}>{children}</TwoStepGate>;
}

// ── Two-step gate ───────────────────────────────────────────────────────────
// Accounts with an authenticator app must pass the code step before the app
// opens. Admin pages also need it when "require two-step for admins" is on
// (the database refuses admin powers without it anyway; this explains why).
function TwoStepGate({ adminRoute, children }: { adminRoute: boolean; children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const aal = useAal(user?.id);
  const required = useAdminMfaRequired(adminRoute);
  if (aal.isLoading || (adminRoute && required.isLoading)) return <PageSkeleton />;
  if (aal.data?.current === "aal1" && aal.data?.next === "aal2") return <TwoStepChallenge />;
  if (adminRoute && required.data && aal.data?.current !== "aal2") {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <div className="max-w-sm text-center space-y-3">
          <h2 className="font-semibold">Two-step sign-in needed</h2>
          <p className="text-sm text-muted-foreground">Admin pages need two-step sign-in. Set up an authenticator app in Settings, then come back.</p>
          <Link to="/account/settings" className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm text-primary-foreground">Open Settings</Link>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
