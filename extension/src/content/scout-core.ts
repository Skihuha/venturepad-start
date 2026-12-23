// ── MyGee's scout: pure parts (tested in tests/unit/scout.test.ts) ─────────────
// pageKind: from the address, title and text alone (nothing leaves the browser),
// is this a funding call, an investor's page or a LinkedIn profile? Only then does
// MyGee's badge appear. inPolygon / box: the shape the founder circled.

export type PageKind = "funding" | "investor" | "linkedin_person" | "linkedin_company" | null;

const FUNDING_WORDS = [/\bapply\b|\bapplications?\b/, /\bdeadline\b|\bcloses? on\b|\bapplications? close/, /\beligib/, /\bgrants?\b/, /\baccelerator\b|\bincubator\b/,
  /\bcompetition\b|\bchallenge\b|\bprize\b/, /\bcall for (applications|proposals|startups)\b/, /\bcohort\b/, /\bfunding (opportunity|call)\b|\bnon-dilutive\b/, /\bfellowship\b/];
const INVESTOR_WORDS = [/\bportfolio\b/, /\bwe invest\b|\bwe back\b|\bwe partner with founders\b/, /\binvestment (thesis|focus|criteria)\b/, /\bventure capital\b|\bvc fund\b/,
  /\b(cheque|check|ticket) size\b/, /\bpre-?seed\b|\bseed stage\b|\bseries a\b/, /\blimited partners\b|\bour lps\b/, /\bangel (network|investors?)\b/, /\bpitch us\b|\bsubmit your (deck|pitch)\b/, /\bfund (i|ii|iii|iv|\d)\b/];

const SKIP_HOSTS = /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|youtube\.com|mail\.google\.com|outlook\.(live|office)\.com|docs\.google\.com|drive\.google\.com|ventureprep[a-z]*\.(com|africa)|lovable\.app|localhost)$/;

const count = (res: RegExp[], t: string) => res.reduce((n, r) => n + (r.test(t) ? 1 : 0), 0);

export function pageKind(url: string, title: string, text: string): PageKind {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  if (/(^|\.)linkedin\.com$/.test(host)) {
    if (/^\/in\/[^/]+/.test(u.pathname)) return "linkedin_person";
    if (/^\/company\/[^/]+/.test(u.pathname)) return "linkedin_company";
    return null;
  }
  if (SKIP_HOSTS.test(host)) return null;
  const t = `${title}\n${text.slice(0, 20000)}`.toLowerCase();
  const f = count(FUNDING_WORDS, t), i = count(INVESTOR_WORDS, t);
  if (f >= 3 && f >= i) return "funding";
  if (i >= 3) return "investor";
  return null;
}

export const BADGE_LINE: Record<Exclude<PageKind, null>, string> = {
  funding: "Funding call? Tap to see if it fits you",
  investor: "Investor? Tap to see if they fit you",
  linkedin_person: "Circle this person to add them to your tracker",
  linkedin_company: "Circle this fund to add it to your tracker",
};

export type Pt = { x: number; y: number };

/** Ray casting: is the point inside the closed shape? */
export function inPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-9) + a.x) inside = !inside;
  }
  return inside;
}

export function box(poly: Pt[]): { left: number; top: number; right: number; bottom: number } {
  return poly.reduce((b, p) => ({ left: Math.min(b.left, p.x), top: Math.min(b.top, p.y), right: Math.max(b.right, p.x), bottom: Math.max(b.bottom, p.y) }),
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
}

/** A circle needs some size; a tiny scribble or a click is not one. */
export function bigEnough(poly: Pt[]): boolean {
  if (poly.length < 6) return false;
  const b = box(poly);
  return b.right - b.left >= 24 && b.bottom - b.top >= 16;
}

export const usd = (n: number) => (n >= 1e6 ? `$${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${n}`);
