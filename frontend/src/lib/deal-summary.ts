// ── Deal summary: one line, labels, and the printable one-pager ──────────────
import { money, pct, round, payout, type CapTable, type DealTerms } from "@/lib/deal-math";
import { checkClauses, topAsks, verdict, RATING_LABEL } from "@/lib/deal-clauses";

export const INSTRUMENT_LABEL: Record<DealTerms["instrument"], string> = {
  safe: "SAFE", note: "Convertible note", equity: "Equity (priced round)", loan: "Loan / venture debt",
};

export const TERM_LABEL: Partial<Record<keyof DealTerms, string>> = {
  instrument: "Instrument", currency: "Currency", investor_name: "Investor", amount: "Amount", pre_money: "Pre-money valuation",
  valuation_cap: "Valuation cap", cap_type: "Cap type", discount_pct: "Discount %", interest_pct: "Interest % a year",
  term_months: "Term / maturity (months)", mfn: "Most favoured nation", pro_rata: "Pro-rata right", option_pool_pct: "Option pool %",
  pool_pre_money: "Pool created before the money", liq_pref_multiple: "Liquidation preference (x)", participating: "Participating",
  participation_cap: "Participation cap (x)", anti_dilution: "Anti-dilution", board_investor: "Investor board seats",
  board_founder: "Founder board seats", board_independent: "Independent board seats", vesting_months: "Founder vesting (months)",
  vesting_cliff_months: "Vesting cliff (months)", vesting_credit_months: "Vesting credit (months)", dividends_pct: "Dividend %",
  cumulative_dividends: "Cumulative dividends", redemption: "Redemption right", redemption_years: "Redemption after (years)",
  drag_along: "Drag-along", no_shop_days: "No-shop (days)", protective_provisions: "Investor vetoes", governing_law: "Governing law",
  holding_company: "Holding company", security: "Security / guarantee",
};

const MONEY_KEYS = new Set<keyof DealTerms>(["amount", "pre_money", "valuation_cap"]);

/** A term's value as a founder would read it. */
export function formatTerm(key: keyof DealTerms, v: unknown, currency = "USD"): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.length ? v.join("; ") : "—";
  if (typeof v === "number" && MONEY_KEYS.has(key)) return money(v, currency);
  if (key === "instrument") return INSTRUMENT_LABEL[v as DealTerms["instrument"]] ?? String(v);
  if (key === "anti_dilution") return ({ none: "None", broad_wa: "Broad-based weighted average", narrow_wa: "Narrow-based weighted average", full_ratchet: "Full ratchet" } as Record<string, string>)[String(v)] ?? String(v);
  if (key === "cap_type") return v === "post" ? "Post-money" : "Pre-money";
  return String(v);
}

/** "$250k SAFE · $2.5M post-money cap · 20% discount · MFN" */
export function dealLine(t: DealTerms): string {
  const c = t.currency || "USD";
  const bits: string[] = [];
  bits.push(`${t.amount ? money(t.amount, c) + " " : ""}${INSTRUMENT_LABEL[t.instrument] ?? "deal"}`);
  if (t.instrument === "equity" && t.pre_money) bits.push(`${money(t.pre_money, c)} pre-money`);
  if ((t.instrument === "safe" || t.instrument === "note") && t.valuation_cap) bits.push(`${money(t.valuation_cap, c)} ${t.cap_type === "pre" ? "pre" : "post"}-money cap`);
  if (t.discount_pct) bits.push(`${t.discount_pct}% discount`);
  if (t.interest_pct) bits.push(`${t.interest_pct}% interest`);
  if (t.term_months) bits.push(`${t.term_months} months`);
  if (t.liq_pref_multiple) bits.push(`${t.liq_pref_multiple}x ${t.participating ? "participating" : "non-participating"} preference`);
  if (t.option_pool_pct) bits.push(`${t.option_pool_pct}% pool${t.pool_pre_money ? " (pre-money)" : ""}`);
  if (t.mfn) bits.push("MFN");
  return bits.join(" · ");
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** A self-contained HTML page: print it or save it as PDF. */
export function summaryHtml(o: { title: string; investor?: string | null; terms: DealTerms; cap: CapTable; exits: number[]; nextPreMoney?: number | null; date?: Date }): string {
  const t = o.terms, c = t.currency || "USD";
  const r = round(t, o.cap, o.nextPreMoney ?? null);
  const checks = checkClauses(t, o.cap);
  const v = verdict(checks);
  const asks = topAsks(checks);
  const rows = (Object.keys(TERM_LABEL) as (keyof DealTerms)[])
    .filter((k) => k !== "currency" && t[k] !== null && t[k] !== undefined && t[k] !== "" && !(Array.isArray(t[k]) && !(t[k] as unknown[]).length))
    .map((k) => `<tr><td>${esc(TERM_LABEL[k])}</td><td>${esc(formatTerm(k, t[k], c))}</td></tr>`).join("");
  const own = r.ok && t.instrument !== "loan"
    ? `<p>Founders own <b>${pct(r.founders)}</b> after this deal; the new investor owns <b>${pct(r.newInvestor)}</b>; the option pool is ${pct(r.pool)}.</p>` : (r.reason ? `<p>${esc(r.reason)}</p>` : "");
  const pays = o.exits.filter((x) => x > 0).map((x) => {
    const p = payout(t, r, x);
    return `<tr><td>${esc(money(x, c))}</td><td>${esc(money(p.founders, c))}</td><td>${esc(money(p.newInvestor + p.debtRepaid, c))}</td><td>${esc(money(p.others, c))}</td></tr>`;
  }).join("");
  const clauseRows = checks.map((k) => `<tr><td>${esc(k.title)}</td><td>${esc(k.value)}</td><td class="r-${k.rating}">${esc(RATING_LABEL[k.rating])}</td></tr>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(o.title)} — terms summary</title>
<style>body{font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#111;max-width:760px;margin:24px auto;padding:0 16px}
h1{font-size:20px;margin:0}h2{font-size:14px;margin:18px 0 6px;text-transform:uppercase;letter-spacing:.04em;color:#444}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left;vertical-align:top}
th{font-size:11px;color:#555}.line{font-size:15px;font-weight:600;margin:6px 0}.muted{color:#666;font-size:11px}
.r-walk_away{color:#b91c1c;font-weight:600}.r-negotiable{color:#b45309;font-weight:600}.r-standard{color:#15803d}
@media print{body{margin:0}}</style></head><body>
<h1>${esc(o.title)}</h1><div class="muted">${o.investor ? `With ${esc(o.investor)} · ` : ""}${esc((o.date ?? new Date()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }))}</div>
<p class="line">${esc(dealLine(t))}</p><p>${esc(v.text)}</p>
<h2>What you keep</h2>${own}
${pays ? `<h2>If the company is sold</h2><table><tr><th>Sale price</th><th>Founders</th><th>This investor</th><th>Others</th></tr>${pays}</table>` : ""}
${asks.length ? `<h2>Our asks</h2><ol>${asks.map((a) => `<li><b>${esc(a.title)}:</b> ${esc(a.ask)}${a.trade ? ` <i>(Trade: ${esc(a.trade)})</i>` : ""}</li>`).join("")}</ol>` : ""}
<h2>Terms</h2><table>${rows}</table>
${clauseRows ? `<h2>Clause check</h2><table><tr><th>Term</th><th>This deal</th><th>Rating</th></tr>${clauseRows}</table>` : ""}
<p class="muted">Prepared with VenturePrep's Deal Interrogator. Payouts assume a sale right after this deal and treat earlier investors as ordinary shareholders. This is not legal or financial advice — have a lawyer review the documents before you sign.</p>
</body></html>`;
}
