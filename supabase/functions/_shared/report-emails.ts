// ── Report emails ────────────────────────────────────────────────────────────
// A short summary of a finished report plus a button back to the full report in
// the app. Built only from what the tool stored; empty parts are left out.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { appLink, baseHtml, BRAND_GREEN, BRAND_NAVY, button, escapeHtml, H_STYLE, P_STYLE, type RenderedEmail } from "./email.ts";

export const REPORT_KINDS = ["dna", "sim", "deck", "agent", "deal"] as const;
export type ReportKind = typeof REPORT_KINDS[number];
export const REPORT_NAME: Record<ReportKind, string> = {
  dna: "Founder DNA report", sim: "Investor Simulator report", deck: "Deck Doctor review",
  agent: "Investor Agent shortlist", deal: "Deal Room term sheet summary",
};

export interface Frame {
  /** Someone else is sending this to the reader. */
  sharedBy?: string | null;
  /** A guest who took the test without an account. */
  guest?: boolean;
}

const s = (v: unknown, max = 300) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const arr = <T = Record<string, unknown>>(v: unknown) => (Array.isArray(v) ? v : []) as T[];
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

function scoreBlock(label: string, value: number, max: number, note = ""): string {
  return `<table cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr>
<td style="background:${BRAND_NAVY};border-radius:10px;padding:12px 18px;font-family:Arial,sans-serif;">
<span style="font-size:28px;font-weight:700;color:${BRAND_GREEN};">${Math.round(value)}</span><span style="font-size:14px;color:#cfd6d2;"> / ${max}</span></td>
<td style="padding-left:14px;font-family:Arial,sans-serif;font-size:14px;color:#333;"><b>${escapeHtml(label)}</b>${note ? `<br/><span style="color:#666;">${escapeHtml(note)}</span>` : ""}</td>
</tr></table>`;
}
function list(title: string, items: string[]): { html: string; text: string } {
  const xs = items.map((x) => x.trim()).filter(Boolean);
  if (!xs.length) return { html: "", text: "" };
  return {
    html: `<p style="${P_STYLE}margin-bottom:6px;"><b>${escapeHtml(title)}</b></p><ol style="margin:0 0 16px;padding-left:20px;font-family:Arial,sans-serif;font-size:15px;color:#333;line-height:1.6;">${xs.map((x) => `<li style="margin-bottom:6px;">${escapeHtml(x)}</li>`).join("")}</ol>`,
    text: `\n${title}\n${xs.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n`,
  };
}

function wrap(kind: ReportKind, f: Frame, subject: string, heading: string, lead: string, parts: Array<{ html: string; text: string }>, link: string, cta: string): RenderedEmail {
  const intro = f.sharedBy
    ? `${f.sharedBy} shared their ${REPORT_NAME[kind]} from VenturePrep with you.`
    : "";
  const sharedNote = f.sharedBy
    ? `<p style="${P_STYLE}font-size:13px;color:#666;">You got this because ${escapeHtml(f.sharedBy)} typed your address. We won't email you again unless you sign up.</p>`
    : "";
  const html = baseHtml(`
${intro ? `<p style="${P_STYLE}color:#666;">${escapeHtml(intro)}</p>` : ""}
<h1 style="${H_STYLE}">${escapeHtml(heading)}</h1>
${lead ? `<p style="${P_STYLE}">${escapeHtml(lead)}</p>` : ""}
${parts.map((p) => p.html).join("")}
<p style="margin:22px 0;">${button(link, cta)}</p>
${sharedNote}`, lead || heading);
  const text = [intro, heading, lead, ...parts.map((p) => p.text), `${cta}: ${link}`, f.sharedBy ? `You got this because ${f.sharedBy} typed your address.` : ""]
    .filter(Boolean).join("\n\n");
  return { subject, html, text };
}

// ── Founder DNA ──────────────────────────────────────────────────────────────
export function dnaEmail(d: Record<string, unknown>, sessionId: string | null, f: Frame = {}): RenderedEmail {
  const type = (d.type ?? {}) as Record<string, unknown>;
  const name = s(type.name, 80) || s(d.archetype, 80) || "your Founder Type";
  const score = num(d.readiness_score);
  const gaps = arr(d.receipts).filter((r) => r.kind === "risk").map((r) => s(r.fix, 200) || s(r.means, 200)).filter(Boolean);
  const plan = arr(d.plan).map((p) => s(p.action, 200)).filter(Boolean);
  // v3: should you raise now, and the questions investors will ask.
  const raise = (d.raise && typeof d.raise === "object" ? d.raise : null) as Record<string, unknown> | null;
  const verdict = raise && s(raise.why, 400) ? [`${raise.ready ? "Yes, you can start" : "Not yet"}. ${s(raise.why, 400)}`, s(raise.before, 300) && `Before you ask anyone: ${s(raise.before, 300)}`].filter(Boolean) as string[] : [];
  const questions = arr<string>(d.investor_questions).map((q) => s(q, 220)).filter(Boolean).slice(0, 3);
  const checklistBased = d.version === 3 || d.score_basis === "checklist";
  const link = f.guest ? appLink("/login?signup=1&from=agent0") : appLink(sessionId ? `/agent0?report=${sessionId}` : "/agent0");
  const who = f.sharedBy ? "Founder Type" : "Your Founder Type";
  return wrap("dna", f, f.sharedBy ? `${f.sharedBy}'s Founder DNA: ${name}` : `Your Founder DNA: ${name}`,
    `${who}: ${name}`, s(d.headline, 240),
    [
      score !== null
        ? checklistBased
          ? { html: scoreBlock("Ready for your stage", score, 100, "What investors at your stage check"), text: `Ready for your stage: ${Math.round(score)}/100` }
          : { html: scoreBlock("Investor readiness", score, 100), text: `Investor readiness: ${Math.round(score)}/100` }
        : { html: "", text: "" },
      list("Should you raise now?", verdict),
      list("Top gaps to close", gaps.filter(Boolean).slice(0, 3)),
      list("Questions investors will ask you", questions),
      list("Your next step", plan.slice(0, 1)),
    ],
    link, f.guest ? "Create your free account to keep it" : "Open the full report");
}

// ── Investor Simulator ───────────────────────────────────────────────────────
const OUTCOME: Record<string, string> = { term_sheet_interest: "Interested: would take it to the partners", second_meeting: "Wants a second meeting", pass: "Passed" };
export function simEmail(r: Record<string, unknown>, f: Frame = {}): RenderedEmail {
  const persona = (r.persona ?? {}) as Record<string, unknown>;
  const who = [s(persona.name, 60), s(persona.firm, 60)].filter(Boolean).join(", ");
  const score = num(r.score);
  const outcome = OUTCOME[s(r.outcome, 30).toLowerCase()] ?? s(r.outcome, 60);
  const lost = arr(r.trust_loss_moments).map((m) => s(m.reason, 200) || s(m.trigger, 160)).filter(Boolean);
  const weak = arr(r.dimensions).filter((d) => num(d.score) !== null).sort((a, b) => (num(a.score)! - num(b.score)!)).slice(0, 2)
    .map((d) => `${s(d.label, 40)}: ${s(d.feedback, 200)}`).filter((x) => !x.endsWith(": "));
  const fixes = arr<string>(r.next_meeting_prep).map((x) => s(x, 220)).filter(Boolean);
  return wrap("sim", f, `Your practice pitch: ${score !== null ? `${Math.round(score)}/100` : "the debrief"}`,
    "Your Investor Simulator debrief", s(r.headline, 240),
    [
      score !== null ? { html: scoreBlock(outcome || "Score", score, 100, who ? `Practice investor: ${who} (a fictional character)` : ""), text: `Score: ${Math.round(score)}/100${outcome ? ` · ${outcome}` : ""}${who ? ` · practice investor ${who} (fictional)` : ""}` } : { html: "", text: "" },
      s(r.outcome_reason, 300) ? { html: `<p style="${P_STYLE}">${escapeHtml(s(r.outcome_reason, 300))}</p>`, text: s(r.outcome_reason, 300) } : { html: "", text: "" },
      list("Where you lost them", (lost.length ? lost : weak).slice(0, 3)),
      list("3 fixes before your next meeting", fixes.slice(0, 3)),
    ],
    appLink("/simulation"), "Open the full debrief");
}

// ── Deck Doctor ──────────────────────────────────────────────────────────────
export function deckEmail(review: { id: string; title?: string | null; health?: number | null; result?: Record<string, unknown> | null }, f: Frame = {}): RenderedEmail {
  const r = review.result ?? {};
  const deck = (r.deck ?? {}) as Record<string, unknown>;
  const health = num(review.health ?? r.health);
  const prev = num(r.previous_health);
  const changes = arr(deck.top_changes).map((t) => `${num(t.slide) ? `Slide ${t.slide}: ` : ""}${s(t.change, 240)}`).filter((x) => x.length > 10);
  const rewrites = arr(r.cards).filter((c) => c.verdict === "rewrite").map((c) => num(c.n)).filter((n): n is number => n !== null);
  const parts = [
    health !== null ? { html: scoreBlock("Deck health", health, 100, prev !== null ? `Last version: ${Math.round(prev)}` : ""), text: `Deck health: ${Math.round(health)}/100${prev !== null ? ` (last version ${Math.round(prev)})` : ""}` } : { html: "", text: "" },
    list("The changes that would move an investor most", changes.slice(0, 5)),
    rewrites.length ? { html: `<p style="${P_STYLE}">Slides to rewrite: ${rewrites.join(", ")}.</p>`, text: `Slides to rewrite: ${rewrites.join(", ")}.` } : { html: "", text: "" },
  ];
  return wrap("deck", f, `Your deck review${health !== null ? `: ${Math.round(health)}/100` : ""}`,
    s(review.title, 80) ? `Deck Doctor: ${s(review.title, 80)}` : "Your Deck Doctor review", s(deck.verdict, 300), parts,
    appLink(`/deck/review?id=${review.id}`), "Open the full review");
}

// ── Investor Agent ───────────────────────────────────────────────────────────
const csvCell = (v: unknown) => { const t = String(v ?? "").replace(/\r?\n/g, " "); return /[",]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t; };
export function agentCsv(results: Array<Record<string, unknown>>): string {
  const rows = [["Name", "Type", "HQ", "Ticket", "Fit", "Why", "Website", "Apply"]];
  for (const x of results) rows.push([x.name, x.type, x.hq, x.ticket, x.strength, arr<string>(x.reasons).join("; "), x.website, x.application_url].map((v) => String(v ?? "")));
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}
export function agentEmail(run: { id: string; criteria?: Record<string, unknown> | null; results?: unknown }, f: Frame = {}): RenderedEmail {
  const results = arr(run.results).filter((x) => s(x.name));
  const c = run.criteria ?? {};
  const lead = [s(c.sector, 40), s(c.stage, 20).replace(/_/g, "-"), s(c.country, 20)].filter(Boolean).join(" · ");
  const lines = results.slice(0, 10).map((x) => `${s(x.name, 80)}${s(x.type, 30) ? ` (${s(x.type, 30)})` : ""}${s(x.hq, 40) ? `, ${s(x.hq, 40)}` : ""}${s(x.strength, 10) ? ` · ${s(x.strength, 10)} fit` : ""}`);
  const e = wrap("agent", f, `Your investor shortlist: ${results.length} ${results.length === 1 ? "fund" : "funds"}`,
    "Your Investor Agent shortlist", lead ? `Matched for ${lead}.` : "",
    [list(results.length > 10 ? `The top 10 of ${results.length} (all of them are in the attached spreadsheet)` : "The shortlist (also attached as a spreadsheet)", lines)],
    appLink(`/investor-agent?run=${run.id}`), "Open the shortlist");
  if (results.length) {
    const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(agentCsv(results))));
    e.attachments = [{ filename: "investor-shortlist.csv", content: b64 }];
  }
  return e;
}

// ── Deal Room ────────────────────────────────────────────────────────────────
export function dealEmail(deal: { id: string; title?: string | null; investor_name?: string | null }, v: { summary?: string | null; clauses?: unknown; missing?: unknown } | null, f: Frame = {}): RenderedEmail {
  const clauses = arr(v?.clauses);
  const push = clauses.filter((c) => c.unusual).map((c) => `${s(c.topic, 40)}: ${s(c.plain, 200)}${s(c.why, 160) ? ` (${s(c.why, 160)})` : ""}`);
  const ok = clauses.filter((c) => !c.unusual).map((c) => `${s(c.topic, 40)}: ${s(c.plain, 160)}`);
  const missing = arr<string>(v?.missing).map((m) => s(m, 120)).filter(Boolean);
  const name = s(deal.title, 80) || (s(deal.investor_name, 60) ? `Offer from ${s(deal.investor_name, 60)}` : "Your term sheet");
  return wrap("deal", f, `Term sheet summary: ${name}`, name, s(v?.summary, 400),
    [list("Worth pushing back on", push.slice(0, 5)), list("Looks standard", ok.slice(0, 5)), list("Not stated in the document", missing.slice(0, 5))],
    appLink(`/term-sheet?deal=${deal.id}`), "Open the deal");
}

// ── Loading the owner's latest (or a given) report ───────────────────────────
export async function buildReport(admin: SupabaseClient, uid: string, kind: ReportKind, id: string | null, f: Frame = {}): Promise<RenderedEmail | null> {
  if (kind === "dna") {
    let q = admin.from("agent0_sessions").select("id, created_at, agent0_reports(report_data, archetype)").eq("user_id", uid);
    if (id) q = q.eq("id", id);
    const { data } = await q.order("created_at", { ascending: false }).limit(5);
    for (const row of data ?? []) {
      const r = Array.isArray(row.agent0_reports) ? row.agent0_reports[0] : row.agent0_reports;
      const d = (r as { report_data?: Record<string, unknown> } | null)?.report_data;
      if (d && (d.type || d.archetype)) return dnaEmail(d, row.id, f);
    }
    return null;
  }
  if (kind === "sim") {
    let q = admin.from("simulation_sessions").select("id, reasoning_state").eq("user_id", uid).eq("status", "completed");
    if (id) q = q.eq("id", id);
    const { data } = await q.order("updated_at", { ascending: false }).limit(5);
    const row = (data ?? []).find((x) => x.reasoning_state?._report);
    return row ? simEmail(row.reasoning_state._report, f) : null;
  }
  if (kind === "deck") {
    let q = admin.from("deck_reviews").select("id, title, health, result").eq("user_id", uid).eq("status", "done");
    if (id) q = q.eq("id", id);
    const { data } = await q.order("created_at", { ascending: false }).limit(1);
    return data?.[0] ? deckEmail(data[0], f) : null;
  }
  if (kind === "agent") {
    let q = admin.from("investor_agent_runs").select("id, criteria, results").eq("user_id", uid);
    if (id) q = q.eq("id", id);
    const { data } = await q.order("created_at", { ascending: false }).limit(1);
    return data?.[0] ? agentEmail(data[0], f) : null;
  }
  let dq = admin.from("deal_files").select("id, title, investor_name, latest_version").eq("user_id", uid).gt("latest_version", 0);
  if (id) dq = dq.eq("id", id);
  const { data: deals } = await dq.order("updated_at", { ascending: false }).limit(1);
  const deal = deals?.[0];
  if (!deal) return null;
  const { data: v } = await admin.from("deal_file_versions").select("summary, clauses, missing").eq("deal_id", deal.id).eq("version", deal.latest_version).maybeSingle();
  return dealEmail(deal, v, f);
}
