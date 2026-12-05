// ── Pure helpers for the data room functions (no I/O; unit-tested) ───────────

// Link-preview fetchers and crawlers. They never count as views.
export const BOT_UA =
  /bot\b|crawler|spider|slurp|facebookexternalhit|facebookcatalog|whatsapp|telegram|slack|discord|linkedin|twitter|skype|embedly|pinterest|vkshare|redditbot|applebot|bingpreview|headlesschrome|lighthouse|preview/i;

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const emailDomain = (email: string) => (email.split("@")[1] || "").toLowerCase();

/** Allow/block lists hold bare domains ("fund.com") or full emails. Subdomains of a listed domain match. */
function listed(email: string, list: string[]): boolean {
  const e = email.toLowerCase();
  const d = emailDomain(e);
  return list.some((entry) => {
    const x = entry.toLowerCase().replace(/^@/, "");
    return x.includes("@") ? x === e : d === x || d.endsWith(`.${x}`);
  });
}
export function emailAllowed(email: string, allow: string[], block: string[]): { ok: boolean; reason?: string } {
  if (block.length && listed(email, block)) return { ok: false, reason: "This email can't open this link." };
  if (allow.length && !listed(email, allow)) return { ok: false, reason: "This link is limited to specific people. Use the email it was sent to." };
  return { ok: true };
}

/**
 * Who is this viewer relative to who the link was meant for?
 *  same      — the intended person (or no one was named)
 *  internal  — someone else at the same firm: usually the deck being passed up the chain
 *  external  — a different organisation: possible leak
 */
export type ForwardKind = "same" | "internal" | "external" | "new_viewer";
const FREEMAIL = new Set(["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "proton.me", "protonmail.com", "live.com", "aol.com", "ymail.com"]);
export function classifyViewer(email: string, intended: string | null, previousEmails: string[]): ForwardKind {
  const e = email.toLowerCase();
  if (intended) {
    const i = intended.toLowerCase();
    if (e === i) return "same";
    const d = emailDomain(e);
    if (d === emailDomain(i) && !FREEMAIL.has(d)) return "internal";
    return "external";
  }
  if (previousEmails.length && !previousEmails.map((p) => p.toLowerCase()).includes(e)) return "new_viewer";
  return "same";
}

export type PreviewKind = "pages" | "pdf" | "image" | "video" | "text" | "sheet" | "link" | null;
/** How investors see a document. Rendered pages win over the raw file. */
export function previewKind(f: { kind?: string | null; file_type: string; render_status?: string | null; page_count?: number | null; external_url?: string | null }): PreviewKind {
  if (f.kind === "link") return f.external_url ? "link" : null;
  if (f.kind === "sheet" && f.render_status === "ready") return "sheet";
  // PDFs, and PowerPoint/Word files the render service converted, read page by page.
  if (f.render_status === "ready" && (f.page_count ?? 0) > 0 && (f.kind === "pdf" || f.kind === "slides" || f.kind === "doc")) return "pages";
  const t = (f.file_type || "").toLowerCase();
  if (t === "application/pdf") return "pdf"; // not rendered yet (older upload): browser viewer
  if (t.startsWith("image/")) return "image";
  if (["video/mp4", "video/webm", "video/quicktime"].includes(t)) return "video";
  if (t.startsWith("text/plain") || t.startsWith("text/markdown")) return "text";
  return null;
}

/** Embeddable player URL for common video links, else null (shown as an outbound link). */
export function embedUrl(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const h = u.hostname.replace(/^www\./, "");
  if (h === "youtu.be") return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1).split("/")[0]}`;
  if (h.endsWith("youtube.com")) {
    const id = u.searchParams.get("v") || (u.pathname.startsWith("/embed/") ? u.pathname.split("/")[2] : null);
    return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (h.endsWith("loom.com")) {
    const m = u.pathname.match(/\/(share|embed)\/([a-zA-Z0-9]+)/);
    return m ? `https://www.loom.com/embed/${m[2]}` : null;
  }
  if (h === "vimeo.com") {
    const m = u.pathname.match(/^\/(\d+)/);
    return m ? `https://player.vimeo.com/video/${m[1]}` : null;
  }
  return null;
}

/** Search terms → an OR tsquery of safe words ("CAC payback?" → "cac | payback"). */
export function orQuery(q: string): string | null {
  const words = (q.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [])
    .filter((w) => !STOP.has(w)).slice(0, 12);
  return words.length ? [...new Set(words)].join(" | ") : null;
}
const STOP = new Set(["the", "and", "for", "you", "your", "are", "what", "how", "why", "when", "who", "does", "did", "with",
  "this", "that", "from", "have", "has", "was", "were", "will", "can", "about", "into", "our", "their", "is", "it", "of", "to", "in", "on", "a", "an", "do"]);

/** A short excerpt around the first matching word. */
export function snippet(text: string, q: string, width = 180): string {
  const words = q.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  const lower = text.toLowerCase();
  let at = -1;
  for (const w of words) { const i = lower.indexOf(w.slice(0, Math.max(4, w.length - 2))); if (i >= 0 && (at < 0 || i < at)) at = i; }
  if (at < 0) return text.slice(0, width) + (text.length > width ? "…" : "");
  const start = Math.max(0, at - width / 3);
  return (start > 0 ? "…" : "") + text.slice(start, start + width).trim() + (start + width < text.length ? "…" : "");
}

/** Rank answer-bank entries by word overlap with the question. */
export function rankBank<T extends { question: string; answer: string }>(q: string, bank: T[], top = 4): T[] {
  const qs = new Set(orQuery(q)?.split(" | ") ?? []);
  if (!qs.size) return [];
  return bank
    .map((b) => {
      const ws = new Set(orQuery(`${b.question} ${b.answer}`)?.split(" | ") ?? []);
      let hit = 0;
      for (const w of qs) if (ws.has(w)) hit++;
      return { b, score: hit / qs.size };
    })
    .filter((x) => x.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, top)
    .map((x) => x.b);
}

/** Parse the model's JSON answer, keeping only citations that point at pages we actually gave it. */
export function parseAiAnswer(raw: string, allowed: Array<{ file_id: string; page_no: number; title: string }>) {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: { answer?: unknown; confident?: unknown; citations?: unknown; from_bank?: unknown };
  try { j = JSON.parse(m[0]); } catch { return null; }
  const answer = typeof j.answer === "string" ? j.answer.trim().slice(0, 2000) : "";
  const cites = Array.isArray(j.citations) ? j.citations : [];
  const citations = cites
    .map((c) => allowed.find((a) => a.file_id === (c as { file_id?: string })?.file_id && a.page_no === Number((c as { page_no?: number })?.page_no)))
    .filter((c): c is { file_id: string; page_no: number; title: string } => !!c)
    .slice(0, 4);
  // Confident only when backed by a page we supplied, or by an answer the founder approved.
  const fromBank = j.from_bank === true;
  const confident = j.confident === true && !!answer && (citations.length > 0 || fromBank);
  return { answer, citations, confident, fromBank };
}

export const FX_CURRENCIES = ["USD", "EUR", "GBP", "NGN", "KES", "ZAR", "GHS", "EGP", "UGX", "TZS", "RWF", "XOF", "XAF", "MAD", "ETB", "ZMW"];

/** First JSON object in a model reply (models sometimes wrap it in prose or code fences). */
export function extractJson<T = Record<string, unknown>>(raw: string): T | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}

/** Sentence-level difference between two versions of a document's text. */
export function sentenceDiff(oldText: string, newText: string, max = 40): { added: string[]; removed: string[] } {
  const split = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s.length > 3);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%$₦€£ ]/g, "");
  const a = split(oldText), b = split(newText);
  const A = new Set(a.map(norm)), B = new Set(b.map(norm));
  return {
    added: b.filter((s) => !A.has(norm(s))).slice(0, max),
    removed: a.filter((s) => !B.has(norm(s))).slice(0, max),
  };
}

/** Keep only references to pages we actually sent the model. */
export function keepRefs<T extends { file_id?: unknown; page_no?: unknown }>(items: unknown, allowed: Set<string>): T[] {
  if (!Array.isArray(items)) return [];
  return items.filter((x): x is T => !!x && typeof x === "object" &&
    allowed.has(`${(x as T).file_id}:${Number((x as T).page_no)}`));
}

export const ARCHETYPES: Record<string, { name: string; firm: string; bio: string }> = {
  pan_african_seed: { name: "Pan-African seed VC", firm: "Seed fund", bio: "Writes $250K–$1.5M first cheques across Nigeria, Kenya, Egypt and South Africa. Obsessed with distribution, unit economics in local currency, and founder-market fit. Has seen many FX-driven collapses." },
  impact_dfi: { name: "Impact investor / DFI", firm: "Development finance", bio: "Backs companies with measurable social outcomes (financial inclusion, jobs, climate). Asks about governance, compliance, ESG, regulatory licences and audited numbers. Slow, thorough diligence." },
  global_series_a: { name: "Global Series A VC", firm: "International fund", bio: "US/EU fund that invests in Africa occasionally. Benchmarks against global SaaS/fintech metrics: $1M+ ARR, 3x YoY growth, net revenue retention, CAC payback. Worries about market size in USD and exit paths." },
  angel_operator: { name: "Angel / operator", firm: "Angel investor", bio: "Former founder or operator who invests $10K–$50K. Cares about the team, speed of execution, early customer love, and whether the founder really understands the customer." },
};

/** Google Slides/Docs/Sheets or a Drive file shared by link → the URL that exports it. */
export function googleExport(raw: string): { url: string; ext: "pdf" | "xlsx"; fallbackName: string; section: string; source: string } | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const id = /\/d\/([A-Za-z0-9_-]{20,})/.exec(u.pathname)?.[1] ?? u.searchParams.get("id");
  if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) return null;
  if (u.hostname === "docs.google.com") {
    if (u.pathname.startsWith("/presentation/")) return { url: `https://docs.google.com/presentation/d/${id}/export/pdf`, ext: "pdf", fallbackName: "Slides", section: "overview", source: raw };
    if (u.pathname.startsWith("/document/")) return { url: `https://docs.google.com/document/d/${id}/export?format=pdf`, ext: "pdf", fallbackName: "Document", section: "other", source: raw };
    if (u.pathname.startsWith("/spreadsheets/")) return { url: `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`, ext: "xlsx", fallbackName: "Spreadsheet", section: "financials", source: raw };
    return null;
  }
  if (u.hostname === "drive.google.com") return { url: `https://drive.google.com/uc?export=download&id=${id}`, ext: "pdf", fallbackName: "Document", section: "other", source: raw };
  return null;
}
