import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/hooks/use-toast";

// How long the user can be inactive (in EVERY open tab of this site) before
// being signed out. Founders' pitch and financial data is sensitive, so there
// is a limit, but it must never interrupt someone who is actually working.
const IDLE_TIMEOUT_MS = 60 * 60 * 1000;

// Activity is recorded at most this often (mousemove/scroll fire constantly).
const ACTIVITY_THROTTLE_MS = 15_000;
// How often each tab checks whether the whole site has gone idle.
const CHECK_EVERY_MS = 60_000;
// Shared across tabs of this origin: the last time ANY tab saw activity.
const LAST_ACTIVITY_KEY = "vp-last-activity";

const ACTIVITY_EVENTS = ["mousedown", "mousemove", "keydown", "scroll", "touchstart", "click", "wheel"] as const;

const readLastActivity = (fallback: number) => {
  try {
    const v = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  } catch {
    return fallback;
  }
};
const writeLastActivity = (t: number) => {
  try { localStorage.setItem(LAST_ACTIVITY_KEY, String(t)); } catch { /* storage blocked: this tab's own clock still works */ }
};

/**
 * Signs the user out after IDLE_TIMEOUT_MS without activity in any tab.
 *
 * Previously each tab ran its own 30-minute timer and called signOut() with the
 * default GLOBAL scope, so an idle background tab (or the Lovable editor
 * preview) ended the session everywhere, including the tab being used, and
 * on other devices. Now:
 *   • activity in any tab counts (shared timestamp in localStorage)
 *   • the check runs on an interval and when a tab becomes visible again,
 *     instead of trusting a long setTimeout that browsers throttle in background tabs
 *   • signOut is LOCAL: it only clears this browser's session.
 */
export function useIdleLogout() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);
  const lastLocalWrite = useRef(0);
  const loggingOut = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    loggingOut.current = false;
    const now = Date.now();
    lastLocalWrite.current = now;
    writeLastActivity(now);

    const doLogout = async () => {
      if (loggingOut.current) return;
      loggingOut.current = true;
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // best-effort — clear local state regardless
      }
      logout();
      navigate("/login", { replace: true });
      toast({
        title: "You've been signed out",
        description: "You were inactive for over an hour. Sign in again to continue.",
      });
    };

    const check = () => {
      if (Date.now() - readLastActivity(lastLocalWrite.current) >= IDLE_TIMEOUT_MS) void doLogout();
    };

    const onActivity = () => {
      const t = Date.now();
      if (t - lastLocalWrite.current < ACTIVITY_THROTTLE_MS) return;
      lastLocalWrite.current = t;
      writeLastActivity(t);
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };

    const interval = setInterval(check, CHECK_EVERY_MS);
    ACTIVITY_EVENTS.forEach((evt) => window.addEventListener(evt, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearInterval(interval);
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, onActivity));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isAuthenticated, navigate, logout, toast]);
}
