// ── Market alerts: the daily email listing new rounds that match a person's alerts ──
// Rounds come from data_alerts_due() (SQL): each round once per person, with the alert
// that matched it. Only facts from the round: company, round, amount if known, who led,
// and the article.
import { appLink, baseHtml, escapeHtml, H_STYLE, P_STYLE, type RenderedEmail } from "./email.ts";

export interface AlertItem {
  alert: string; kind: "sector" | "country" | "investor" | "company" | "search" | "thesis"; company: string; company_slug: string;
  stage: string | null; amount_usd: number | null; date: string | null; leads: string | null; source_url: string | null;
  /** An acquisition or listing, not a funding round. */
  exit?: boolean;
  /** Thesis alerts: why the round fits ("Fintech · Kenya · Seed · no lead named"). */
  why?: string | null;
}

export function usd(n: number | null): string | null {
  if (n == null) return null;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** "Seed, $1.2M, led by X" — only the parts that are known. */
export function roundLine(i: AlertItem): string {
  if (i.exit) return [i.stage === "IPO" ? "Listing (exit)" : "Acquisition (exit)", usd(i.amount_usd)].filter(Boolean).join(", ");
  return [i.stage ?? "New round", usd(i.amount_usd), i.leads ? `led by ${i.leads}` : null].filter(Boolean).join(", ");
}

const companyLink = (slug: string) => appLink(`/market-intelligence/company?id=${encodeURIComponent(slug)}`);

export function alertsEmail(firstName: string, items: AlertItem[]): RenderedEmail {
  const shown = items.slice(0, 30);
  const subject = items.length === 1 ? `New round: ${items[0].company} (${items[0].alert})` : `${items.length} new rounds match your alerts`;
  const groups = new Map<string, AlertItem[]>();
  for (const i of shown) groups.set(i.alert, [...(groups.get(i.alert) ?? []), i]);
  const html = baseHtml(`
    <h2 style="${H_STYLE}">Hi ${escapeHtml(firstName || "there")}, new rounds for your alerts.</h2>
    ${[...groups].map(([alert, rows]) => `
      <p style="${P_STYLE}margin-bottom:6px;"><strong>${escapeHtml(alert)}</strong></p>
      <ul style="padding-left:18px;margin:0 0 16px;font-family:Arial,sans-serif;font-size:15px;color:#333;line-height:1.6;">
        ${rows.map((i) => `<li style="margin:0 0 8px;"><a href="${companyLink(i.company_slug)}" style="color:#0F1419;font-weight:700;">${escapeHtml(i.company)}</a> · ${escapeHtml(roundLine(i))}${i.date ? ` · ${escapeHtml(i.date)}` : ""}${i.source_url ? ` · <a href="${escapeHtml(i.source_url)}" style="color:#0F1419;">article</a>` : ""}${i.why ? `<br><span style="color:#555;font-size:14px;">Fits: ${escapeHtml(i.why)}</span>` : ""}</li>`).join("")}
      </ul>`).join("")}
    ${items.length > shown.length ? `<p style="${P_STYLE}">And ${items.length - shown.length} more in Market Intelligence.</p>` : ""}
    <p style="${P_STYLE}font-size:14px;">Change your alerts: <a href="${appLink("/market-intelligence?tab=deals#alerts")}" style="color:#0F1419;">Market › Deals</a>${shown.some((i) => i.kind === "thesis") ? ` · thesis alert: <a href="${appLink("/investor/dashboard#fits")}" style="color:#0F1419;">Home</a>` : ""}.</p>`,
    subject);
  const text = `Hi ${firstName || "there"}, new rounds for your alerts:\n\n` +
    [...groups].map(([alert, rows]) => `${alert}\n` + rows.map((i) => `- ${i.company}: ${roundLine(i)}${i.date ? ` (${i.date})` : ""}${i.why ? `\n  Fits: ${i.why}` : ""}${i.source_url ? `\n  ${i.source_url}` : ""}`).join("\n")).join("\n\n") +
    (items.length > shown.length ? `\n\nAnd ${items.length - shown.length} more in Market Intelligence.` : "") +
    `\n\nChange your alerts: ${appLink("/market-intelligence?tab=deals#alerts")}\n\n— MyGee, VenturePrep`;
  return { subject, html, text };
}

export interface AnswerItem { id: string; question: string; answer: string; link: string | null }

/** Our answer to a question someone asked in Market (by hand, with sources). */
export function answerEmail(firstName: string, q: AnswerItem): RenderedEmail {
  const subject = "Your Market question is answered";
  const link = q.link ? (q.link.startsWith("/") ? appLink(q.link) : q.link) : null;
  const html = baseHtml(`
    <h2 style="${H_STYLE}">Hi ${escapeHtml(firstName || "there")}, here is the answer to your question.</h2>
    <p style="${P_STYLE}"><strong>You asked:</strong> ${escapeHtml(q.question)}</p>
    <p style="${P_STYLE}white-space:pre-line;">${escapeHtml(q.answer)}</p>
    ${link ? `<p style="${P_STYLE}"><a href="${escapeHtml(link)}" style="color:#0F1419;font-weight:700;">Open the data</a></p>` : ""}
    <p style="${P_STYLE}font-size:14px;">Was it useful? Tell us in <a href="${appLink("/market-intelligence?tab=deals#questions")}" style="color:#0F1419;">Market › Deals</a>: it decides what we build next.</p>`,
    subject);
  const text = `Hi ${firstName || "there"}, here is the answer to your question.\n\nYou asked: ${q.question}\n\n${q.answer}\n` +
    (link ? `\nOpen the data: ${link}\n` : "") + `\nWas it useful? ${appLink("/market-intelligence?tab=deals#questions")}\n\n— MyGee, VenturePrep`;
  return { subject, html, text };
}
