// ── sim-room: the Pitch Simulator (v2) ───────────────────────────────────
// One endpoint, JSON in/out, signed-in founders only. Actions:
//   start      {persona_id, stage, difficulty, mode, brief_mode, panel_persona_id?}
//              → charges the meeting (6 credits), builds the investor's briefing
//                (profile, deck review, own numbers, Founder DNA, last meetings),
//                and returns the investor's opening line.
//   turn       {session_id, content, timed_out?} → the investor's next line, the
//                coaching card for the founder's answer, live progress. If every AI
//                model fails the founder's answer is NOT saved and 503 is returned,
//                so the room can offer "retry" — never a canned question.
//   end        {session_id} → weighted debrief + investment-committee memo (saved).
//   report     {session_id} → the saved debrief.
//   history    {session_id} → transcript + state (to resume a meeting).
//   memory     {} → focus areas from the founder's last meetings (lobby).
//   transcribe multipart {file} → speech to text (Groq Whisper).
import { allow, daily } from "../_shared/rate-limit.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { loadFounderContext } from "../_shared/founder-context.ts";
import { deckBriefFromReview } from "../_shared/deck-core.ts";
import { AiError } from "../_shared/ai.ts";
import { speechToText } from "../_shared/stt.ts";
import {
  type Brief, type Persona, type SimState, type Stage, type Difficulty, type TranscriptLine, type FounderTurnNote,
  newState, openingTurn, founderTurn, debrief, progress, STAGE_ARCS, stageGuide, profileStage,
} from "../_shared/sim-engine.ts";
import { characterName, fundDescriptor, scrubNames } from "../_shared/persona-character.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("sim-room");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const SIM_COST = 6;
const STAGES: Stage[] = ["pre_seed", "seed", "series_a", "series_b"];
const DIFFS: Difficulty[] = ["easy", "medium", "hard", "brutal"];
const MAX_ANSWER = 4000;
const TURN_LIMIT_PER_HOUR = 120;

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to use the simulator", code: "auth_required" }, 401);
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  try {
    if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) return await transcribe(req);
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "start": return await start(admin, user.id, body);
      case "turn": return await turn(admin, user.id, body);
      case "end": return await end(admin, user.id, body);
      case "report": return await report(admin, user.id, body);
      case "history": return await history(admin, user.id, body);
      case "memory": return await memory(admin, user.id);
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof AiError) {
      console.error("[sim-room] AI:", e.message);
      return json({ error: e.status === 409 ? e.message : "The investor stepped out for a moment — your answer wasn't lost. Try sending it again.", code: e.status === 409 ? "ended" : "ai_unavailable" }, e.status === 409 ? 409 : 503);
    }
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.error("[sim-room]", e);
    return json({ error: "Something went wrong in the meeting room." }, 500);
  }
});

class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }

// ── Founder + briefing ───────────────────────────────────────────────────────
async function founderRow(admin: SupabaseClient, userId: string) {
  const { data } = await admin.from("founder_profiles").select("*").eq("user_id", userId).maybeSingle();
  if (data) return data;
  const { data: created, error } = await admin.from("founder_profiles").insert({ user_id: userId }).select("*").single();
  if (error) throw new HttpError(500, "Couldn't set up your founder profile");
  return created;
}

const REV_RANGE: Record<string, string> = { pre_revenue: "pre-revenue", under_1k: "under $1K/month", "1k_10k": "$1K–10K/month", "10k_50k": "$10K–50K/month", "50k_plus": "over $50K/month" };

async function buildBrief(admin: SupabaseClient, f: Record<string, any>): Promise<Brief> {
  const dna = (f.founder_dna ?? {}) as Record<string, any>;
  const money = (v: unknown) => (v === null || v === undefined || v === "" ? "" : String(v));
  const fin = [
    money(dna.revenue_monthly) && `monthly revenue ${dna.revenue_monthly}`,
    money(dna.burn_rate ?? dna.monthly_burn) && `burn ${dna.burn_rate ?? dna.monthly_burn}`,
    money(dna.runway ?? dna.runway_months) && `runway ${dna.runway ?? dna.runway_months} months`,
  ].filter(Boolean).join(", ");
  const brief: Brief = {
    company: (f.startup_name ?? "").trim() || undefined,
    sector: [f.sector, f.sub_vertical].filter(Boolean).join(" / ") || undefined,
    country: f.country || undefined,
    business_model: f.business_model || undefined,
    customer: f.target_customer_segment || undefined,
    traction: f.traction_summary || undefined,
    revenue: REV_RANGE[f.monthly_revenue_range] ?? f.monthly_revenue_range ?? undefined,
    raise: money(f.target_raise_usd) ? `$${Number(f.target_raise_usd).toLocaleString("en-US")}` : money(f.funding_target) ? `$${f.funding_target}` : undefined,
    hardest_objection: f.hardest_objection || undefined,
    financials: fin || undefined,
  };
  // Gaps in the profile are filled from the shared founder context (Vault facts, MyGee's
  // ledger, Founder DNA), so the investor knows what every other agent knows.
  const shared = await loadFounderContext(admin, f.user_id).catch(() => null);
  if (shared) {
    const fact = (k: string) => shared.facts.find((x) => x.key === k && !x.outdated && !shared.conflicts.some((c) => c.label === x.label))?.value?.slice(0, 300);
    brief.company ??= fact("company_name");
    brief.traction ??= fact("traction") ?? fact("customers_count");
    brief.revenue ??= fact("revenue_monthly") ?? fact("revenue_annual");
    brief.business_model ??= fact("business_model");
    brief.customer ??= fact("target_customer") ?? fact("target_market");
    brief.raise ??= fact("funding_ask_usd");
    if (!brief.dna && shared.dna) brief.dna = [shared.dna.archetype, shared.dna.verdict, shared.dna.blind_spots.length ? `blind spots: ${shared.dna.blind_spots.join("; ")}` : ""].filter(Boolean).join("; ").slice(0, 500) || undefined;
  }
  // The latest Deck Doctor review (deck_reviews). deck_analyses is the retired Python
  // API's table, read only for founders who have no Deck Doctor review yet.
  const { data: review } = await admin.from("deck_reviews").select("result").eq("user_id", f.user_id).eq("status", "done")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  const fromReview = review?.result ? deckBriefFromReview(review.result) : {};
  const { data: deck } = fromReview.deck_summary || fromReview.deck_concerns ? { data: null }
    : await admin.from("deck_analyses").select("analysis_data").eq("founder_id", f.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  brief.deck_summary = fromReview.deck_summary;
  brief.deck_concerns = fromReview.deck_concerns;
  const ds = deck?.analysis_data?.deck_summary;
  if (ds) {
    const s = (v: unknown) => (typeof v === "string" ? v : Array.isArray(v) ? v.join("; ") : "");
    brief.deck_summary = [s(ds.investor_verdict), s(ds.key_strengths) && `Strengths: ${s(ds.key_strengths)}`].filter(Boolean).join(" ").slice(0, 600) || undefined;
    brief.deck_concerns = Array.isArray(ds.critical_gaps) ? ds.critical_gaps.map(String).slice(0, 3) : undefined;
  }
  brief.dna_questions = await dnaQuestions(admin, f.user_id);
  brief.target_investor = await targetInvestor(admin, f.user_id);
  // Last meetings: what they struggled with, so the investor probes it again.
  const past = await pastReports(admin, f.id, 3);
  brief.past_gaps = past.flatMap((r) => r.next_meeting_prep ?? []).slice(0, 4);
  brief.past_weak_dims = [...new Set(past.flatMap((r) => (r.dimensions ?? []).filter((d: any) => d.score !== null && d.score < 50).map((d: any) => d.key)))];
  return brief;
}

async function pastReports(admin: SupabaseClient, founderId: string, n: number): Promise<any[]> {
  const { data } = await admin.from("simulation_sessions").select("reasoning_state, created_at")
    .eq("founder_id", founderId).eq("status", "completed").order("created_at", { ascending: false }).limit(10);
  return (data ?? []).map((s) => s.reasoning_state?._report).filter((r) => r && r.engine === "v2").slice(0, n);
}

// ── Personas (investor listings, enriched from the investor graph) ───────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function loadPersona(admin: SupabaseClient, id: string): Promise<Persona> {
  if (!UUID.test(id)) {
    return { id, name: characterName(id), firm: "an early-stage Africa fund", title: "Partner", bio: "An experienced early-stage investor focused on African startups. You are a fictional character." };
  }
  const { data: r } = await admin.from("investor_listings").select("*").eq("id", id).maybeSingle();
  if (!r) throw new HttpError(404, "That investor isn't available any more — pick another.");
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  // Never role-play a real person or speak for a real fund: an invented character whose
  // thesis (sectors, stages, geography) is modelled on this listing's public focus.
  const stages = list(r.stage_focus), geography = list(r.geography_focus);
  const firm = fundDescriptor({ stages, geography, is_impact: !!r.is_impact });
  const about = r.description ? scrubNames(String(r.description), [r.organization, r.name, r.contact_name]).slice(0, 400) : "";
  const p: Persona = {
    id, name: characterName(id), firm, title: "Partner",
    bio: `${about ? `${about} ` : ""}You are a fictional investor: never claim to work at, speak for, or have backed the companies of any real, named fund.`,
    sectors: list(r.sector_focus_json), stages, geography: geography.slice(0, 2).join(", ") || undefined, is_impact: !!r.is_impact,
  };
  return p;
}

async function weights(admin: SupabaseClient, stage: Stage): Promise<Record<string, number>> {
  const { data } = await admin.from("sim_weights").select("dim_key, weight").eq("stage", stage);
  return Object.fromEntries((data ?? []).map((w) => [w.dim_key, w.weight]));
}

// ── Session load/save ────────────────────────────────────────────────────────
async function loadSession(admin: SupabaseClient, userId: string, sessionId: string) {
  if (!UUID.test(String(sessionId))) throw new HttpError(400, "Missing meeting id");
  const f = await founderRow(admin, userId);
  const { data: s } = await admin.from("simulation_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (!s || (s.founder_id !== f.id && s.user_id !== userId)) throw new HttpError(404, "Meeting not found");
  const rs = s.reasoning_state ?? {};
  if (rs.engine !== "v2") throw new HttpError(409, "This meeting was run on the old simulator — start a new one.", "legacy");
  return { s, f, state: rs as SimState & { _brief: Brief; _personas: Persona[]; _report?: any } };
}

async function transcriptOf(admin: SupabaseClient, sessionId: string) {
  const { data } = await admin.from("simulation_turns").select("speaker, content, logic_notes, turn_score, created_at")
    .eq("session_id", sessionId).order("created_at", { ascending: true });
  return data ?? [];
}

// ── Actions ──────────────────────────────────────────────────────────────────
async function start(admin: SupabaseClient, userId: string, b: any) {
  // A programme's checkpoint pitch: the server fixes everything that could change the score
  // (investor, stage, difficulty, weights, no hints from earlier practice), whatever the browser sends.
  let checkpoint: { id: string; key: string; stage: Stage; difficulty: Difficulty; weights: Record<string, number> } | null = null;
  if (b.checkpoint_id) {
    if (!UUID.test(String(b.checkpoint_id))) throw new HttpError(400, "Checkpoint pitch not found");
    const { data, error } = await admin.rpc("cohort_checkpoint_open", { _actor: userId, _checkpoint: b.checkpoint_id });
    if (error) throw new HttpError(error.code === "P0002" ? 404 : 409, ["22023", "P0002"].includes(error.code ?? "") ? error.message : "Couldn't open this pitch. Try again.");
    checkpoint = data;
    b = { ...b, persona_id: "cohort-checkpoint", panel_persona_id: null, stage: checkpoint!.stage, difficulty: checkpoint!.difficulty, mode: "real", brief_mode: "read" };
  }
  const stage: Stage = STAGES.includes(b.stage) ? b.stage : "seed";
  const difficulty: Difficulty = DIFFS.includes(b.difficulty) ? b.difficulty : "medium";
  const mode = b.mode === "real" ? "real" : "coach";
  const briefMode = b.brief_mode === "cold" ? "cold" : "read";
  if (!b.persona_id) throw new HttpError(400, "Choose an investor first");
  if (!(await allow(admin, { key: `hour:sim-start:${userId}`, limit: 10, windowS: 3600 }, daily("sim-start", userId, 30)))) {
    throw new HttpError(429, "You've started a lot of meetings today. Take a break and come back later.", "rate_limited");
  }

  const f = await founderRow(admin, userId);
  const personas = [await loadPersona(admin, String(b.persona_id))];
  if (b.panel_persona_id && b.panel_persona_id !== b.persona_id) personas.push(await loadPersona(admin, String(b.panel_persona_id)));
  const brief = await buildBrief(admin, f);
  if (checkpoint) { delete brief.past_weak_dims; delete brief.past_gaps; delete brief.target_investor; }
  const state = newState({ stage, difficulty, mode, brief_mode: briefMode, weights: checkpoint ? checkpoint.weights : await weights(admin, stage), panel: personas.length, weakDims: brief.past_weak_dims });

  // Charge before the meeting starts; refunded if the investor can't open it.
  const { error: payErr } = await admin.rpc("sim_spend_credits", { _user: userId, _feature: "simulation", _cost: SIM_COST });
  if (payErr) {
    if (/insufficient_credits/.test(payErr.message)) throw new HttpError(402, "No pitch practices left. Get a package to go again.", "insufficient_credits");
    throw new HttpError(500, "Couldn't start the meeting — nothing was charged");
  }
  let opening;
  try {
    opening = await openingTurn(state, personas, brief);
  } catch (e) {
    await admin.rpc("sim_refund_credits", { _user: userId, _feature: "simulation", _cost: SIM_COST, _reason: "investor unavailable" });
    throw e;
  }
  const lead = personas[0];
  const { data: s, error } = await admin.from("simulation_sessions").insert({
    founder_id: f.id, user_id: userId, persona_id: String(b.persona_id), difficulty, geography: lead.geography ?? "Global",
    status: "active", current_phase: 1, founder_segment: "unknown", understanding_confidence: 0,
    persona: { name: lead.name, firm: lead.firm, geography: lead.geography, panel: personas.map((p) => ({ name: p.name, firm: p.firm })) },
    reasoning_state: { ...state, _brief: brief, _personas: personas }, temperature: "neutral", topics_total: progress(state).total, topics_covered: 0, phase: 1,
    ...(checkpoint ? { cohort_checkpoint_id: checkpoint.id } : {}),
  }).select("id").single();
  if (error || !s) {
    await admin.rpc("sim_refund_credits", { _user: userId, _feature: "simulation", _cost: SIM_COST, _reason: "could not save meeting" });
    throw new HttpError(500, "Couldn't open the meeting room");
  }
  await admin.from("simulation_turns").insert({ session_id: s.id, speaker: "persona", content: opening.reply, logic_notes: { dim: "overview", move: "open", speaker: 0 } });
  return json({
    id: s.id, stage, difficulty, mode, brief_mode: briefMode,
    persona: { name: lead.name, firm: lead.firm, geography: lead.geography, title: lead.title },
    panel: personas.map((p) => ({ name: p.name, firm: p.firm })),
    messages: [{ role: "persona", content: opening.reply, speaker: 0, speaker_name: lead.name }],
    progress: progress(state), temperature: "neutral",
    briefing: { read: briefMode === "read", company: brief.company ?? null, used: briefingUsed(brief), past_focus: brief.past_gaps ?? [] },
  });
}

function briefingUsed(b: Brief): string[] {
  return [b.company && "Founder profile", b.deck_summary && "Deck review", b.financials && "Your numbers", b.dna_questions?.length && "Founder DNA", b.target_investor && `Prep for ${b.target_investor.name}`, b.past_gaps?.length && "Your last meetings"].filter(Boolean) as string[];
}

async function turn(admin: SupabaseClient, userId: string, b: any) {
  const content = typeof b.content === "string" ? b.content.trim().slice(0, MAX_ANSWER) : "";
  const timedOut = !!b.timed_out;
  if (!content && !timedOut) throw new HttpError(400, "Type an answer first");
  if (!(await allow(admin, { key: `min:sim-turn:${userId}`, limit: 20, windowS: 60 }, daily("sim-turn", userId, 600)))) {
    throw new HttpError(429, "Slow down a little: wait a minute before your next answer.", "rate_limited");
  }
  const { s, state } = await loadSession(admin, userId, b.session_id);
  if (s.status !== "active" || state.phase === "done") throw new HttpError(409, "This meeting has ended", "ended");

  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from("simulation_turns").select("id, simulation_sessions!inner(user_id)", { count: "exact", head: true })
    .eq("speaker", "founder").eq("simulation_sessions.user_id", userId).gte("created_at", since);
  if ((count ?? 0) >= TURN_LIMIT_PER_HOUR) throw new HttpError(429, "You've hit the hourly limit — take a break and come back.", "rate_limited");

  const brief = state._brief ?? {};
  const personas = state._personas ?? [];
  const rows = await transcriptOf(admin, s.id);
  const transcript: TranscriptLine[] = rows.map((r) => ({ speaker: r.speaker as "founder" | "persona", content: r.content, speakerIdx: r.logic_notes?.speaker }));
  const answer = timedOut ? "" : content;
  transcript.push({ speaker: "founder", content: answer || "(silence — no answer)" });

  const engineState: SimState = stripPrivate(state);
  const out = await founderTurn(engineState, personas, brief, transcript, answer, timedOut);
  const closing = state.phase === "close" || !!out.analysis?.wrap_up;

  // Only now (the investor replied) save both sides.
  const founderText = timedOut ? "[No response — timer expired]" : content;
  const now = Date.now();
  const { error: insErr } = await admin.from("simulation_turns").insert([
    // Their questions for the investor at the end are kept but not scored.
    { session_id: s.id, speaker: "founder", content: founderText, turn_score: closing ? null : out.analysis?.quality ?? null, created_at: new Date(now).toISOString(),
      logic_notes: { dim: closing ? "closing" : state.current.dim, analysis: out.analysis, coach: closing ? null : out.analysis?.coach ?? null } },
    { session_id: s.id, speaker: "persona", content: out.reply, created_at: new Date(now + 1).toISOString(),
      logic_notes: { dim: out.dim, move: out.move, speaker: out.speaker } },
  ]);
  if (insErr) throw new HttpError(500, "Couldn't save the conversation — try again");
  const prog = progress(engineState);
  await admin.from("simulation_sessions").update({
    reasoning_state: { ...engineState, _brief: brief, _personas: personas },
    temperature: engineState.temperature, topics_covered: prog.covered, topics_total: prog.total, phase: prog.phase, current_phase: prog.phase,
    updated_at: new Date().toISOString(),
  }).eq("id", s.id);

  return json({
    reply: { role: "persona", content: out.reply, speaker: out.speaker, speaker_name: personas[out.speaker]?.name ?? personas[0]?.name },
    coach: engineState.mode === "coach" && !closing ? out.analysis?.coach ?? null : null,
    answer_quality: engineState.mode === "coach" && !closing ? out.analysis?.quality ?? null : null,
    temperature: engineState.temperature, progress: prog, move: out.move, auto_end: out.autoEnd,
  });
}

function stripPrivate(state: Record<string, any>): SimState {
  const { _brief, _personas, _report, ...rest } = state;
  return structuredClone(rest) as SimState;
}

async function end(admin: SupabaseClient, userId: string, b: any) {
  const { s, state } = await loadSession(admin, userId, b.session_id);
  if (state._report) return json(state._report);
  const personas = state._personas ?? [];
  const rows = await transcriptOf(admin, s.id);
  const transcript: TranscriptLine[] = rows.map((r) => ({ speaker: r.speaker as "founder" | "persona", content: r.content, speakerIdx: r.logic_notes?.speaker }));
  const notes: FounderTurnNote[] = [];
  let lastQ = "";
  let i = 0;
  for (const r of rows) {
    if (r.speaker === "persona") { lastQ = r.content; continue; }
    if (r.logic_notes?.dim === "closing") continue;
    i++;
    notes.push({ index: i, question: lastQ, answer: r.content, dim: r.logic_notes?.dim ?? "", quality: Number(r.turn_score ?? r.logic_notes?.analysis?.quality ?? 0), coach: r.logic_notes?.coach ?? null });
  }
  if (!notes.length) {
    await admin.from("simulation_sessions").update({ status: "abandoned", updated_at: new Date().toISOString() }).eq("id", s.id);
    throw new HttpError(400, "You ended before answering anything — there's nothing to assess yet.", "empty");
  }
  const engineState = stripPrivate(state);
  const rep = await debrief(engineState, personas, state._brief ?? {}, transcript, notes);
  await admin.from("simulation_sessions").update({
    status: "completed", overall_score: rep.score, score: rep.score,
    reasoning_state: { ...engineState, phase: "done", _brief: state._brief, _personas: personas, _report: rep, _report_status: "completed" },
    updated_at: new Date().toISOString(),
  }).eq("id", s.id);
  return json(rep);
}

async function report(admin: SupabaseClient, userId: string, b: any) {
  const { state } = await loadSession(admin, userId, b.session_id);
  if (!state._report) throw new HttpError(404, "No debrief yet", "not_ready");
  return json(state._report);
}

async function history(admin: SupabaseClient, userId: string, b: any) {
  const { s, state } = await loadSession(admin, userId, b.session_id);
  const rows = await transcriptOf(admin, s.id);
  const names = (state._personas ?? []).map((p) => p.name);
  return json({
    id: s.id, status: s.status, persona: s.persona, stage: state.stage, difficulty: state.difficulty, mode: state.mode,
    progress: progress(stripPrivate(state)), temperature: state.temperature,
    messages: rows.map((r) => r.speaker === "persona"
      ? { role: "persona", content: r.content, speaker: r.logic_notes?.speaker ?? 0, speaker_name: names[r.logic_notes?.speaker ?? 0] }
      : { role: "founder", content: r.content, coach: state.mode === "coach" ? r.logic_notes?.coach ?? null : null, quality: state.mode === "coach" ? r.turn_score : null }),
  });
}

/** The questions their latest Founder DNA said investors will ask (v3 reports). */
async function dnaQuestions(admin: SupabaseClient, userId: string | null | undefined): Promise<string[]> {
  if (!userId) return [];
  const { data } = await admin.from("agent0_sessions").select("agent0_reports(report_data)")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const r = (data?.agent0_reports as Array<{ report_data: Record<string, unknown> }> | undefined)?.[0]?.report_data;
  const qs = Array.isArray(r?.investor_questions) ? r!.investor_questions as unknown[] : [];
  return qs.filter((q): q is string => typeof q === "string" && q.trim().length > 0).map((q) => q.slice(0, 220)).slice(0, 3);
}

/** Investor Match: "Practise in the Simulator" for one investor, in the last 14 days. */
async function targetInvestor(admin: SupabaseClient, userId: string | null | undefined): Promise<Brief["target_investor"]> {
  if (!userId) return undefined;
  const since = new Date(Date.now() - 14 * 86400_000).toISOString();
  const { data } = await admin.from("investor_agent_notes").select("prep").eq("user_id", userId).gt("practise_at", since)
    .order("practise_at", { ascending: false }).limit(1).maybeSingle();
  const p = (data?.prep ?? null) as { investor?: string; questions?: unknown; angle?: string } | null;
  const qs = Array.isArray(p?.questions) ? (p!.questions as unknown[]).filter((q): q is string => typeof q === "string").map((q) => q.slice(0, 240)).slice(0, 5) : [];
  return p?.investor && qs.length ? { name: String(p.investor).slice(0, 80), questions: qs, angle: p.angle ? String(p.angle).slice(0, 300) : undefined } : undefined;
}

async function memory(admin: SupabaseClient, userId: string) {
  const f = await founderRow(admin, userId);
  const past = await pastReports(admin, f.id, 3);
  const last = past[0];
  return json({
    meetings: past.length,
    last: last ? { score: last.score, outcome: last.outcome, practice_focus: last.practice_focus, persona: last.persona, stage: last.stage } : null,
    focus: [...new Set(past.flatMap((r) => r.next_meeting_prep ?? []))].slice(0, 4),
    dna_questions: await dnaQuestions(admin, userId),
    target_investor: await targetInvestor(admin, userId),
    weak_areas: [...new Set(past.flatMap((r) => (r.dimensions ?? []).filter((d: any) => d.score !== null && d.score < 50).map((d: any) => d.label)))].slice(0, 4),
    arcs: Object.fromEntries(STAGES.map((st) => [st, STAGE_ARCS[st].map((x) => x.dim.label)])),
    guide: Object.fromEntries(await Promise.all(STAGES.map(async (st) => [st, stageGuide(st, await weights(admin, st))] as const))),
    profile_stage: profileStage(f.stage),
  });
}

// ── Voice: speech to text via Groq Whisper ───────────────────────────────────
async function transcribe(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "No audio received");
  const r = await speechToText(file, { maxBytes: 20 * 1024 * 1024, tooLong: "That recording is too long — keep answers under a few minutes", language: "en" });
  if (!r.ok) throw new HttpError(r.status, r.error);
  return json({ text: r.text });
}
