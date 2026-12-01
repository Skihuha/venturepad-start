import { supabase } from "@/lib/supabase";
import type { AuthChangeEvent, User } from "@supabase/supabase-js";

const queuedLoginKeys = new Set<string>();

export interface LoginHistoryRecord {
  user_id: string;
  provider: string;
}

export function loginHistoryRecordForAuthEvent(
  event: AuthChangeEvent,
  user: User | null | undefined,
): LoginHistoryRecord | null {
  if (event !== "SIGNED_IN" || !user?.id) return null;

  const appProvider = user.app_metadata?.provider;
  const identityProvider = user.identities?.find((identity) => typeof identity.provider === "string")?.provider;
  const provider =
    typeof appProvider === "string" && appProvider.length > 0
      ? appProvider
      : typeof identityProvider === "string" && identityProvider.length > 0
        ? identityProvider
        : "unknown";

  return { user_id: user.id, provider };
}

export function recordLoginHistoryOnce(session: import("@supabase/supabase-js").Session | null | undefined): void {
  if (!session?.user?.id || typeof window === "undefined") return;

  const record = loginHistoryRecordForAuthEvent("SIGNED_IN", session.user);
  if (!record) return;

  const sessionKey = `${record.user_id}:${session.expires_at ?? session.user.last_sign_in_at ?? "unknown"}`;
  const storageKey = `vp.login_history:${sessionKey}`;
  if (queuedLoginKeys.has(sessionKey)) return;

  try {
    if (window.sessionStorage.getItem(storageKey)) {
      queuedLoginKeys.add(sessionKey);
      return;
    }
    window.sessionStorage.setItem(storageKey, "pending");
  } catch {
    // Continue with the in-memory guard when browser storage is unavailable.
  }
  queuedLoginKeys.add(sessionKey);

  window.setTimeout(() => {
    void Promise.resolve(supabase.from("login_history").insert(record)).then(({ error }) => {
      if (error) {
        queuedLoginKeys.delete(sessionKey);
        try {
          window.sessionStorage.removeItem(storageKey);
        } catch {
          // Ignore storage restrictions; login itself must remain successful.
        }
        console.warn("[auth] Could not record successful sign-in:", error.code);
        return;
      }
      try {
        window.sessionStorage.setItem(storageKey, "saved");
      } catch {
        // The in-memory guard still prevents duplicate writes during this page load.
      }
    }).catch(() => {
      queuedLoginKeys.delete(sessionKey);
      try {
        window.sessionStorage.removeItem(storageKey);
      } catch {
        // Ignore storage restrictions; login itself must remain successful.
      }
    });
  }, 0);
}