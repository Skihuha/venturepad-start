// ── opportunities-verify ────────────────────────────────────────────────────
// Daily job (call with CRON_SECRET, or LOVABLE_CRON_SECRET on Lovable Cloud). Keeps the Opportunities feed honest:
//   1. closes items whose deadline has passed          (rule R6)
//   2. opens 'upcoming' items whose opens_at has arrived
//   3. link-checks every open/upcoming application URL  (rule R5)
//      - 2xx/3xx                    -> ok (failure counter reset)
//      - 401/403/405/429/503        -> inconclusive (bot walls), not counted
//      - anything else / timeout    -> failure; 2 in a row -> status needs_review (hidden)
//   4. returns a summary, including rolling items not re-confirmed in 90 days
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { nairobiDay } from "../_shared/tz.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
import { safeFetch } from "../_shared/safe-fetch.ts";
setAiAgent("opportunities-verify");
const INCONCLUSIVE = new Set([401, 403, 405, 429, 503]);

async function checkLink(url: string): Promise<{ status: number | null; ok: boolean | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await safeFetch(url, {
      method: "GET",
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

// Fetch a page's text (first ~1.5 MB) for deadline confirmation.
async function fetchPageText(url: string): Promise<{ status: number | null; text: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await safeFetch(url, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; VenturePrepLinkCheck/1.0)" } });
    if (res.status >= 400) { await res.body?.cancel(); return { status: res.status, text: "" }; }
    const text = (await res.text()).slice(0, 1_500_000).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
    return { status: res.status, text };
  } catch {
    return { status: null, text: "" };
  } finally { clearTimeout(timer); }
}

// Does the page state this deadline? Accepts the usual ways of writing a date.
const MONTHS = ["january","february","march","april","may","june","july","august","september","october","november","december"];
function pageShowsDate(text: string, isoDate: string): boolean {
  const [y, m, d] = isoDate.split("-").map(Number);
  const full = MONTHS[m - 1], short = full.slice(0, 3);
  const dd = String(d).padStart(2, "0"), mm = String(m).padStart(2, "0");
  const t = text.toLowerCase();
  const ord = `${d}(?:st|nd|rd|th)?`;
  const patterns = [
    `${y}-${mm}-${dd}`, `${dd}/${mm}/${y}`, `${d}/${m}/${y}`, `${dd}.${mm}.${y}`,
    `${ord}\\s+(?:of\\s+)?(?:${full}|${short}\\.?)\\s*,?\\s*${y}`,
    `(?:${full}|${short}\\.?)\\s+${ord}\\s*,?\\s*${y}`,
  ];
  return patterns.some((p) => new RegExp(p).test(t));
}

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), {
    auth: { persistSession: false },
  });
  const today = nairobiDay();
  const summary = { closed: 0, opened: 0, checked: 0, ok: 0, inconclusive: 0, failed: 0, hidden: [] as string[], stale_rolling: [] as string[],
                    review: { expired: 0, published: 0, kept: 0 } };

  // 0. Review queue: listings held for a re-check (imported or from feeds).
  //    deadline passed            -> closed
  //    dated, future, link loads  -> open (auto-verified note)
  //    rolling / inconclusive     -> stays in review for a person
  const { data: queue } = await admin.from("opportunities")
    .select("id, slug, deadline, is_rolling, application_url, source_url, apply_via, apply_email")
    .eq("status", "needs_review")
    .order("last_link_check_at", { ascending: true, nullsFirst: true })
    .limit(60);
  for (const item of queue ?? []) {
    if (item.deadline && item.deadline < today && !item.is_rolling) {
      await admin.from("opportunities").update({ status: "closed", verification_note: `Closed ${today}: deadline ${item.deadline} has passed.` }).eq("id", item.id);
      summary.review.expired++;
      continue;
    }
    const dated = !!item.deadline && item.deadline >= today;
    const pageUrl = item.application_url || item.source_url;
    if (!dated || !pageUrl) {
      await admin.from("opportunities").update({
        last_link_check_at: new Date().toISOString(),
        verification_note: `Kept for review ${today}: ${!dated ? (item.is_rolling ? "rolling deadline needs a person to confirm" : "no deadline on record") : "no link to check"}.`,
      }).eq("id", item.id);
      summary.review.kept++;
      continue;
    }
    // Publish only when the listing's own page states this deadline: a live
    // link proves the page exists, not that the imported deadline is right.
    const page = await fetchPageText(pageUrl);
    const confirmed = page.text.length > 0 && pageShowsDate(page.text, item.deadline!);
    if (confirmed) {
      await admin.from("opportunities").update({
        status: "open", apply_via: "url", application_url: pageUrl,
        last_verified_at: new Date().toISOString(), last_link_check_at: new Date().toISOString(),
        last_link_status: page.status, link_check_failures: 0,
        verification_note: `Auto-verified ${today}: the page states the deadline ${item.deadline} (HTTP ${page.status}).`,
      }).eq("id", item.id);
      summary.review.published++;
    } else {
      await admin.from("opportunities").update({
        last_link_check_at: new Date().toISOString(), last_link_status: page.status,
        verification_note: `Kept for review ${today}: ${page.text ? "deadline " + item.deadline + " not found on the page" : "page did not load (HTTP " + (page.status ?? "timeout") + ")"}.`,
      }).eq("id", item.id);
      summary.review.kept++;
    }
  }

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
