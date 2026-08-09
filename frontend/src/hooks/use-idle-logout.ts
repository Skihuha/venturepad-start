import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/hooks/use-toast";

// How long a user can be inactive before being auto-logged-out. 30 minutes is
// a reasonable default for an app handling founders' pitch/financial data —
// adjust here if a different session limit is wanted.
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

// Activity is only sampled at most this often, so a flurry of mousemove/scroll
// events doesn't reset the timer (and re-render) hundreds of times a second.
const ACTIVITY_THROTTLE_MS = 5000;

const ACTIVITY_EVENTS = ["mousedown", "mousemove", "keydown", "scroll", "touchstart", "click"] as const;

/** Auto-logs the user out after a period of inactivity. Only active while authenticated. */
export function useIdleLogout() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActivityRef = useRef(0);

  useEffect(() => {
    if (!isAuthenticated) return;

    const doLogout = async () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      try {
        await supabase.auth.signOut();
      } catch {
        // best-effort — clear local state regardless
      }
      logout();
      navigate("/login", { replace: true });
      toast({
        title: "You've been logged out",
        description: "You were inactive for a while — log back in to continue.",
      });
    };

    const resetTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(doLogout, IDLE_TIMEOUT_MS);
    };

    const onActivity = () => {
      const now = Date.now();
      if (now - lastActivityRef.current < ACTIVITY_THROTTLE_MS) return;
      lastActivityRef.current = now;
      resetTimer();
    };

    resetTimer();
    ACTIVITY_EVENTS.forEach((evt) => window.addEventListener(evt, onActivity, { passive: true }));

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, onActivity));
    };
  }, [isAuthenticated, navigate, logout, toast]);
}
