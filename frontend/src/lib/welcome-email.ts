// Asks for the welcome email on the first sign-in (the email-sweep cron also sends
// it within 10 minutes to anyone missed, so this is just "sooner").
// The send-email Edge Function only ever emails the signed-in user's own address
// and records it in email_log, so repeat calls are harmless; the local flag just
// avoids a network call on every sign-in.
import { supabase } from "@/lib/supabase";
import { backend, functionRegionHeaders } from "@/lib/backend-config";

const sentKey = (userId: string) => `vp_welcome_sent:${userId}`;

export function sendWelcomeEmailOnce(userId: string | undefined | null): void {
  if (!userId || backend.id !== "own" || typeof window === "undefined") return;
  try {
    if (localStorage.getItem(sentKey(userId))) return;
    // At most one attempt per browser session (e.g. while email isn't set up yet).
    if (sessionStorage.getItem(sentKey(userId))) return;
    sessionStorage.setItem(sentKey(userId), "tried");
  } catch { /* storage blocked: the server still de-duplicates */ }
  void supabase.functions
    .invoke("send-email", { headers: functionRegionHeaders(), body: { template: "welcome" } })
    .then(({ data, error }) => {
      if (error) return; // try again on a later sign-in
      if (data?.ok) {
        try { localStorage.setItem(sentKey(userId), "1"); } catch { /* ignore */ }
      }
    })
    .catch(() => {});
}
