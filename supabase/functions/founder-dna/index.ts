// ── founder-dna: Founder DNA v3 ──────────────────────────────────────────────
// Signed-in founders; guests only through guest_report (report by email). JSON in/out.
//   followup {question_id, answer, tone}   one cheeky follow-up question about a written
//            answer, or a nudge if the answer looks like junk. Free (20 an hour).
//   report   {stage, tone, answers, followups}   the Founder Type (from the taps, in code),
//            receipts quoting the founder's own words (AI), the stage checklist and its
//            score, whether to raise now and which open funding calls fit, the questions
//            investors will ask, a 2-week plan, the blind-spot fixes as to-dos on Home
//            (dna_fixes) and "since last time" against the previous v3 report.
//            First report free, then 5 credits. If the AI is down the founder still gets
//            their type and an honest "receipts unavailable" note, and is not charged.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { aiChat } from "../_shared/ai.ts";
import { allow, clientIp, daily, humanCheck } from "../_shared/rate-limit.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { dnaEmail } from "../_shared/report-emails.ts";
import { rankCalls, type Call } from "../_shared/digest-core.ts";
import { nairobiDay } from "../_shared/tz.ts";
import {
  applyNudges, checklistScore, cleanAi, dialsFrom, DNA_SYSTEM, followupPrompt, junkReason, localSpecificity, MONEY, QUESTIONS, questionsFor,
  readiness, reportPrompt, STAGES, typeById, typeFor, type CheckResult, type DnaAi, type RaiseVerdict, type Stage, type Tone,
} from "../_shared/dna-core.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }

const RETAKE_COST = 5;
const FOLLOWUPS_PER_HOUR = 20;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  try {
    // Guests: the report by email, no account needed (they tick the consent box).
    if (body.action === "guest_report") return json(await guestReport(admin, body, clientIp(req)));
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to see your Founder DNA", code: "auth_required" }, 401);
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
    if (body.action === "followup") return json(await followup(admin, user.id, body));
    if (body.action === "report") {
      const r = await report(admin, user.id, user.email ?? null, body);
      // "Email me my reports" switch: the email-sweep cron sends it within minutes.
      return json(r);
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.error("founder-dna", e);
    return json({ error: "Something went wrong. Nothing was charged." }, 500);
  }
});

// ── Guests ───────────────────────────────────────────────────────────────────
const GUEST_PER_EMAIL_PER_DAY = 2;
const GUEST_PER_DAY = 40; // keeps AI and email costs bounded
const GUEST_PER_ADDRESS_PER_DAY = 4;
export const GUEST_CONSENT_TEXT = "Email me my Founder DNA report. VenturePrep may also email me about funding and tools for founders like me. I can unsubscribe any time.";

async function guestReport(admin: SupabaseClient, b: any, ip: string) {
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || email.length > 254) throw new HttpError(400, "Enter a valid email address", "bad_email");
  if (b.consent !== true) throw new HttpError(400, "Tick the box so we can email you", "consent_required");
  if (!(await humanCheck(b.turnstile, ip))) throw new HttpError(400, "Please complete the check above the button, then try again.", "human_check");
  if (!(await allow(admin, { key: `guest_dna:${ip}`, limit: GUEST_PER_ADDRESS_PER_DAY, windowS: 86_400 }))) {
    throw new HttpError(429, "Too many reports from this connection today. Sign up free to get yours now.", "limit");
  }
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const [{ count: mine }, { count: all }] = await Promise.all([
    admin.from("dna_email_leads").select("id", { count: "exact", head: true }).eq("email", email).gte("created_at", since),
    admin.from("dna_email_leads").select("id", { count: "exact", head: true }).gte("created_at", since),
  ]);
  if ((mine ?? 0) >= GUEST_PER_EMAIL_PER_DAY) throw new HttpError(429, "We've already emailed this address today. Check your inbox, or sign up to keep your report.", "limit");
  if ((all ?? 0) >= GUEST_PER_DAY) throw new HttpError(429, "Too many guest reports today. Sign up free to get yours now.", "limit");
  const data = await report(admin, null, email, b);
  const { data: lead } = await admin.from("dna_email_leads").insert({
    email, consent: true, consent_text: GUEST_CONSENT_TEXT, report: data,
  }).select("id").single();
  const r = await sendLogged(admin, { to: email, userId: null, template: "dna_guest", category: "essential", email: dnaEmail(data, null, { guest: true }) });
  if (r.status !== "sent") throw new HttpError(502, "Your report is ready but the email couldn't be sent. Sign up free to see it now.", "send_failed");
  return { ok: true, lead_id: lead?.id ?? null, type: data.type.name, readiness_score: data.readiness_score };
}

const toneOf = (t: unknown): Tone => (t === "gentle" || t === "honest" ? t : "roast");

const stageOf = (v: unknown): Stage => (STAGES.some((s) => s.id === v) ? v as Stage : "idea");

async function followup(admin: SupabaseClient, uid: string, b: any) {
  const stage = stageOf(b.stage);
  const q = questionsFor(stage).find((x) => x.id === b.question_id && x.kind === "text");
  const answer = String(b.answer ?? "").slice(0, 2000);
  if (!q) throw new HttpError(400, "Unknown question", "bad_request");
  const junk = junkReason(answer);
  if (junk) return { nudge: junk };
  if (!(await allow(admin, { key: `hour:dna_followup:${uid}`, limit: FOLLOWUPS_PER_HOUR, windowS: 3600 }, daily("dna_followup", uid, 60)))) {
    return { followup: null };
  }
  await admin.from("ai_free_usage").insert({ user_id: uid, kind: "dna_followup" });
  try {
    const { text } = await aiChat([{ role: "user", content: followupPrompt({ question: q.text, answer, tone: toneOf(b.tone), stage }) }], { maxTokens: 200, temperature: 0.7, timeoutMs: 20_000 });
    const r = parseJson(text) as { followup?: unknown } | null;
    const f = typeof r?.followup === "string" ? r.followup.trim().slice(0, 200) : "";
    return { followup: f || null };
  } catch {
    return { followup: null }; // the quiz carries on without it
  }
}

async function report(admin: SupabaseClient, uid: string | null, email: string | null, b: any) {
  const stage = stageOf(b.stage);
  const QS = questionsFor(stage);
  const tone = toneOf(b.tone);
  const answers: Array<{ question_id: string; choice_id?: string; text?: string }> = Array.isArray(b.answers) ? b.answers.slice(0, 40) : [];
  const followups: Array<{ question_id: string; question: string; answer: string }> = Array.isArray(b.followups) ? b.followups.slice(0, 3) : [];

  // Written answers (and follow-ups), each checked again here.
  const texts: Record<string, string> = {};
  const textRows: Array<{ id: string; question: string; answer: string }> = [];
  for (const q of QS.filter((x) => x.kind === "text")) {
    const t = String(answers.find((a) => a.question_id === q.id)?.text ?? "").trim().slice(0, 1500);
    texts[q.id] = t;
    textRows.push({ id: q.id, question: q.text, answer: t });
  }
  for (const [i, f] of followups.entries()) {
    const t = String(f.answer ?? "").trim().slice(0, 1000);
    if (!t) continue;
    const id = `${f.question_id}_more${i}`;
    texts[id] = t;
    textRows.push({ id, question: String(f.question ?? "").slice(0, 200), answer: t });
  }
  // Follow-up answers may be just a number ("KSh 50,000").
  const junk = Object.entries(texts).filter(([id, t]) => junkReason(t, { short: id.includes("_more") })).map(([id]) => id);
  const mainJunk = junk.filter((id) => !id.includes("_more"));
  if (mainJunk.length >= 2) {
    throw new HttpError(422, "Come back when you're ready to be honest with me 😉 — I need at least two real written answers to read you properly.", "junk");
  }
  const taps = answers.filter((a) => a.choice_id);
  if (taps.length < 6) throw new HttpError(400, "Finish the quiz first", "bad_request");

  // The type, from the taps alone.
  const baseDials = dialsFrom(taps.map((a) => ({ question_id: a.question_id, choice_id: a.choice_id })));
  const tapLines = taps.map((a) => {
    const q = QS.find((x) => x.id === a.question_id);
    const c = q?.choices?.find((x) => x.id === a.choice_id);
    return q && c ? `${q.text} → ${c.label}` : "";
  }).filter(Boolean);
  const cleanTexts = Object.fromEntries(Object.entries(texts).filter(([id]) => !junk.includes(id)));

  // First v2 report is free.
  const { data: sessions } = uid ? await admin.from("agent0_sessions").select("id").eq("user_id", uid).limit(200) : { data: [] as Array<{ id: string }> };
  const ids = (sessions ?? []).map((s) => s.id);
  let previous = 0;
  if (ids.length) {
    const { count } = await admin.from("agent0_reports").select("id", { count: "exact", head: true }).in("session_id", ids).in("report_data->>version", ["2", "3"]);
    previous = count ?? 0;
  }
  const cost = previous > 0 ? RETAKE_COST : 0;
  if (cost && uid) {
    const { error } = await admin.rpc("sim_spend_credits", { _user: uid, _feature: "founder_dna", _cost: cost });
    if (error) {
      if (/insufficient_credits/.test(error.message)) throw new HttpError(402, "Your first Founder DNA is free. A re-take comes with the Pitch Pack or Raise Week on the Packages page.", "insufficient_credits");
      throw new HttpError(500, "Couldn't start — nothing was charged");
    }
  }

  let ai: DnaAi | null = null;
  try {
    const { text } = await aiChat([
      { role: "system", content: DNA_SYSTEM },
      { role: "user", content: reportPrompt({ stage, tone, type: typeFor(baseDials), taps: tapLines, texts: textRows.filter((t) => cleanTexts[t.id]) }) },
    ], { maxTokens: 3000, temperature: 0.6, timeoutMs: 60_000 });
    const parsed = parseJson(text);
    if (parsed) ai = cleanAi(parsed, cleanTexts, stage);
    if (ai && ai.receipts.length < 2) ai = null; // not worth showing as "receipts"
  } catch (e) {
    console.error("founder-dna ai", e);
  }
  let charged = cost;
  if (!ai && cost && uid) {
    await admin.rpc("sim_refund_credits", { _user: uid, _feature: "founder_dna", _cost: cost, _reason: "AI unavailable" });
    charged = 0;
  }

  const dials = ai ? applyNudges(baseDials, ai.nudges) : baseDials;
  const type = typeFor(dials);
  const specificity = ai?.specificity ?? Object.fromEntries(Object.entries(cleanTexts).map(([id, t]) => [id, localSpecificity(t)]));
  // The score is the stage checklist (what investors at this stage check), ticked only
  // with the founder's own words. Without the AI it falls back to how specific they were.
  const checklist: CheckResult[] = ai?.checklist ?? [];
  const score = checklist.length ? checklistScore(checklist) : readiness(specificity);
  const mate = typeById(type.cofounder);
  const raise: RaiseVerdict | null = ai?.raise ?? null;
  const calls = uid && raise ? await fundingCalls(admin, uid, raise) : [];
  const since = uid ? await sinceLast(admin, uid, checklist) : null;
  const data = {
    version: 3, stage, tone, ai: !!ai, dials, base_dials: baseDials, readiness_score: score,
    score_basis: checklist.length ? "checklist" : "specificity",
    type: { ...type, cofounder: { id: mate.id, name: mate.name, emoji: mate.emoji } },
    headline: ai?.headline || type.hype,
    receipts: ai?.receipts ?? [], investor_hears: ai?.investor_hears ?? "",
    checklist, raise, funding_calls: calls, investor_questions: ai?.investor_questions ?? [], since,
    plan: ai?.plan?.length ? ai.plan : [
      { action: "Write the one-sentence version of what you do and test it on 5 strangers.", tool: "vault" },
      { action: "Get your deck checked slide by slide.", tool: "deck" },
      { action: "Practise the questions investors always ask.", tool: "simulation" },
    ],
    nudges: ai?.nudges ?? [], specificity,
    answers: { taps: tapLines, texts: textRows },
    junk_followups: junk.filter((id) => id.includes("_more")),
    charged,
    // legacy fields the dashboard reads
    archetype: type.name, archetype_tag: type.hype,
  };

  if (!uid) return data; // guests: nothing saved to an account

  const { data: session, error: sErr } = await admin.from("agent0_sessions").insert({
    user_id: uid, email: email ?? "unknown", status: "completed", current_level: 3, score, founder_stage: stage, archetype_scores: dials,
  }).select("id").single();
  if (sErr) throw new HttpError(500, "Couldn't save your report");
  await admin.from("agent0_answers").insert(answers.map((a) => ({
    session_id: session.id, question_id: QUESTIONS.findIndex((q) => q.id === a.question_id) + 1,
    choice_id: a.choice_id ?? null, text_answer: a.text ? String(a.text).slice(0, 1500) : null, archetype_signal: a.question_id, weight: 1,
  })).filter((r) => r.question_id > 0));
  const { error: rErr } = await admin.from("agent0_reports").insert({
    session_id: session.id, archetype: type.name, archetype_tag: type.hype, score,
    strengths: (ai?.receipts ?? []).filter((r) => r.kind === "strength").map((r) => r.means).concat(ai ? [] : type.strengths),
    weaknesses: (ai?.receipts ?? []).filter((r) => r.kind === "risk").map((r) => r.means).concat(ai ? [] : type.risks),
    investor_match: type.investor_fit, report_data: data,
  });
  if (rErr) throw new HttpError(500, "Couldn't save your report");
  // Blind-spot fixes become to-dos on Home (ticked by the founder).
  const fixes = data.receipts.filter((r) => r.kind === "risk" && r.fix).slice(0, 4).map((r, i) => ({ user_id: uid, session_id: session.id, idx: i, text: r.fix! }));
  if (fixes.length) {
    const { error } = await admin.from("dna_fixes").insert(fixes);
    if (error) console.error("founder-dna fixes", error.message);
  }
  return { session_id: session.id, ...data };
}

// ── Open funding calls that fit the verdict, the founder's country and sector ──
async function fundingCalls(admin: SupabaseClient, uid: string, raise: RaiseVerdict) {
  try {
    const today = nairobiDay();
    const [{ data: f }, { data: rows }] = await Promise.all([
      admin.from("founder_profiles").select("country, sector, stage").eq("user_id", uid).maybeSingle(),
      admin.from("opportunities").select("id, slug, title, organization, amount_display, deadline, is_rolling, countries, sectors, stages")
        .eq("status", "open").in("type", MONEY[raise.money].types).or(`deadline.gte.${today},is_rolling.eq.true`).limit(150),
    ]);
    return rankCalls((rows ?? []) as Call[], f ?? {}).slice(0, 3)
      .map((c) => ({ id: c.id, slug: c.slug ?? null, title: c.title, organization: c.organization ?? null, amount_display: c.amount_display ?? null, deadline: c.deadline ?? null, is_rolling: !!c.is_rolling }));
  } catch (e) {
    console.error("founder-dna calls", e);
    return [];
  }
}

// ── Since last time: compared only with a report scored the same way (v3) ──
async function sinceLast(admin: SupabaseClient, uid: string, checklist: CheckResult[]) {
  const { data: last } = await admin.from("agent0_sessions").select("id, created_at, agent0_reports(report_data)")
    .eq("user_id", uid).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const prev = (last?.agent0_reports as Array<{ report_data: Record<string, any> }> | undefined)?.[0]?.report_data;
  if (!last || !prev) return null;
  if (String(prev.version) !== "3") return { at: last.created_at, older_scoring: true };
  const { data: fx } = await admin.from("dna_fixes").select("done_at").eq("session_id", last.id);
  const before = new Map(((prev.checklist ?? []) as CheckResult[]).map((c) => [c.id, c.status]));
  return {
    at: last.created_at, older_scoring: false,
    prev_score: Number(prev.readiness_score) || 0,
    fixes_done: (fx ?? []).filter((x) => x.done_at).length, fixes_total: (fx ?? []).length,
    now_yes: checklist.filter((c) => c.status === "yes" && before.get(c.id) !== "yes").map((c) => c.label),
  };
}
