// ── gee-checks: Gee's background checks for founders ───────────────────────
// pg_cron, Bearer CRON_SECRET. Body { job }:
//   daily  (07:09 Nairobi) new funding calls that fit the founder's Founder DNA
//                          (founders with a DNA report) · deck older than the numbers
//                          in their Founder Vault
//   weekly (Mon 07:29 Nairobi) Investor Match again with the founder's last search:
//                          strong fits they haven't been given and weren't there last week
// Every finding goes to gee_checks ("Gee checked for you" on Home), once per dedupe key.
// Gee reports and links to the tool; it never charges, searches in the founder's name
// or contacts anyone. Emails go through sendLogged under the "reminders" switch; new
// calls are already emailed by email-sweep, so they only appear on Home.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { emailOfUser, sendLogged } from "../_shared/mailer.ts";
import { type Call, noticeEmail, rankCalls } from "../_shared/digest-core.ts";
import { nairobiDay } from "../_shared/tz.ts";
import { logError } from "../_shared/error-log.ts";
import { withErrorCode } from "../_shared/respond.ts";
import { candidates, delivered, readCriteria } from "../_shared/investor-search.ts";
import { rank } from "../_shared/investor-match.ts";
import {
  callsCheck, type Check, deckCheck, investorsCheck, newStrongFits, type NumberFact, staleDeckFacts, weekOf,
} from "../_shared/gee-checks-core.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("gee-checks");
const json = (b: unknown, status = 200) => new Response(JSON.stringify(withErrorCode(b, status)), { status, headers: { "Content-Type": "application/json" } });
const DAY = 86_400_000;
/** Stay inside the function's time limit and Resend's daily allowance. */
const TIME_BUDGET_MS = 110_000;
const MAX_EMAILS = 30;
const MAX_FOUNDERS = 150;

type Tally = Record<string, number>;
const bump = (t: Tally, k: string) => { t[k] = (t[k] ?? 0) + 1; };

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  const { job } = await req.json().catch(() => ({ job: "" }));
  const t: Tally = {};
  const started = Date.now();
  try {
    if (job === "daily") { await calls(admin, t); await decks(admin, t, started); }
    else if (job === "weekly") await investors(admin, t, started);
    else return json({ error: "unknown job" }, 400);
    return json({ ok: true, job, ...t });
  } catch (e) {
    await logError("gee-checks", `${job} failed: ${e instanceof Error ? e.message : String(e)}`);
    return json({ error: "gee-checks failed", ...t }, 500);
  }
});

/** Saves the finding once; true when it is new (so it may also be emailed). */
async function record(admin: SupabaseClient, uid: string, c: Check): Promise<boolean> {
  const { data, error } = await admin.from("gee_checks")
    .upsert({ user_id: uid, ...c }, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("id");
  if (error) { console.warn("gee-checks record", error.message); return false; }
  return (data ?? []).length > 0;
}

async function firstName(admin: SupabaseClient, uid: string): Promise<string> {
  const { data } = await admin.from("profiles").select("full_name").eq("id", uid).maybeSingle();
  return String(data?.full_name ?? "").trim().split(/\s+/)[0] || "there";
}

async function email(admin: SupabaseClient, uid: string, c: Check, t: Tally) {
  if ((t.emails_sent ?? 0) >= MAX_EMAILS) { bump(t, "emails_deferred"); return; }
  const to = await emailOfUser(admin, uid);
  if (!to) return;
  const r = await sendLogged(admin, {
    to, userId: uid, template: `gee_check_${c.kind}`, category: "reminders", dedupeKey: c.dedupe_key,
    email: noticeEmail(await firstName(admin, uid), { title: c.title, message: c.body, link: c.link }, c.action_label),
  });
  bump(t, `emails_${r.status}`);
}

/** Founders with a Founder DNA report, and their profile (DNA keeps stage, sector, country current). */
async function dnaFounders(admin: SupabaseClient) {
  const { data: runs } = await admin.from("agent0_sessions").select("user_id, agent0_reports!inner(id)").not("user_id", "is", null).limit(5000);
  const ids = [...new Set((runs ?? []).map((r: { user_id: string }) => r.user_id))];
  if (!ids.length) return [];
  const out: { user_id: string; country: string | null; sector: string | null; stage: string | null }[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await admin.from("founder_profiles").select("user_id, country, sector, stage").in("user_id", ids.slice(i, i + 500));
    out.push(...((data ?? []) as typeof out));
  }
  return out;
}

// ── New funding calls that fit (daily) ─────────────────────────────────────
async function calls(admin: SupabaseClient, t: Tally) {
  const since = new Date(Date.now() - DAY).toISOString();
  const { data } = await admin.from("opportunities").select("id, slug, title, organization, amount_display, deadline, is_rolling, countries, sectors, stages, created_at")
    .in("status", ["open", "upcoming"]).gte("created_at", since).limit(200);
  const fresh = ((data ?? []) as Call[]).filter((c) => !c.deadline || Date.parse(c.deadline) >= Date.now() - DAY);
  if (!fresh.length) return;
  const day = nairobiDay();
  for (const f of await dnaFounders(admin)) {
    const c = callsCheck(f.user_id, day, rankCalls(fresh, f));
    if (c && await record(admin, f.user_id, c)) bump(t, "calls");
  }
}

// ── Deck older than the Vault's numbers (daily) ────────────────────────────
async function decks(admin: SupabaseClient, t: Tally, started: number) {
  // Founders whose number facts changed in the last week: a short list to check.
  const { data: changed } = await admin.from("gee_facts").select("user_id").not("value_num", "is", null).is("deleted_at", null)
    .gte("updated_at", new Date(Date.now() - 7 * DAY).toISOString()).limit(2000);
  const ids = [...new Set((changed ?? []).map((r: { user_id: string }) => r.user_id))].slice(0, MAX_FOUNDERS);
  for (const uid of ids) {
    if (Date.now() - started > TIME_BUDGET_MS) { bump(t, "decks_deferred"); break; }
    const { data: review } = await admin.from("deck_reviews").select("id, created_at").eq("user_id", uid).eq("status", "done")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!review) continue;
    const { data: facts } = await admin.from("gee_facts").select("key, updated_at, as_of").eq("user_id", uid)
      .not("value_num", "is", null).is("deleted_at", null).gt("updated_at", review.created_at).limit(200);
    const c = deckCheck(uid, review.id, staleDeckFacts(review.created_at, (facts ?? []) as NumberFact[]));
    if (c && await record(admin, uid, c)) { bump(t, "decks"); await email(admin, uid, c, t); }
  }
}

// ── Investor Match again, weekly ───────────────────────────────────────────
async function investors(admin: SupabaseClient, t: Tally, started: number) {
  const { data: runs } = await admin.from("investor_agent_runs").select("user_id, criteria, created_at")
    .gte("created_at", new Date(Date.now() - 180 * DAY).toISOString()).order("created_at", { ascending: false }).limit(3000);
  const latest = new Map<string, unknown>();
  for (const r of (runs ?? []) as { user_id: string; criteria: unknown }[]) if (!latest.has(r.user_id)) latest.set(r.user_id, r.criteria);
  const week = weekOf(nairobiDay());
  let n = 0;
  for (const [uid, raw] of latest) {
    if (n++ >= MAX_FOUNDERS) { bump(t, "investors_deferred"); break; }
    if (Date.now() - started > TIME_BUDGET_MS) { bump(t, "investors_deferred"); break; }
    let cr;
    try { cr = readCriteria(raw); } catch { continue; }
    try {
      const seen = await delivered(admin, uid);
      const ranked = rank(await candidates(admin, cr, seen, uid), cr);
      const strong = ranked.filter((x) => x.strength === "strong");
      const { data: watch } = await admin.from("investor_watch").select("seen_ids").eq("user_id", uid).maybeSingle();
      const before = watch ? ((watch.seen_ids ?? []) as string[]) : null;
      const fresh = newStrongFits(before, strong.map((x) => x.id));
      const keep = [...new Set([...(before ?? []), ...strong.map((x) => x.id)])].slice(-2000);
      await admin.from("investor_watch").upsert({ user_id: uid, criteria: cr, seen_ids: keep, checked_at: new Date().toISOString() });
      if (!fresh?.length) { bump(t, fresh === null ? "investors_baseline" : "investors_none"); continue; }
      const local = strong.filter((x) => fresh.includes(x.id) && x.tier === 1).length;
      const c = investorsCheck(uid, cr.sector, fresh.length, week, { local });
      if (await record(admin, uid, c)) { bump(t, "investors"); await email(admin, uid, c, t); }
    } catch (e) {
      bump(t, "investors_failed");
      console.warn("gee-checks investors", uid, String(e));
    }
  }
}
