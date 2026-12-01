// Scheduled-job authentication that works on both backends:
//   • own Supabase project → CRON_SECRET (set as an Edge Function secret; the
//     pg_cron job reads the same value from Vault, see migration 20261201091100)
//   • Lovable Cloud        → LOVABLE_CRON_SECRET (+ _PREVIOUS during rotation)
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();

export function authenticateScheduledRequest(request: Request): Response | null {
  const secrets = ["CRON_SECRET", "LOVABLE_CRON_SECRET", "LOVABLE_CRON_SECRET_PREVIOUS"]
    .map((k) => Deno.env.get(k))
    .filter((v): v is string => !!v);
  if (!secrets.length) return new Response("Server configuration error", { status: 500 });

  const token = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return new Response("Unauthorized", { status: 401 });

  const provided = digest(token);
  // Compare against every configured secret without short-circuiting.
  const ok = secrets.map((s) => timingSafeEqual(provided, digest(s))).some(Boolean);
  return ok ? null : new Response("Unauthorized", { status: 401 });
}
