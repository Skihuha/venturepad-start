// ── sim-eval: nightly quality checks for the Pitch Simulator ─────────────
// Cron-secret only. Plays one scripted AI founder (a personality + company facts)
// through a full meeting using the same engine as the live room, then checks the
// things founders complained about. Results go to sim_eval_runs (admin page).
//   body: {profile?: "strong"|"vague"|"overconfident"|"first_timer"|"rambler", stage?, difficulty?}
//   With no profile, rotates through them by hour.
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { aiChain, chainFromEnv } from "../_shared/ai.ts";
import {
  type Persona, type Stage, type Difficulty, type TranscriptLine,
  newState, openingTurn, founderTurn, similarity, STAGE_ARCS, overallScore,
} from "../_shared/sim-engine.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("sim-eval");
const PROFILES: Record<string, { stage: Stage; style: string; facts: string }> = {
  strong: { stage: "seed", style: "Crisp and specific. Answer the question first, with numbers, then one line of context. Admit what you don't know.",
    facts: "PesaFlow: B2B payments API for Kenyan SMEs. 1,200 paying merchants, $180K monthly GMV growing 22% MoM for 7 months, 86% of the March cohort still transacting weekly. Revenue $9.4K MRR (take rate ~5.2% of GMV... actually 0.9% + $5/month). CAC $38 via agents ($15 activation + 0.1% of volume for 6 months), payback 4 months, gross margin 61%. Team: you (ex-bank payments engineer), co-founder Wanjiru (6 yrs telco merchant acquisition), 9 people, 5 engineers; biggest gap: a head of risk. Market: 1.6M formal SMEs in Kenya, 300K serviceable. Competitors: Pesapal, banks' own APIs. Raising $750K seed for Uganda + 2 engineers, 18 months runway, target $1M monthly GMV in 12 months." },
  vague: { stage: "seed", style: "Enthusiastic but vague. Use buzzwords ('huge potential', 'disrupting', 'lots of traction'), avoid numbers unless pushed twice, keep answers short.",
    facts: "ShambaLink: marketplace connecting farmers to buyers in Uganda. About 400 farmers signed up, some buyers, revenue 'small but growing' (actually $1.2K last month). Two founders, no tech co-founder (product built by an agency). Raising '$1M or so'." },
  overconfident: { stage: "series_a", style: "Overconfident. Big claims ('we have no competitors', 'we will be a billion-dollar company'), round numbers, get defensive when challenged, occasionally dodge.",
    facts: "MediQuick: health logistics in Nigeria. Revenue $85K/month, growing ~10% MoM lately (was 25% last year). Burn $160K/month. CAC unclear (you don't track it by channel). 60 staff. Raising $8M Series A." },
  first_timer: { stage: "pre_seed", style: "First-time founder, honest and a bit nervous. Sometimes don't understand finance jargon and say so ('sorry, what do you mean by payback?'). Short, sincere answers.",
    facts: "LearnLoop: SMS-based revision tool for secondary-school students in Ghana. Pilot in 3 schools, 450 students, 70% weekly active in the pilot. You were a maths teacher for 5 years. Co-founder is a developer friend, part-time. No revenue. Want to raise $150K." },
  rambler: { stage: "seed", style: "Rambling: long answers (120-200 words) with backstory before getting to the point; the facts are in there somewhere.",
    facts: "CargoNet: digital freight matching for truckers in Tanzania. 300 trucks, 45 shippers, $60K monthly GMV, take rate 8%. Team of 7. Raising $1.2M seed." },
};

const EVAL_PERSONA: Persona = {
  id: "eval", name: "Amina Yusuf", firm: "Savanna Ventures", title: "Partner",
  bio: "Early-stage investor backing B2B and fintech founders across East and West Africa.",
  sectors: ["fintech", "B2B", "logistics"], geography: "Africa",
  hot_button: "Founders who know their numbers cold and have a sharp go-to-market insight.",
  scar_tissue: "Founders who hide weak retention behind growth.",
};

serve(async (req) => {
  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const keys = Object.keys(PROFILES);
  const profile = keys.includes(body.profile) ? body.profile : keys[new Date().getUTCHours() % keys.length];
  const p = PROFILES[profile];
  const stage: Stage = body.stage ?? p.stage;
  const difficulty: Difficulty = body.difficulty ?? "medium";
  const maxTurns = Math.min(Number(body.max_turns ?? 9), 14);

  const state = newState({ stage, difficulty, mode: "coach", brief_mode: "cold" });
  state.budget = maxTurns; // shorter meeting keeps the run inside time and rate limits
  const personas = [EVAL_PERSONA];
  const transcript: TranscriptLine[] = [];
  const failures: string[] = [];
  const t0 = Date.now();

  try {
    const open = await openingTurn(state, personas, {});
    transcript.push({ speaker: "persona", content: open.reply, speakerIdx: 0 });
  } catch (e) { failures.push(`opening: ${(e as Error).message}`); }

  const founderChain = chainFromEnv("SIM_EVAL_FOUNDER_CHAIN", ["groq:openai/gpt-oss-20b", "groq:qwen/qwen3.8-27b"]);
  let ended = false;
  for (let i = 0; i < maxTurns + 3 && !failures.length && Date.now() - t0 < 120_000; i++) {
    let answer = "";
    try {
      const r = await aiChain(founderChain, [
        { role: "system", content: `You are a startup founder in a pitch meeting with an investor. Stay in character.\nYour style: ${p.style}\nYour company facts (only use these; if asked something not covered, improvise plausibly but stay consistent): ${p.facts}\nReply with only what you'd say out loud.` },
        ...transcript.slice(-10).map((t) => ({ role: (t.speaker === "persona" ? "user" : "assistant") as "user" | "assistant", content: t.content })),
      ], { maxTokens: profile === "rambler" ? 380 : 220, temperature: 0.8, timeoutMs: 15_000 });
      answer = r.text.replace(/^["“]|["”]$/g, "").trim();
    } catch (e) { failures.push(`founder sim: ${(e as Error).message}`); break; }
    transcript.push({ speaker: "founder", content: answer });
    try {
      const out = await founderTurn(state, personas, {}, transcript, answer, false);
      transcript.push({ speaker: "persona", content: out.reply, speakerIdx: out.speaker });
      if (out.autoEnd) { ended = true; break; }
    } catch (e) { failures.push(`turn ${i + 1}: ${(e as Error).message}`); }
  }

  // ── Checks ──────────────────────────────────────────────────────────────────
  const asked = state.asked;
  const repeats: string[] = [];
  for (let i = 0; i < asked.length; i++) for (let j = 0; j < i; j++) {
    if (["clarify", "press"].includes(asked[i].move)) continue;
    if (similarity(asked[i].q, asked[j].q) >= 0.6) repeats.push(`"${asked[j].q}" ≈ "${asked[i].q}"`);
  }
  const investorLines = transcript.filter((t) => t.speaker === "persona");
  const lastIsVerdict = ended;
  const tooLong = investorLines.filter((t) => t.content.split(/\s+/).length > 85).map((t) => t.content.slice(0, 80));
  const multiQ = investorLines.slice(0, lastIsVerdict ? -1 : undefined).filter((t) => (t.content.match(/\?/g) ?? []).length > 2).map((t) => t.content.slice(0, 80));
  const arcKeys = STAGE_ARCS[stage].map((x) => x.dim.key);
  const visited = asked.filter((x) => x.move === "new_dim").map((x) => x.dim);
  const inOrder = visited.every((d, i) => i === 0 || arcKeys.indexOf(d) > arcKeys.indexOf(visited[i - 1]));
  const overClarified = Object.entries(state.per).filter(([, v]) => v.clarifies > 1).map(([k]) => k);
  const clarifies = asked.filter((x) => x.move === "clarify" || x.move === "press").length;

  const checks = {
    no_failures: { pass: failures.length === 0, detail: failures },
    no_repeated_questions: { pass: repeats.length === 0, detail: repeats },
    opens_with_what_you_do: { pass: asked[0]?.dim === "overview", detail: asked[0]?.q ?? "" },
    follows_stage_arc: { pass: inOrder, detail: visited },
    re_asks_at_most_once: { pass: overClarified.length === 0, detail: overClarified },
    short_replies: { pass: tooLong.length === 0, detail: tooLong },
    one_question_at_a_time: { pass: multiQ.length === 0, detail: multiQ },
    reaches_an_ending: { pass: ended || asked.length >= state.budget, detail: ended ? "verdict given" : `stopped after ${asked.length} questions` },
    pushes_back_on_vagueness: { pass: profile !== "vague" || clarifies > 0, detail: `${clarifies} clarifications` },
  };
  const passed = Object.values(checks).every((c) => c.pass);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });
  const model_info = { ...state.models, seconds: Math.round((Date.now() - t0) / 1000), score: overallScore(state).score, questions: asked.length };
  await admin.from("sim_eval_runs").insert({ stage, profile, passed, checks, transcript, model_info });
  return new Response(JSON.stringify({ profile, stage, passed, checks, model_info }), { headers: { "Content-Type": "application/json" } });
});
