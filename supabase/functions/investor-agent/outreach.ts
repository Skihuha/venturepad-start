// ── investor-agent: drafts, pitch prep, practice and outcomes ──
import { type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { aiChain } from "../_shared/ai.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { fitWarnings } from "../_shared/investor-match.ts";
import { cleanDrafts, cleanPrep, draftPrompt, introVia, type InvestorFacts, OUTCOME_STAGE, OUTCOMES, prepPrompt } from "../_shared/agent-core.ts";
import { HttpError, UUID } from "../_shared/investor-search.ts";
import { CHAIN, type Result } from "./common.ts";
import { founderOf } from "./founder.ts";
import { ownRun, resultIn, withEnrichment } from "./deep-dive.ts";

// ── Writing help and pitch prep ────────────────────────────────────────────
export async function aiLimit(admin: SupabaseClient, uid: string, kind: string) {
  if (!(await allow(admin, { key: `hour:investor-agent-ai:${uid}`, limit: 20, windowS: 3600 }, daily("investor-agent-ai", uid, 60)))) {
    throw new HttpError(429, "You've used the writing help a lot today. Try again later.", "limit");
  }
  await admin.from("ai_usage").insert({ user_id: uid, kind });
}

export function investorFactsOf(r: Result): InvestorFacts {
  const relevant = r.portfolio.filter((p) => p.relevant).map((p) => p.name).slice(0, 5);
  const who = r.who ?? null;
  const person = who ? { name: who.name, role: who.title ?? "" } : r.people?.[0] ?? null;
  const contact = r.contacts.find((c) => c.name && c.name !== "Public email");
  return {
    name: r.name, type: r.type, hq: r.hq, ticket: r.ticket, evidence: r.evidence ?? r.reasons, quotes: (r.facts?.quotes ?? []).map((q) => q.text).slice(0, 3),
    relevant_portfolio: relevant, intro_via: introVia(r.founders ?? [], relevant),
    contact: person ? `${person.name}${person.role ? ` (${person.role})` : ""}` : contact ? `${contact.name}${contact.title ? ` (${contact.title})` : ""}` : null,
  };
}

export async function saveNote(admin: SupabaseClient, uid: string, investorId: string, runId: string | null, patch: Record<string, unknown>) {
  const { error } = await admin.from("investor_agent_notes").upsert(
    { user_id: uid, investor_id: investorId, ...(runId ? { run_id: runId } : {}), ...patch, updated_at: new Date().toISOString() },
    { onConflict: "user_id,investor_id" },
  );
  if (error) throw new Error(`note: ${error.message}`);
}

// deno-lint-ignore no-explicit-any
export async function draft(admin: SupabaseClient, uid: string, b: any) {
  const run = await ownRun(admin, uid, String(b.run_id ?? ""));
  const [r] = await withEnrichment(admin, [resultIn(run, String(b.investor_id ?? ""))], run.criteria);
  await aiLimit(admin, uid, "agent_draft");
  const me = await founderOf(admin, uid);
  const p = draftPrompt(me.facts, investorFactsOf(r));
  const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }], { maxTokens: 1100, temperature: 0.4, json: true, timeoutMs: 30_000 });
  const drafts = cleanDrafts(parseJson(out.text));
  if (!drafts) throw new HttpError(502, "The writing help didn't answer properly. Try again.");
  await saveNote(admin, uid, r.id, run.id, { drafts });
  return { drafts };
}

// deno-lint-ignore no-explicit-any
export async function prep(admin: SupabaseClient, uid: string, b: any) {
  const run = await ownRun(admin, uid, String(b.run_id ?? ""));
  const [r] = await withEnrichment(admin, [resultIn(run, String(b.investor_id ?? ""))], run.criteria);
  await aiLimit(admin, uid, "agent_prep");
  const me = await founderOf(admin, uid);
  const warnings = fitWarnings(run.criteria, me.ctx).filter((w) => !w.startsWith("Your Founder DNA"));
  const p = prepPrompt({ ...me.facts, gaps: me.gaps }, investorFactsOf(r));
  const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }], { maxTokens: 900, temperature: 0.3, json: true, timeoutMs: 30_000 });
  const prepped = cleanPrep(parseJson(out.text), me.gaps, warnings);
  if (!prepped) throw new HttpError(502, "The prep didn't come back properly. Try again.");
  await saveNote(admin, uid, r.id, run.id, { prep: { ...prepped, investor: r.name, type: r.type } });
  return { prep: prepped };
}

/** The next Simulator meeting uses this investor's prep (read by sim-room). */
// deno-lint-ignore no-explicit-any
export async function practise(admin: SupabaseClient, uid: string, b: any) {
  const id = String(b.investor_id ?? "");
  if (!UUID.test(id)) throw new HttpError(400, "Unknown investor");
  const { data } = await admin.from("investor_agent_notes").select("id, prep").eq("user_id", uid).eq("investor_id", id).maybeSingle();
  if (!data?.prep) throw new HttpError(400, "Get the prep for this investor first.");
  await admin.from("investor_agent_notes").update({ practise_at: new Date().toISOString() }).eq("id", data.id);
  return { ok: true };
}

// deno-lint-ignore no-explicit-any
export async function outcome(admin: SupabaseClient, uid: string, b: any) {
  const id = String(b.investor_id ?? "");
  const status = b.status === null ? null : String(b.status ?? "");
  if (!UUID.test(id) || (status !== null && !OUTCOMES.includes(status))) throw new HttpError(400, "Unknown outcome");
  const runId = UUID.test(String(b.run_id ?? "")) ? String(b.run_id) : null;
  if (runId) resultIn(await ownRun(admin, uid, runId), id);
  else {
    // Only investors this founder was given.
    const { count } = await admin.from("investor_agent_runs").select("id", { count: "exact", head: true }).eq("user_id", uid).contains("investor_ids", [id]);
    if (!count) throw new HttpError(404, "We couldn't find that investor in your lists.");
  }
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) : undefined;
  await saveNote(admin, uid, id, runId, { status, ...(note !== undefined ? { note } : {}) });
  // Move the investor along in the founder's tracker, if it's there.
  const stage = status ? OUTCOME_STAGE[status] : null;
  let tracker = false;
  if (stage) {
    const { data } = await admin.from("crm_investors").update({ stage_id: stage, last_contact: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString() })
      .eq("user_id", uid).eq("investor_listing_id", id).select("id");
    tracker = !!data?.length;
  }
  return { ok: true, status, tracker };
}

export async function notes(admin: SupabaseClient, uid: string, runId: string) {
  const run = await ownRun(admin, uid, runId);
  const { data } = await admin.from("investor_agent_notes").select("investor_id, status, note, drafts, prep, practise_at").eq("user_id", uid).in("investor_id", run.investor_ids);
  return { notes: data ?? [] };
}
