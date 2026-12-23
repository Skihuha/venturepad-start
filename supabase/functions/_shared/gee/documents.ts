// ── MyGee: which documents a funder asks for, and which the Vault has ─────────
// Classification is rule-based on the file's name, section and first-page text
// (already OCR'd by the Vault pipeline for scanned files). Dates and validity are
// checked in code. Nothing is uploaded or shared from here.

export interface DocType { id: string; label: string; words: RegExp; validMonths?: number; staleMonths?: number }

export const DOC_TYPES: DocType[] = [
  { id: "certificate_of_incorporation", label: "Certificate of incorporation / registration", words: /certificate of (incorporation|registration)|\bincorporation cert|business registration cert|\bcoi\b|\bregistration certificate/ },
  { id: "cr12", label: "CR12 (shareholding)", words: /\bcr ?12\b|\bshareholding (structure|details)|register of (members|shareholders)/ },
  { id: "tax_compliance", label: "Tax compliance certificate", words: /tax compliance|\btcc\b|tax clearance/, validMonths: 12 },
  { id: "tax_pin", label: "Tax PIN certificate", words: /\bkra pin\b|\bpin certificate\b|\btax (pin|identification) (certificate|number)|\btin certificate/ },
  { id: "business_permit", label: "Business permit / licence", words: /business permit|single business permit|trading licen[cs]e|business licen[cs]e/, validMonths: 12 },
  { id: "audited_financials", label: "Audited financial statements", words: /audited (financial|accounts|statements)|financial statements|annual (accounts|report)\b/, staleMonths: 18 },
  { id: "management_accounts", label: "Management accounts", words: /management accounts|income statement|profit (and|&) loss|\bp ?& ?l\b|balance sheet|cash ?flow statement/, staleMonths: 6 },
  { id: "bank_statements", label: "Bank statements", words: /bank statements?/, staleMonths: 3 },
  { id: "financial_model", label: "Financial model / projections", words: /financial (model|projections?|forecast)|projections?|forecast|\bbudget\b|(^|[^a-z])(fin|hub|business|revenue|operating|unit)?[_ -]?model([^a-z][^\n]*)?\.(xlsx|xls|ods|csv)\b/ },
  { id: "pitch_deck", label: "Pitch deck", words: /pitch ?deck|\bdeck\b|investor presentation|slides?/ },
  { id: "business_plan", label: "Business plan", words: /business plan|executive summary|one[- ]pager|company profile/ },
  { id: "cap_table", label: "Cap table", words: /cap(italisation|italization)? table|\bcap ?table\b/ },
  { id: "team_cvs", label: "Founder / team CVs", words: /\bcvs?\b|curriculum vitae|resumes?|team (bios|profiles)/ },
  { id: "id_document", label: "ID / passport of founders", words: /\bnational id\b|\bid (card|document|copy)|passport/ },
  { id: "impact_report", label: "Impact report", words: /impact (report|assessment|measurement)|\bsdg report/ },
  { id: "letters_of_support", label: "Letters of support / references", words: /letters? of (support|recommendation|reference)|references?\b|testimonials?/ },
  { id: "product_demo", label: "Product demo / video", words: /\bdemo\b|product video|pitch video|video (pitch|presentation)/ },
  { id: "legal_documents", label: "Legal documents (contracts, IP)", words: /\bcontracts?\b|\bagreements?\b|intellectual property|\bpatents?\b|trademarks?/ },
];
const BY_ID = Object.fromEntries(DOC_TYPES.map((d) => [d.id, d]));

/** Document requirements named in a page's text: one entry per type, with the sentence that asked for it. */
export function requirementsFromText(text: string): Array<{ type: string; label: string; evidence: string; mandatory: boolean }> {
  const out = new Map<string, { type: string; label: string; evidence: string; mandatory: boolean }>();
  const sentences = (text ?? "").split(/(?<=[.!?\n])\s+/).filter((s) => s.length < 600);
  for (const s of sentences) {
    const l = s.toLowerCase();
    if (!/\b(attach|upload|submit|provide|include|required|requirements?|documents?|copy of|copies of|must (have|include|provide)|please send|supporting|optional|needed|necessary|accepted)\b/.test(l)) continue;
    for (const d of DOC_TYPES) {
      if (d.words.test(l) && !out.has(d.id)) {
        out.set(d.id, { type: d.id, label: d.label, evidence: s.trim().slice(0, 300),
          // a document the page asks for is required unless the page softens it
          mandatory: !/\b(optional|if available|where available|if you have|if applicable|encouraged|nice to have|may (also )?(upload|attach|include|provide))\b/.test(l) });
      }
    }
  }
  return [...out.values()];
}

export interface VaultDoc { id: string; filename: string; display_name?: string | null; description?: string | null; section?: string | null; category?: string | null;
  file_type?: string | null; created_at?: string | null; updated_at?: string | null; first_page_text?: string | null; render_status?: string | null; ocr_status?: string | null; file_size?: number | null; version?: number | null; page_count?: number | null; kind?: string | null; storage_path?: string | null }

export interface ClassifiedDoc { id: string; title: string; types: string[]; dated: string | null; valid_until: string | null; problems: string[] }

const SECTION_HINT: Record<string, string> = { financials: "management_accounts", legal: "legal_documents", team: "team_cvs", overview: "pitch_deck", deck: "pitch_deck" };

/** What a Vault file is, from its name, section and first page. */
export function classify(doc: VaultDoc): ClassifiedDoc {
  const title = doc.display_name || doc.filename;
  const head = `${title}\n${doc.filename}\n${doc.description ?? ""}`.toLowerCase();
  const body = (doc.first_page_text ?? "").toLowerCase().slice(0, 4000);
  let types = DOC_TYPES.filter((d) => d.words.test(head)).map((d) => d.id);
  if (!types.length) types = DOC_TYPES.filter((d) => d.words.test(body.slice(0, 600))).map((d) => d.id).slice(0, 2);
  if (!types.length && doc.section && SECTION_HINT[doc.section]) types = [SECTION_HINT[doc.section]];
  const problems: string[] = [];
  if (doc.render_status === "failed") problems.push("This file couldn't be read (it may be damaged or password-protected).");
  if (doc.file_size === 0) problems.push("This file is empty.");
  // a stated expiry date wins; else the newest date on the first page is its date
  const exp = /(valid (until|till|through|to)|expir(es|y date|ing)( on)?|validity)\D{0,25}(\d{1,2}[\/\s-]\w{3,9}[\/\s-]\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})/i.exec(body);
  const valid_until = exp ? toIso(exp[5]) : null;
  const dates = [...body.matchAll(/\b(\d{1,2}(?:st|nd|rd|th)? \w{3,9},? \d{4}|\w{3,9} \d{1,2},? \d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})\b/g)].map((m) => toIso(m[1])).filter((d): d is string => !!d);
  const dated = dates.length ? dates.sort().at(-1)! : null;
  return { id: doc.id, title, types, dated, valid_until, problems };
}

function toIso(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return t;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return check(+m[3], +m[2] - 1, +m[1]);
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-](\w{3,9}),?[\s-](\d{4})$/.exec(t);
  if (m && months.indexOf(m[2].slice(0, 3).toLowerCase()) >= 0) return check(+m[3], months.indexOf(m[2].slice(0, 3).toLowerCase()), +m[1]);
  m = /^(\w{3,9}) (\d{1,2}),? (\d{4})$/.exec(t);
  if (m && months.indexOf(m[1].slice(0, 3).toLowerCase()) >= 0) return check(+m[3], months.indexOf(m[1].slice(0, 3).toLowerCase()), +m[2]);
  return null;
}
function check(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo, d));
  return dt.getUTCMonth() === mo && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
}
const addMonths = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };

export interface Recommendation {
  requirement: string; label: string; evidence: string | null; mandatory: boolean;
  status: "available" | "outdated" | "expired" | "unreadable" | "missing";
  files: Array<{ id: string; title: string; dated: string | null; valid_until: string | null; status: string; note: string | null }>;
  advice: string;
}

/** Matches each requirement to the founder's files and says what's usable. */
export function recommend(reqs: Array<{ type: string; label: string; evidence: string | null; mandatory: boolean }>, docs: VaultDoc[], today: string): Recommendation[] {
  const classified = docs.map(classify);
  return reqs.map((r) => {
    const t = BY_ID[r.type];
    const files = classified.filter((c) => c.types.includes(r.type)).map((c) => {
      const raw = docs.find((d) => d.id === c.id)!;
      const fileDate = c.dated ?? ((raw.updated_at ?? raw.created_at ?? "").slice(0, 10) || null);
      let status = "available";
      let note: string | null = null;
      if (c.problems.length) { status = "unreadable"; note = c.problems[0]; }
      else if (c.valid_until && c.valid_until < today) { status = "expired"; note = `Expired on ${c.valid_until}.`; }
      else if (!c.valid_until && t?.validMonths && fileDate && addMonths(fileDate, t.validMonths) < today) { status = "expired"; note = `Dated ${fileDate}; these are usually valid for ${t.validMonths} months.`; }
      else if (t?.staleMonths && fileDate && addMonths(fileDate, t.staleMonths) < today) { status = "outdated"; note = `Dated ${fileDate}; funders usually want one from the last ${t.staleMonths} months.`; }
      return { id: c.id, title: c.title, dated: fileDate, valid_until: c.valid_until, status, note };
    }).sort((a, b) => (a.status === "available" ? 0 : 1) - (b.status === "available" ? 0 : 1) || String(b.dated).localeCompare(String(a.dated)));
    const best = files[0]?.status ?? "missing";
    const status = (files.length ? best : "missing") as Recommendation["status"];
    const advice = status === "available" ? `Use "${files[0].title}".`
      : status === "missing" ? `Your Vault has no ${r.label.toLowerCase()}. Add it on VenturePrep → Founder Vault.`
      : status === "expired" ? `Your ${r.label.toLowerCase()} has expired. Get a current one before you apply.`
      : status === "outdated" ? `You have a ${r.label.toLowerCase()}, but it's old. Consider a newer one.`
      : "The file in your Vault can't be read. Upload it again.";
    return { requirement: r.type, label: r.label, evidence: r.evidence, mandatory: r.mandatory, status, files: files.slice(0, 5), advice };
  });
}

/** How the application takes documents: file upload fields, link fields, or both. */
export function attachmentMode(fields: Array<{ type?: string; accepts_file?: boolean; label?: string }>, text: string): { uploads: boolean; links: boolean; mode: "uploads" | "links" | "both" | "unknown" } {
  const uploads = fields.some((f) => f.type === "file" || f.accepts_file);
  const linkField = fields.some((f) => (f.type === "url" || /\b(link|url)\b/i.test(f.label ?? "")) && /\b(document|deck|data ?room|drive|folder|file|attachment|supporting)\b/i.test(f.label ?? ""));
  const linkText = /\b(share|provide|include|paste) (a |the )?(link|url)\b.{0,60}\b(document|deck|data ?room|drive|folder)|\bgoogle drive (link|folder)|\bdropbox link|\bdata ?room link/i.test(text ?? "");
  const links = linkField || linkText;
  return { uploads, links, mode: uploads && links ? "both" : uploads ? "uploads" : links ? "links" : "unknown" };
}
