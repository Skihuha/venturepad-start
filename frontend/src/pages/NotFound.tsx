// ── 404: never a dead end ────────────────────────────────────────────────────
// Unknown address → short error, then the closest page that exists: trim the
// path from the end until it matches a real route (/market-intelligence/foo/bar
// → /market-intelligence), else the dashboard (signed in) or home.
import { useLocation } from "react-router-dom";
import { useAuthStore } from "@/stores/auth-store";
import { RedirectWithError } from "@/components/RedirectWithError";

const ROUTES: string[] = typeof __APP_ROUTES__ !== "undefined" ? __APP_ROUTES__ : ["/", "/dashboard"];

export function nearestRoute(pathname: string, signedIn: boolean, routes: string[] = ROUTES): string {
  const known = new Set(routes);
  const parts = pathname.split("/").filter(Boolean);
  while (parts.length > 0) {
    parts.pop();
    const candidate = "/" + parts.join("/");
    if (candidate !== "/" && known.has(candidate)) return candidate;
  }
  return signedIn ? "/dashboard" : "/";
}

/** Is this an address the app has? (:params match anything) */
export function isRoute(pathname: string, routes: string[] = ROUTES): boolean {
  const parts = pathname.split("/").filter(Boolean);
  return routes.some((r) => {
    const want = r.split("/").filter(Boolean);
    return want.length === parts.length && want.every((w, i) => w.startsWith(":") || w === parts[i]);
  });
}

const labelFor = (route: string) => {
  if (route === "/") return "the home page";
  const last = route.split("/").filter(Boolean).pop() ?? "";
  return last.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
};

const NotFound = () => {
  const location = useLocation();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const to = nearestRoute(location.pathname, signedIn);
  return (
    <RedirectWithError
      title="Page not found"
      detail={`“${location.pathname}” doesn't exist.`}
      to={to}
      toLabel={labelFor(to)}
    />
  );
};

export default NotFound;
