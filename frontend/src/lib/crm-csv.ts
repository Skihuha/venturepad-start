// ── Investor tracker: CSV import ──────────────────────────────────────────────
// Reads a CSV (our own export, or a sheet with similar headings) into rows the
// tracker can add. Pure, so it is tested without a browser.

/** RFC 4180-ish: quotes, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim())) rows.push(row);
  return rows;
}

const ALIASES: Record<string, string[]> = {
  name: ["investor name", "name", "contact", "contact name", "investor", "partner"],
  organization: ["organization/fund", "organization", "organisation", "fund", "firm", "company", "vc"],
  email: ["email", "e-mail", "email address"],
  website: ["website", "url", "site", "web"],
  amount: ["target amount", "amount", "cheque", "check size", "ticket"],
  notes: ["notes", "note", "comments"],
  stageId: ["stage", "status", "pipeline stage"],
};

export interface ImportRow { name: string; organization: string; email?: string; website?: string; amount?: string; notes?: string; stageId: string }

/** Rows ready to add, plus how many lines were skipped (no name and no fund). */
export function csvToInvestors(text: string, stageIds: string[], max = 200): { rows: ImportRow[]; skipped: number } {
  const [head, ...body] = parseCsv(text);
  if (!head) return { rows: [], skipped: 0 };
  const h = head.map((x) => x.trim().toLowerCase());
  const col = (k: string) => h.findIndex((x) => ALIASES[k].includes(x));
  const idx = Object.fromEntries(Object.keys(ALIASES).map((k) => [k, col(k)])) as Record<string, number>;
  const get = (r: string[], k: string) => (idx[k] >= 0 ? (r[idx[k]] ?? "").trim() : "");
  const rows: ImportRow[] = [];
  let skipped = 0;
  for (const r of body) {
    const name = get(r, "name"), org = get(r, "organization");
    if (!name && !org) { skipped++; continue; }
    if (rows.length >= max) { skipped++; continue; }
    const stage = get(r, "stageId").toLowerCase().replace(/\s+/g, "-");
    rows.push({
      name: name || org, organization: org || name,
      email: get(r, "email") || undefined, website: get(r, "website") || undefined,
      amount: get(r, "amount") || undefined, notes: get(r, "notes") || undefined,
      stageId: stageIds.includes(stage) ? stage : "lead",
    });
  }
  return { rows, skipped };
}
