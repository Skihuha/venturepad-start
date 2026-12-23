// ── Two-step sign-in (authenticator app, Supabase MFA) ───────────────────────
// Small wrappers so the settings card, the sign-in challenge and the admin gate
// share one source of truth.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export interface AalState {
  current: "aal1" | "aal2" | null;
  next: "aal1" | "aal2" | null;
}

export async function readAal(): Promise<AalState> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) return { current: null, next: null };
  return { current: data.currentLevel as AalState["current"], next: data.nextLevel as AalState["next"] };
}

export function useAal(userId: string | undefined) {
  return useQuery({
    queryKey: ["aal", userId],
    queryFn: readAal,
    enabled: !!userId,
    staleTime: 60_000,
    // The page gate and the settings card both read this. Asking again each time the card
    // mounts after a failure sent the gate back to loading, which unmounted the card: a loop
    // that froze the browser. The database still refuses anything that needs two-step.
    retryOnMount: false,
  });
}

/** Whether admins must use two-step sign-in (app_settings.admin_mfa_required). */
export function useAdminMfaRequired(enabled = true) {
  return useQuery({
    queryKey: ["app_settings", "admin_mfa_required"],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("app_settings").select("value").eq("key", "admin_mfa_required").maybeSingle();
      return data?.value === true;
    },
  });
}

/** Verify a 6-digit code against the user's first verified authenticator. */
export async function verifyCode(code: string, factorId?: string): Promise<void> {
  let id = factorId;
  if (!id) {
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) throw error;
    id = data?.totp?.[0]?.id;
    if (!id) throw new Error("No authenticator app is set up on this account.");
  }
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code: code.trim() });
  if (error) throw error;
}

export function useRefreshAal() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["aal"] });
}
