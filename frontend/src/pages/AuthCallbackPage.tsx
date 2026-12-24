import { takeMatchStart } from "@/lib/match-start";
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
import { Loader2, AlertCircle } from "@/components/icons";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { submitAdvisorApplication, submitInvestorApplication } from "@/lib/application-submit";
import { recordLoginHistoryOnce } from "@/lib/login-history";
import { sendWelcomeEmailOnce } from "@/lib/welcome-email";
import { useAuthStore } from "@/stores/auth-store";
import { joinPath } from "@/lib/cohort";
import { takeSharedReview } from "@/lib/report-links";

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Note: Do not wipe code verifier keys here as PKCE exchange relies on them.
    let done = false;
    let started = false;
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;
    let unsubscribe = () => {};

    const fail = (message: string) => {
      if (done) return;
      done = true;
      if (safetyTimer !== null) clearTimeout(safetyTimer);
      unsubscribe();
      setError(message);
    };

    const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
      Promise.race([
        promise,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${label} timed out`)), ms)),
      ]);

    // `applicationSubmitted` is set true by the full-data path below once we've
    // already POSTed the advisor/investor application ourselves — skips the
    // status re-check and complete-application redirect in that case, since we
    // already know it went through (or already sent them to retry manually).
    const finish = async (role: string, applicationSubmitted = false) => {
      if (done) return;
      done = true;
      if (safetyTimer !== null) clearTimeout(safetyTimer);
      const join = joinPath();
      if (join) { navigate(join, { replace: true }); return; } // a programme's invite is waiting for them
      if (role === "programme") { navigate("/portal", { replace: true }); return; }
      if (role === "admin") {
        navigate(takeSharedReview() ?? "/admin/dashboard", { replace: true });
      } else if (role === "advisor") {
        if (applicationSubmitted) {
          navigate(takeSharedReview() ?? "/advisor/panel", { replace: true });
          return;
        }
        try {
          const appStatus = await apiClient.get<any>("/advisor/application-status", undefined, undefined, 3000);
          if (!appStatus.status || appStatus.status === "not_applied") {
            navigate("/complete-advisor-application", { replace: true });
            return;
          }
        } catch {
          // If the check itself fails, don't block sign-in on it.
        }
        navigate(takeSharedReview() ?? "/advisor/panel", { replace: true });
      } else if (role === "investor") {
        if (applicationSubmitted) {
          navigate(takeSharedReview() ?? "/investor/dashboard", { replace: true });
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
        navigate(takeSharedReview() ?? "/investor/dashboard", { replace: true });
      } else {
        // A founder who took the Founder DNA quiz signed out: go straight back to reveal it.
        if (localStorage.getItem("vp-dna-pending") === "1") {
          navigate("/agent0", { replace: true });
          return;
        }
        if (applicationSubmitted) {
          navigate(takeSharedReview() ?? takeMatchStart() ?? "/dashboard", { replace: true });
          return;
        }
        try {
          const profile = await apiClient.get<any>("/personalization/profile", undefined, undefined, 3000);
          if (!profile.startup_name || !profile.sector || !profile.stage || !profile.business_model) {
            navigate("/complete-profile", { replace: true });
            return;
          }
        } catch {
          // If the check itself fails, don't block sign-in on it
        }
        navigate(takeSharedReview() ?? takeMatchStart() ?? "/dashboard", { replace: true });
      }
    };

    // The role ALWAYS comes from the database (/auth/me → public.user_roles).
    // user_metadata.role is editable by the user, so it is never used for the
    // role — if the lookup keeps failing we fall back to the least-privileged
    // role ("founder"), not to whatever the metadata claims.
    const resolveAuthoritativeRole = async (
      token: string,
      sessionUser?: import("@supabase/supabase-js").User
    ): Promise<string> => {
      apiClient.setTokenProvider(() => token);
      let me: any = null;
      for (const delayMs of [0, 1000, 2500]) {
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
        const resp = await cloudMe(4000);
        if (resp.ok) {
          me = await resp.json();
          break;
        }
      }
      const current = useAuthStore.getState().user;
      const role = me?.role || "founder";
      useAuthStore.getState().setUser({
        id: me?.id || sessionUser?.id || current?.id || "",
        email: me?.email || sessionUser?.email || current?.email || "",
        full_name: me?.full_name || sessionUser?.user_metadata?.full_name || sessionUser?.user_metadata?.name || current?.full_name || "",
        role,
        avatar_url: me?.avatar_url ?? current?.avatar_url ?? null,
        created_at: me?.created_at || sessionUser?.created_at || current?.created_at || "",
        founder_type: me?.founder_type || current?.founder_type || "for_profit",
        sector: me?.sector || current?.sector || "",
        stage: me?.stage || current?.stage || "",
        country: me?.country || current?.country || "",
      }, token, true);
      return role;
    };

    // Google sign-up: the account row was created before we could tell Supabase
    // which role was picked, so it was stored as "founder". claim_signup_role
    // fixes that once, server-side, for brand-new accounts only.
    const claimRole = async (role: string) => {
      if (role !== "founder" && role !== "advisor" && role !== "investor") return;
      try {
        const { error } = await withTimeout(
          Promise.resolve(supabase.rpc("claim_signup_role", { p_role: role })),
          6000,
          "claimRole",
        );
        if (error) console.warn("[auth] claim_signup_role failed:", error.message);
      } catch (err) {
        console.warn("[auth] claim_signup_role failed:", err);
      }
    };

    const applyPendingDataThenFinish = async (session: import("@supabase/supabase-js").Session): Promise<boolean> => {
      const pendingDataRaw = sessionStorage.getItem("vp_pending_oauth_data");
      if (!pendingDataRaw) return false;
      sessionStorage.removeItem("vp_pending_oauth_data");

      try {
        const fullData = JSON.parse(pendingDataRaw);
        const { error } = await withTimeout(
          supabase.auth.updateUser({ data: fullData }),
          5000,
          "updateUser"
        );
        if (error) return false;

        const { data: { session: freshSession } } = await withTimeout(
          supabase.auth.getSession(),
          4000,
          "getSession"
        );
        const token = freshSession?.access_token || session.access_token;
        const activeUser = freshSession?.user || session.user;
        const role = fullData.role || "founder";
        await claimRole(role);

        if (role === "advisor") {
          const applied = await submitAdvisorApplication(token, fullData);
          finish(await resolveAuthoritativeRole(token, activeUser), applied);
        } else if (role === "investor") {
          const result = await submitInvestorApplication(token, fullData);
          finish(await resolveAuthoritativeRole(token, activeUser), result.ok);
        } else {
          finish(await resolveAuthoritativeRole(token, activeUser), true);
        }
        return true;
      } catch {
        return false;
      }
    };

    const applyPendingRoleThenFinish = async (session: import("@supabase/supabase-js").Session) => {
      if (started || done) return;
      started = true;
      recordLoginHistoryOnce(session);
      sendWelcomeEmailOnce(session.user?.id);
      apiClient.setTokenProvider(() => session.access_token);

      if (await applyPendingDataThenFinish(session)) return;

      const pendingRole = sessionStorage.getItem("vp_pending_oauth_role");
      if (pendingRole) {
        sessionStorage.removeItem("vp_pending_oauth_role");
        await claimRole(pendingRole);
        // Keep metadata in sync for display only (never used for authorization).
        withTimeout(supabase.auth.updateUser({ data: { role: pendingRole } }), 5000, "updateUserRole").catch(() => {});
      }
      finish(await resolveAuthoritativeRole(session.access_token, session.user));
    };

    // Check for an error in the URL hash (e.g. user denied Google access)
    const hash = new URLSearchParams(window.location.hash.replace("#", "?"));
    const hashError = hash.get("error_description") || hash.get("error");
    if (hashError) {
      fail(hashError);
      return;
    }

    // Also check query params for errors (some providers use ?error=...)
    const params = new URLSearchParams(window.location.search);
    const queryError = params.get("error_description") || params.get("error");
    if (queryError) {
      fail(queryError);
      return;
    }

    const code = params.get("code");
    const hashAccessToken = hash.get("access_token");
    const hashRefreshToken = hash.get("refresh_token");

    // 1. Subscribe to auth state changes before checking session/exchanging code.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") && session?.user) {
        subscription.unsubscribe();
        applyPendingRoleThenFinish(session);
      }
    });
    unsubscribe = () => subscription.unsubscribe();

    // The broker may return either an authorization code or tokens in the URL hash.
    // Start the deadline before exchanging/restoring the session so a stalled request
    // reports a useful error instead of leaving the user on a spinner indefinitely.
    safetyTimer = setTimeout(() => {
      fail("Sign-in timed out. Please try again.");
    }, 20000);

    // 2. If a PKCE authorization code is present in query string, exchange it for a session.
    if (code) {
      withTimeout(supabase.auth.exchangeCodeForSession(code), 12000, "Google sign-in").then(({ data, error: exchangeErr }) => {
        if (exchangeErr) {
          console.warn("exchangeCodeForSession error, checking existing session:", exchangeErr.message);
          withTimeout(supabase.auth.getSession(), 5000, "Session restore").then(({ data: { session } }) => {
            if (session?.user) {
              subscription.unsubscribe();
              applyPendingRoleThenFinish(session);
            } else {
              fail(exchangeErr.message || "Google sign-in could not be completed. Please try again.");
            }
          }).catch(() => fail(exchangeErr.message || "Google sign-in could not be completed. Please try again."));
        } else if (data?.session) {
          subscription.unsubscribe();
          applyPendingRoleThenFinish(data.session);
        }
      }).catch((err) => {
        console.error("exchangeCodeForSession unexpected exception:", err);
        fail(err instanceof Error ? err.message : "Google sign-in could not be completed. Please try again.");
      });
    } else {
      // 3. Check getSession immediately; if implicit hash tokens are present but
      // detectSessionInUrl missed them (e.g. lazy mount race), hydrate manually.
      withTimeout(supabase.auth.getSession(), 8000, "Session restore").then(async ({ data: { session } }) => {
        if (session?.user) {
          subscription.unsubscribe();
          applyPendingRoleThenFinish(session);
        } else if (hashAccessToken && hashRefreshToken) {
          try {
            const { data: setSessionData, error: setErr } = await withTimeout(
              supabase.auth.setSession({
                access_token: hashAccessToken,
                refresh_token: hashRefreshToken,
              }),
              8000,
              "Token restore",
            );
            if (setErr) {
              fail(setErr.message || "Google sign-in could not be completed. Please try again.");
            } else if (setSessionData.session?.user) {
              subscription.unsubscribe();
              applyPendingRoleThenFinish(setSessionData.session);
            } else {
              fail("Google did not return a signed-in session. Please try again.");
            }
          } catch (err) {
            fail(err instanceof Error ? err.message : "Google sign-in could not be completed. Please try again.");
          }
        } else {
          // No code, no tokens, no session: usually a reload of this page or an
          // expired link. Give onAuthStateChange a few seconds, then say so
          // instead of spinning for the full 20 s.
          setTimeout(() => {
            if (!started) fail("This sign-in link has expired or was already used. Please sign in again.");
          }, 4000);
        }
      }).catch((err) => {
        fail(err instanceof Error ? err.message : "Could not restore your sign-in session. Please try again.");
      });
    }

    return () => {
      done = true;
      if (safetyTimer !== null) clearTimeout(safetyTimer);
      unsubscribe();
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
