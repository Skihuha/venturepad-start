// ── crm-ai: writing help and research for the investor tracker (CRM) ─────────
// POST {action, ...} with the user's token:
//   outreach        {investor_id}                         → LinkedIn note, forwardable blurb, follow-up
//   custom_outreach {investor_id, channel, tone, focus}   → subject, body, follow-up
//   update          {progress_bullets[], tone}            → investor update email
//   debrief         {investor_id, notes, call_date}       → summary, objections, next steps (saved)
//   objection       {objection}                           → three ways to answer it
//   connections     {listing_id}                          → warm paths to an investor
//   enrich          {listing_id?, name, organization, website} → people named on the firm's site
//   match           {investor_id}                         → fit score 0-100 + reasons (saved)
//   verify          {investor_id}                         → does the email's domain take mail? (saved)
// Every prompt gets only the founder's own profile; the model is told to leave a
// [placeholder] rather than invent a number, customer or result.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { loadFounderContext } from "../_shared/founder-context.ts";
import { aiChain, AiError, chainFromEnv } from "../_shared/ai.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { peopleFrom } from "../_shared/site-people.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
import { fence, UNTRUSTED_GUARD } from "../_shared/untrusted.ts";
setAiAgent("crm-ai");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

const CHAIN = () => chainFromEnv("CRM_AI_CHAIN", ["groq:openai/gpt-oss-20b", "groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b"]);
const PER_HOUR = 30;
const PER_DAY = 150;
const STAGES = ["lead", "outreach", "first-call", "due-diligence", "term-sheet", "closed"];
const TRUTH = "Use only the facts given. Never invent numbers, customers, investors, names or results. " +
  "Where a fact is missing, write a short placeholder in square brackets, such as [monthly revenue].";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

async function limit(admin: SupabaseClient, uid: string, kind: string) {
  if (!(await allow(admin, { key: `hour:crm-ai:${uid}`, limit: PER_HOUR, windowS: 3600 }))) {
    throw new HttpError(429, "You've used this hour's writing help. Try again later in the hour.");
  }
  if (!(await allow(admin, daily("crm-ai", uid, PER_DAY)))) {
    throw new HttpError(429, "You've used today's writing help. It resets tomorrow.");
  }
  await admin.from("ai_usage").insert({ user_id: uid, kind });
}

async function founder(admin: SupabaseClient, uid: string): Promise<Row> {
  const [{ data }, shared] = await Promise.all([
    admin.from("founder_profiles")
      .select("id, full_name, startup_name, sector, stage, country, traction_summary, target_raise_usd, funding_target, business_model, monthly_revenue_range")
      .eq("user_id", uid).maybeSingle(),
    loadFounderContext(admin, uid).catch(() => null),
  ]);
  // Vault facts (Gee's ledger included) the profile doesn't hold, so outreach uses the same numbers as every agent
  const vault = shared?.facts.filter((x) => !x.outdated && !["company_name", "founder_name", "sector", "stage", "country", "sub_vertical"].includes(x.key)
    && !shared.conflicts.some((c) => c.label === x.label)).slice(0, 10).map((x) => `${x.label}: ${x.value.slice(0, 200)}`) ?? [];
  return { ...(data ?? {}), _vault: vault };
}

function founderFacts(f: Row): string {
  const lines = [
    ["Founder", f.full_name], ["Startup", f.startup_name], ["Sector", f.sector], ["Stage", f.stage], ["Country", f.country],
    ["Business model", f.business_model], ["Monthly revenue", f.monthly_revenue_range],
    ["Raising", f.target_raise_usd ? `US$${Number(f.target_raise_usd).toLocaleString("en-US")}` : f.funding_target],
    ["Traction (founder's words)", f.traction_summary],
  ].filter(([, v]) => v);
  const vault: string[] = Array.isArray(f._vault) ? f._vault : [];
  if (!lines.length && !vault.length) return "(The founder hasn't filled in a profile yet.)";
  return [...lines.map(([k, v]) => `${k}: ${v}`), ...(vault.length ? ["From the founder's Vault:", ...vault] : [])].join("\n");
}

/** A tracker entry owned by the user: the founder-profile table first, then the per-user one. */
async function entry(admin: SupabaseClient, uid: string, id: string, f: Row): Promise<{ row: Row; table: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Unknown investor");
  if (f.id) {
    const { data } = await admin.from("crm_investor_entries").select("*").eq("id", id).eq("founder_id", f.id).maybeSingle();
    if (data) return { row: data, table: "crm_investor_entries" };
  }
  const { data } = await admin.from("crm_investors").select("*").eq("id", id).eq("user_id", uid).maybeSingle();
  if (data) return { row: data, table: "crm_investors" };
  throw new HttpError(404, "That investor isn't in your tracker.");
}

function investorFacts(e: Row): string {
  const bench = Array.isArray(e.portfolio_benchmarks) ? e.portfolio_benchmarks.map((p: Row) => p?.company ?? p?.name).filter(Boolean) : [];
  return [
    `Investor: ${e.name || "[name]"}`, `Firm: ${e.organization || "[firm]"}`,
    e.website ? `Website: ${e.website}` : "", e.notes ? `Founder's notes on them: ${String(e.notes).slice(0, 800)}` : "",
    bench.length ? `Known portfolio: ${bench.slice(0, 8).join(", ")}` : "",
  ].filter(Boolean).join("\n");
}

async function ask<T>(system: string, user: string, maxTokens = 900): Promise<T> {
  const r = await aiChain(CHAIN(), [{ role: "system", content: `${system}\n${TRUTH}\n${UNTRUSTED_GUARD}` }, { role: "user", content: user }],
    { json: true, maxTokens, temperature: 0.4, timeoutMs: 30_000 });
  const out = parseJson(r.text) as T | null;
  if (!out) throw new HttpError(502, "The writing help didn't answer properly. Try again.");
  return out;
}
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strList = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, 8) : []);

// ── actions ──────────────────────────────────────────────────────────────────
async function outreach(admin: SupabaseClient, uid: string, b: Row) {
  const f = await founder(admin, uid);
  const { row } = await entry(admin, uid, String(b.investor_id ?? ""), f);
  await limit(admin, uid, "crm_outreach");
  const out = await ask<Row>(
    "You help African founders write short, direct fundraising outreach. No clichés, no flattery.",
    `${fence("founder", founderFacts(f))}\n\n${fence("investor", investorFacts(row))}\n\nReturn JSON: {"linkedin_note": "LinkedIn connection note under 300 characters", ` +
      `"forwardable_blurb": "an intro email of at most 150 words a mutual contact can forward: problem, solution, traction, why this firm, a small ask", ` +
      `"follow_up_email": "a 3-line follow-up for a week later"}`,
  );
  return { linkedin_note: str(out.linkedin_note), forwardable_blurb: str(out.forwardable_blurb), follow_up_email: str(out.follow_up_email) };
}

async function customOutreach(admin: SupabaseClient, uid: string, b: Row) {
  const f = await founder(admin, uid);
  const { row } = await entry(admin, uid, String(b.investor_id ?? ""), f);
  const channel = b.channel === "linkedin" ? "linkedin" : "email";
  await limit(admin, uid, "crm_custom_outreach");
  const out = await ask<Row>(
    "You help African founders write personalised fundraising outreach. No clichés, no flattery.",
    `${fence("founder", founderFacts(f))}\n\n${fence("investor", investorFacts(row))}\n\nChannel: ${channel}\nTone: ${str(b.tone).slice(0, 60) || "direct"}\n` +
      `Focus on: ${str(b.focus).slice(0, 200) || "traction"}\n\nReturn JSON: {"subject": ${channel === "email" ? '"a subject line"' : "null"}, ` +
      `"body": "${channel === "linkedin" ? "under 300 characters" : "at most 150 words"}", "follow_up": "a 2-3 line follow-up with one clear ask"}`,
  );
  return { subject: channel === "email" ? str(out.subject) || null : null, body: str(out.body), follow_up: str(out.follow_up) };
}

async function update(admin: SupabaseClient, uid: string, b: Row) {
  const bullets = strList(b.progress_bullets).map((x) => x.slice(0, 300));
  if (!bullets.length) throw new HttpError(400, "Add at least one thing that happened this month.");
  const f = await founder(admin, uid);
  await limit(admin, uid, "crm_update");
  const out = await ask<Row>(
    "You write monthly investor update emails for early-stage founders: short, skimmable, confident, honest.",
    `${fence("founder", founderFacts(f))}\n\nWhat happened (founder's own bullets):\n${bullets.map((x) => `- ${x}`).join("\n")}\nTone: ${str(b.tone).slice(0, 60) || "confident"}\n\n` +
      `Sections: TL;DR, What we did, Runway, Asks (1-2), Next month. Only use the bullets and facts above.\n` +
      `Return JSON: {"subject": "...", "body": "the email in plain text with the section headings"}`,
    1200,
  );
  return { subject: str(out.subject) || `${f.startup_name || "Our"} update`, body: str(out.body) };
}

async function debrief(admin: SupabaseClient, uid: string, b: Row) {
  const notes = str(b.notes).slice(0, 8000);
  if (!notes) throw new HttpError(400, "Paste your notes from the call first.");
  const f = await founder(admin, uid);
  const { row, table } = await entry(admin, uid, String(b.investor_id ?? ""), f);
  await limit(admin, uid, "crm_debrief");
  const out = await ask<Row>(
    "You turn a founder's raw notes from an investor call into a clear debrief. Only use what the notes say.",
    `Call with ${row.name || "the investor"} at ${row.organization || "their firm"}.\nNotes:\n${fence("notes", notes)}\n\n` +
      `Return JSON: {"summary": "2 sentences", "sentiment": "positive|neutral|negative", "objections": ["concerns the investor raised"], ` +
      `"action_items": ["the founder's next steps"], "suggested_stage_id": one of ${JSON.stringify(STAGES)}, "suggested_follow_up_days": 3|7|14|30}`,
  );
  const sentiment = ["positive", "neutral", "negative"].includes(out.sentiment) ? out.sentiment : "neutral";
  const objections = strList(out.objections);
  const actions = strList(out.action_items);
  const summary = str(out.summary) || "Call logged.";
  const followDays = [3, 7, 14, 30].includes(Number(out.suggested_follow_up_days)) ? Number(out.suggested_follow_up_days) : 7;
  const stage = STAGES.includes(b.suggested_stage_id) ? b.suggested_stage_id : STAGES.includes(out.suggested_stage_id) ? out.suggested_stage_id : row.stage_id;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.call_date ?? "")) ? String(b.call_date) : new Date().toISOString().slice(0, 10);
  if (table === "crm_investor_entries") {
    await admin.from("crm_investor_interactions").insert({
      entry_id: row.id, interaction_type: "call", interaction_date: `${day}T12:00:00Z`,
      next_follow_up: new Date(Date.parse(`${day}T12:00:00Z`) + followDays * 86400_000).toISOString(),
      notes: `Summary: ${summary}\nSentiment: ${sentiment}\nObjections: ${objections.join("; ") || "none noted"}\nNext steps:\n${actions.map((a) => `- ${a}`).join("\n")}`,
    });
  }
  const { data: saved } = await admin.from(table).update({
    last_contact: day, stage_id: stage, notes: `Last call (${day}): ${summary}\n${row.notes ?? ""}`.slice(0, 20000),
    updated_at: new Date().toISOString(),
  }).eq("id", row.id).select("*").single();
  return { summary, sentiment, objections, actionItems: actions, suggestedStageId: stage, followUpDays: followDays, investor_row: saved ?? row };
}

async function objection(admin: SupabaseClient, uid: string, b: Row) {
  const text = str(b.objection).slice(0, 600);
  if (!text) throw new HttpError(400, "Type the objection you want to answer.");
  const f = await founder(admin, uid);
  await limit(admin, uid, "crm_objection");
  const out = await ask<Row>(
    "You coach founders to answer hard investor objections in 2-3 sentences each.",
    `${fence("founder", founderFacts(f))}\n\nObjection: "${text}"\n\nReturn JSON: {"data_backed_reframe": "answer with evidence (use [placeholders] for numbers the founder must fill in)", ` +
      `"visionary_reframe": "answer with the bigger picture", "low_friction_reframe": "answer that proposes a small way to test the risk"}`,
  );
  return { data_backed_reframe: str(out.data_backed_reframe), visionary_reframe: str(out.visionary_reframe), low_friction_reframe: str(out.low_friction_reframe) };
}

/** Warm paths: explicit links, advisors who list the firm or a portfolio company, cohort peers it backed. */
async function connections(admin: SupabaseClient, uid: string, b: Row) {
  const listingId = String(b.listing_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) throw new HttpError(400, "Unknown investor");
  const { data: inv } = await admin.from("investor_listings").select("id, name, organization, contact_name, portfolio_companies").eq("id", listingId).maybeSingle();
  if (!inv) throw new HttpError(404, "Investor not found");
  const f = await founder(admin, uid);
  const me = { role: "founder", name: f.full_name || "You", company: f.startup_name || null };
  const target = { role: "investor", name: inv.contact_name || inv.name || "Investor", organization: inv.organization };
  const paths: Row[] = [];
  if (f.id) {
    const { data: explicit } = await admin.from("investor_connections").select("connection_strength, context").eq("investor_listing_id", listingId).eq("founder_id", f.id);
    for (const c of explicit ?? []) paths.push({ type: "explicit", strength: c.connection_strength || "medium", path: [me, { role: "connection", name: "Direct link", context: c.context }, target] });
  }
  const org = String(inv.organization ?? "").trim().toLowerCase();
  const portcos = (Array.isArray(inv.portfolio_companies) ? inv.portfolio_companies : []).map((p: Row) => String(p?.name ?? "").trim().toLowerCase()).filter(Boolean);
  const [{ data: advisors }, { data: mine }] = await Promise.all([
    admin.from("advisor_profiles").select("id, full_name, notable_alumni, availability_status").neq("availability_status", "hidden"),
    f.id ? admin.from("advisor_requests").select("advisor_id").eq("founder_id", f.id).in("status", ["accepted", "in_progress", "delivered", "completed"]) : Promise.resolve({ data: [] as Row[] }),
  ]);
  const worked = new Set((mine ?? []).map((r: Row) => r.advisor_id));
  for (const a of advisors ?? []) {
    const alumni = (Array.isArray(a.notable_alumni) ? a.notable_alumni : []).map((x: unknown) => String(x).trim().toLowerCase());
    const hit = org && alumni.includes(org) ? `Lists ${inv.organization} in their background` : (() => {
      const pc = portcos.find((p: string) => alumni.includes(p));
      return pc ? `Lists ${pc} (a portfolio company) in their background` : "";
    })();
    if (!hit) continue;
    const direct = worked.has(a.id);
    paths.push({ type: direct ? "advisor_direct" : "advisor_marketplace", strength: direct ? "strong" : "medium", advisor_id: a.id,
      path: [me, { role: "advisor", name: a.full_name, context: hit, is_direct: direct, advisor_id: a.id }, target] });
  }
  const { data: cohorts } = await admin.from("cohort_members").select("cohort_id").eq("user_id", uid);
  const cids = (cohorts ?? []).map((c: Row) => c.cohort_id);
  if (cids.length && portcos.length) {
    const { data: peers } = await admin.from("cohort_members").select("user_id").in("cohort_id", cids).eq("role", "founder").neq("user_id", uid);
    const pids = [...new Set((peers ?? []).map((p: Row) => p.user_id))];
    if (pids.length) {
      const { data: fps } = await admin.from("founder_profiles").select("full_name, startup_name").in("user_id", pids);
      for (const p of fps ?? []) {
        if (p.startup_name && portcos.includes(String(p.startup_name).trim().toLowerCase())) {
          paths.push({ type: "peer_founder", strength: "strong", path: [me, { role: "peer", name: p.full_name, company: p.startup_name, context: "In your cohort and backed by this investor" }, target] });
        }
      }
    }
  }
  const weight: Record<string, number> = { strong: 3, medium: 2, weak: 1 };
  paths.sort((x, y) => (weight[y.strength] ?? 0) - (weight[x.strength] ?? 0));
  return { paths: paths.slice(0, 10) };
}

/** People named on the firm's own website, plus the portfolio we already hold. Nothing guessed. */
async function enrich(admin: SupabaseClient, uid: string, b: Row) {
  let website = str(b.website);
  let org = str(b.organization) || str(b.name);
  let portfolio: Row[] = [];
  const listingId = String(b.listing_id ?? "");
  if (/^[0-9a-f-]{36}$/i.test(listingId)) {
    const { data: inv } = await admin.from("investor_listings").select("organization, name, website, portfolio_companies").eq("id", listingId).maybeSingle();
    if (inv) {
      website = inv.website || website;
      org = inv.organization || inv.name || org;
      portfolio = (Array.isArray(inv.portfolio_companies) ? inv.portfolio_companies : [])
        .filter((p: Row) => p?.name).slice(0, 10).map((p: Row) => ({ company: p.name, sector: p.sector ?? null }));
    }
  }
  if (!website) return { success: true, updates: { scouts: [], portfolioBenchmarks: portfolio }, note: "No website on file, so nobody could be looked up." };
  await limit(admin, uid, "crm_enrich");
  const found = await peopleFrom(website, org || website, "team", CHAIN());
  return {
    success: found.ok,
    updates: {
      scouts: found.people.map((p) => ({ name: p.name, role: p.role ?? null, linkedin: p.linkedin ?? null, source: p.source ?? found.sources[0] ?? null })),
      portfolioBenchmarks: portfolio,
    },
    sources: found.sources,
  };
}

async function match(admin: SupabaseClient, uid: string, b: Row) {
  const f = await founder(admin, uid);
  const { row, table } = await entry(admin, uid, String(b.investor_id ?? ""), f);
  let mandate = investorFacts(row);
  if (row.investor_listing_id) {
    const { data: l } = await admin.from("investor_listings")
      .select("organization, description, sector_focus_json, stage_focus, geography_focus, min_check_size, max_check_size, portfolio_companies")
      .eq("id", row.investor_listing_id).maybeSingle();
    if (l) {
      mandate = [
        `Firm: ${l.organization}`, l.description ? `About: ${String(l.description).slice(0, 800)}` : "",
        `Sectors: ${JSON.stringify(l.sector_focus_json ?? [])}`, `Stages: ${JSON.stringify(l.stage_focus ?? [])}`,
        `Geography: ${JSON.stringify(l.geography_focus ?? [])}`,
        l.min_check_size || l.max_check_size ? `Cheque: US$${l.min_check_size ?? "?"}–${l.max_check_size ?? "?"}` : "",
        Array.isArray(l.portfolio_companies) && l.portfolio_companies.length
          ? `Portfolio: ${l.portfolio_companies.slice(0, 12).map((p: Row) => p?.name).filter(Boolean).join(", ")}` : "",
      ].filter(Boolean).join("\n");
    }
  }
  await limit(admin, uid, "crm_match");
  const out = await ask<Row>(
    "You judge how well a startup fits an investor's mandate, like a fund analyst. Be blunt about gaps.",
    `STARTUP\n${fence("founder", founderFacts(f))}\n\nINVESTOR\n${fence("investor", mandate)}\n\nReturn JSON: {"relevance_score": integer 0-100 (sector, stage, geography and cheque fit; low when facts are missing), ` +
      `"match_rationale": "up to 4 short markdown bullets: stage/sector fit, geography, similar portfolio companies (only ones listed above), likely concerns"}`,
  );
  const raw = Number(out.relevance_score);
  if (!Number.isFinite(raw)) throw new HttpError(502, "The match check didn't answer properly. Try again.");
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  const rationale = str(out.match_rationale).slice(0, 3000);
  await admin.from(table).update({ relevance_score: score, match_rationale: rationale, updated_at: new Date().toISOString() }).eq("id", row.id);
  return { id: row.id, relevanceScore: score, matchRationale: rationale };
}

/** Checks the address shape and whether its domain has a mail server (DNS MX over HTTPS). */
async function verify(admin: SupabaseClient, uid: string, b: Row) {
  const f = await founder(admin, uid);
  const { row, table } = await entry(admin, uid, String(b.investor_id ?? ""), f);
  const email = String(row.email ?? "").trim().toLowerCase();
  let status: "verified" | "bounced" | "unverified" = "unverified";
  if (!/^[^@\s]+@([a-z0-9-]+\.)+[a-z]{2,}$/.test(email)) status = "bounced";
  else {
    const domain = email.split("@")[1];
    try {
      const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`,
        { headers: { Accept: "application/dns-json" }, signal: AbortSignal.timeout(6000) });
      const d = await r.json();
      if (d?.Status === 3) status = "bounced"; // the domain doesn't exist
      else if (d?.Status === 0) status = (d.Answer ?? []).some((a: Row) => a.type === 15) ? "verified" : "bounced";
    } catch { status = "unverified"; }
  }
  if (status !== "unverified") await admin.from(table).update({ verification_status: status, updated_at: new Date().toISOString() }).eq("id", row.id);
  return { id: row.id, verificationStatus: status };
}

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in first" }, 401);
  const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again" }, 401);
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const b = await req.json().catch(() => ({}));
  const actions: Record<string, (a: SupabaseClient, u: string, b: Row) => Promise<unknown>> = {
    outreach, custom_outreach: customOutreach, update, debrief, objection, connections, enrich, match, verify,
  };
  const fn = actions[String(b?.action)];
  if (!fn) return json({ error: "Unknown action" }, 400);
  try {
    return json(await fn(admin, user.id, b));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    if (e instanceof AiError) {
      console.warn("[crm-ai] AI", e.message);
      return json({ error: e.status === 429 ? "The AI is busy right now. Try again in a minute." : "The writing help is unavailable right now. Try again shortly." }, e.status === 429 ? 429 : 503);
    }
    console.error("[crm-ai]", e);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
