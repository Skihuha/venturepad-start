// ── investor-dealflow: the investor side, and founders' answers to intro requests ──
// Investors (verified):
//   overview                         → claim + fund entry, founders looking for them, requests sent.
//   dealflow {offset}                → opted-in founders ranked against their thesis (anonymous), 20 a page.
//   request_intro {founder_key, note}→ asks a founder for an intro (20 a week). The founder decides.
//   search_funds {q}                 → directory entries to claim.
//   claim {listing_id}               → link their fund's directory entry; approved at once when their
//                                      email is on the fund's domain, otherwise an admin checks it.
//   update_fund {…}                  → correct cheque, stages, sectors, countries, apply link, contact,
//                                      open to pitches. Founders see "Confirmed by the fund".
// Founders:
//   incoming                         → intro requests (who asked, their note).
//   respond {id, accept, reply}      → accept (the investor sees name, startup, email) or decline.
// Admins:
//   claims / decide_claim {user_id, approve}
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { allow } from "../_shared/rate-limit.ts";
import { logError } from "../_shared/error-log.ts";
import { isAdminSession } from "../_shared/admin-check.ts";
import { domainMatches, type FounderCard, INTROS_PER_WEEK, rankFounders, stageLabel, type Thesis } from "../_shared/dealflow-core.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("investor-dealflow");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }
// deno-lint-ignore no-explicit-any
type Any = any;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 20;
const STAGE_WORDS = ["Pre-Seed", "Seed", "Series A", "Series B", "Growth"];
const AFRICA_CODES = ["DZ","AO","BJ","BW","BF","BI","CV","CM","CF","TD","KM","CD","CG","CI","DJ","EG","GQ","ER","SZ","ET","GA","GM","GH","GN","GW","KE","LS","LR","LY","MG","MW","ML","MR","MU","MA","MZ","NA","NE","NG","RW","ST","SN","SC","SL","SO","ZA","SS","SD","TZ","TG","TN","UG","ZM","ZW","AFRICA","EAST_AFRICA","WEST_AFRICA","SOUTHERN_AFRICA","NORTH_AFRICA"];

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Sign in first", code: "auth_required" }, 401);
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const b = await req.json().catch(() => ({}));
  try {
    const roles = await rolesOf(admin, user.id);
    const isAdmin = roles.has("admin") && (b.action === "claims" || b.action === "decide_claim") ? await isAdminSession(admin, user.id, authHeader) : false;
    switch (b.action) {
      case "incoming": return json(await incoming(admin, user.id));
      case "respond": return json(await respond(admin, user.id, b));
      case "claims": if (!isAdmin) throw new HttpError(403, "Admins only"); return json(await claims(admin));
      case "decide_claim": if (!isAdmin) throw new HttpError(403, "Admins only"); return json(await decideClaim(admin, b));
    }
    if (!roles.has("investor")) throw new HttpError(403, "This is for investors.", "not_investor");
    const inv = await investorOf(admin, user.id);
    switch (b.action) {
      case "overview": return json(await overview(admin, user.id, inv));
      case "dealflow": return json(await dealflow(admin, user.id, inv, Number(b.offset) || 0));
      case "request_intro": await notTest(admin, user.id); return json(await requestIntro(admin, user.id, inv, b));
      case "search_funds": return json(await searchFunds(admin, String(b.q ?? "")));
      case "claim": await notTest(admin, user.id); return json(await claim(admin, user.id, user.email ?? "", inv, String(b.listing_id ?? "")));
      case "update_fund": await notTest(admin, user.id); return json(await updateFund(admin, user.id, inv, b));
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.error("investor-dealflow", e);
    await logError("investor-dealflow", String((e as Error)?.message ?? e), { action: b.action }, user.id);
    return json({ error: "Something went wrong. Try again in a moment." }, 500);
  }
});

async function rolesOf(admin: SupabaseClient, uid: string): Promise<Set<string>> {
  const { data } = await admin.from("user_roles").select("role").eq("user_id", uid);
  return new Set(((data ?? []) as Any[]).map((r) => String(r.role)));
}

async function investorOf(admin: SupabaseClient, uid: string): Promise<Any> {
  const { data } = await admin.from("investor_profiles").select("*").eq("user_id", uid).maybeSingle();
  if (!data) throw new HttpError(403, "Your investor profile isn't approved yet.", "not_verified");
  return data;
}
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const thesisOf = (inv: Any): Thesis => ({
  sectors: list(inv.target_sectors), stages: list(inv.target_stages), geographies: list(inv.target_geographies),
  check_min: inv.check_size_min_usd ?? null, check_max: inv.check_size_max_usd ?? null,
});

// ── Founders who opted in, as anonymous cards with server-owned scores ────
async function founderCards(admin: SupabaseClient): Promise<(FounderCard & { user_id: string })[]> {
  const { data: fps } = await admin.from("founder_profiles")
    .select("id, user_id, sector, sub_vertical, stage, country, business_model, monthly_revenue_range, target_raise_usd, readiness_score")
    .eq("visible_to_investors", true).limit(500);
  const rows = (fps ?? []) as Any[];
  if (!rows.length) return [];
  const uids = rows.map((r) => r.user_id);
  const fids = rows.map((r) => r.id);
  const [dna, deck, sim] = await Promise.all([
    admin.from("agent0_sessions").select("user_id, score, created_at, agent0_reports(report_data)").in("user_id", uids).eq("status", "completed").order("created_at", { ascending: false }),
    admin.from("deck_reviews").select("user_id, health, created_at").in("user_id", uids).eq("status", "done").order("created_at", { ascending: false }),
    admin.from("simulation_sessions").select("founder_id, user_id, overall_score, updated_at").or(`founder_id.in.(${fids.join(",")}),user_id.in.(${uids.join(",")})`).eq("status", "completed"),
  ]);
  const firstBy = (xs: Any[], k: string) => { const m = new Map<string, Any>(); for (const x of xs) if (!m.has(x[k])) m.set(x[k], x); return m; };
  const dnaBy = firstBy((dna.data ?? []) as Any[], "user_id");
  const deckBy = firstBy((deck.data ?? []) as Any[], "user_id");
  const simBest = new Map<string, { score: number; at: string }>();
  for (const s of (sim.data ?? []) as Any[]) {
    const fp = rows.find((r) => r.id === s.founder_id || r.user_id === s.user_id);
    if (!fp || s.overall_score == null) continue;
    const cur = simBest.get(fp.user_id);
    if (!cur || Number(s.overall_score) > cur.score) simBest.set(fp.user_id, { score: Math.round(Number(s.overall_score)), at: s.updated_at });
  }
  return rows.map((r) => {
    const d = dnaBy.get(r.user_id);
    const report = (d?.agent0_reports as Any[] | undefined)?.[0]?.report_data ?? {};
    const proof = (Array.isArray(report.checklist) ? report.checklist : []).filter((c: Any) => c.status === "yes").map((c: Any) => String(c.label)).slice(0, 5);
    const dates = [d?.created_at, deckBy.get(r.user_id)?.created_at, simBest.get(r.user_id)?.at].filter(Boolean).sort();
    return {
      key: r.id, user_id: r.user_id, sector: r.sector, sub_vertical: r.sub_vertical, stage: r.stage, country: r.country,
      business_model: r.business_model, revenue: r.monthly_revenue_range, raise_usd: r.target_raise_usd ? Number(r.target_raise_usd) : null,
      readiness: r.readiness_score == null ? null : Math.round(Number(r.readiness_score)),
      dna_score: d?.score == null ? null : Math.round(Number(d.score)),
      deck_health: deckBy.get(r.user_id)?.health == null ? null : Math.round(Number(deckBy.get(r.user_id)!.health)),
      sim_best: simBest.get(r.user_id)?.score ?? null, proof, active_at: dates.at(-1) ?? null,
    };
  });
}

const publicCard = (c: FounderCard) => ({
  key: c.key, sector: c.sector, sub_vertical: c.sub_vertical, stage: stageLabel(c.stage), country: c.country, business_model: c.business_model,
  revenue: c.revenue, raise_usd: c.raise_usd, readiness: c.readiness, dna_score: c.dna_score, deck_health: c.deck_health, sim_best: c.sim_best,
  proof: c.proof, active_at: c.active_at,
});

async function weekUsed(admin: SupabaseClient, uid: string): Promise<number> {
  const { count } = await admin.from("intro_requests").select("id", { count: "exact", head: true })
    .eq("investor_user_id", uid).gte("created_at", new Date(Date.now() - 7 * 86400_000).toISOString());
  return count ?? 0;
}

async function dealflow(admin: SupabaseClient, uid: string, inv: Any, offset: number) {
  const cards = await founderCards(admin);
  const ranked = rankFounders(thesisOf(inv), cards);
  const { data: sent } = await admin.from("intro_requests").select("founder_user_id, status").eq("investor_user_id", uid);
  const sentBy = new Map(((sent ?? []) as Any[]).map((s) => [s.founder_user_id, s.status]));
  const byKey = new Map(cards.map((c) => [c.key, c.user_id]));
  const page = ranked.slice(Math.max(0, offset), Math.max(0, offset) + PAGE);
  return {
    total: ranked.length, opted_in: cards.length, offset, page_size: PAGE, intros_left: Math.max(0, INTROS_PER_WEEK - await weekUsed(admin, uid)),
    founders: page.map((r) => ({ ...publicCard(r.card), fit: r.score, reasons: r.reasons, requested: sentBy.get(byKey.get(r.card.key)) ?? null })),
  };
}

async function requestIntro(admin: SupabaseClient, uid: string, inv: Any, b: Any) {
  if (!inv.verified) throw new HttpError(403, "Your investor profile needs to be approved first.", "not_verified");
  const key = String(b.founder_key ?? "");
  const note = String(b.note ?? "").replace(/\s+/g, " ").trim().slice(0, 800);
  if (!UUID.test(key)) throw new HttpError(400, "Unknown founder");
  if (note.length < 10) throw new HttpError(400, "Say in a line or two why you'd like to meet.", "bad_note");
  if (await weekUsed(admin, uid) >= INTROS_PER_WEEK) throw new HttpError(429, `You've sent ${INTROS_PER_WEEK} intro requests this week. More next week.`, "limit");
  if (!(await allow(admin, { key: `intro:${uid}`, limit: 10, windowS: 3600 }))) throw new HttpError(429, "Too many requests in an hour. Try again later.", "limit");
  const { data: fp } = await admin.from("founder_profiles").select("user_id, visible_to_investors").eq("id", key).maybeSingle();
  if (!fp?.visible_to_investors) throw new HttpError(404, "This founder isn't open to investors right now.");
  const { error } = await admin.from("intro_requests").insert({ investor_user_id: uid, founder_user_id: fp.user_id, note });
  if (error) {
    if (/duplicate|unique/i.test(error.message)) throw new HttpError(409, "You've already asked this founder.", "duplicate");
    throw new Error(`intro: ${error.message}`);
  }
  const who = [inv.full_name, inv.firm_name].filter(Boolean).join(" at ") || "An investor";
  await admin.from("notifications").insert({
    user_id: fp.user_id, type: "intro", title: `${who} would like to meet you`,
    message: `${note.slice(0, 240)} — accept to share your name, startup and email, or decline. They see nothing until you accept.`,
    link: "/dashboard#intros", entity_type: "intro_request",
  });
  return { ok: true, intros_left: Math.max(0, INTROS_PER_WEEK - await weekUsed(admin, uid)) };
}

// ── Overview: fund entry, who's looking for them, requests sent ───────────
async function overview(admin: SupabaseClient, uid: string, inv: Any) {
  const listingId = inv.matched_listing_id as string | null;
  const [fund, sent] = await Promise.all([
    listingId ? admin.from("investors").select("id, slug, name, website, ticket_min_usd, ticket_max_usd, stages_focus, sectors_focus, countries_focus, application_url, open_to_pitches, confirmed_by_fund_at").eq("id", listingId).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("intro_requests").select("id, founder_user_id, note, status, founder_reply, created_at, responded_at").eq("investor_user_id", uid).order("created_at", { ascending: false }).limit(50),
  ]);
  // Founders who accepted: now they can be named.
  const accepted = ((sent.data ?? []) as Any[]).filter((s) => s.status === "accepted").map((s) => s.founder_user_id);
  const named = new Map<string, Any>();
  if (accepted.length) {
    const [{ data: fps }, { data: profs }] = await Promise.all([
      admin.from("founder_profiles").select("user_id, full_name, startup_name, website, sector, stage, country").in("user_id", accepted),
      admin.from("profiles").select("id, email").in("id", accepted),
    ]);
    const emails = new Map(((profs ?? []) as Any[]).map((p) => [p.id, p.email]));
    for (const f of (fps ?? []) as Any[]) named.set(f.user_id, { ...f, email: emails.get(f.user_id) ?? null });
  }
  let looking = null;
  if (listingId && inv.listing_claim_status === "approved") {
    const since = new Date(Date.now() - 90 * 86400_000).toISOString();
    const [runs, tracker, contacted] = await Promise.all([
      admin.from("investor_agent_runs").select("user_id").contains("investor_ids", [listingId]).gte("created_at", since),
      admin.from("crm_investors").select("id", { count: "exact", head: true }).eq("investor_listing_id", listingId),
      admin.from("investor_agent_notes").select("id", { count: "exact", head: true }).eq("investor_id", listingId).in("status", ["contacted", "replied", "meeting"]),
    ]);
    looking = {
      matched: new Set(((runs.data ?? []) as Any[]).map((r) => r.user_id)).size,
      tracking: tracker.count ?? 0, reached_out: contacted.count ?? 0,
    };
  }
  return {
    profile: { full_name: inv.full_name, firm_name: inv.firm_name, verified: !!inv.verified },
    claim: { status: inv.listing_claim_status ?? null, fund: fund.data ?? null },
    looking,
    intros_left: Math.max(0, INTROS_PER_WEEK - await weekUsed(admin, uid)),
    sent: ((sent.data ?? []) as Any[]).map((s) => ({
      id: s.id, note: s.note, status: s.status, reply: s.status === "accepted" ? s.founder_reply : null, created_at: s.created_at, responded_at: s.responded_at,
      founder: s.status === "accepted" ? named.get(s.founder_user_id) ?? null : null,
    })),
  };
}

async function searchFunds(admin: SupabaseClient, q: string) {
  const term = q.replace(/[%_,()]/g, " ").trim().slice(0, 60);
  if (term.length < 2) return { funds: [] };
  const { data } = await admin.from("investors").select("id, name, website, hq_country, investor_type, claimed_by").ilike("name", `%${term}%`).eq("is_active", true).order("name").limit(8);
  return { funds: ((data ?? []) as Any[]).map((f) => ({ id: f.id, name: f.name, website: f.website, hq_country: f.hq_country, type: f.investor_type, claimed: !!f.claimed_by })) };
}

async function claim(admin: SupabaseClient, uid: string, email: string, inv: Any, listingId: string) {
  if (!UUID.test(listingId)) throw new HttpError(400, "Pick your fund from the list.");
  if (inv.listing_claim_status === "approved" && inv.matched_listing_id) throw new HttpError(409, "You've already claimed your fund.");
  const { data: fund } = await admin.from("investors").select("id, name, website, domain, claimed_by").eq("id", listingId).maybeSingle();
  if (!fund) throw new HttpError(404, "We couldn't find that fund.");
  if (fund.claimed_by && fund.claimed_by !== uid) throw new HttpError(409, "Someone from this fund has already claimed it. Ask them, or write to us.");
  const auto = domainMatches(email, fund.website, fund.domain);
  await admin.from("investor_profiles").update({ matched_listing_id: listingId, listing_claim_status: auto ? "approved" : "pending" }).eq("user_id", uid);
  if (auto) await admin.from("investors").update({ claimed_by: uid }).eq("id", listingId);
  return { status: auto ? "approved" : "pending", fund: { id: fund.id, name: fund.name } };
}

const nums = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n < 1e10 ? Math.round(n) : null; };
async function updateFund(admin: SupabaseClient, uid: string, inv: Any, b: Any) {
  if (inv.listing_claim_status !== "approved" || !inv.matched_listing_id) throw new HttpError(403, "Claim your fund first.", "not_claimed");
  const min = nums(b.ticket_min_usd), max = nums(b.ticket_max_usd);
  if (min && max && min > max) throw new HttpError(400, "The smallest cheque is bigger than the largest.");
  const apply = String(b.application_url ?? "").trim().slice(0, 300);
  if (apply && !/^https?:\/\/[^\s]+\.[^\s]+/i.test(apply)) throw new HttpError(400, "The pitch link should start with https://");
  const patch = {
    ticket_min_usd: min, ticket_max_usd: max, ticket_display: null,
    stages_focus: list(b.stages).filter((s) => STAGE_WORDS.includes(s)),
    sectors_focus: list(b.sectors).map((s) => s.slice(0, 40)).slice(0, 12),
    countries_focus: list(b.countries).filter((c) => AFRICA_CODES.includes(c)).slice(0, 30),
    application_url: apply || null,
    open_to_pitches: b.open_to_pitches === false ? false : true,
    confirmed_by_fund_at: new Date().toISOString(), claimed_by: uid,
  };
  const { error } = await admin.from("investors").update(patch).eq("id", inv.matched_listing_id);
  if (error) throw new Error(`fund: ${error.message}`);
  const contact = String(b.contact_email ?? "").trim().toLowerCase();
  if (contact) {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(contact)) throw new HttpError(400, "That contact email doesn't look right.");
    await admin.from("investor_contacts").delete().eq("investor_id", inv.matched_listing_id).eq("source", "fund");
    await admin.from("investor_contacts").insert({ investor_id: inv.matched_listing_id, contact_name: String(b.contact_name ?? "").trim().slice(0, 80) || "Pitches", title: String(b.contact_title ?? "").trim().slice(0, 80) || null, email: contact, source: "fund" });
  }
  return { ok: true };
}

// ── Founders: requests they received ──────────────────────────────────────
async function incoming(admin: SupabaseClient, uid: string) {
  const { data } = await admin.from("intro_requests").select("id, investor_user_id, note, status, founder_reply, created_at").eq("founder_user_id", uid).order("created_at", { ascending: false }).limit(30);
  const rows = (data ?? []) as Any[];
  if (!rows.length) return { requests: [] };
  const { data: invs } = await admin.from("investor_profiles").select("user_id, full_name, firm_name, title, linkedin_url, website, verified, matched_listing_id, listing_claim_status").in("user_id", rows.map((r) => r.investor_user_id));
  const byUser = new Map(((invs ?? []) as Any[]).map((i) => [i.user_id, i]));
  const listings = ((invs ?? []) as Any[]).filter((i) => i.listing_claim_status === "approved" && i.matched_listing_id).map((i) => i.matched_listing_id);
  const { data: funds } = listings.length ? await admin.from("investors").select("id, slug").in("id", listings) : { data: [] };
  const slugs = new Map(((funds ?? []) as Any[]).map((f) => [f.id, f.slug]));
  return {
    requests: rows.map((r) => {
      const i = byUser.get(r.investor_user_id) ?? {};
      return {
        id: r.id, note: r.note, status: r.status, reply: r.founder_reply, created_at: r.created_at,
        investor: { name: i.full_name ?? null, firm: i.firm_name ?? null, title: i.title ?? null, linkedin: i.linkedin_url ?? null, website: i.website ?? null,
          verified: !!i.verified, fund_slug: i.listing_claim_status === "approved" ? slugs.get(i.matched_listing_id) ?? null : null },
      };
    }),
  };
}

async function respond(admin: SupabaseClient, uid: string, b: Any) {
  const id = String(b.id ?? "");
  if (!UUID.test(id)) throw new HttpError(400, "Unknown request");
  const accept = b.accept === true;
  const reply = String(b.reply ?? "").replace(/\s+/g, " ").trim().slice(0, 800) || null;
  const { data: row } = await admin.from("intro_requests").select("id, investor_user_id, status").eq("id", id).eq("founder_user_id", uid).maybeSingle();
  if (!row) throw new HttpError(404, "We couldn't find that request.");
  if (row.status !== "pending") throw new HttpError(409, "You've already answered this one.");
  await admin.from("intro_requests").update({ status: accept ? "accepted" : "declined", founder_reply: reply, responded_at: new Date().toISOString() }).eq("id", id);
  if (accept) {
    const { data: fp } = await admin.from("founder_profiles").select("full_name, startup_name").eq("user_id", uid).maybeSingle();
    await admin.from("notifications").insert({
      user_id: row.investor_user_id, type: "intro", title: `${fp?.startup_name || fp?.full_name || "A founder"} accepted your intro request`,
      message: `${reply ? `${reply.slice(0, 240)} — ` : ""}Their name and email are now on your dashboard.`, link: "/investor/dashboard#intros", entity_type: "intro_request",
    });
  }
  return { ok: true, status: accept ? "accepted" : "declined" };
}

// ── Admin: fund claims that need a check ──────────────────────────────────
async function claims(admin: SupabaseClient) {
  const { data } = await admin.from("investor_profiles").select("user_id, full_name, firm_name, website, matched_listing_id, listing_claim_status").eq("listing_claim_status", "pending").limit(50);
  const rows = (data ?? []) as Any[];
  const ids = rows.map((r) => r.matched_listing_id).filter(Boolean);
  const [{ data: funds }, { data: profs }] = await Promise.all([
    ids.length ? admin.from("investors").select("id, name, website").in("id", ids) : Promise.resolve({ data: [] }),
    rows.length ? admin.from("profiles").select("id, email").in("id", rows.map((r) => r.user_id)) : Promise.resolve({ data: [] }),
  ]);
  const f = new Map(((funds ?? []) as Any[]).map((x) => [x.id, x]));
  const e = new Map(((profs ?? []) as Any[]).map((x) => [x.id, x.email]));
  return { claims: rows.map((r) => ({ user_id: r.user_id, name: r.full_name, firm: r.firm_name, website: r.website, email: e.get(r.user_id) ?? null, fund: f.get(r.matched_listing_id) ?? null })) };
}

async function decideClaim(admin: SupabaseClient, b: Any) {
  const uid = String(b.user_id ?? "");
  if (!UUID.test(uid)) throw new HttpError(400, "Unknown claim");
  const { data: inv } = await admin.from("investor_profiles").select("matched_listing_id, listing_claim_status").eq("user_id", uid).maybeSingle();
  if (!inv?.matched_listing_id || inv.listing_claim_status !== "pending") throw new HttpError(404, "No pending claim");
  const approve = b.approve === true;
  await admin.from("investor_profiles").update({ listing_claim_status: approve ? "approved" : "rejected" }).eq("user_id", uid);
  if (approve) await admin.from("investors").update({ claimed_by: uid }).eq("id", inv.matched_listing_id);
  await admin.from("notifications").insert({
    user_id: uid, type: "application", title: approve ? "Your fund claim is approved" : "We couldn't confirm your fund claim",
    message: approve ? "You can now correct your fund's details. Founders will see \"Confirmed by the fund\"." : "Write to us from your fund email and we'll check again.",
    link: "/investor/dashboard",
  });
  return { ok: true };
}

/** Test investor accounts (Admin › Users) look around but never reach founders or claim funds. */
async function notTest(admin: SupabaseClient, uid: string) {
  const { data } = await admin.rpc("is_test_account", { _uid: uid });
  if (data === true) throw new HttpError(403, "This is a test account: it can look around, but can't contact founders or claim a fund.");
}
