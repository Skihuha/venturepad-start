import { Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "@/stores/auth-store";
interface ProtectedRouteProps {
  children: React.ReactNode;
  /** If provided, only users with these roles can access this route */
  allowedRoles?: string[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isLoading, isAuthenticated } = useAuthStore();
  const location = useLocation();

  // Wait until App.tsx has finished resolving the Supabase session
  if (isLoading) return <div className="p-8 text-center text-muted-foreground animate-pulse">Loading secure area...</div>;

  // Not logged in → go to login, remembering where they tried to go
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Logged in but wrong role for this route → bounce to their correct home
  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    const fallback =
      user.role === "admin"   ? "/admin/dashboard" :
      user.role === "advisor" ? "/advisor/dashboard" :
      "/dashboard";
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
}
