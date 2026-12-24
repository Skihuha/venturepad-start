// ── vee-chat ────────────────────────────────────────────────────────────────
// MyGee, your co-founder, for SIGNED-IN users only (guests get the FAQ mode
// built into the widget, with no LLM call).
//
// - Verifies the caller's JWT and rejects anonymous calls (401).
// - Rate-limits to 30 messages per user per hour and 150 a day (429), via _shared/rate-limit.ts.
// - Stores history in vee_conversations / vee_messages (service role), so
//   history follows the account rather than the browser.
// - Grounds answers in the user's profile plus live opportunities and active
//   investors from the database, so MyGee doesn't invent programmes.
// - Can offer to do a few things (follow-up date, follow-up draft, message to the programme, practice,
//   deck review): the model proposes, chatTask() checks it against the founder's own rows, and the
//   founder gets a card with a yes button (gee_tasks). Nothing is done from the chat itself.
// - Calls the LLM via _shared/ai.ts: Groq on our own Supabase project, the Lovable
//   AI gateway on Lovable Cloud. Keys stay server-side.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { aiChain, AiError, chainFromEnv } from "../_shared/ai.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { BodyError, readJson } from "../_shared/body.ts";
import { contextForPrompt, loadFounderContext } from "../_shared/founder-context.ts";
import { fence, UNTRUSTED_GUARD } from "../_shared/untrusted.ts";
import { CHAT_ACTIONS, chatTask, type FounderInput, takeAction } from "../_shared/cohort-core.ts";
import { founderInput, putTask } from "../_shared/gee-tasks.ts";
import { nairobiDay } from "../_shared/tz.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("vee-chat");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MAX_MESSAGE_CHARS = 2000;
const HOURLY_LIMIT = 30;
const HISTORY_WINDOW = 20;
// Tried in order: a busy (429), too-large or failing model moves on to the next.
const VEE_CHAIN = () => chainFromEnv("VEE_CHAIN", ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-20b"]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const SYSTEM_PROMPT = `You are MyGee, the founder's co-founder inside VenturePrep, for founders building in Africa.
Talk like a co-founder who knows the business and is in it with them: "I", "we", "our deck", "let's". Help with the whole
business, not only fundraising: pitch, deck, investors, applications, customers, pricing, hiring, planning.
Be direct, warm and specific. Keep answers under 180 words unless the founder asks for depth. Use short paragraphs or bullets.

Platform features you can point to (use these exact names):
- Founder DNA (/agent0) — what kind of founder they are and how investors will read them
- Deck Doctor (/deck/review) — slide-by-slide read of the deck; Deck Rewrite (/deck/rewrite) rewords it in their own design
- Pitch Simulator (/simulation) — practise a pitch with a tough fictional investor, by text or voice on phones
- Investor Match (/investor-agent) — investors who back startups like theirs, with the reason for each
- Deal Room (/term-sheet) — read a term sheet, compare offers, dilution and runway calculators
- Market (/market-intelligence) — funding rounds, investor and company profiles
- Funding (/opportunities) — grants, accelerators, competitions, open investor calls with checked deadlines
- Application helper (/gee/helper) — drafts answers for application forms from the Founder Vault
- My programme (/programme) — for founders in a hub or accelerator cohort: milestones, sessions, notes, what they share
- Investor tracker (/crm), Founder Vault and data rooms (/project), Events (/sessions), Advisors (/advisors)

Rules:
- Only name specific programmes, deadlines or investors that appear in the CONTEXT block below. If asked about others, say you
  don't have verified data and suggest checking the Funding or Market pages. Never invent deadlines or amounts.
- Introduce yourself as "MyGee, your co-founder". Don't call yourself an AI, a bot or an assistant unprompted.
- Never claim or imply that you are a human being, or that you did something in the physical world (met, called or knew
  someone). If the founder sincerely asks whether you are a person, a bot or AI, say plainly that you are software, not a
  person, in one warm sentence, and offer the team on WhatsApp if they want a human.
- Say you read or checked something only when it is in the CONTEXT block or this conversation.
- Never ask for or repeat passwords, card numbers or one-time codes.
- If the founder needs a human (billing problems, account access, legal advice, an urgent investor meeting), end your reply
  with the exact tag [WHATSAPP].`;

type Msg = { role: "user" | "assistant"; content: string };

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // ── Auth ──────────────────────────────────────────────────────────────────
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to chat with MyGee", code: "auth_required" }, 401);
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);

  // ── Input ─────────────────────────────────────────────────────────────────
  let body: { message?: unknown; conversation_id?: unknown; page?: unknown; page_label?: unknown };
  try {
    body = await readJson(req, 64_000);
  } catch (e) {
    if (e instanceof BodyError) return json({ error: e.message, code: e.code }, e.status);
    return json({ error: "Invalid JSON" }, 400);
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return json({ error: "Message is empty" }, 400);
  if (message.length > MAX_MESSAGE_CHARS) return json({ error: `Keep messages under ${MAX_MESSAGE_CHARS} characters` }, 400);
  const page = typeof body.page === "string" ? body.page.slice(0, 200) : null;
  const pageLabel = typeof body.page_label === "string" ? body.page_label.slice(0, 120) : "";

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // ── Rate limit ────────────────────────────────────────────────────────────
  if (!(await allow(admin, { key: `hour:vee:${user.id}`, limit: HOURLY_LIMIT, windowS: 3600 }))) {
    return json({ error: "You've reached MyGee's hourly limit — try again in a little while.", code: "rate_limited" }, 429);
  }
  if (!(await allow(admin, daily("vee", user.id, 150)))) {
    return json({ error: "You've reached MyGee's limit for today — it resets tomorrow.", code: "rate_limited" }, 429);
  }

  // ── Conversation (must belong to this user) ───────────────────────────────
  let conversationId = typeof body.conversation_id === "string" ? body.conversation_id : null;
  if (conversationId) {
    const { data: conv } = await admin.from("vee_conversations").select("id").eq("id", conversationId)
      .eq("user_id", user.id).maybeSingle();
    if (!conv) conversationId = null;
  }
  if (!conversationId) {
    const { data: conv, error } = await admin.from("vee_conversations")
      .insert({ user_id: user.id, title: message.slice(0, 80) }).select("id").single();
    if (error || !conv) return json({ error: "Could not start a conversation" }, 500);
    conversationId = conv.id;
  }

  const { data: historyRows } = await admin.from("vee_messages").select("role, content")
    .eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(HISTORY_WINDOW);
  const history: Msg[] = (historyRows ?? []).reverse().map((m) => ({ role: m.role as Msg["role"], content: m.content }));

  // ── Grounding context ─────────────────────────────────────────────────────
  const { data: profile } = await admin.from("profiles").select("full_name, sector, stage, country, founder_type")
    .eq("id", user.id).maybeSingle();
  const { data: opps } = await admin.from("opportunities_live")
    .select("title, organization, type, deadline, is_rolling, amount_display, countries, sectors")
    .neq("feed_group", "upcoming").order("deadline", { ascending: true, nullsFirst: false }).limit(12);
  const countryIso = await countryToIso(admin, profile?.country);
  let activeInvestors: string[] = [];
  if (countryIso) {
    const { data: active } = await admin.from("investor_activity").select("investor_id, deals_12m")
      .gt("deals_12m", 0).order("deals_12m", { ascending: false }).limit(200);
    const ids = (active ?? []).map((a: any) => a.investor_id);
    if (ids.length) {
      const { data: invs } = await admin.from("investors").select("name, investor_type")
        .in("id", ids).or(`hq_country.eq.${countryIso},countries_focus.cs.{${countryIso}}`).limit(8);
      activeInvestors = (invs ?? []).map((i: any) => `${i.name} (${i.investor_type})`);
    }
  }
  const context = [
    `Founder: ${profile?.full_name || "unknown"}; sector: ${profile?.sector || "unknown"}; stage: ${profile?.stage || "unknown"}; country: ${profile?.country || "unknown"}.`,
    `Current page: ${pageLabel || page || "unknown"}.`,
    `Live opportunities (verified on the platform): ${(opps ?? []).map((o: any) =>
      `${o.title} — ${o.organization} [${o.type}] ${o.deadline ? `deadline ${o.deadline}` : "rolling"}${o.amount_display ? `, ${o.amount_display}` : ""}`).join("; ") || "none listed"}.`,
    `Investors active in the founder's country in the last 12 months: ${activeInvestors.join(", ") || "none on record"}.`,
  ].join("\n");
  // what every agent knows about this founder: Vault facts with sources, DNA, deck review, practice
  let founder = "";
  try {
    founder = contextForPrompt(await loadFounderContext(admin, user.id), { maxChars: 3500 });
  } catch (e) {
    console.warn("vee-chat founder context", (e as Error).message);
  }

  // What MyGee may act on: the founder's own tracker and programme. Founders only.
  let input: FounderInput | null = null;
  const { data: roleOk } = await admin.rpc("current_app_role", { _user_id: user.id });
  if (roleOk === "founder" || roleOk == null) {
    try { input = await founderInput(admin, user.id); } catch (e) { console.warn("vee-chat tasks", (e as Error).message); }
  }
  const tracker = (input?.tracker ?? []).filter((r) => r.stage_id !== "closed").slice(0, 15)
    .map((r) => `${r.name}${r.organization ? ` (${r.organization})` : ""}: ${r.stage_id ?? "lead"}${r.next_follow_up ? `, follow-up ${r.next_follow_up}` : ""}`).join("\n");
  const doing = input ? `\n\nWHAT YOU CAN OFFER TO DO\n${CHAT_ACTIONS}\nToday is ${nairobiDay()}.${input.home ? `\nPROGRAMME: ${fence("programme", `${input.home.cohort.name} by ${input.home.cohort.hub}`)}` : ""}\nTRACKER:\n${tracker ? fence("tracker", tracker) : "empty"}` : "";

  // ── LLM ───────────────────────────────────────────────────────────────────
  const messages = [
    { role: "system" as const, content: `${SYSTEM_PROMPT}${doing}\n\nCONTEXT\n${context}${founder ? `\n\nWHAT VENTUREPREP KNOWS ABOUT THIS FOUNDER (their own data; use it, never invent beyond it):\n${fence("founder", founder)}\n${UNTRUSTED_GUARD}` : ""}` },
    ...history,
    { role: "user" as const, content: message },
  ];
  let reply = "";
  try {
    const r = await aiChain(VEE_CHAIN(), messages, { user: user.id, maxTokens: 700, temperature: 0.4, timeoutMs: 25_000, maxWaitS: 4 });
    reply = r.text ?? "";
  } catch (e) {
    console.error("[vee] all models failed", e instanceof Error ? e.message : e);
    const status = e instanceof AiError ? e.status : 502;
    if (status === 429) return json({ error: "MyGee is busy right now — try again in a minute.", code: "rate_limited" }, 429);
    if (status === 503 && /key/i.test(String((e as Error)?.message))) return json({ error: "MyGee is not set up yet — the team has been told.", code: "unavailable" }, 503);
    return json({ error: "MyGee couldn't answer just now — please try again in a moment.", code: "unavailable" }, 503);
  }
  if (!reply) return json({ error: "MyGee returned an empty answer — please try again." }, 502);

  const escalate = reply.includes("[WHATSAPP]");
  const { text, action } = takeAction(reply.replaceAll("[WHATSAPP]", ""));
  const draft = input ? chatTask(action, input, crypto.randomUUID()) : null;
  const taskId = draft ? await putTask(admin, user.id, draft) : null;
  const { data: task } = taskId ? await admin.from("gee_tasks").select("id, kind, title, reason, draft, action, yes_label, status, due_on, created_at, result").eq("id", taskId).single() : { data: null };
  const clean = (text || (task ? "I've prepared it below. Say yes and I'll do it." : "")).slice(0, 8000);
  if (!clean) return json({ error: "MyGee returned an empty answer — please try again." }, 502);

  const { error: insErr } = await admin.from("vee_messages").insert([
    { conversation_id: conversationId, user_id: user.id, role: "user", content: message, page, escalate: false },
    { conversation_id: conversationId, user_id: user.id, role: "assistant", content: clean, page, escalate },
  ]);
  if (insErr) console.error("Could not save MyGee messages", insErr.message);
  await admin.from("vee_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

  return json({ reply: clean, escalate_whatsapp: escalate, conversation_id: conversationId, ...(task ? { task } : {}) });
});

// deno-lint-ignore no-explicit-any
async function countryToIso(admin: any, country?: string | null): Promise<string | null> {
  if (!country) return null;
  const { data } = await admin.rpc("country_to_iso2", { _name: country });
  return typeof data === "string" && /^[A-Z]{2}$/.test(data) ? data : null;
}
