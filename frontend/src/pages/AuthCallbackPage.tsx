/**
 * AuthCallbackPage
 * ─────────────────
 * Landing page after Supabase OAuth redirects back to the app.
 *
 * Implicit flow (flowType: 'implicit'):
 *   After Google auth, Supabase redirects to:
 *     /auth/callback#access_token=xxx&refresh_token=xxx&...
 *
 *   Supabase's client (detectSessionInUrl: true) automatically parses the hash
 *   and sets the session. We just need to wait for onAuthStateChange to fire,
 *   then redirect to the right page.
 *
 * No exchangeCodeForSession() needed — that's PKCE only.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { Loader2, AlertCircle } from "lucide-react";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Clear any stale PKCE verifier keys left over from a previous failed attempt.
    // These keys start with "sb-" and end with "-code-verifier".
    try {
      Object.keys(localStorage)
        .filter(k => k.includes("-code-verifier"))
        .forEach(k => localStorage.removeItem(k));
    } catch {}

    let done = false;

    const finish = (role: string) => {
      if (done) return;
      done = true;
      if (role === "admin")   navigate("/admin/dashboard", { replace: true });
      else if (role === "advisor") navigate("/advisor/dashboard", { replace: true });
      else navigate("/dashboard", { replace: true });
    };

    // Check for an error in the URL hash (e.g. user denied Google access)
    const hash = new URLSearchParams(window.location.hash.replace("#", "?"));
    const hashError = hash.get("error_description") || hash.get("error");
    if (hashError) {
      setError(decodeURIComponent(hashError));
      return;
    }

    // Also check query params for errors (some providers use ?error=...)
    const params = new URLSearchParams(window.location.search);
    const queryError = params.get("error_description") || params.get("error");
    if (queryError) {
      setError(decodeURIComponent(queryError));
      return;
    }

    // 1. Supabase auto-parses the hash and fires onAuthStateChange.
    //    Subscribe before calling getSession so we don't miss a fast fire.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && session?.user) {
        subscription.unsubscribe();
        finish(session.user.user_metadata?.role || "founder");
      }
    });

    // 2. Also try getSession immediately in case the event already fired
    //    before the listener was attached.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        subscription.unsubscribe();
        finish(session.user.user_metadata?.role || "founder");
      }
    });

    // 3. Safety timeout — if nothing resolved in 8 seconds, show an error.
    const timer = setTimeout(() => {
      if (!done) {
        subscription.unsubscribe();
        setError("Sign-in timed out. Please try again.");
      }
    }, 8000);

    return () => {
      done = true;
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [navigate]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="max-w-sm w-full text-center space-y-4">
          <div className="flex justify-center mb-2">
            <VenturePrepLogo size="lg" />
          </div>
          <div className="flex flex-col items-center gap-3 p-6 rounded-xl border border-destructive/30 bg-destructive/5">
            <AlertCircle className="h-8 w-8 text-destructive" />
            <h2 className="font-bold text-base">Sign-in failed</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">{error}</p>
          </div>
          <button
            onClick={() => navigate("/login")}
            className="text-sm text-primary underline hover:no-underline"
          >
            ← Back to login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 bg-background">
      <VenturePrepLogo size="lg" />
      <div className="flex items-center gap-3 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        <span className="text-sm font-medium">Completing sign-in…</span>
      </div>
    </div>
  );
}
