// ── vee-chat ────────────────────────────────────────────────────────────────
// Vee, the AI co-founder, for SIGNED-IN users only (guests get the FAQ mode
// built into the widget, with no LLM call).
//
// - Verifies the caller's JWT and rejects anonymous calls (401).
// - Rate-limits to 30 messages per user per hour (429).
// - Stores history in vee_conversations / vee_messages (service role), so
//   history follows the account rather than the browser.
// - Grounds answers in the user's profile plus live opportunities and active
//   investors from the database, so Vee doesn't invent programmes.
// - Calls the LLM through the Lovable AI gateway (LOVABLE_API_KEY stays server-side).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MAX_MESSAGE_CHARS = 2000;
const HOURLY_LIMIT = 30;
const HISTORY_WINDOW = 20;
const MODEL = Deno.env.get("VEE_MODEL") ?? "google/gemini-2.5-flash";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const SYSTEM_PROMPT = `You are Vee, the AI co-founder inside VenturePrep — a platform that gets African founders investor-ready.
Be direct, warm and specific. Keep answers under 180 words unless the founder asks for depth. Use short paragraphs or bullets.

Platform features you can point to (use these exact names):
- Agent 0 · Founder DNA (/agent0) — founder profile assessment
- Deck Master (/deck/build) — deck review and building
- Investor Simulation (/simulation) — practise a pitch with a tough simulated VC
- Pitch Master (/pitch) — delivery coaching
- Market Intelligence (/market-intelligence) — deals, investor profiles and activity, map
- Opportunities (/opportunities) — grants, accelerators, competitions, open investor calls with checked deadlines
- Investor CRM (/crm), Founder Vault (/project), Toolbox (/toolbox), Advisors (/advisors)

Rules:
- Only name specific programmes, deadlines or investors that appear in the CONTEXT block below. If asked about others, say you
  don't have verified data and suggest checking the Opportunities or Market Intelligence pages. Never invent deadlines or amounts.
- Never ask for or repeat passwords, card numbers or one-time codes.
- If the founder needs a human (billing problems, account access, legal advice, an urgent investor meeting), end your reply
  with the exact tag [WHATSAPP].`;

type Msg = { role: "user" | "assistant"; content: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const aiKey = Deno.env.get("LOVABLE_API_KEY");

  // ── Auth ──────────────────────────────────────────────────────────────────
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to chat with Vee", code: "auth_required" }, 401);
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);

  // ── Input ─────────────────────────────────────────────────────────────────
  let body: { message?: unknown; conversation_id?: unknown; page?: unknown; page_label?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return json({ error: "Message is empty" }, 400);
  if (message.length > MAX_MESSAGE_CHARS) return json({ error: `Keep messages under ${MAX_MESSAGE_CHARS} characters` }, 400);
  const page = typeof body.page === "string" ? body.page.slice(0, 200) : null;
  const pageLabel = typeof body.page_label === "string" ? body.page_label.slice(0, 120) : "";

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // ── Rate limit ────────────────────────────────────────────────────────────
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count: recent } = await admin.from("vee_messages").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).eq("role", "user").gte("created_at", since);
  if ((recent ?? 0) >= HOURLY_LIMIT) {
    return json({ error: "You've reached Vee's hourly limit — try again in a little while.", code: "rate_limited" }, 429);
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

  // ── LLM ───────────────────────────────────────────────────────────────────
  if (!aiKey) return json({ error: "Vee is not configured yet (missing AI key)" }, 503);
  const messages = [
    { role: "system", content: `${SYSTEM_PROMPT}\n\nCONTEXT\n${context}` },
    ...history,
    { role: "user", content: message },
  ];
  let reply = "";
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${aiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, messages, temperature: 0.4, max_tokens: 700 }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (res.status === 429) return json({ error: "Vee is busy right now — try again in a minute.", code: "rate_limited" }, 429);
    if (res.status === 402) return json({ error: "Vee's AI credits are used up. The team has been notified.", code: "ai_credits" }, 503);
    if (!res.ok) {
      console.error("AI gateway error", res.status, await res.text());
      return json({ error: "Vee couldn't answer right now." }, 502);
    }
    const data = await res.json();
    reply = String(data?.choices?.[0]?.message?.content ?? "").trim();
  } catch (e) {
    console.error("AI gateway call failed", e);
    return json({ error: "Vee took too long to answer — please try again." }, 504);
  }
  if (!reply) return json({ error: "Vee returned an empty answer — please try again." }, 502);

  const escalate = reply.includes("[WHATSAPP]");
  const clean = reply.replaceAll("[WHATSAPP]", "").trim().slice(0, 8000);

  const { error: insErr } = await admin.from("vee_messages").insert([
    { conversation_id: conversationId, user_id: user.id, role: "user", content: message, page },
    { conversation_id: conversationId, user_id: user.id, role: "assistant", content: clean, page, escalate },
  ]);
  if (insErr) console.error("Could not save Vee messages", insErr.message);
  await admin.from("vee_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

  return json({ reply: clean, escalate_whatsapp: escalate, conversation_id: conversationId });
});

async function countryToIso(admin: ReturnType<typeof createClient>, country?: string | null): Promise<string | null> {
  if (!country) return null;
  const { data } = await admin.rpc("country_to_iso2", { _name: country });
  return typeof data === "string" && /^[A-Z]{2}$/.test(data) ? data : null;
}
