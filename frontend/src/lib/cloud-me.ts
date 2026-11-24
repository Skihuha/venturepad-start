// Resolves the signed-in user's profile + role from Lovable Cloud, shaped like a
// fetch Response so existing callers (`resp.ok`, `resp.json()`) keep working.
import { apiClient } from "@/lib/api-client";

export async function cloudMe(timeoutMs = 5000): Promise<{ ok: boolean; json: () => Promise<any> }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const me = await Promise.race([
        apiClient.get<any>("/auth/me", undefined, controller.signal, timeoutMs),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("cloudMe timed out")), timeoutMs)
        ),
      ]);
      return { ok: true, json: async () => me };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { ok: false, json: async () => ({}) };
  }
}
