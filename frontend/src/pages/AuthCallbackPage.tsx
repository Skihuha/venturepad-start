import { cloudMe } from "@/lib/cloud-me";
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
import { apiClient } from "@/lib/api-client";
import { Loader2, AlertCircle } from "lucide-react";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { submitAdvisorApplication, submitInvestorApplication } from "@/lib/application-submit";
import { useAuthStore } from "@/stores/auth-store";

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Note: Do not wipe code verifier keys here as PKCE exchange relies on them.
    let done = false;

    // `applicationSubmitted` is set true by the full-data path below once we've
    // already POSTed the advisor/investor application ourselves — skips the
    // status re-check and complete-application redirect in that case, since we
    // already know it went through (or already sent them to retry manually).
    const finish = async (role: string, applicationSubmitted = false) => {
      if (done) return;
      done = true;
      if (role === "admin") {
        navigate("/admin/dashboard", { replace: true });
      } else if (role === "advisor") {
        if (applicationSubmitted) {
          navigate("/advisor/dashboard", { replace: true });
          return;
        }
        // No stashed form data (e.g. an old tab from before this flow existed)
        // — fall back to sending them to fill one in from scratch.
        try {
          const appStatus = await apiClient.get<any>("/advisor/application-status", undefined, undefined, 3000);
          if (!appStatus.status || appStatus.status === "not_applied") {
            navigate("/complete-advisor-application", { replace: true });
            return;
          }
        } catch {
          // If the check itself fails, don't block sign-in on it.
        }
        // NOTE: the advisor dashboard itself doesn't currently distinguish
        // pending/rejected from approved — that's a pre-existing gap shared
        // with the email-signup path, not something new here.
        navigate("/advisor/dashboard", { replace: true });
      } else if (role === "investor") {
        if (applicationSubmitted) {
          navigate("/investor/dashboard", { replace: true });
          return;
        }
        try {
          const appStatus = await apiClient.get<any>("/investor/application-status", undefined, undefined, 3000);
          if (!appStatus.status || appStatus.status === "not_applied") {
            navigate("/complete-investor-application", { replace: true });
            return;
          }
        } catch {
          // If the check itself fails, don't block sign-in on it.
        }
        navigate("/investor/dashboard", { replace: true });
      } else {
        if (applicationSubmitted) {
          // Full founder data was already pushed into user_metadata below, and
          // the backend provisions FounderProfile from it on first touch — no
          // need to re-check /personalization/profile.
          navigate("/dashboard", { replace: true });
          return;
        }
        try {
          const profile = await apiClient.get<any>("/personalization/profile", undefined, undefined, 3000);
          if (!profile.startup_name || !profile.sector || !profile.country) {
            navigate("/complete-profile", { replace: true });
            return;
          }
        } catch {
          // If the check itself fails, don't block sign-in on it — dashboard
          // still works, they just won't be prompted to complete their profile.
        }
        navigate("/dashboard", { replace: true });
      }
    };

    // Ask the backend for the authoritative role before routing. Supabase's JWT
    // user_metadata.role can be stale (e.g. an admin promoted via
    // PATCH /admin/users/{id}/role only updates our DB, not the JWT), so trusting
    // it directly here would send a real admin to the founder dashboard.
    const resolveAuthoritativeRole = async (fallback: string, token: string): Promise<string> => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        const resp = await cloudMe();
        clearTimeout(timer);
        if (resp.ok) {
          const me = await resp.json();
          // Push the resolved role into the store directly rather than relying
          // on App.tsx's own (separately-timed) hydrateUser() to catch up —
          // otherwise ProtectedRoute can read a still-stale role right after
          // navigate() below and bounce the user straight back out.
          const current = useAuthStore.getState().user;
          useAuthStore.getState().setUser({
            id: me.id || current?.id || "",
            email: me.email || current?.email || "",
            full_name: me.full_name || current?.full_name || "",
            role: me.role || fallback,
            avatar_url: current?.avatar_url ?? null,
            created_at: me.created_at || current?.created_at || "",
            founder_type: current?.founder_type || "for_profit",
            sector: current?.sector || "",
            stage: current?.stage || "",
            country: current?.country || "",
          }, token, true);
          return me.role || fallback;
        }
      } catch {
        // Backend unreachable — fall back to the metadata-derived role.
      }
      const current = useAuthStore.getState().user;
      useAuthStore.getState().setUser({
        id: current?.id || "",
        email: current?.email || "",
        full_name: current?.full_name || "",
        role: current?.role || fallback,
        avatar_url: current?.avatar_url ?? null,
        created_at: current?.created_at || "",
        founder_type: current?.founder_type || "for_profit",
        sector: current?.sector || "",
        stage: current?.stage || "",
        country: current?.country || "",
      }, token, true);
      return fallback;
    };

    // signInWithOAuth has no way to carry the signup wizard's collected data
    // through the Google redirect directly, so handleGoogleSignUpWithData
    // (AuthPage.tsx) stashes the whole form in sessionStorage first. Once a
    // session exists here, push it all into user_metadata via updateUser, then
    // submit the advisor/investor application ourselves (mirroring exactly
    // what the email/password path already does right after signUp) — this is
    // the piece that was missing: previously only `role` survived the
    // redirect, so Google signups always landed with an empty profile.
    const applyPendingDataThenFinish = async (session: import("@supabase/supabase-js").Session): Promise<boolean> => {
      const pendingDataRaw = sessionStorage.getItem("vp_pending_oauth_data");
      if (!pendingDataRaw) return false;
      sessionStorage.removeItem("vp_pending_oauth_data");

      try {
        const fullData = JSON.parse(pendingDataRaw);
        const { error } = await supabase.auth.updateUser({ data: fullData });
        if (error) return false;

        // updateUser() issues a fresh session server-side reflecting the new
        // metadata — re-fetch it so the token used below actually carries the
        // fields we just set, instead of the pre-update claims.
        const { data: { session: freshSession } } = await supabase.auth.getSession();
        const token = freshSession?.access_token || session.access_token;
        const role = fullData.role || "founder";

        if (role === "advisor") {
          const applied = await submitAdvisorApplication(token, fullData);
          finish(await resolveAuthoritativeRole("advisor", token), applied);
        } else if (role === "investor") {
          const result = await submitInvestorApplication(token, fullData);
          finish(await resolveAuthoritativeRole("investor", token), result.ok);
        } else {
          finish(await resolveAuthoritativeRole("founder", token), true);
        }
        return true;
      } catch {
        return false;
      }
    };

    // Older fallback: only `role` was stashed (no longer produced by the
    // current signup wizard, kept in case another entry point still uses it).
    const applyPendingRoleThenFinish = async (session: import("@supabase/supabase-js").Session) => {
      if (await applyPendingDataThenFinish(session)) return;

      const pendingRole = sessionStorage.getItem("vp_pending_oauth_role");
      const token = session.access_token;
      if (pendingRole && (pendingRole === "founder" || pendingRole === "advisor" || pendingRole === "investor")) {
        sessionStorage.removeItem("vp_pending_oauth_role");
        try {
          const { data, error } = await supabase.auth.updateUser({ data: { role: pendingRole } });
          if (!error && data.user) {
            finish(await resolveAuthoritativeRole(data.user.user_metadata?.role || pendingRole, token));
            return;
          }
        } catch {
          // fall through — worst case the account provisions as founder (the safe default)
        }
      }
      finish(await resolveAuthoritativeRole(session.user.user_metadata?.role || "founder", token));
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

    const code = params.get("code");

    // 1. Supabase auto-parses the hash/session and fires onAuthStateChange.
    //    Subscribe before calling getSession or exchangeCodeForSession so we don't miss a fast fire.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && session?.user) {
        subscription.unsubscribe();
        applyPendingRoleThenFinish(session);
      }
    });

    // 2. If a PKCE authorization code is present in query string, exchange it for a session.
    if (code) {
      supabase.auth.exchangeCodeForSession(code).then(({ data, error: exchangeErr }) => {
        if (exchangeErr) {
          console.warn("exchangeCodeForSession error, checking existing session:", exchangeErr.message);
          supabase.auth.getSession().then(({ data: { session } }) => {
            if (session?.user) {
              subscription.unsubscribe();
              applyPendingRoleThenFinish(session);
            } else {
              setError(exchangeErr.message || "Sign-in exchange failed. Please try again.");
            }
          });
        } else if (data?.session) {
          subscription.unsubscribe();
          applyPendingRoleThenFinish(data.session);
        }
      }).catch((err) => {
        console.error("exchangeCodeForSession unexpected exception:", err);
      });
    } else {
      // 3. Check getSession immediately in case the session is already active or in hash
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) {
          subscription.unsubscribe();
          applyPendingRoleThenFinish(session);
        }
      });
    }

    // 4. Safety timeout — if nothing resolved in 15 seconds, show an error.
    const timer = setTimeout(() => {
      if (!done) {
        subscription.unsubscribe();
        setError("Sign-in timed out. Please try again.");
      }
    }, 15000);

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
