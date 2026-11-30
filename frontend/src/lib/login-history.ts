import type { AuthChangeEvent, User } from "@supabase/supabase-js";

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