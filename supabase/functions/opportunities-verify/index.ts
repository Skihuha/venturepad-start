// ── opportunities-verify ────────────────────────────────────────────────────
// Daily job (call with CRON_SECRET, or LOVABLE_CRON_SECRET on Lovable Cloud). Keeps the Opportunities feed honest:
//   1. closes items whose deadline has passed          (rule R6)
//   2. opens 'upcoming' items whose opens_at has arrived
//   3. link-checks every open/upcoming application URL  (rule R5)
//      - 2xx/3xx                    -> ok (failure counter reset)
//      - 401/403/405/429/503        -> inconclusive (bot walls), not counted
//      - anything else / timeout    -> failure; 2 in a row -> status needs_review (hidden)
//   4. returns a summary, including rolling items not re-confirmed in 90 days
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";

const INCONCLUSIVE = new Set([401, 403, 405, 429, 503]);

async function checkLink(url: string): Promise<{ status: number | null; ok: boolean | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; VenturePrepLinkCheck/1.0)" },
    });
    await res.body?.cancel();
    if (res.status < 400) return { status: res.status, ok: true };
    if (INCONCLUSIVE.has(res.status)) return { status: res.status, ok: null };
    return { status: res.status, ok: false };
  } catch {
    return { status: null, ok: false };
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const today = new Date().toISOString().slice(0, 10);
  const summary = { closed: 0, opened: 0, checked: 0, ok: 0, inconclusive: 0, failed: 0, hidden: [] as string[], stale_rolling: [] as string[] };

  const { data: closed } = await admin.from("opportunities").update({ status: "closed" })
    .in("status", ["open", "upcoming"]).lt("deadline", today).select("slug");
  summary.closed = closed?.length ?? 0;

  const { data: opened } = await admin.from("opportunities").update({ status: "open" })
    .eq("status", "upcoming").lte("opens_at", today).not("application_url", "is", null).select("slug");
  summary.opened = opened?.length ?? 0;

  const { data: items } = await admin.from("opportunities")
    .select("id, slug, application_url, link_check_failures, is_rolling, rolling_confirmed_at")
    .in("status", ["open", "upcoming"]).not("application_url", "is", null).limit(300);

  const staleBefore = Date.now() - 90 * 86_400_000;
  for (const item of items ?? []) {
    const r = await checkLink(item.application_url as string);
    summary.checked++;
    const patch: Record<string, unknown> = { last_link_check_at: new Date().toISOString(), last_link_status: r.status };
    if (r.ok === true) {
      summary.ok++;
      patch.link_check_failures = 0;
    } else if (r.ok === null) {
      summary.inconclusive++;
    } else {
      summary.failed++;
      const failures = (item.link_check_failures ?? 0) + 1;
      patch.link_check_failures = failures;
      if (failures >= 2) {
        patch.status = "needs_review";
        patch.verification_note = `Hidden ${today}: application link failed twice (last status ${r.status ?? "timeout"}).`;
        summary.hidden.push(item.slug);
      }
    }
    await admin.from("opportunities").update(patch).eq("id", item.id);
    if (item.is_rolling && (!item.rolling_confirmed_at || Date.parse(item.rolling_confirmed_at) < staleBefore)) {
      summary.stale_rolling.push(item.slug);
    }
  }

  console.log("opportunities-verify", JSON.stringify(summary));
  return new Response(JSON.stringify(summary), { headers: { "Content-Type": "application/json" } });
});
