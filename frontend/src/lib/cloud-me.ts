// Resolves the signed-in user's profile + role from Lovable Cloud, shaped like a
// fetch Response so existing callers (`resp.ok`, `resp.json()`) keep working.
import { apiClient } from "@/lib/api-client";

export async function cloudMe(): Promise<{ ok: boolean; json: () => Promise<any> }> {
  try {
    const me = await apiClient.get<any>("/auth/me");
    return { ok: true, json: async () => me };
  } catch {
    return { ok: false, json: async () => ({}) };
  }
}
