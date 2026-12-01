// ── Google sign-in for the active backend ────────────────────────────────────
// Own Supabase project → Supabase's built-in Google OAuth (client configured in
// Supabase → Authentication → Providers → Google).
// Lovable Cloud        → Lovable's OAuth broker (only issues Lovable Cloud sessions).
import { supabase } from "@/lib/supabase";
import { backend } from "@/lib/backend-config";
import { lovable } from "@/integrations/lovable";

export async function signInWithGoogle(): Promise<{ redirected: boolean; error?: Error | null }> {
  const redirectTo = `${window.location.origin}/auth/callback`;
  if (backend.googleAuth === "lovable") {
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: redirectTo });
    if ("error" in result && result.error) return { redirected: false, error: result.error as Error };
    return { redirected: !!(result as { redirected?: boolean }).redirected };
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, queryParams: { prompt: "select_account" } },
  });
  // On success the browser navigates to Google; nothing else runs here.
  return { redirected: !error, error };
}
