// ── Report emails ────────────────────────────────────────────────────────────
// A short summary of a finished report plus a button back to the full report in
// the app. Built only from what the tool stored; empty parts are left out.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { appLink, baseHtml, BRAND_GREEN, BRAND_NAVY, button, escapeHtml, H_STYLE, P_STYLE, type RenderedEmail } from "./email.ts";

export const REPORT_KINDS = ["dna", "sim", "deck", "agent", "deal"] as const;
export type ReportKind = typeof REPORT_KINDS[number];
export const REPORT_NAME: Record<ReportKind, string> = {
  dna: "Founder DNA report", sim: "Pitch Simulator report", deck: "Deck Doctor review",
  agent: "Investor Match shortlist", deal: "Deal Room term sheet summary",
};

export interface Frame {
  /** Someone else is sending this to the reader. */
  sharedBy?: string | null;
  /** A guest who took the test without an account. */
  guest?: boolean;
  /** A shared review's link (report-link): the reader downloads the full review there. */
  link?: string | null;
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
  const linkNote = f.sharedBy && f.link
    ? `<p style="${P_STYLE}font-size:13px;color:#666;">The PDF has every slide's notes. Downloading it asks you to sign up to VenturePrep (free). The link works for 30 days.</p>`
    : "";
  const sharedNote = f.sharedBy
    ? `${linkNote}<p style="${P_STYLE}font-size:13px;color:#666;">You got this because ${escapeHtml(f.sharedBy)} typed your address. We won't email you again unless you sign up.</p>`
    : "";
  const html = baseHtml(`
${intro ? `<p style="${P_STYLE}color:#666;">${escapeHtml(intro)}</p>` : ""}
<h1 style="${H_STYLE}">${escapeHtml(heading)}</h1>
${lead ? `<p style="${P_STYLE}">${escapeHtml(lead)}</p>` : ""}
${parts.map((p) => p.html).join("")}
<p style="margin:22px 0;">${button(link, cta)}</p>
${sharedNote}`, lead || heading);
  const text = [intro, heading, lead, ...parts.map((p) => p.text), `${cta}: ${link}`, f.sharedBy && f.link ? "Downloading the PDF asks you to sign up to VenturePrep (free). The link works for 30 days." : "", f.sharedBy ? `You got this because ${f.sharedBy} typed your address.` : ""]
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
  const checklistBased = d.version === 3 || d.version === 4 || d.score_basis === "checklist";
  // v4: investors back the founder first, so the email leads with how they'll read you.
  const room = d.version === 4 ? arr(d.room).map((r) => [s(r.label, 40), s(r.reads, 200), s(r.counter, 240)]).filter(([l, x]) => l && x)
    .map(([l, x, c]) => `${l}. An investor may think: "${x}" ${c ? `Counter it: ${c}` : ""}`.trim()) : [];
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
      list("How investors will read you", room),
      list("Should you raise now?", verdict),
      list("Top gaps to close", gaps.filter(Boolean).slice(0, 3)),
      list("Questions investors will ask you", questions),
      list("Your next step", plan.slice(0, 1)),
    ],
    link, f.guest ? "Create your free account to keep it" : "Open the full report");
}

// ── Pitch Simulator ───────────────────────────────────────────────────────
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
    "Your Pitch Simulator debrief", s(r.headline, 240),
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
    f.sharedBy && f.link ? f.link : appLink(`/deck/review?id=${review.id}`),
    f.sharedBy && f.link ? "Download the full review (PDF)" : "Open your review in Deck Doctor");
}

// ── Investor Match ───────────────────────────────────────────────────────────
// The full shortlist, written so a co-founder or the team can act on it from the
// email alone: why each fits (evidence first), their own words, how they invest,
// who to contact, founders to ask for an intro, recent deals, and the founder's
// drafted first email and prep when they made them. Plus a spreadsheet.
const csvCell = (v: unknown) => { const t = String(v ?? "").replace(/\r?\n/g, " "); return /[",]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t; };
const TYPE_NAME: Record<string, string> = {
  vc: "VC fund", angel: "Angel", angel_network: "Angel network", accelerator: "Accelerator", pe: "Private equity", family_office: "Family office",
  dfi: "Development finance", foundation: "Foundation", sovereign_fund: "Sovereign fund", government: "Government fund",
  loan_fund: "Loan fund", bank: "Bank", credit_union: "Credit union",
};
const FIT: Record<string, string> = { strong: "Strong fit", good: "Good fit", possible: "Worth a try" };
type R = Record<string, unknown>;
const people = (x: R) => arr<R>(x.people).map((p) => `${s(p.name, 80)}${s(p.role, 80) ? ` (${s(p.role, 80)})` : ""}${s(p.linkedin, 200) ? ` ${s(p.linkedin, 200)}` : ""}`);
const contactsOf = (x: R) => arr<R>(x.contacts).map((c) => `${s(c.name, 80)}${s(c.title, 80) ? ` (${s(c.title, 80)})` : ""}${s(c.email, 120) ? ` <${s(c.email, 120)}>` : ""}`);
const foundersOf = (x: R) => arr<R>(x.founders).map((f) => `${s(f.company, 80)}: ${arr<R>(f.people).map((p) => `${s(p.name, 80)}${s(p.role, 60) ? ` (${s(p.role, 60)})` : ""}${s(p.linkedin, 200) ? ` ${s(p.linkedin, 200)}` : ""}`).join(", ")}`);
const factsOf = (x: R) => (x.facts && typeof x.facts === "object" ? x.facts : {}) as R;
const profileUrl = (x: R) => s(x.slug, 120) ? appLink(`/market-intelligence/investor/${s(x.slug, 120)}`) : "";

export function agentCsv(results: Array<Record<string, unknown>>): string {
  const rows = [["Name", "Type", "HQ", "Cheque", "Fit", "Why (evidence)", "What they say", "In their own words", "Key people", "Contacts", "Public emails", "Apply", "Website", "Founders to ask for an intro", "Co-investors", "Profile"]];
  for (const x of results) {
    const f = factsOf(x);
    const d = (x.depth ?? {}) as R;
    rows.push([
      x.name, TYPE_NAME[s(x.type, 30)] ?? x.type, x.hq, x.ticket, `${FIT[s(x.strength, 10)] ?? x.strength}${x.free ? " (free)" : ""}`,
      arr<string>(x.evidence ?? x.reasons).join("; "), arr<string>(x.stated).join("; "),
      arr<R>(f.quotes).map((q) => `"${s(q.text, 320)}"`).join(" "), people(x).join("; "), contactsOf(x).join("; "), arr<string>(f.emails).join("; "),
      x.application_url ?? f.apply_url, x.website, foundersOf(x).join("; "), arr<string>(d.coinvestors).join("; "), profileUrl(x),
    ].map((v) => String(v ?? "")));
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

const SMALL = "font-family:Arial,sans-serif;font-size:14px;color:#3a4340;line-height:1.55;margin:0 0 8px;";
const LABEL = "font-family:Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#6b7570;margin:12px 0 4px;";
const link = (href: string, label: string) => `<a href="${escapeHtml(href)}" style="color:#1f7a3a;">${escapeHtml(label)}</a>`;
const ensure = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

/** One investor, in full (HTML + text). */
export function investorBlock(x: R, n: number, note?: R | null): { html: string; text: string } {
  const f = factsOf(x);
  const d = (x.depth ?? {}) as R;
  const name = s(x.name, 100);
  const meta = [TYPE_NAME[s(x.type, 30)] ?? "", s(x.hq, 40), s(x.ticket, 60) && `cheque ${s(x.ticket, 60)}`].filter(Boolean).join(" · ");
  const badges = [`${FIT[s(x.strength, 10)] ?? "Fit"}${x.free ? " (free)" : ""}`, d.confirmed ? "Confirmed by the fund" : "", d.specialist ? "Sector specialist" : "",
    d.well_known ? "Well-known name" : (num(d.founders_here) === 0 ? "Less obvious pick" : "")].filter(Boolean);
  const evidence = arr<string>(x.evidence ?? x.reasons).map((e) => s(e, 240)).filter(Boolean);
  const stated = arr<string>(x.stated).map((e) => s(e, 200)).filter(Boolean);
  const quotes = arr<R>(f.quotes).map((q) => ({ text: s(q.text, 320), source: s(q.source, 300) })).filter((q) => q.text);
  const how = [
    num(d.portfolio_total) ? `${d.portfolio_total} portfolio companies on record${num(d.sector_count) ? `, ${d.sector_count} in your sector` : ""}${num(d.africa_count) ? `, ${d.africa_count} in Africa` : ""}` : "",
    num(d.leads) ? `Led ${d.leads} round${d.leads === 1 ? "" : "s"} on record` : "",
    s(d.typical_round, 30) && `Typical round they join: ${s(d.typical_round, 30)}`,
    s(d.last_deal, 20) && `Last deal: ${new Date(s(d.last_deal, 20)).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`,
    arr<string>(d.coinvestors).length ? `Often invests alongside: ${arr<string>(d.coinvestors).slice(0, 3).join(", ")}` : "",
  ].filter(Boolean);
  const who = (x.who && typeof x.who === "object" ? x.who : null) as R | null;
  const whoLine = who && s(who.name, 80) ? `${s(who.name, 80)}${s(who.title, 80) ? ` (${s(who.title, 80)})` : ""}${s(who.email, 120) ? ` <${s(who.email, 120)}>` : ""}` : "";
  const ppl = arr<R>(x.people).filter((p) => s(p.name, 80) && s(p.name, 80).toLowerCase() !== s(who?.name, 80).toLowerCase());
  const cts = arr<R>(x.contacts).filter((c) => s(c.name, 80) || s(c.email, 120));
  const emails = arr<string>(f.emails).filter((e) => !cts.some((c) => s(c.email, 120).toLowerCase() === e.toLowerCase()));
  const apply = s(x.application_url, 300) || s(f.apply_url, 300);
  const founders = arr<R>(x.founders).filter((fo) => arr(fo.people).length);
  const deals = arr<R>(x.deals).map((dl) => [s(dl.company, 80), s(dl.stage, 30), s(dl.amount, 20), s(dl.date, 10) && new Date(s(dl.date, 10)).toLocaleDateString("en-GB", { month: "short", year: "numeric" })].filter(Boolean).join(" · ")).filter(Boolean).slice(0, 4);
  const drafts = (note?.drafts ?? null) as R | null;
  const prep = (note?.prep ?? null) as R | null;
  const status = s(note?.status, 20);
  const prof = profileUrl(x);

  const ul = (items: string[]) => items.length ? `<ul style="margin:0 0 6px;padding-left:18px;${SMALL}">${items.map((i) => `<li style="margin-bottom:3px;">${i}</li>`).join("")}</ul>` : "";
  const sec = (label: string, body: string) => body ? `<p style="${LABEL}">${escapeHtml(label)}</p>${body}` : "";
  const html = `<div style="border:1px solid #e3e8e5;border-radius:12px;padding:16px 18px;margin:0 0 16px;">
<p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:18px;font-weight:700;color:${BRAND_NAVY};">${n}. ${prof ? `<a href="${escapeHtml(prof)}" style="color:${BRAND_NAVY};text-decoration:none;">${escapeHtml(name)}</a>` : escapeHtml(name)}</p>
${meta ? `<p style="${SMALL}color:#6b7570;">${escapeHtml(meta)}</p>` : ""}
<p style="${SMALL}">${badges.map((b) => `<span style="display:inline-block;background:#eef7f0;border-radius:999px;padding:2px 10px;margin:0 6px 4px 0;font-size:12px;color:#1f5f33;">${escapeHtml(b)}</span>`).join("")}${status ? `<span style="display:inline-block;background:#f1f1f1;border-radius:999px;padding:2px 10px;font-size:12px;">Status: ${escapeHtml(status.replace("_", " "))}</span>` : ""}</p>
${sec("Why they fit", ul(evidence.map(escapeHtml)))}
${stated.length ? `<p style="${SMALL}color:#6b7570;">Their profile also says: ${escapeHtml(stated.join("; "))}</p>` : ""}
${sec("In their own words", quotes.map((q) => `<p style="${SMALL}font-style:italic;border-left:3px solid #7ED957;padding-left:10px;">“${escapeHtml(q.text)}”${q.source ? ` <span style="font-style:normal;">(${link(q.source, "source")})</span>` : ""}</p>`).join(""))}
${sec("How they invest", ul(how.map(escapeHtml)))}
${whoLine ? sec("Email first", `<p style="${SMALL}"><b>${escapeHtml(whoLine)}</b><br>${escapeHtml(s(who!.why, 400))}</p>`) : ""}
${sec("Who to contact", ul([
  ...ppl.map((p) => `<b>${escapeHtml(s(p.name, 80))}</b>${s(p.role, 80) ? ` · ${escapeHtml(s(p.role, 80))}` : ""}${s(p.linkedin, 200) ? ` · ${link(s(p.linkedin, 200), "LinkedIn")}` : ""}`),
  ...cts.map((c) => `<b>${escapeHtml(s(c.name, 80))}</b>${s(c.title, 80) ? ` · ${escapeHtml(s(c.title, 80))}` : ""}${s(c.email, 120) ? ` · ${link(`mailto:${s(c.email, 120)}`, s(c.email, 120))}` : ""}`),
  ...emails.map((e) => `Public email on their site: ${link(`mailto:${e}`, e)}`),
  apply ? `Pitch / apply: ${link(ensure(apply), "their form")}` : "",
  s(x.website, 300) ? `Website: ${link(ensure(s(x.website, 300)), s(x.website, 300).replace(/^https?:\/\/(www\.)?/, ""))}` : "",
].filter(Boolean)))}
${sec("Ask for an intro — founders they backed", ul(founders.map((fo) => `<b>${escapeHtml(s(fo.company, 80))}</b>: ${arr<R>(fo.people).map((p) => `${escapeHtml(s(p.name, 80))}${s(p.role, 60) ? ` (${escapeHtml(s(p.role, 60))})` : ""}${s(p.linkedin, 200) ? ` ${link(s(p.linkedin, 200), "LinkedIn")}` : ""}`).join(", ")}`)))}
${sec("Recent deals", ul(deals.map(escapeHtml)))}
${drafts && s(drafts.email, 1400) ? sec("Draft first email", `<p style="${SMALL}"><b>Subject:</b> ${escapeHtml(s(drafts.subject, 90))}</p><p style="${SMALL}white-space:pre-wrap;background:#f7f9f8;border-radius:8px;padding:10px;">${escapeHtml(s(drafts.email, 1400))}</p>`) : ""}
${prep && arr(prep.questions).length ? sec("They will likely ask", ul(arr<string>(prep.questions).map((q) => escapeHtml(s(q, 240))))) + (s(prep.angle, 300) ? `<p style="${SMALL}"><b>Lead with:</b> ${escapeHtml(s(prep.angle, 300))}</p>` : "") : ""}
</div>`;

  const t = (label: string, items: string[]) => items.length ? `${label}:\n${items.map((i) => `  - ${i}`).join("\n")}` : "";
  const text = [
    `${n}. ${name}${meta ? ` — ${meta}` : ""}`, badges.join(" · "),
    t("Why they fit", evidence), stated.length ? `Their profile also says: ${stated.join("; ")}` : "",
    t("In their own words", quotes.map((q) => `"${q.text}"${q.source ? ` (${q.source})` : ""}`)),
    t("How they invest", how),
    whoLine ? `Email first: ${whoLine} — ${s(who!.why, 400)}` : "",
    t("Who to contact", [...people(x), ...contactsOf(x), ...emails.map((e) => `Public email: ${e}`), apply ? `Pitch / apply: ${ensure(apply)}` : "", s(x.website, 300) ? `Website: ${s(x.website, 300)}` : ""].filter(Boolean)),
    t("Ask for an intro — founders they backed", foundersOf(x).filter((l) => !l.endsWith(": "))),
    t("Recent deals", deals),
    drafts && s(drafts.email, 1400) ? `Draft first email — Subject: ${s(drafts.subject, 90)}\n${s(drafts.email, 1400)}` : "",
    prep && arr(prep.questions).length ? t("They will likely ask", arr<string>(prep.questions).map((q) => s(q, 240))) : "",
    prof ? `Profile: ${prof}` : "",
  ].filter(Boolean).join("\n");
  return { html, text };
}

export function agentEmail(run: { id: string; criteria?: Record<string, unknown> | null; results?: unknown }, f: Frame = {}, notes: Map<string, R> = new Map()): RenderedEmail {
  const results = arr(run.results).filter((x) => s(x.name));
  const c = run.criteria ?? {};
  const raise = num(c.raise_usd);
  const lead = [s(c.sector, 40), s(c.stage, 20).replace(/_/g, "-"), s(c.country, 20) || "anywhere in Africa", raise ? `raising US$${raise.toLocaleString("en-US")}` : ""].filter(Boolean).join(" · ");
  const paid = results.filter((x) => !x.free);
  const free = results.filter((x) => x.free);
  const blocks = [
    ...paid.map((x, i) => investorBlock(x, i + 1, notes.get(s(x.id, 60)))),
    ...(free.length ? [{ html: `<p style="${LABEL}margin-top:20px;">Worth a try (free)</p>`, text: "\nWORTH A TRY (FREE)" }] : []),
    ...free.map((x, i) => investorBlock(x, paid.length + i + 1, notes.get(s(x.id, 60)))),
  ];
  const howTo = {
    html: `<p style="${SMALL}">How to use this: start with the founders they backed (a warm intro beats a cold email), then the named people, then the public email or form. Everything here comes from the investor's own website, their portfolio and published deals — check before you send.</p>`,
    text: "How to use this: start with the founders they backed (a warm intro beats a cold email), then the named people, then the public email or form. Everything here comes from the investor's own website, their portfolio and published deals — check before you send.",
  };
  const e = wrap("agent", f, f.sharedBy ? `Investor shortlist from ${f.sharedBy}: ${results.length} ${results.length === 1 ? "investor" : "investors"}` : `Your investor shortlist: ${results.length} ${results.length === 1 ? "investor" : "investors"}`,
    "Investor shortlist", lead ? `Matched for ${lead}.` : "",
    [howTo, ...blocks],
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
    let q = admin.from("investor_agent_runs").select("id, criteria, results, investor_ids").eq("user_id", uid);
    if (id) q = q.eq("id", id);
    const { data } = await q.order("created_at", { ascending: false }).limit(1);
    const run = data?.[0];
    if (!run) return null;
    // Latest people / site facts / portfolio founders, and the founder's drafts and prep.
    const ids = (run.investor_ids ?? []) as string[];
    const results = arr<R>(run.results);
    const cos = results.flatMap((r) => arr<R>(r.portfolio).map((p) => s(p.id, 60))).filter(Boolean);
    const [ie, ce, nt] = await Promise.all([
      ids.length ? admin.from("investor_enrichment").select("investor_id, people, facts").in("investor_id", ids) : Promise.resolve({ data: [] }),
      cos.length ? admin.from("company_enrichment").select("company_id, founders").in("company_id", cos) : Promise.resolve({ data: [] }),
      ids.length ? admin.from("investor_agent_notes").select("investor_id, status, drafts, prep").eq("user_id", uid).in("investor_id", ids) : Promise.resolve({ data: [] }),
    ]);
    const en = new Map(arr<R>((ie as { data: unknown }).data).map((x) => [s(x.investor_id, 60), x]));
    const cf = new Map(arr<R>((ce as { data: unknown }).data).map((x) => [s(x.company_id, 60), arr<R>(x.founders)]));
    const merged = results.map((r) => {
      const e = en.get(s(r.id, 60));
      const founders = arr<R>(r.portfolio).filter((p) => (cf.get(s(p.id, 60)) ?? []).length).map((p) => ({ company: p.name, people: cf.get(s(p.id, 60)) }));
      return { ...r, people: arr(e?.people).length ? e!.people : r.people, facts: e?.facts ?? r.facts, founders: founders.length ? founders : r.founders };
    });
    // Shared with the team too: the drafts and prep are what they need to act.
    const notes = new Map(arr<R>((nt as { data: unknown }).data).map((x) => [s(x.investor_id, 60), x]));
    return agentEmail({ ...run, results: merged }, f, notes);
  }
  let dq = admin.from("deal_files").select("id, title, investor_name, latest_version").eq("user_id", uid).gt("latest_version", 0);
  if (id) dq = dq.eq("id", id);
  const { data: deals } = await dq.order("updated_at", { ascending: false }).limit(1);
  const deal = deals?.[0];
  if (!deal) return null;
  const { data: v } = await admin.from("deal_file_versions").select("summary, clauses, missing").eq("deal_id", deal.id).eq("version", deal.latest_version).maybeSingle();
  return dealEmail(deal, v, f);
}
