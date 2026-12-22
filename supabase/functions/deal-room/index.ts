// ── deal-room: the Deal Room's AI ────────────────────────────────────
// Signed-in founders only; JSON in/out. Replaces the old Python /specialized-agents
// route. The AI reads documents and writes words; all money maths happens in the app.
//   review          {deal_id, text, source_name?}  read a term sheet / SAFE / offer:
//                   terms, clause-by-clause explanation, one-line summary. Saved as a
//                   new version of the deal. 8 credits (a new version of the same deal: 4).
//   counter         {deal_id, asks, tone}          a short counter-proposal email. 1 credit.
//   practice_start  {deal_id, asks}                negotiation practice with the investor. 4 credits.
//   practice_turn   {practice_id, message}         the investor's reply (max 14 founder turns).
//   practice_end    {practice_id}                  coaching debrief (saved).
// One use of the package (or old credits) is taken up front and refunded if the AI can't answer.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { aiChat, AiError } from "../_shared/ai.ts";
import { withErrorCode } from "../_shared/respond.ts";
import {
  cleanExtracted, counterPrompt, DEBRIEF_PROMPT, EXTRACT_SYSTEM, extractPrompt, investorSystem, parseJson, type Ask,
} from "../_shared/deal-core.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("deal-room");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const COST = { review: 8, review_again: 4, counter: 1, practice: 4 };
const MAX_TEXT = 60_000;
const MAX_TURNS = 14;

class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to use the Deal Room", code: "auth_required" }, 401);
  const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });

  try {
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "review": return json(await review(admin, user.id, body));
      case "counter": return json(await counter(admin, user.id, body));
      case "practice_start": return json(await practiceStart(admin, user.id, body));
      case "practice_turn": return json(await practiceTurn(admin, user.id, body));
      case "practice_end": return json(await practiceEnd(admin, user.id, body));
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    if (e instanceof AiError) {
      console.error("[deal-room] AI:", e.message);
      return json({ error: "The AI is busy right now — nothing was charged. Try again in a minute.", code: "ai_unavailable" }, 503);
    }
    console.error("[deal-room]", e);
    return json({ error: "Something went wrong. Nothing was charged." }, 500);
  }
});

async function ownDeal(admin: SupabaseClient, userId: string, id: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Pick a deal first", "bad_request");
  const { data } = await admin.from("deal_files").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!data) throw new HttpError(404, "Deal not found", "not_found");
  return data;
}

/** Charge, run, refund on failure. */
async function charged<T>(admin: SupabaseClient, userId: string, feature: string, cost: number, run: () => Promise<T>): Promise<T> {
  // credits slow people down; these stop a script looping on a large balance
  if (!(await allow(admin, { key: `hour:deal-room:${userId}`, limit: 20, windowS: 3600 }, daily("deal-room", userId, 60)))) {
    throw new HttpError(429, "You've run a lot of checks in a short time. Try again in an hour.", "rate_limited");
  }
  const { error } = await admin.rpc("sim_spend_credits", { _user: userId, _feature: feature, _cost: cost });
  if (error) {
    if (/insufficient_credits/.test(error.message)) throw new HttpError(402, "You've used what your package includes for this. Get Day Access (KES 100) or a Deal Pack on the Packages page.", "insufficient_credits");
    throw new HttpError(500, "Couldn't start — nothing was charged");
  }
  try {
    return await run();
  } catch (e) {
    await admin.rpc("sim_refund_credits", { _user: userId, _feature: feature, _cost: cost, _reason: "AI unavailable" });
    if (e instanceof HttpError || e instanceof AiError) throw e;
    throw new AiError((e as Error).message, 503);
  }
}

async function ai(messages: Array<{ role: "system" | "user" | "assistant"; content: string }>, maxTokens: number, temperature = 0) {
  const { text } = await aiChat(messages, { maxTokens, temperature, timeoutMs: 60_000 });
  const parsed = parseJson(text);
  if (!parsed) throw new AiError("unreadable AI reply", 503);
  return parsed as Record<string, unknown>;
}

// ── review ───────────────────────────────────────────────────────────────────
async function review(admin: SupabaseClient, userId: string, body: any) {
  const deal = await ownDeal(admin, userId, body.deal_id);
  const text = typeof body.text === "string" ? body.text.replace(/\u0000/g, "").trim() : "";
  if (text.length < 120) throw new HttpError(400, "That's too short to be a term sheet — paste the full text or upload the document.", "empty");
  if (text.length > MAX_TEXT) throw new HttpError(400, "That document is too long (over 60,000 characters). Upload just the term sheet.", "too_long");
  const again = deal.latest_version > 0;
  return await charged(admin, userId, "deal_review", again ? COST.review_again : COST.review, async () => {
    const raw = await ai([{ role: "system", content: EXTRACT_SYSTEM }, { role: "user", content: extractPrompt(text) }], 3500);
    const x = cleanExtracted(raw);
    const version = deal.latest_version + 1;
    const { error } = await admin.from("deal_file_versions").insert({
      deal_id: deal.id, user_id: userId, version, source_name: String(body.source_name ?? "").slice(0, 200) || null,
      source_text: text, terms: x.terms, clauses: x.clauses, summary: x.summary || null, missing: x.missing,
    });
    if (error) throw new HttpError(500, "Couldn't save the review");
    // The founder's earlier edits win for anything this version doesn't state.
    const merged: Record<string, unknown> = { ...(deal.terms ?? {}) };
    for (const [k, v] of Object.entries(x.terms)) if (v !== null && v !== undefined) merged[k] = v;
    const patch: Record<string, unknown> = { terms: merged, latest_version: version };
    if (!deal.investor_name && x.terms.investor_name) patch.investor_name = x.terms.investor_name;
    await admin.from("deal_files").update(patch).eq("id", deal.id);
    return { version, terms: merged, read: x.terms, clauses: x.clauses, summary: x.summary, missing: x.missing, charged: again ? COST.review_again : COST.review };
  });
}

// ── counter email ────────────────────────────────────────────────────────────
function cleanAsks(raw: unknown): Ask[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 5).map((a: any) => ({
    title: String(a?.title ?? "").slice(0, 80), value: String(a?.value ?? "").slice(0, 120),
    ask: String(a?.ask ?? "").slice(0, 300), trade: String(a?.trade ?? "").slice(0, 300),
  })).filter((a) => a.title);
}

async function counter(admin: SupabaseClient, userId: string, body: any) {
  const deal = await ownDeal(admin, userId, body.deal_id);
  const asks = cleanAsks(body.asks);
  if (!asks.length) throw new HttpError(400, "Pick at least one term to raise", "bad_request");
  const { data: fp } = await admin.from("founder_profiles").select("full_name, startup_name").eq("user_id", userId).maybeSingle();
  return await charged(admin, userId, "deal_counter", COST.counter, async () => {
    const r = await ai([{ role: "user", content: counterPrompt({
      investor: deal.investor_name ?? "", founder: fp?.full_name ?? "", company: fp?.startup_name ?? "", asks, tone: body.tone === "firm" ? "firm" : "warm",
    }) }], 900, 0.5);
    const subject = String(r.subject ?? "").slice(0, 160), emailBody = String(r.body ?? "").slice(0, 3000);
    if (!emailBody) throw new AiError("empty email", 503);
    return { subject, body: emailBody };
  });
}

// ── negotiation practice ─────────────────────────────────────────────────────
function termsLine(t: Record<string, any>): string {
  const bits = [t.instrument, t.amount && `${t.currency ?? "USD"} ${t.amount}`, t.pre_money && `pre-money ${t.pre_money}`,
    t.valuation_cap && `cap ${t.valuation_cap}`, t.discount_pct && `${t.discount_pct}% discount`, t.option_pool_pct && `${t.option_pool_pct}% pool${t.pool_pre_money ? " (pre-money)" : ""}`,
    t.liq_pref_multiple && `${t.liq_pref_multiple}x ${t.participating ? "participating" : "non-participating"} preference`,
    t.anti_dilution && `${t.anti_dilution} anti-dilution`, t.board_investor != null && `${t.board_investor} investor board seats`];
  return bits.filter(Boolean).join(", ") || "standard early-stage terms";
}

async function practiceStart(admin: SupabaseClient, userId: string, body: any) {
  const deal = await ownDeal(admin, userId, body.deal_id);
  const asks = cleanAsks(body.asks);
  const investor = deal.investor_name || "the investor";
  return await charged(admin, userId, "deal_practice", COST.practice, async () => {
    const sys = investorSystem({ investor, terms: termsLine(deal.terms ?? {}), asks });
    const r = await ai([{ role: "system", content: sys }, { role: "user", content: "(The call starts. Greet the founder and ask what they wanted to discuss about the terms.)" }], 300, 0.6);
    const opening = String(r.reply ?? "").slice(0, 800) || "Thanks for making time. What did you want to talk through on the terms?";
    const { data, error } = await admin.from("deal_practice").insert({
      deal_id: deal.id, user_id: userId, investor, asks, messages: [{ role: "investor", content: opening }],
    }).select("id, investor, asks, messages").single();
    if (error) throw new HttpError(500, "Couldn't start the practice call");
    return data;
  });
}

async function ownPractice(admin: SupabaseClient, userId: string, id: unknown) {
  if (typeof id !== "string") throw new HttpError(400, "No practice call", "bad_request");
  const { data } = await admin.from("deal_practice").select("*, deal_files(terms)").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!data) throw new HttpError(404, "Practice call not found", "not_found");
  return data as any;
}

async function practiceTurn(admin: SupabaseClient, userId: string, body: any) {
  const p = await ownPractice(admin, userId, body.practice_id);
  if (p.debrief) throw new HttpError(409, "This call has ended — start a new one.", "ended");
  const message = String(body.message ?? "").trim().slice(0, 2000);
  if (!message) throw new HttpError(400, "Say something first", "empty");
  const messages = [...(p.messages ?? []), { role: "founder", content: message }];
  if (messages.filter((m: any) => m.role === "founder").length > MAX_TURNS) throw new HttpError(409, "That's a long call — end it to get your feedback.", "ended");
  const sys = investorSystem({ investor: p.investor, terms: termsLine(p.deal_files?.terms ?? {}), asks: p.asks ?? [] });
  const r = await ai([{ role: "system", content: sys }, ...messages.map((m: any) => ({ role: m.role === "investor" ? "assistant" as const : "user" as const, content: m.content }))], 350, 0.6);
  const reply = String(r.reply ?? "").slice(0, 1000);
  if (!reply) throw new AiError("empty reply", 503); // the founder's line isn't saved, so they can resend
  const conceded = String(r.conceded ?? "").slice(0, 120);
  messages.push({ role: "investor", content: reply, ...(conceded ? { conceded } : {}) });
  await admin.from("deal_practice").update({ messages, updated_at: new Date().toISOString() }).eq("id", p.id);
  return { messages };
}

async function practiceEnd(admin: SupabaseClient, userId: string, body: any) {
  const p = await ownPractice(admin, userId, body.practice_id);
  if (p.debrief) return { debrief: p.debrief, messages: p.messages };
  if ((p.messages ?? []).filter((m: any) => m.role === "founder").length === 0) throw new HttpError(400, "Say something in the call first", "empty");
  const transcript = (p.messages ?? []).map((m: any) => `${m.role === "investor" ? "INVESTOR" : "FOUNDER"}: ${m.content}`).join("\n");
  const r = await ai([{ role: "user", content: `Negotiation transcript:\n${transcript}\n\nThe founder wanted to negotiate: ${(p.asks ?? []).map((a: Ask) => a.title).join(", ")}.\n${DEBRIEF_PROMPT}` }], 700);
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 240)).filter(Boolean).slice(0, 3) : []);
  const debrief = {
    score: Math.max(1, Math.min(10, Math.round(Number(r.score) || 5))),
    went_well: list(r.went_well), improve: list(r.improve), agreed: list(r.agreed), next_line: String(r.next_line ?? "").slice(0, 300),
  };
  await admin.from("deal_practice").update({ debrief, updated_at: new Date().toISOString() }).eq("id", p.id);
  return { debrief, messages: p.messages };
}
