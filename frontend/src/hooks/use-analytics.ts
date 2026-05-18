import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";

// Persistent session token for the browser session
const SESSION_KEY = "vp_session_token";
const getSessionToken = () => {
  let token = sessionStorage.getItem(SESSION_KEY);
  if (!token) {
    token = crypto.randomUUID();
    sessionStorage.setItem(SESSION_KEY, token);
  }
  return token;
};

export function useAnalytics() {
  const location = useLocation();
  const sessionToken = getSessionToken();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    
    // Basic page tracking
    const track = async () => {
      if (lastPath.current === location.pathname) return;
      lastPath.current = location.pathname;

      try {
        await apiClient.post("/analytics/track", {
          session_token: sessionToken,
          path: location.pathname,
          title: document.title,
          referrer: document.referrer || undefined,
          entry_page: sessionStorage.getItem("vp_entry_page") || undefined
        }, controller.signal);

        // Set entry page if first visit
        if (!sessionStorage.getItem("vp_entry_page")) {
          sessionStorage.setItem("vp_entry_page", location.pathname);
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        // Silent fail for analytics
        console.warn("Analytics error:", err);
      }
    };

    track();

    return () => {
      controller.abort();
    };
  }, [location.pathname, sessionToken]);

  return { sessionToken };
}
