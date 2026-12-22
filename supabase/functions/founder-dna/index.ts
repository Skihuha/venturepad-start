// ── founder-dna: Founder DNA v4 (and v3 for clients that started before it) ──
// Investors back the founder before the product. v4 reads the founder: six traits from
// everyday scenario taps (code), two short stories (Gee reads and quotes them), and the
// investor lens for the strongest traits (authored copy in _shared/dna-traits.ts).
// JSON in/out, except a spoken story (multipart audio → text).
//   path      {context?}            guests too: the question bank (no weights) and, for a
//                                   signed-in founder, the stage and raise status already known.
//   playback  {key, answer, tone}   guests too: Gee's one-line play-back of a story;
//                                   {line: null} when the model fails or the check rejects it.
//   (audio)   multipart "file"      guests too: a spoken story as text (Whisper).
//   report    {bank_version: 4, context, tone, seed, answers}   signed in: re-scores
//             everything, one AI call (DNA_CHAIN) for personal lines, saves the session,
//             answers, report, dna_traits and dna_fixes. First v4 report free, then 5
//             credits (refunded if the AI fails). Without bank_version 4 → the v3 report.
//   history   {}                    signed in: trait history for "since last time".
//   rate      {session_id, rating, note?}   signed in: "Is this you?" (1-5).
//   followup  (v3 only)             one follow-up question about a written answer.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { aiChain, aiChat, chainFromEnv } from "../_shared/ai.ts";
import { allow, clientIp, daily } from "../_shared/rate-limit.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { rankCalls, type Call } from "../_shared/digest-core.ts";
import { nairobiDay, nairobiDayOf } from "../_shared/tz.ts";
import { withErrorCode } from "../_shared/respond.ts";
import { logError } from "../_shared/error-log.ts";
import { speechToText } from "../_shared/stt.ts";
import { parsePlayback } from "../_shared/onboard-core.ts";
import {
  applyNudges, checklistScore, cleanAi, dialsFrom, DNA_SYSTEM, followupPrompt, junkReason, localSpecificity, MONEY, QUESTIONS, questionsFor,
  readiness, reportPrompt, STAGES, typeById, typeFor, type CheckResult, type DnaAi, type RaiseVerdict, type Stage, type Tone,
} from "../_shared/dna-core.ts";
import {
  archetypeFor, BANK_VERSION, buildReportV4, cleanAiV4, cleanContext, DNA_V4_SYSTEM, PROOF, playbackMessages, prefillFrom, questionsForV4,
  RAISE_STATUSES, reportPromptV4, roomTraits, shuffled, traitsFrom, V4_QUESTIONS, V4_STAGES, V4_STORIES, V4_TAPS, type V4Ai, type V4Answer,
} from "../_shared/dna-v4.ts";
import { LENS, TRAIT_KEYS, type TraitKey } from "../_shared/dna-traits.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("founder-dna");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }

const RETAKE_COST = 5;
const FOLLOWUPS_PER_HOUR = 20;
const DNA_CHAIN = () => chainFromEnv("DNA_CHAIN", ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b"]);
const PLAYBACK_CHAIN = () => chainFromEnv("DNA_PLAYBACK_CHAIN", ["groq:openai/gpt-oss-20b", "groq:qwen/qwen3.8-27b"]);

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  // Guests take the quiz too, so the user is optional until the report.
  const authHeader = req.headers.get("Authorization") ?? "";
  let user: { id: string; email?: string | null } | null = null;
  if (authHeader.startsWith("Bearer ")) {
    const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
    const { data } = await userClient.auth.getUser().catch(() => ({ data: { user: null } }));
    user = data.user ? { id: data.user.id, email: data.user.email } : null;
  }
  const ip = clientIp(req);
  try {
    if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) return json(await voice(admin, req, user?.id ?? null, ip));
    const body = await req.json().catch(() => ({}));
    // Retired: reports by email without an account. Guests sign up first.
    if (body.action === "guest_report") return json({ error: "Sign up free to see your Founder DNA — we'll email you a copy too.", code: "auth_required" }, 401);
    if (body.action === "path") return json(await path(admin, user?.id ?? null));
    if (body.action === "playback") return json(await playback(admin, user?.id ?? null, ip, body));
    if (!user) return json({ error: authHeader ? "Your session has ended — sign in again" : "Sign in to see your Founder DNA", code: "auth_required" }, 401);
    if (body.action === "followup") return json(await followup(admin, user.id, body));
    if (body.action === "history") return json(await history(admin, user.id));
    if (body.action === "rate") return json(await rate(admin, user.id, body));
    if (body.action === "report") {
      // "Email me my reports" switch: the email-sweep cron sends it within minutes.
      if (body.bank_version !== undefined) return json(await reportV4(admin, user.id, user.email ?? null, body));
      return json(await report(admin, user.id, user.email ?? null, body));
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.error("founder-dna", e);
    await logError("founder-dna", (e as Error).message ?? String(e), null, user?.id ?? null);
    return json({ error: "Something went wrong. Nothing was charged." }, 500);
  }
});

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

// ══ Founder DNA v4 ═══════════════════════════════════════════════════════════

/** The question bank without the scoring weights, plus what the profile already knows. */
async function path(admin: SupabaseClient, uid: string | null) {
  let prefill = {};
  if (uid) {
    const [{ data: f }, { data: g }] = await Promise.all([
      admin.from("founder_profiles").select("stage").eq("user_id", uid).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      admin.from("founder_goals").select("raising_status").eq("user_id", uid).maybeSingle(),
    ]);
    prefill = prefillFrom((f as { stage?: string } | null)?.stage, (g as { raising_status?: string } | null)?.raising_status);
  }
  return {
    bank_version: BANK_VERSION, prefill,
    stages: V4_STAGES, raise_statuses: RAISE_STATUSES,
    proof: Object.fromEntries(Object.entries(PROOF).map(([k, p]) => [k, { key: p.key, text: p.text, choices: p.choices.map(({ id, label }) => ({ id, label })) }])),
    questions: V4_QUESTIONS.map(({ key, chapter, kind, text, hint, placeholder, choices }) => ({
      key, chapter, kind, text, hint, placeholder, choices: choices?.map(({ id, label }) => ({ id, label })),
    })),
  };
}

const PLAYBACK_MAX = 600;

/** Gee's one-line play-back of a story; {line: null} when it can't be trusted. */
async function playback(admin: SupabaseClient, uid: string | null, ip: string, b: Record<string, unknown>) {
  const q = V4_STORIES.find((x) => x.key === b.key);
  const answer = typeof b.answer === "string" ? b.answer.trim().slice(0, PLAYBACK_MAX) : "";
  if (!q || !answer) throw new HttpError(400, "Send the story and your answer", "bad_request");
  if (junkReason(answer)) return { line: null };
  const ok = uid
    ? await allow(admin, { key: `hour:dna_playback:${uid}`, limit: 20, windowS: 3600 }, daily("dna_playback", uid, 60))
    : await allow(admin, { key: `hour:dna_playback_ip:${ip}`, limit: 6, windowS: 3600 }, { key: `day:dna_playback_ip:${ip}`, limit: 20, windowS: 86400 });
  if (!ok) return { line: null };
  try {
    const r = await aiChain(PLAYBACK_CHAIN(), playbackMessages(q.text, answer, toneOf(b.tone)),
      { maxTokens: 160, temperature: 0.4, json: true, timeoutMs: 5000, maxWaitS: 1, user: uid });
    // Same checks as onboarding: one plain sentence, no numbers they didn't write, no links, no promises.
    const p = parsePlayback(r.text, answer, "win");
    return { line: p?.line ?? null, source: p ? "ai" : "template" };
  } catch (e) {
    await logError("founder-dna", `Play-back failed: ${(e as Error).message}`, { key: q.key }, uid);
    return { line: null, source: "template" };
  }
}

/** A spoken story (phones): audio → text. Guests too, with a tighter limit. */
async function voice(admin: SupabaseClient, req: Request, uid: string | null, ip: string) {
  const ok = uid
    ? await allow(admin, { key: `dna-voice:${uid}`, limit: 10, windowS: 3600 }, daily("dna-voice", uid, 30))
    : await allow(admin, { key: `dna-voice-ip:${ip}`, limit: 5, windowS: 3600 });
  if (!ok) throw new HttpError(429, "That's a lot of recordings for now. Type your answer instead.", "rate_limited");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "No audio received", "bad_request");
  const r = await speechToText(file, { maxBytes: 2 * 1024 * 1024, tooLong: "That recording is too long. Keep it under a minute." });
  if (!r.ok) throw new HttpError(r.status, r.error);
  return { text: r.text.slice(0, 1500) };
}

async function reportV4(admin: SupabaseClient, uid: string, email: string | null, b: Record<string, unknown>) {
  if (Number(b.bank_version) !== BANK_VERSION) {
    throw new HttpError(409, "The questions changed since you started. Reload the page to carry on.", "bank_outdated");
  }
  const context = cleanContext(b.context);
  if (!context.stage) throw new HttpError(400, "Tell us where the business is first", "bad_request");
  const tone = toneOf(b.tone);
  const seed = Number.isFinite(Number(b.seed)) ? Math.trunc(Number(b.seed)) : 0;
  const raw = (Array.isArray(b.answers) ? b.answers : []).slice(0, 40) as Array<Record<string, unknown>>;
  const answers: V4Answer[] = raw.map((a) => ({
    key: String(a?.key ?? ""),
    choice: typeof a?.choice === "string" ? a.choice : null,
    text: typeof a?.text === "string" ? a.text.trim().slice(0, 1500) : null,
  }));
  const taps = answers.filter((a) => V4_TAPS.some((q) => q.key === a.key && q.choices!.some((c) => c.id === a.choice)));
  if (taps.length < 7) throw new HttpError(400, "Finish the quiz first", "bad_request");

  // Stories: junk is ignored, not punished; with none real there's nothing to read.
  const qs = questionsForV4(context.stage);
  const stories: Record<string, string> = {};
  for (const q of V4_STORIES) {
    const t = answers.find((a) => a.key === q.key)?.text ?? "";
    if (t && !junkReason(t)) stories[q.key] = t;
  }
  if (!Object.keys(stories).length) {
    throw new HttpError(422, "Give Gee one real story, a sentence or two, and the read gets much sharper.", "junk");
  }
  const tapLines = taps.map((a) => {
    const q = qs.find((x) => x.key === a.key);
    const c = q?.choices?.find((x) => x.id === a.choice);
    return q && c ? `${q.text} → ${c.label}` : "";
  }).filter(Boolean);

  // First v4 report free (also for founders who used their free v3 one: the test is new).
  const { data: sessions } = await admin.from("agent0_sessions").select("id").eq("user_id", uid).limit(200);
  const ids = (sessions ?? []).map((s: { id: string }) => s.id);
  let previous = 0;
  if (ids.length) {
    const { count } = await admin.from("agent0_reports").select("id", { count: "exact", head: true }).in("session_id", ids).eq("report_data->>version", "4");
    previous = count ?? 0;
  }
  const cost = previous > 0 ? RETAKE_COST : 0;
  if (cost) {
    const { error } = await admin.rpc("sim_spend_credits", { _user: uid, _feature: "founder_dna", _cost: cost });
    if (error) {
      if (/insufficient_credits/.test(error.message)) throw new HttpError(402, "Your first Founder DNA is free. A re-take comes with the Pitch Pack or Raise Week on the Packages page.", "insufficient_credits");
      throw new HttpError(500, "Couldn't start — nothing was charged");
    }
  }

  // One AI call: personal lines inside the authored lens, checked before use.
  const base = traitsFrom(taps);
  const room = roomTraits(base);
  let ai: V4Ai | null = null;
  try {
    const r = await aiChain(DNA_CHAIN(), [
      { role: "system", content: DNA_V4_SYSTEM },
      { role: "user", content: reportPromptV4({
        tone, stage: context.stage, archetype: archetypeFor(base),
        room: room.map((x) => ({ trait: x.key, end: x.end, reads: LENS[x.end].reads, question: LENS[x.end].question })),
        traits: TRAIT_KEYS.map((k) => ({ key: k, end: room.find((x) => x.key === k)?.end ?? null, score: base[k].score })),
        taps: tapLines, stories: V4_STORIES.filter((q) => stories[q.key]).map((q) => ({ key: q.key, question: q.text, answer: stories[q.key] })),
      }) },
    ], { maxTokens: 1800, temperature: 0.5, json: true, timeoutMs: 45_000, user: uid });
    const parsed = parseJson(r.text);
    if (parsed) ai = cleanAiV4(parsed, stories, room.map((x) => x.key), tapLines);
  } catch (e) {
    await logError("founder-dna", `v4 report AI failed: ${(e as Error).message}`, null, uid);
  }
  let charged = cost;
  if (!ai && cost) {
    await admin.rpc("sim_refund_credits", { _user: uid, _feature: "founder_dna", _cost: cost, _reason: "AI unavailable" });
    charged = 0;
  }

  const prev = await lastTraits(admin, uid);
  const data = buildReportV4({ context, tone, answers: taps.concat(answers.filter((a) => a.text)), stories, ai, prevTraits: prev?.traits ?? null, prevAt: prev?.at ?? null });
  const calls = data.raise ? await fundingCalls(admin, uid, data.raise) : [];
  const full = {
    ...data, funding_calls: calls, charged,
    answers: { taps: tapLines, texts: V4_STORIES.map((q) => ({ id: q.key, question: q.text, answer: answers.find((a) => a.key === q.key)?.text ?? "" })) },
  };

  const traitMap = Object.fromEntries(data.traits.map((t) => [t.key, t.score]));
  const { data: session, error: sErr } = await admin.from("agent0_sessions").insert({
    user_id: uid, email: email ?? "unknown", status: "completed", current_level: 3, score: data.readiness_score,
    founder_stage: context.stage, archetype_scores: traitMap, bank_version: BANK_VERSION, context,
  }).select("id").single();
  if (sErr) throw new HttpError(500, "Couldn't save your report");
  await admin.from("agent0_answers").insert(answers.filter((a) => V4_QUESTIONS.some((q) => q.key === a.key)).map((a) => {
    const q = V4_QUESTIONS.find((x) => x.key === a.key)!;
    // Where the picked option sat on the founder's screen (the order is shuffled by seed).
    const order = q.choices ? shuffled(q.choices, seed, q.key).findIndex((c) => c.id === a.choice) : -1;
    return {
      session_id: session.id, question_id: V4_QUESTIONS.indexOf(q) + 101, question_key: q.key,
      choice_id: a.choice ?? null, text_answer: a.text ? a.text.slice(0, 1500) : null, archetype_signal: q.key, weight: 1,
      shown_order: order >= 0 ? order : null,
    };
  }));
  const { error: rErr } = await admin.from("agent0_reports").insert({
    session_id: session.id, archetype: data.archetype, archetype_tag: data.archetype_tag, score: data.readiness_score,
    strengths: data.room.map((r) => r.strength), weaknesses: data.room.map((r) => r.reads),
    investor_match: data.investor_fit, report_data: full,
  });
  if (rErr) throw new HttpError(500, "Couldn't save your report");
  const { error: tErr } = await admin.from("dna_traits").insert(data.traits.map((t) => ({
    user_id: uid, session_id: session.id, trait: t.key, score: t.score, confidence: t.confidence,
  })));
  if (tErr) console.error("founder-dna traits", tErr.message);
  // The next moves become to-dos on Home, each with the trait and tool it came from.
  const fixes = data.moves.map((m, i) => ({ user_id: uid, session_id: session.id, idx: i, text: m.text.slice(0, 400), trait: m.trait, tool: m.tool }));
  if (fixes.length) {
    const { error } = await admin.from("dna_fixes").insert(fixes);
    if (error) console.error("founder-dna fixes", error.message);
  }
  return { session_id: session.id, ...full };
}

/** The founder's last saved trait scores, for "since last time". */
async function lastTraits(admin: SupabaseClient, uid: string): Promise<{ at: string; traits: Partial<Record<TraitKey, number>> } | null> {
  const { data } = await admin.from("dna_traits").select("session_id, trait, score, created_at").eq("user_id", uid)
    .order("created_at", { ascending: false }).limit(6);
  const rows = (data ?? []) as Array<{ session_id: string; trait: TraitKey; score: number; created_at: string }>;
  if (!rows.length) return null;
  const sid = rows[0].session_id;
  const traits: Partial<Record<TraitKey, number>> = {};
  for (const r of rows.filter((x) => x.session_id === sid)) traits[r.trait] = r.score;
  return { at: rows[0].created_at, traits };
}

async function history(admin: SupabaseClient, uid: string) {
  const { data } = await admin.from("dna_traits").select("session_id, trait, score, created_at").eq("user_id", uid)
    .order("created_at", { ascending: true }).limit(600);
  const by = new Map<string, { date: string; traits: Record<string, number> }>();
  for (const r of (data ?? []) as Array<{ session_id: string; trait: string; score: number; created_at: string }>) {
    const p = by.get(r.session_id) ?? { date: nairobiDayOf(r.created_at), traits: {} };
    p.traits[r.trait] = r.score;
    by.set(r.session_id, p);
  }
  return { points: [...by.entries()].map(([session_id, p]) => ({ session_id, ...p })) };
}

async function rate(admin: SupabaseClient, uid: string, b: Record<string, unknown>) {
  const sid = typeof b.session_id === "string" ? b.session_id : "";
  const rating = Math.round(Number(b.rating));
  if (!sid || !(rating >= 1 && rating <= 5)) throw new HttpError(400, "Pick 1 to 5", "bad_request");
  const { data: s } = await admin.from("agent0_sessions").select("id").eq("id", sid).eq("user_id", uid).maybeSingle();
  if (!s) throw new HttpError(404, "Report not found", "not_found");
  const note = typeof b.note === "string" ? b.note.replace(/\s+/g, " ").trim().slice(0, 400) || null : null;
  const { error } = await admin.from("dna_ratings").upsert({ session_id: sid, user_id: uid, rating, note }, { onConflict: "session_id" });
  if (error) throw new HttpError(500, "Couldn't save that");
  return { ok: true };
}
