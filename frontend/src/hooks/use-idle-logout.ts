import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/hooks/use-toast";

// How long the user can be inactive (in EVERY open tab of this site) before
// being signed out. Set to 5 minutes at the product owner's request
// (2026-12-02). Any mouse, keyboard, scroll or touch activity in any tab resets it.
const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

// People are warned this long before, and can stay signed in with one press (WCAG 2.2.1).
const WARN_BEFORE_MS = 60 * 1000;

// Activity is recorded at most this often (mousemove/scroll fire constantly).
const ACTIVITY_THROTTLE_MS = 5_000;
// How often each tab checks whether the whole site has gone idle.
const CHECK_EVERY_MS = 5_000;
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
  const [warning, setWarning] = useState(false);
  const warned = useRef(false);
  const warn = (on: boolean) => { if (warned.current !== on) { warned.current = on; setWarning(on); } };
  const stay = useCallback(() => {
    lastLocalWrite.current = Date.now();
    writeLastActivity(lastLocalWrite.current);
    warned.current = false;
    setWarning(false);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    loggingOut.current = false;
    lastLocalWrite.current = 0;
    let cancelled = false;

    const doLogout = async () => {
      if (loggingOut.current) return;
      loggingOut.current = true;
      warn(false);
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // best-effort — clear local state regardless
      }
      logout();
      navigate("/login", { replace: true });
      toast({
        title: "You've been signed out",
        description: "You were inactive for 5 minutes. Sign in again to continue.",
      });
    };

    const check = () => {
      if (!lastLocalWrite.current) return; // startup check above hasn't finished
      const idle = Date.now() - readLastActivity(lastLocalWrite.current);
      if (idle >= IDLE_TIMEOUT_MS) { void doLogout(); return; }
      warn(idle >= IDLE_TIMEOUT_MS - WARN_BEFORE_MS);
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

    // A session restored from storage (browser closed and reopened) is only
    // resumed if this site saw activity, or a sign-in, within the idle window.
    // Otherwise it is ended now, so coming back later means signing in afresh.
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      const signedIn = Date.parse(data.session?.user?.last_sign_in_at ?? "") || 0;
      const last = Math.max(readLastActivity(0), signedIn);
      if (Date.now() - last >= IDLE_TIMEOUT_MS) { void doLogout(); return; }
      lastLocalWrite.current = Date.now();
      writeLastActivity(lastLocalWrite.current);
    }).catch(() => { /* the interval check still runs */ });

    const interval = setInterval(check, CHECK_EVERY_MS);
    ACTIVITY_EVENTS.forEach((evt) => window.addEventListener(evt, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, onActivity));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isAuthenticated, navigate, logout, toast]);

  return { warning: warning && isAuthenticated, stay };
}
