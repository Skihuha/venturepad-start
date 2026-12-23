// ── MyGee in the answer box: the rules, without the page ──────────────────────
// Pure (tested in tests/unit/assist-core.test.ts): the "//" shortcuts, whether a page
// is an application (where MyGee writes as soon as the founder clicks into a box),
// sites where MyGee stays out of the way, and the order of the three options.

/** "//", "//co" typed at the start or after a space: the shortcut and where it starts. */
export function slashAt(textBeforeCaret: string): { start: number; query: string } | null {
  const m = /(^|\s)\/\/([a-z]{0,12})$/i.exec(textBeforeCaret);
  if (!m) return null;
  return { start: m.index + m[1].length, query: m[2].toLowerCase() };
}

export interface Shortcut { code: string; label: string; kind: "fact" | "write" | "fill"; question?: string }
/** Every fact question here is one the server's DIRECT rules answer from the Vault. */
export const SHORTCUTS: Shortcut[] = [
  { code: "write", label: "Write this answer (3 options)", kind: "write" },
  { code: "fill", label: "Fill this application", kind: "fill" },
  { code: "co", label: "Company name", kind: "fact", question: "Company name" },
  { code: "web", label: "Website", kind: "fact", question: "Company website" },
  { code: "name", label: "Your name", kind: "fact", question: "Founder name" },
  { code: "country", label: "Country", kind: "fact", question: "Country" },
  { code: "sector", label: "Sector", kind: "fact", question: "Sector" },
  { code: "stage", label: "Stage", kind: "fact", question: "Stage" },
  { code: "ask", label: "Amount you're raising", kind: "fact", question: "How much are you raising?" },
  { code: "raised", label: "Raised to date", kind: "fact", question: "How much have you raised to date?" },
  { code: "team", label: "Team size", kind: "fact", question: "Team size" },
  { code: "customers", label: "Number of customers", kind: "fact", question: "Number of customers" },
];
/** Shortcuts matching what was typed after "//": by code first, then by a word of the label. */
export function shortcutMatches(query: string): Shortcut[] {
  const q = query.toLowerCase();
  if (!q) return SHORTCUTS;
  const byCode = SHORTCUTS.filter((s) => s.code.startsWith(q));
  const byWord = SHORTCUTS.filter((s) => !byCode.includes(s) && s.label.toLowerCase().split(/\W+/).some((w) => w.startsWith(q)));
  return [...byCode, ...byWord];
}

/** Sites where a text box is email, chat, a document or code, not an application: MyGee
 *  shows nothing by itself there ("//" and the right-click menu still work). */
const QUIET = /(^|\.)(mail\.google\.com|outlook\.(live|office|office365)\.com|mail\.yahoo\.com|proton\.me|web\.whatsapp\.com|web\.telegram\.org|slack\.com|discord\.com|teams\.microsoft\.com|messenger\.com|chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|github\.com|gitlab\.com|bitbucket\.org|stackoverflow\.com|codepen\.io|codesandbox\.io|stackblitz\.com|replit\.com|figma\.com|canva\.com|miro\.com|trello\.com|atlassian\.net|linear\.app|x\.com|twitter\.com|facebook\.com|instagram\.com|reddit\.com|youtube\.com)$/;
export function quietHost(host: string): boolean {
  return QUIET.test(host.toLowerCase());
}
/** Google Docs, Sheets and Slides (not Forms) are editors. */
export function quietPath(host: string, path: string): boolean {
  return host === "docs.google.com" && !path.startsWith("/forms");
}

/** Hosts that only serve forms. */
export const FORM_HOSTS = /(^|\.)(airtable\.com|typeform\.com|forms\.office\.com|forms\.cloud\.microsoft|jotform\.com|tally\.so|fillout\.com|forms\.zohopublic\.com|paperform\.co|formstack\.com|cognitoforms\.com|wufoo\.com|surveymonkey\.com|smapply\.io|submittable\.com|fluxx\.io|f6s\.com|gust\.com|hubspot\.com|formsite\.com|123formbuilder\.com|kobotoolbox\.org)$/;
const APPLY_WORDS = /\b(appl(y|ication|icant)s?|submi(t|ssion)s?|grants?|accelerat\w*|incubat\w*|fellowship|programmes?|programs?|cohort|competition|challenge|pitch\w*|fund(ing|ed)?|invest\w*|nominat\w*|register|registration|eligib\w*|call for|proposal|startup|founders?|venture|award|prize)\b/i;

export interface PageSignals { host: string; path: string; title: string; headings: string; questions: number; long: number }
/** An application: a form-only site with a question, or a page with an application's words
 *  and two or more questions (one of them long), or many questions. */
export function looksLikeApplication(p: PageSignals): boolean {
  const host = p.host.toLowerCase();
  if (quietHost(host) || quietPath(host, p.path)) return false;
  if (host === "docs.google.com" && p.path.startsWith("/forms")) return p.questions >= 1;
  if (FORM_HOSTS.test(host)) return p.questions >= 1;
  const words = APPLY_WORDS.test(`${p.path.replace(/[-_/]+/g, " ")} ${p.title} ${p.headings}`);
  if (words && p.questions >= 2 && p.long >= 1) return true;
  if (words && p.questions >= 4) return true;
  return p.questions >= 6 && p.long >= 2;
}

export type Style = "short" | "proof" | "story";
export type Picks = Partial<Record<Style, number>>;
/** The founder's most-picked style first; ties keep MyGee's order (Short, With proof, Story). */
export function orderOptions<T extends { style: string }>(options: T[], picks: Picks): T[] {
  const base = ["short", "proof", "story"];
  const rank = (s: string) => base.indexOf(s) === -1 ? 9 : base.indexOf(s);
  return [...options].sort((a, b) => ((picks[b.style as Style] ?? 0) - (picks[a.style as Style] ?? 0)) || rank(a.style) - rank(b.style));
}

/** Short boxes get the value in grey inside the box when it's empty and MyGee is sure of one value. */
export function ghostText(boxValue: string, values: string[]): string | null {
  if (boxValue.trim() || values.length !== 1) return null;
  const v = values[0].replace(/\s+/g, " ").trim();
  return v && v.length <= 200 ? v : null;
}

/** "128 words of 150", "410 of 500 characters", or "128 words". */
export function countLine(words: number, chars: number, limits: { words: number | null; chars: number | null }): string {
  if (limits.words) return `${words} of ${limits.words} words`;
  if (limits.chars) return `${chars} of ${limits.chars} characters`;
  return `${words} word${words === 1 ? "" : "s"}`;
}

/** Alt+Shift+G. Chrome's password and address autofill sends keydown events with no
 *  `key` at all, so a missing key is never MyGee's shortcut (and never an error). */
export function isOpenShortcut(e: { key?: string | null; altKey: boolean; shiftKey: boolean }): boolean {
  return typeof e.key === "string" && e.key.toLowerCase() === "g" && e.altKey && e.shiftKey;
}
