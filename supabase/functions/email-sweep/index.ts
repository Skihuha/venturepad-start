// ── email-sweep ──────────────────────────────────────────────────────────────
// pg_cron, Bearer CRON_SECRET. Body { job }:
//   quick  (every 10 min) welcome emails nobody got yet · in-app notices as emails
//                         (advisor updates, application decisions, score changes)
//                         · reports, for founders with "Email me my reports" on
//   daily  (06:47 Nairobi) package ending / used up · new funding calls that fit
//   weekly (Mon 07:13 Nairobi) the weekly market email, opted-in people only
// Every send goes through sendLogged: preferences, unsubscribe footer, email_log,
// and a dedupe key so a re-run never sends the same thing twice.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { decisionEmail } from "../_shared/email.ts";
import { type Category, emailOfUser, emailsOf, sendLogged, type SendResult } from "../_shared/mailer.ts";
import { buildReport, type ReportKind } from "../_shared/report-emails.ts";
import { allowanceItems, sendWelcome } from "../_shared/welcome.ts";
import { type Call, callsEmail, type Deal, type EventRow, nextStepFor, noticeEmail, packageEmail, rankCalls, weeklyEmail, type WeeklyData } from "../_shared/digest-core.ts";
import { nairobiDay } from "../_shared/tz.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("email-sweep");
const json = (b: unknown, status = 200) => new Response(JSON.stringify(withErrorCode(b, status)), { status, headers: { "Content-Type": "application/json" } });
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const DAY = 86_400_000;
/** Resend's free plan allows 100 emails a day; keep each run well under it. */
const MAX_PER_RUN = 40;

type Tally = Record<string, number>;
const tally = (t: Tally, key: string, r: SendResult) => { t[`${key}_${r.status}`] = (t[`${key}_${r.status}`] ?? 0) + 1; };

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  const { job } = await req.json().catch(() => ({ job: "quick" }));
  const t: Tally = {};
  emailCache.clear(); // a warm instance must not reuse last run's emails
  try {
    if (job === "quick") { await welcomes(admin, t); await notices(admin, t); await autoReports(admin, t); }
    else if (job === "daily") { await packages(admin, t); await newCalls(admin, t); }
    else if (job === "weekly") await weekly(admin, t);
    else return json({ error: "unknown job" }, 400);
    return json({ ok: true, job, ...t });
  } catch (e) {
    console.error("email-sweep", job, e);
    return json({ error: e instanceof Error ? e.message : String(e), ...t }, 500);
  }
});

// Emails for this run, fetched in batches (one query per list instead of one per person).
const emailCache = new Map<string, string | null>();
async function prefetchEmails(admin: SupabaseClient, ids: string[]) {
  const missing = [...new Set(ids)].filter((id) => !emailCache.has(id));
  if (!missing.length) return;
  const found = await emailsOf(admin, missing);
  for (const id of missing) emailCache.set(id, found.get(id) ?? null);
}
async function emailFor(admin: SupabaseClient, id: string): Promise<string | null> {
  if (!emailCache.has(id)) emailCache.set(id, await emailOfUser(admin, id));
  return emailCache.get(id) ?? null;
}

const firstNames = async (admin: SupabaseClient, ids: string[]) => {
  if (!ids.length) return new Map<string, string>();
  await prefetchEmails(admin, ids);
  const { data } = await admin.from("profiles").select("id, full_name, email").in("id", ids);
  return new Map((data ?? []).map((p) => [p.id as string, String(p.full_name ?? "").trim().split(" ")[0] || "there"]));
};

// ── Welcome: anyone who signed up in the last 7 days and has no welcome yet ───
async function welcomes(admin: SupabaseClient, t: Tally) {
  const { data, error } = await admin.rpc("email_welcome_due", { _days: 7, _limit: 20 });
  if (error) { console.error("welcome_due", error.message); return; }
  for (const u of (data ?? []) as Array<{ user_id: string; email: string }>) tally(t, "welcome", await sendWelcome(admin, u.user_id, u.email));
}

// ── In-app notices that also go out by email ─────────────────────────────────
const NOTICE_CATEGORY: Record<string, Category> = { advisor: "advisor", application: "account", score: "score", intro: "account" };
async function notices(admin: SupabaseClient, t: Tally) {
  const { data } = await admin.from("notifications").select("id, user_id, type, title, message, link, entity_id, entity_type")
    .eq("email_sent", false).in("type", Object.keys(NOTICE_CATEGORY)).gte("created_at", iso(-2 * DAY))
    .order("created_at", { ascending: true }).limit(MAX_PER_RUN);
  const rows = data ?? [];
  const names = await firstNames(admin, [...new Set(rows.map((r) => r.user_id))]);
  for (const n of rows) {
    // Mark first, so a slow send can't be picked up twice by the next run.
    const { data: claimed } = await admin.from("notifications").update({ email_sent: true }).eq("id", n.id).eq("email_sent", false).select("id");
    if (!claimed?.length) continue;
    const to = await emailFor(admin, n.user_id);
    if (!to) continue;
    let email = noticeEmail(names.get(n.user_id) ?? "there", n, n.type === "advisor" || n.type === "intro" ? "Open the request" : n.type === "score" ? "See what moved it" : "Open VenturePrep");
    if (n.type === "application" && n.entity_type === "role_application" && n.entity_id) {
      const { data: app } = await admin.from("role_applications").select("kind, status, review_note").eq("id", n.entity_id).maybeSingle();
      if (app && (app.kind === "advisor" || app.kind === "investor") && (app.status === "approved" || app.status === "rejected")) {
        email = decisionEmail(names.get(n.user_id) ?? "there", app.kind, app.status === "approved", app.review_note);
      }
    }
    tally(t, `notice_${n.type}`, await sendLogged(admin, { to, userId: n.user_id, template: `notice_${n.type}`, category: NOTICE_CATEGORY[n.type], email, dedupeKey: `notice:${n.id}` }));
  }
}

// ── "Email me my reports": anything finished in the last 30 minutes ──────────
async function autoReports(admin: SupabaseClient, t: Tally) {
  const { data: prefs } = await admin.from("email_prefs").select("user_id").eq("reports_auto", true);
  const ids = (prefs ?? []).map((p) => p.user_id as string);
  if (!ids.length) return;
  const since = iso(-30 * 60_000);
  const found: Array<{ uid: string; kind: ReportKind; id: string }> = [];
  const [dna, sim, deck, agent, deal] = await Promise.all([
    admin.from("agent0_sessions").select("id, user_id").in("user_id", ids).eq("status", "completed").gte("created_at", since),
    admin.from("simulation_sessions").select("id, user_id").in("user_id", ids).eq("status", "completed").gte("updated_at", since),
    admin.from("deck_reviews").select("id, user_id").in("user_id", ids).eq("status", "done").gte("created_at", since),
    admin.from("investor_agent_runs").select("id, user_id").in("user_id", ids).gte("created_at", since),
    admin.from("deal_file_versions").select("deal_id, user_id, version").in("user_id", ids).gte("created_at", since),
  ]);
  for (const r of dna.data ?? []) found.push({ uid: r.user_id, kind: "dna", id: r.id });
  for (const r of sim.data ?? []) found.push({ uid: r.user_id, kind: "sim", id: r.id });
  for (const r of deck.data ?? []) found.push({ uid: r.user_id, kind: "deck", id: r.id });
  for (const r of agent.data ?? []) found.push({ uid: r.user_id, kind: "agent", id: r.id });
  for (const r of deal.data ?? []) found.push({ uid: r.user_id, kind: "deal", id: r.deal_id });
  await prefetchEmails(admin, found.slice(0, MAX_PER_RUN).map((f) => f.uid));
  for (const f of found.slice(0, MAX_PER_RUN)) {
    const to = await emailFor(admin, f.uid);
    const email = to ? await buildReport(admin, f.uid, f.kind, f.id) : null;
    if (!to || !email) continue;
    // Deal Room: one email per version, not per deal.
    const key = f.kind === "deal" ? `auto:deal:${f.id}:${(deal.data ?? []).find((d) => d.deal_id === f.id)?.version}` : `auto:${f.kind}:${f.id}`;
    tally(t, `report_${f.kind}`, await sendLogged(admin, { to, userId: f.uid, template: `report_${f.kind}`, category: "reports", email, dedupeKey: key }));
  }
}

// ── Packages: ending within 36 hours, or everything used ─────────────────────
const PASS_NAME: Record<string, string> = { welcome: "free starter package" };
async function packages(admin: SupabaseClient, t: Tally) {
  const { data } = await admin.from("billing_passes").select("id, user_id, product_id, ends_at, allowances, used").gt("ends_at", iso(0)).limit(500);
  const passes = data ?? [];
  const names = await firstNames(admin, [...new Set(passes.map((p) => p.user_id))]);
  const { data: products } = await admin.from("billing_products").select("id, name");
  const productName = (id: string) => PASS_NAME[id] ?? (products ?? []).find((p) => p.id === id)?.name ?? "package";
  let sent = 0;
  for (const p of passes) {
    if (sent >= MAX_PER_RUN) break;
    const a = (p.allowances ?? {}) as Record<string, number>;
    const u = (p.used ?? {}) as Record<string, number>;
    const left: Record<string, number> = {};
    for (const [k, v] of Object.entries(a)) if (v - (u[k] ?? 0) > 0) left[k] = v - (u[k] ?? 0);
    const hasAny = Object.values(a).some((v) => v > 0);
    const usedUp = hasAny && !Object.keys(left).length;
    const ending = Date.parse(p.ends_at) - Date.now() < 36 * 3_600_000;
    if (!usedUp && !ending) continue;
    const to = await emailFor(admin, p.user_id);
    if (!to) continue;
    const kind = usedUp ? "used" : "ending";
    const r = await sendLogged(admin, {
      to, userId: p.user_id, template: `package_${kind}`, category: "account", dedupeKey: `package_${kind}:${p.id}`,
      email: packageEmail(names.get(p.user_id) ?? "there", kind, { name: productName(p.product_id), endsAt: new Date(p.ends_at), left: allowanceItems(left) }),
    });
    if (r.status === "sent") sent++;
    tally(t, `package_${kind}`, r);
  }
}

// ── New funding calls that fit (founders, "Reminders" switch) ────────────────
async function founderRows(admin: SupabaseClient, ids?: string[]) {
  let q = admin.from("founder_profiles").select("user_id, country, sector, stage, readiness_score").not("user_id", "is", null);
  if (ids) q = q.in("user_id", ids);
  const { data } = await q.limit(1000);
  return data ?? [];
}
async function newCalls(admin: SupabaseClient, t: Tally) {
  const { data: calls } = await admin.from("opportunities").select("id, slug, title, organization, amount_display, deadline, is_rolling, countries, sectors, stages, created_at")
    .in("status", ["open", "upcoming"]).gte("created_at", iso(-DAY)).limit(200);
  const fresh = ((calls ?? []) as Call[]).filter((c) => !c.deadline || Date.parse(c.deadline) >= Date.now() - DAY);
  if (!fresh.length) return;
  const founders = await founderRows(admin);
  const names = await firstNames(admin, founders.map((f) => f.user_id));
  const day = nairobiDay();
  let sent = 0;
  for (const f of founders) {
    if (sent >= MAX_PER_RUN) break;
    const fits = rankCalls(fresh, f);
    if (!fits.length) continue;
    const to = await emailFor(admin, f.user_id);
    if (!to) continue;
    const r = await sendLogged(admin, { to, userId: f.user_id, template: "new_calls", category: "reminders", dedupeKey: `calls:${f.user_id}:${day}`, email: callsEmail(names.get(f.user_id) ?? "there", fits) });
    if (r.status === "sent") sent++;
    tally(t, "calls", r);
  }
}

// ── Weekly market email ──────────────────────────────────────────────────────
async function weekly(admin: SupabaseClient, t: Tally) {
  const { data: prefs } = await admin.from("email_prefs").select("user_id").eq("weekly_market", true).limit(500);
  const ids = (prefs ?? []).map((p) => p.user_id as string);
  if (!ids.length) return;

  // Shared data, read once.
  const [{ data: calls }, { data: deals }, { data: events }] = await Promise.all([
    admin.from("opportunities").select("id, slug, title, organization, amount_display, deadline, is_rolling, countries, sectors, stages, created_at")
      .in("status", ["open", "upcoming"]).gte("created_at", iso(-7 * DAY)).limit(300),
    admin.from("deals").select("amount_display, stage, investor_names, source_url, date_announced, companies!deals_company_id_fkey(name)")
      .eq("status", "published").gte("date_announced", iso(-14 * DAY).slice(0, 10)).order("date_announced", { ascending: false }).limit(20),
    admin.from("networking_events").select("title, starts_at, event_date, venue, location, is_virtual, link")
      .eq("is_active", true).gte("starts_at", iso(0)).lte("starts_at", iso(8 * DAY)).order("starts_at", { ascending: true }).limit(10),
  ]);
  const openCalls = ((calls ?? []) as Call[]).filter((c) => !c.deadline || Date.parse(c.deadline) >= Date.now());
  const dealRows: Deal[] = (deals ?? []).map((d: any) => ({
    company: String((Array.isArray(d.companies) ? d.companies[0] : d.companies)?.name ?? ""), amount: d.amount_display, stage: d.stage,
    investors: Array.isArray(d.investor_names) ? d.investor_names : [], source: d.source_url,
  })).filter((d) => d.company);
  const active = [...new Set(dealRows.flatMap((d) => d.investors ?? []))];
  const eventRows: EventRow[] = (events ?? []).map((e: any) => ({
    title: e.title, link: e.link,
    when: new Date(e.starts_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }),
    where: e.is_virtual ? "online" : (e.venue || e.location || null),
  }));
  // Founders who chose to be visible to investors (same opt-in as Market Intelligence).
  const { data: visible } = await admin.from("founder_profiles").select("sector, stage").eq("visible_to_investors", true).limit(2000);
  const ready = Object.values((visible ?? []).reduce<Record<string, { sector: string; stage: string; founders: number }>>((m, f) => {
    const k = `${f.sector ?? ""}|${f.stage ?? ""}`;
    m[k] ??= { sector: String(f.sector ?? ""), stage: String(f.stage ?? ""), founders: 0 };
    m[k].founders++;
    return m;
  }, {})).sort((a, b) => b.founders - a.founders);
  const { data: asks } = await admin.from("advisor_requests").select("service_type, status").is("advisor_id", null).gte("created_at", iso(-30 * DAY)).limit(500);
  const askCounts = Object.entries((asks ?? []).filter((a) => !["completed", "cancelled", "declined"].includes(String(a.status)))
    .reduce<Record<string, number>>((m, a) => { const k = String(a.service_type || "Other"); m[k] = (m[k] ?? 0) + 1; return m; }, {}))
    .map(([service, count]) => ({ service, count })).sort((a, b) => b.count - a.count);

  const founders = new Map((await founderRows(admin, ids)).map((f) => [f.user_id as string, f]));
  const fIds = [...founders.keys()];
  const doneSets = fIds.length ? await Promise.all([
    admin.from("agent0_sessions").select("user_id").in("user_id", fIds).eq("status", "completed"),
    admin.from("deck_reviews").select("user_id").in("user_id", fIds).eq("status", "done"),
    admin.from("simulation_sessions").select("user_id").in("user_id", fIds).eq("status", "completed"),
    admin.from("investor_agent_runs").select("user_id").in("user_id", fIds),
  ]).then((rs) => rs.map((r) => new Set((r.data ?? []).map((x) => x.user_id as string)))) : [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>()];
  const names = await firstNames(admin, ids);
  const week = (() => { const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();

  let sent = 0;
  for (const uid of ids) {
    if (sent >= MAX_PER_RUN) break;
    const { data: roleRaw } = await admin.rpc("current_app_role", { _user_id: uid });
    const fp = founders.get(uid);
    const role: WeeklyData["role"] = roleRaw === "investor" ? "investor" : roleRaw === "advisor" ? "advisor" : fp ? "founder" : "general";
    const data: WeeklyData = {
      role, firstName: names.get(uid) ?? "there", deals: dealRows, activeInvestors: active, events: eventRows,
      calls: role === "founder" ? rankCalls(openCalls, fp!) : openCalls.sort((a, b) => (a.deadline ? Date.parse(a.deadline) : 9e15) - (b.deadline ? Date.parse(b.deadline) : 9e15)),
      readiness: fp?.readiness_score ?? null,
      nextStep: role === "founder" ? nextStepFor({ dna: doneSets[0].has(uid), deck: doneSets[1].has(uid), sim: doneSets[2].has(uid), agent: doneSets[3].has(uid) }) : null,
      asks: askCounts, ready,
    };
    const email = weeklyEmail(data);
    if (!email) { t.weekly_empty = (t.weekly_empty ?? 0) + 1; continue; }
    const to = await emailFor(admin, uid);
    if (!to) continue;
    const r = await sendLogged(admin, { to, userId: uid, template: `weekly_${role}`, category: "weekly", email, dedupeKey: `weekly:${uid}:${week}` });
    if (r.status === "sent") sent++;
    tally(t, "weekly", r);
  }
}
