// ── Google sign-in for the active backend ────────────────────────────────────
// Own Supabase project → Supabase's built-in Google OAuth (client configured in
// Supabase → Authentication → Providers → Google).
// Lovable Cloud        → Lovable's OAuth broker (only issues Lovable Cloud sessions).
//
// Google refuses to render its sign-in page inside a frame: it returns
// "403. That's an error… you do not have access to this page". Lovable's editor
// preview shows the app inside an iframe, so when we're framed we send the whole
// browser tab to Google (or, if the frame isn't allowed to do that, open a new tab).
import { supabase } from "@/lib/supabase";
import { backend } from "@/lib/backend-config";
import { lovable } from "@/integrations/lovable";
import { authCallbackUrl } from "@/lib/auth-redirect";

export function isFramed(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true; // cross-origin parent: we are definitely in a frame
  }
}

export type GoogleSignInResult = { redirected: boolean; openedNewTab?: boolean; error?: Error | null };

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  const redirectTo = authCallbackUrl();
  if (backend.googleAuth === "lovable") {
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: redirectTo });
    if ("error" in result && result.error) return { redirected: false, error: result.error as Error };
    return { redirected: !!(result as { redirected?: boolean }).redirected };
  }

  const framed = isFramed();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, queryParams: { prompt: "select_account" }, skipBrowserRedirect: framed },
  });
  if (error) return { redirected: false, error };
  if (!framed) return { redirected: true }; // supabase-js already navigated this tab to Google

  const url = data?.url;
  if (!url) return { redirected: false, error: new Error("Could not start Google sign-in") };
  // 1) Navigate the top-level tab (works when the frame may navigate its parent).
  try {
    const topWindow = window.top;
    if (topWindow) {
      topWindow.location.href = url;
      return { redirected: true };
    }
  } catch {
    /* sandboxed frame without top-navigation permission */
  }
  // 2) Fall back to a new tab; the session is saved for this site's origin there.
  // ("noopener" makes window.open return null even on success, so don't rely on it.)
  window.open(url, "_blank", "noopener");
  return { redirected: false, openedNewTab: true };
}
