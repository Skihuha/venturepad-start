// ── "Sign in to ventureprepservices.com with google.com" ─────────────────────
// Google's own sign-in prompt (One Tap) for signed-out visitors on public pages: one
// tap picks a Google account, no password page. The ID token goes to Supabase
// (signInWithIdToken, with a nonce), then /auth/callback does the usual role and
// profile routing (new founders finish their profile; a pending Founder DNA reveals).
// Google itself limits how often the prompt reappears after someone closes it.
// Needs https://ventureprepservices.com in the Google client's Authorized JavaScript origins.
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { backend } from "@/lib/backend-config";
import { useAuthStore } from "@/stores/auth-store";
import { isFramed } from "@/lib/google-auth";
import { trackEvent } from "@/lib/funnel";

type CredentialResponse = { credential: string };
type GoogleId = {
  initialize: (o: Record<string, unknown>) => void;
  prompt: (cb?: (n: { isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean; isDismissedMoment?: () => boolean }) => void) => void;
  cancel: () => void;
};
declare global { interface Window { google?: { accounts?: { id?: GoogleId } } } }

// Pages where the prompt helps: the homepage and the public tools. Never on sign-in
// itself, the callback, data rooms (investors reading a founder's room) or unsubscribe.
const SHOW_ON = /^\/($|agent0|tools|events|this-week|opportunities|solutions|insights|privacy|terms)/;
const NEVER_WHEN = (search: string) => /[?&](d|auth)=/.test(search);

// On phones Google draws the prompt over the bottom of the screen, on top of the page's
// main button (seen Dec 2026: asked 475 times, used twice). The sign-in page has the button.
const isPhone = () => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 767px)").matches;

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { scriptPromise = null; reject(new Error("gsi")); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function GoogleOneTap() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const clientId = backend.googleClientId;
  const eligible = !!clientId && !isPhone() && !signedIn && SHOW_ON.test(pathname) && !NEVER_WHEN(search) && !isFramed();

  useEffect(() => {
    if (!eligible) return;
    let cancelled = false;
    // Let the page draw first; the prompt is a nudge, not the main content.
    const timer = setTimeout(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session || cancelled) return;
        await loadScript();
        const id = window.google?.accounts?.id;
        if (!id || cancelled) return;
        const raw = crypto.randomUUID() + crypto.randomUUID();
        const nonce = await sha256Hex(raw);
        id.initialize({
          client_id: clientId,
          nonce,
          context: "signin",
          itp_support: true,
          use_fedcm_for_prompt: true,
          cancel_on_tap_outside: false,
          callback: async ({ credential }: CredentialResponse) => {
            trackEvent("google_prompt", { action: "picked", page: pathname });
            const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: credential, nonce: raw });
            if (error) { trackEvent("google_prompt", { action: "failed" }); return; }
            navigate("/auth/callback", { replace: true });
          },
        });
        id.prompt((n) => {
          if (n?.isNotDisplayed?.()) trackEvent("google_prompt", { action: "not_shown" });
          else if (n?.isDismissedMoment?.()) trackEvent("google_prompt", { action: "closed" });
        });
        trackEvent("google_prompt", { action: "asked", page: pathname });
      } catch { /* the prompt is optional; the normal sign-in buttons still work */ }
    }, 2500);
    return () => { cancelled = true; clearTimeout(timer); window.google?.accounts?.id?.cancel(); };
  }, [eligible, pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
