// ── Digest emails: matching funding calls, package notices, weekly market ─────
// Pure builders, built only from live rows passed in. Empty sections are left out.
import { appLink, baseHtml, button, escapeHtml, H_STYLE, P_STYLE, type RenderedEmail } from "./email.ts";
import { regionOf, toCountryCode } from "./investor-match.ts";

export interface Call { id: string; slug?: string | null; title: string; organization?: string | null; amount_display?: string | null; deadline?: string | null; is_rolling?: boolean | null; countries?: string[] | null; sectors?: string[] | null; stages?: string[] | null; created_at?: string }
export interface Founder { country?: string | null; sector?: string | null; stage?: string | null }

const norm = (s: string) => s.trim().toUpperCase().replace(/[\s-]+/g, "_");

/** Does a funding call fit this founder's country and sector? (Empty lists mean "anyone".) */
export function callFits(c: Call, f: Founder): boolean {
  const code = toCountryCode(f.country ?? "");
  const places = (c.countries ?? []).map(norm);
  const placeOk = !places.length || places.some((p) => p === "GLOBAL" || p === "AFRICA") ||
    (!!code && (places.includes(code) || places.some((p) => toCountryCode(p) === code) || places.some((p) => regionOf(code).includes(p))));
  if (!placeOk) return false;
  const sector = (f.sector ?? "").trim().toLowerCase();
  const sectors = (c.sectors ?? []).map((s) => s.toLowerCase());
  const sectorOk = !sectors.length || (!!sector && sectors.some((s) => s.includes(sector) || sector.includes(s)));
  return sectorOk;
}

/** Specific matches first (they name the founder's sector or country), then soonest deadline. */
export function rankCalls(calls: Call[], f: Founder): Call[] {
  const code = toCountryCode(f.country ?? "");
  const sector = (f.sector ?? "").toLowerCase();
  const specific = (c: Call) => ((c.sectors ?? []).some((s) => sector && s.toLowerCase().includes(sector)) ? 2 : 0) + ((c.countries ?? []).map(norm).includes(code) ? 1 : 0);
  const due = (c: Call) => (c.deadline ? Date.parse(c.deadline) : Number.MAX_SAFE_INTEGER);
  return calls.filter((c) => callFits(c, f)).sort((a, b) => specific(b) - specific(a) || due(a) - due(b));
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Nairobi" });
function callLine(c: Call): string {
  const bits = [c.organization, c.amount_display, c.deadline ? `closes ${fmtDate(c.deadline)}` : c.is_rolling ? "rolling" : null].filter(Boolean);
  return `${c.title}${bits.length ? ` (${bits.join(" · ")})` : ""}`;
}

export interface Section { title: string; items: Array<{ text: string; href?: string }>; more?: { href: string; label: string } }
function sectionHtml(sec: Section): string {
  if (!sec.items.length) return "";
  return `<p style="${P_STYLE}margin:22px 0 8px;font-size:13px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#555;">${escapeHtml(sec.title)}</p>
<ul style="margin:0 0 8px;padding-left:18px;font-family:Arial,sans-serif;font-size:15px;color:#333;line-height:1.55;">${sec.items.map((i) => `<li style="margin-bottom:8px;">${i.href ? `<a href="${i.href}" style="color:#0F1419;">${escapeHtml(i.text)}</a>` : escapeHtml(i.text)}</li>`).join("")}</ul>
${sec.more ? `<p style="${P_STYLE}font-size:14px;"><a href="${sec.more.href}" style="color:#0F1419;font-weight:700;">${escapeHtml(sec.more.label)} →</a></p>` : ""}`;
}
function sectionText(sec: Section): string {
  if (!sec.items.length) return "";
  return `\n${sec.title.toUpperCase()}\n${sec.items.map((i) => `- ${i.text}${i.href ? `\n  ${i.href}` : ""}`).join("\n")}${sec.more ? `\n${sec.more.label}: ${sec.more.href}` : ""}\n`;
}
/** Funding calls are a founder screen; everyone else gets the public weekly page. */
const callHref = (forFounder = true) => appLink(forFounder ? "/opportunities" : "/this-week");

/** A programme's email: one line, then short lists (this week's steps, sessions, who needs a hand). */
export function programmeEmail(firstName: string, o: { subject: string; intro: string; sections: Section[]; link: string; cta: string }): RenderedEmail {
  const href = appLink(o.link.startsWith("/") ? o.link : "/dashboard");
  const html = baseHtml(`<h1 style="${H_STYLE}">${escapeHtml(o.subject)}</h1>
<p style="${P_STYLE}">Hi ${escapeHtml(firstName)},</p><p style="${P_STYLE}">${escapeHtml(o.intro)}</p>${o.sections.map(sectionHtml).join("")}
<p style="margin:22px 0;">${button(href, o.cta)}</p>`, o.intro);
  return { subject: o.subject.slice(0, 120), html, text: `Hi ${firstName},\n\n${o.intro}\n${o.sections.map(sectionText).join("")}\n${o.cta}: ${href}` };
}

// ── 4E: new funding calls that fit ───────────────────────────────────────────
export function callsEmail(firstName: string, calls: Call[]): RenderedEmail {
  const top = calls.slice(0, 5);
  const sec: Section = { title: top.length === 1 ? "New funding call" : `${top.length} new funding calls`, items: top.map((c) => ({ text: callLine(c), href: callHref() })), more: calls.length > 5 ? { href: appLink("/opportunities"), label: `See all ${calls.length}` } : undefined };
  const subject = top.length === 1 ? `New funding call for you: ${top[0].title.slice(0, 60)}` : `${calls.length} new funding calls that fit your startup`;
  const html = baseHtml(`<h1 style="${H_STYLE}">Hi ${escapeHtml(firstName)}, new calls that fit you</h1>
<p style="${P_STYLE}">These opened in the last day and match your sector and country.</p>${sectionHtml(sec)}
<p style="margin:22px 0;">${button(appLink("/opportunities"), "See funding calls")}</p>`, subject);
  return { subject, html, text: `Hi ${firstName}, new calls that fit you\n${sectionText(sec)}\nSee funding calls: ${appLink("/opportunities")}` };
}

// ── 4A: package ending / used up ─────────────────────────────────────────────
export function packageEmail(firstName: string, kind: "ending" | "used", o: { name: string; endsAt?: Date | null; left?: string[] }): RenderedEmail {
  const ending = kind === "ending";
  const subject = ending ? `Your ${o.name} ends ${o.endsAt ? fmtDate(o.endsAt.toISOString()) : "soon"}` : `You've used everything in your ${o.name}`;
  const lead = ending
    ? `Your ${o.name} ends ${o.endsAt ? `on ${fmtDate(o.endsAt.toISOString())}` : "soon"}.${o.left?.length ? " You still have:" : ""}`
    : `You've used everything in your ${o.name}. Well done for putting it to work.`;
  const items = (o.left ?? []).map((t) => ({ text: t }));
  const html = baseHtml(`<h1 style="${H_STYLE}">Hi ${escapeHtml(firstName)}</h1><p style="${P_STYLE}">${escapeHtml(lead)}</p>
${sectionHtml({ title: "Left to use", items })}
<p style="margin:22px 0;">${button(appLink(ending && items.length ? "/dashboard" : "/credits"), ending && items.length ? "Use it now" : "See packages")}</p>`, lead);
  return { subject, html, text: `Hi ${firstName}\n\n${lead}\n${items.map((i) => `- ${i.text}`).join("\n")}\n\n${appLink(ending && items.length ? "/dashboard" : "/credits")}` };
}

// ── 4B/4D etc.: an in-app notification, as an email ─────────────────────────
export function noticeEmail(firstName: string, n: { title: string; message?: string | null; link?: string | null }, cta = "Open VenturePrep"): RenderedEmail {
  const href = appLink(n.link && n.link.startsWith("/") ? n.link : "/dashboard");
  const html = baseHtml(`<h1 style="${H_STYLE}">${escapeHtml(n.title)}</h1>
<p style="${P_STYLE}">Hi ${escapeHtml(firstName)},</p>${n.message ? `<p style="${P_STYLE}">${escapeHtml(n.message)}</p>` : ""}
<p style="margin:22px 0;">${button(href, cta)}</p>`, n.message ?? n.title);
  return { subject: n.title.slice(0, 120), html, text: `Hi ${firstName},\n\n${n.title}\n${n.message ?? ""}\n\n${cta}: ${href}` };
}

// ── 4G: accelerator invite ───────────────────────────────────────────────────
export function cohortInviteEmail(o: { programme: string; role: string; inviter?: string | null; startup?: string | null; url: string; expiresAt: Date }): RenderedEmail {
  const subject = `You're invited to ${o.programme} on VenturePrep`;
  const lead = `${o.inviter ? `${o.inviter} invited you` : "You've been invited"} to join ${o.programme} ${o.role === "founder" ? `with ${o.startup || "your startup"}` : o.role === "admin" ? "as a programme admin" : `as a ${o.role}`}.`;
  const html = baseHtml(`<h1 style="${H_STYLE}">${escapeHtml(subject)}</h1><p style="${P_STYLE}">${escapeHtml(lead)}</p>
<p style="margin:22px 0;">${button(o.url, "Accept the invite")}</p>
<p style="${P_STYLE}font-size:13px;color:#666;">The link works once and ends on ${escapeHtml(fmtDate(o.expiresAt.toISOString()))}. Sign in with this email address to accept.</p>`, lead);
  return { subject, html, text: `${lead}\n\nAccept the invite: ${o.url}\nThe link works once and ends on ${fmtDate(o.expiresAt.toISOString())}.` };
}

// ── 5: weekly market email ───────────────────────────────────────────────────
export interface Deal { company: string; amount?: string | null; stage?: string | null; investors?: string[] | null; source?: string | null }
export interface EventRow { title: string; when: string; where?: string | null; link?: string | null }
export interface WeeklyData {
  role: "founder" | "advisor" | "investor" | "general";
  firstName: string;
  calls: Call[]; deals: Deal[]; activeInvestors: string[]; events: EventRow[];
  /** founders */ readiness?: number | null; nextStep?: { label: string; path: string } | null;
  /** advisors: open requests founders posted, by service */ asks?: Array<{ service: string; count: number }>;
  /** investors: founders who opted in, by sector and stage */ ready?: Array<{ sector: string; stage: string; founders: number }>;
}

export function weeklyEmail(d: WeeklyData): RenderedEmail | null {
  const sections: Section[] = [];
  if (d.role === "investor") {
    if (d.ready?.length) sections.push({ title: "Investor-ready founders on VenturePrep", items: d.ready.slice(0, 8).map((r) => ({ text: `${r.sector || "Other"}, ${r.stage || "any stage"}: ${r.founders} ${r.founders === 1 ? "founder" : "founders"}` })), more: { href: appLink("/market-intelligence"), label: "See them in Market Intelligence" } });
  }
  if (d.role === "advisor") {
    if (d.asks?.length) sections.push({ title: "What founders are asking advisors for", items: d.asks.slice(0, 6).map((a) => ({ text: `${a.service}: ${a.count} open ${a.count === 1 ? "request" : "requests"}` })), more: { href: appLink("/advisor/panel"), label: "Open your advisor panel" } });
  }
  if (d.role !== "investor" && d.calls.length) {
    sections.push({ title: d.role === "founder" ? "New funding calls for you" : "New funding calls", items: d.calls.slice(0, 5).map((c) => ({ text: callLine(c), href: callHref(d.role === "founder") })), more: d.calls.length > 5 ? { href: callHref(d.role === "founder"), label: `See all ${d.calls.length}` } : undefined });
  }
  if (d.deals.length) sections.push({ title: "Recent deals", items: d.deals.slice(0, 5).map((x) => ({ text: `${x.company}${x.amount ? ` raised ${x.amount}` : " raised"}${x.stage ? ` (${x.stage})` : ""}${x.investors?.length ? ` from ${x.investors.slice(0, 3).join(", ")}` : ""}`, href: x.source ?? undefined })) });
  if (d.activeInvestors.length && d.role !== "advisor") sections.push({ title: "Investors active this week", items: [{ text: d.activeInvestors.slice(0, 8).join(", ") }] });
  if (d.events.length) sections.push({ title: "Events next week", items: d.events.slice(0, 5).map((e) => ({ text: `${e.title}, ${e.when}${e.where ? `, ${e.where}` : ""}`, href: e.link ?? undefined })), more: { href: appLink("/sessions"), label: "All events" } });
  if (!sections.length) return null; // nothing real to say this week: send nothing

  let personal = "";
  let personalText = "";
  if (d.role === "founder" && (d.readiness != null || d.nextStep)) {
    personal = `<table cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 8px;background:#f2f7ef;border-left:4px solid #7ED957;border-radius:6px;"><tr><td style="padding:14px 16px;font-family:Arial,sans-serif;font-size:15px;color:#333;line-height:1.6;">
${d.readiness != null ? `Your readiness score: <b>${Math.round(d.readiness)}/100</b><br/>` : ""}${d.nextStep ? `Your next step: <a href="${appLink(d.nextStep.path)}" style="color:#0F1419;font-weight:700;">${escapeHtml(d.nextStep.label)}</a>` : ""}</td></tr></table>`;
    personalText = `${d.readiness != null ? `Your readiness score: ${Math.round(d.readiness)}/100\n` : ""}${d.nextStep ? `Your next step: ${d.nextStep.label} ${appLink(d.nextStep.path)}\n` : ""}`;
  }
  const subject = d.role === "investor" ? "This week on VenturePrep: founders and deals"
    : d.role === "advisor" ? "This week on VenturePrep: what founders need"
    : d.calls.length ? `This week: ${d.calls.length} funding ${d.calls.length === 1 ? "call" : "calls"}${d.role === "founder" ? " for you" : ""}, deals and events`
    : "This week in African startup funding";
  const html = baseHtml(`<h1 style="${H_STYLE}">Good morning, ${escapeHtml(d.firstName)}</h1>
<p style="${P_STYLE}">Your Monday roundup, built from what's on VenturePrep this week.</p>${personal}${sections.map(sectionHtml).join("")}
<p style="margin:24px 0 8px;">${button(appLink("/this-week"), "See this week")}</p>`, subject);
  const text = `Good morning, ${d.firstName}\n\n${personalText}${sections.map(sectionText).join("")}\nSee this week: ${appLink("/this-week")}`;
  return { subject, html, text };
}

/** The founder's next step, from what they've done so far. */
export function nextStepFor(done: { dna: boolean; deck: boolean; sim: boolean; agent: boolean }): { label: string; path: string } | null {
  if (!done.dna) return { label: "Take the Founder DNA test", path: "/agent0" };
  if (!done.deck) return { label: "Get your deck checked by Deck Doctor", path: "/deck/review" };
  if (!done.sim) return { label: "Practise your pitch in the Pitch Simulator", path: "/simulation" };
  if (!done.agent) return { label: "Build your investor shortlist", path: "/investor-agent" };
  return { label: "Follow up with your investors", path: "/crm" };
}
