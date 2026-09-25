import { Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "@/stores/auth-store";
interface ProtectedRouteProps {
  children: React.ReactNode;
  /** If provided, only users with these roles can access this route */
  allowedRoles?: string[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isLoading, isAuthenticated, roleConfirmed } = useAuthStore();
  const location = useLocation();

  // Wait until App.tsx has finished resolving the Supabase session
  if (isLoading) return <div className="p-8 text-center text-muted-foreground animate-pulse">Loading secure area...</div>;

  // Not logged in → go to login, remembering where they tried to go
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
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
      return <div className="p-8 text-center text-muted-foreground animate-pulse">Loading secure area...</div>;
    }
    const fallback =
      user.role === "admin"    ? "/admin/dashboard" :
      user.role === "advisor"  ? "/advisor/dashboard" :
      user.role === "investor" ? "/investor/dashboard" :
      "/dashboard";
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
}
