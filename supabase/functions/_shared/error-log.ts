// ── Server errors → error_logs ───────────────────────────────────────────────
// Edge Functions record failures people would notice (AI down, email not sent,
// payment webhook trouble) in error_logs, which Admin › Errors lists and the
// daily error digest (health function) emails to admins. Never throws, never
// blocks the request for long, and caps itself at 300 rows an hour.

import { serviceKey as getServiceKey } from "./keys.ts";
import { log, requestId } from "./trace.ts";

export async function logError(feature: string, message: string, detail?: unknown, userId?: string | null): Promise<void> {
  log("error", "feature_error", { feature: feature.slice(0, 60), message: message.slice(0, 300) });
  const url = Deno.env.get("SUPABASE_URL");
  const key = getServiceKey();
  if (!url || !key) return;
  const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  try {
    const cap = await fetch(`${url}/rest/v1/rpc/rl_hit`, {
      method: "POST", headers, signal: AbortSignal.timeout(3000),
      body: JSON.stringify({ _key: "errlog:hour", _limit: 300, _window_seconds: 3600 }),
    });
    if (cap.ok && (await cap.json()) === false) return;
    const d = detail === undefined ? null : typeof detail === "string" ? detail : JSON.stringify(detail);
    const id = requestId();
    const traced = id ? `[request ${id}]${d ? ` ${d}` : ""}` : d;
    await fetch(`${url}/rest/v1/error_logs`, {
      method: "POST", headers: { ...headers, Prefer: "return=minimal" }, signal: AbortSignal.timeout(3000),
      body: JSON.stringify({
        feature: feature.slice(0, 60), message: message.slice(0, 500), detail: traced ? traced.slice(0, 2000) : null,
        user_id: userId ?? null, resolved: false,
      }),
    });
  } catch (e) {
    console.warn("[error-log]", String(e));
  }
}
