// ── Google Slides for Deck Rewrite ───────────────────────────────────────────
// The founder's Google sign-in (Google Identity Services, "presentations" scope) stays in
// the browser: the deck is read with the Slides API here, turned into the same text-box
// model a .pptx gives (so the server's rewrite and checks are the same), and accepted
// changes are written back with batchUpdate: only the text of the changed paragraphs is
// replaced, and each span gets its original style back. Nothing else on the slide moves.
//
// Off unless VITE_GSLIDES=1: the Google project needs the Slides API on and the
// "presentations" scope on its consent screen (Google verifies apps that use it).
import { backend } from "@/lib/backend-config";
import { parseMarked } from "../../../supabase/functions/_shared/pptx-model.ts";

export const GSLIDES_ON = import.meta.env.VITE_GSLIDES === "1" && !!backend.googleClientId;
const SCOPE = "https://www.googleapis.com/auth/presentations";
const API = "https://slides.googleapis.com/v1/presentations";
const EMU_PER_PT = 12700;

/** The presentation id from a Google Slides link (or the id itself). */
export function presentationId(input: string): string | null {
  const m = /\/presentation\/d\/([\w-]{10,100})/.exec(input) ?? /^([\w-]{20,100})$/.exec(input.trim());
  return m ? m[1] : null;
}

// ── Slides API shapes (the parts we read) ────────────────────────────────────
interface Dim { magnitude?: number; unit?: string }
interface Transform { scaleX?: number; scaleY?: number; shearX?: number; shearY?: number; translateX?: number; translateY?: number; unit?: string }
interface TextStyle { bold?: boolean; fontFamily?: string; fontSize?: Dim; weightedFontFamily?: { fontFamily?: string }; [k: string]: unknown }
interface TextElement { startIndex?: number; endIndex?: number; paragraphMarker?: { style?: unknown }; textRun?: { content?: string; style?: TextStyle }; autoText?: { content?: string } }
interface PageElement {
  objectId: string; size?: { width?: Dim; height?: Dim }; transform?: Transform;
  shape?: { text?: { textElements?: TextElement[] }; placeholder?: { type?: string } };
  table?: { tableRows?: Array<{ rowHeight?: Dim; tableCells?: Array<{ location?: { rowIndex?: number; columnIndex?: number }; text?: { textElements?: TextElement[] } }> }>; tableColumns?: Array<{ columnWidth?: Dim }> };
  elementGroup?: { children?: PageElement[] };
}
export interface Presentation { presentationId: string; title?: string; pageSize?: { width?: Dim; height?: Dim }; slides?: Array<{ objectId: string; pageElements?: PageElement[] }> }

const emu = (d: Dim | undefined) => (d?.magnitude ?? 0) * (d?.unit === "PT" ? EMU_PER_PT : 1);

// ── Model ────────────────────────────────────────────────────────────────────
export interface ParaRef { objectId: string; cell: { rowIndex: number; columnIndex: number } | null; start: number; end: number; styles: TextStyle[] }
export interface GModel {
  model: {
    slideW: number; slideH: number;
    slides: Array<{ n: number; boxes: Array<{ id: string; name: string; role: string; x: number; y: number; w: number; h: number; wrap: boolean;
      paras: Array<{ text: string; plain: string; styles: number; bolds: boolean[]; level: number; sizePt: number; font: string | null; bold: boolean; width: number; locked?: boolean }>; locked?: boolean }> }>;
  };
  refs: Record<string, ParaRef>;            // "s3:g1a2b/0" → where the paragraph is
  slides: Array<{ n: number; text: string; words: number }>;
}

const styleKey = (s: TextStyle | undefined) => JSON.stringify(Object.fromEntries(Object.entries(s ?? {}).filter(([k]) => k !== "link").sort(([a], [b]) => a.localeCompare(b))));

function paragraphs(els: TextElement[]): Array<{ start: number; end: number; runs: Array<{ text: string; style: TextStyle; auto: boolean }> }> {
  const out: Array<{ start: number; end: number; runs: Array<{ text: string; style: TextStyle; auto: boolean }> }> = [];
  for (const el of els) {
    if (el.paragraphMarker) { out.push({ start: el.startIndex ?? 0, end: el.endIndex ?? 0, runs: [] }); continue; }
    const cur = out[out.length - 1];
    if (!cur) continue;
    if (el.textRun) cur.runs.push({ text: el.textRun.content ?? "", style: el.textRun.style ?? {}, auto: false });
    else if (el.autoText) cur.runs.push({ text: el.autoText.content ?? "", style: {}, auto: true });
  }
  return out;
}

const DEFAULT_SIZE: Record<string, number> = { title: 36, subtitle: 24, body: 18, text: 14, cell: 14 };

/** A Google Slides presentation → the deck model the rewrite uses, plus where each paragraph is. */
export function toModel(p: Presentation): GModel {
  const refs: GModel["refs"] = {};
  const slides: GModel["model"]["slides"] = [];
  const texts: GModel["slides"] = [];
  (p.slides ?? []).forEach((sl, si) => {
    const n = si + 1;
    const boxes: GModel["model"]["slides"][number]["boxes"] = [];
    const addBox = (id: string, objectId: string, cell: ParaRef["cell"], name: string, role: string, x: number, y: number, w: number, h: number, els: TextElement[]) => {
      const paras = paragraphs(els).map((para, i) => {
        const runs = para.runs.filter((r) => !r.auto);
        // style 0 = the style with the most characters
        const chars = new Map<string, number>(), first = new Map<string, TextStyle>();
        for (const r of runs) { const k = styleKey(r.style); chars.set(k, (chars.get(k) ?? 0) + r.text.length); if (!first.has(k)) first.set(k, r.style); }
        const keys = [...first.keys()].sort((a, b) => (chars.get(b) ?? 0) - (chars.get(a) ?? 0));
        let text = "";
        for (const r of para.runs) {
          const t = r.text.replace(/\n$/, "").replace(/\u000b/g, "\n");
          const s = keys.indexOf(styleKey(r.style));
          text += s > 0 ? `{${s}}${t}{/${s}}` : t;
        }
        text = text.replace(/\{\/(\d+)\}\{\1\}/g, "");
        const plain = text.replace(/\{\/?\d+\}/g, "");
        const main = first.get(keys[0]) ?? {};
        const styles = keys.map((k) => first.get(k)!);
        refs[`${id}/${i}`] = { objectId, cell, start: para.start, end: para.end, styles };
        return {
          text, plain, styles: Math.max(1, styles.length), bolds: styles.length ? styles.map((s) => !!s.bold) : [false], level: 0,
          sizePt: main.fontSize?.magnitude ?? DEFAULT_SIZE[role] ?? 14, font: main.weightedFontFamily?.fontFamily ?? main.fontFamily ?? null, bold: !!main.bold,
          width: Math.max(0, w - 2 * 91440), ...(para.runs.some((r) => r.auto) ? { locked: true } : {}),
        };
      });
      if (!paras.some((q) => q.plain.trim())) return;
      boxes.push({ id, name, role, x, y, w, h, wrap: true, paras });
    };
    const walk = (els: PageElement[] | undefined, parent: Required<Transform>) => {
      for (const el of els ?? []) {
        const t = el.transform ?? {};
        const k = (v: number | undefined, d: number) => (v === undefined ? d : v);
        const unit = t.unit === "PT" ? EMU_PER_PT : 1;
        const abs: Required<Transform> = {
          scaleX: parent.scaleX * k(t.scaleX, 1) + parent.shearX * k(t.shearY, 0),
          shearX: parent.scaleX * k(t.shearX, 0) + parent.shearX * k(t.scaleY, 1),
          scaleY: parent.shearY * k(t.shearX, 0) + parent.scaleY * k(t.scaleY, 1),
          shearY: parent.shearY * k(t.scaleX, 1) + parent.scaleY * k(t.shearY, 0),
          translateX: parent.scaleX * k(t.translateX, 0) * unit + parent.shearX * k(t.translateY, 0) * unit + parent.translateX,
          translateY: parent.shearY * k(t.translateX, 0) * unit + parent.scaleY * k(t.translateY, 0) * unit + parent.translateY,
          unit: "EMU",
        };
        if (el.elementGroup) { walk(el.elementGroup.children, abs); continue; }
        const w = emu(el.size?.width) * Math.abs(abs.scaleX), h = emu(el.size?.height) * Math.abs(abs.scaleY);
        if (el.shape?.text?.textElements) {
          const ph = el.shape.placeholder?.type ?? "";
          const role = /TITLE/.test(ph) && !/SUB/.test(ph) ? "title" : ph === "SUBTITLE" ? "subtitle" : ph === "BODY" ? "body" : /SLIDE_NUMBER|FOOTER|DATE/.test(ph) ? "footer" : "text";
          if (role === "footer") continue;
          addBox(`s${n}:${el.objectId}`, el.objectId, null, ph || "Text box", role, abs.translateX, abs.translateY, w, h, el.shape.text.textElements);
        } else if (el.table) {
          const cols = (el.table.tableColumns ?? []).map((c) => emu(c.columnWidth) * Math.abs(abs.scaleX));
          let y = abs.translateY;
          (el.table.tableRows ?? []).forEach((row, r) => {
            let x = abs.translateX;
            (row.tableCells ?? []).forEach((cell, c) => {
              const cw = cols[c] ?? 0;
              if (cell.text?.textElements) addBox(`s${n}:${el.objectId}:r${r}c${c}`, el.objectId, { rowIndex: cell.location?.rowIndex ?? r, columnIndex: cell.location?.columnIndex ?? c }, `Table cell ${r + 1}.${c + 1}`, "cell", x, y, cw, emu(row.rowHeight), cell.text.textElements);
              x += cw;
            });
            y += emu(row.rowHeight);
          });
        }
      }
    };
    walk(sl.pageElements, { scaleX: 1, scaleY: 1, shearX: 0, shearY: 0, translateX: 0, translateY: 0, unit: "EMU" });
    // headline on slides without a title placeholder: the biggest text near the top
    if (!boxes.some((b) => b.role === "title")) {
      const top = boxes.filter((b) => b.role === "text").sort((a, b) => (b.paras[0]?.sizePt ?? 0) - (a.paras[0]?.sizePt ?? 0) || a.y - b.y)[0];
      if (top && boxes.length > 1 && top.paras[0].sizePt > Math.min(...boxes.map((b) => b.paras[0]?.sizePt ?? 0))) top.role = "headline";
    }
    slides.push({ n, boxes });
    const text = boxes.slice().sort((a, b) => a.y - b.y || a.x - b.x).flatMap((b) => b.paras.map((q) => q.plain)).filter((t) => t.trim()).join(" ").replace(/\s+/g, " ").trim();
    texts.push({ n, text: text.slice(0, 4000), words: text ? text.split(" ").length : 0 });
  });
  return { model: { slideW: emu(p.pageSize?.width) || 9144000, slideH: emu(p.pageSize?.height) || 5143500, slides }, refs, slides: texts };
}

/** batchUpdate requests that replace only the text of the edited paragraphs, keeping each span's style. */
export function buildRequests(refs: GModel["refs"], edits: Array<{ box: string; para: number; text: string }>): unknown[] {
  const items = edits.map((e) => ({ e, ref: refs[`${e.box}/${e.para}`] })).filter((x): x is { e: typeof edits[number]; ref: ParaRef } => !!x.ref);
  // last paragraph first in each text, so earlier indexes don't move
  items.sort((a, b) => (a.ref.objectId + JSON.stringify(a.ref.cell)).localeCompare(b.ref.objectId + JSON.stringify(b.ref.cell)) || b.ref.start - a.ref.start);
  const reqs: unknown[] = [];
  for (const { e, ref } of items) {
    const target = { objectId: ref.objectId, ...(ref.cell ? { cellLocation: ref.cell } : {}) };
    const segs = parseMarked(e.text, ref.styles.length || 1).map((s) => ({ ...s, text: s.text.replace(/\n/g, "\u000b") }));
    const plain = segs.map((s) => s.text).join("");
    if (ref.end - 1 > ref.start) reqs.push({ deleteText: { ...target, textRange: { type: "FIXED_RANGE", startIndex: ref.start, endIndex: ref.end - 1 } } });
    if (!plain) continue;
    reqs.push({ insertText: { ...target, insertionIndex: ref.start, text: plain } });
    let at = ref.start;
    for (const s of segs) {
      const style = ref.styles[s.style] ?? ref.styles[0];
      const fields = Object.keys(style ?? {}).filter((k) => k !== "link");
      if (style && fields.length) {
        reqs.push({ updateTextStyle: { ...target, textRange: { type: "FIXED_RANGE", startIndex: at, endIndex: at + s.text.length },
          style: Object.fromEntries(fields.map((f) => [f, style[f]])), fields: fields.join(",") } });
      }
      at += s.text.length;
    }
  }
  return reqs;
}

// ── Google sign-in for the Slides API (token stays in this tab) ─────────────
interface TokenClient { requestAccessToken: (o?: { prompt?: string }) => void }
type OAuth2 = { initTokenClient: (o: { client_id: string; scope: string; callback: (r: { access_token?: string; error?: string }) => void }) => TokenClient };
const oauth2Api = () => (window as unknown as { google?: { accounts?: { oauth2?: OAuth2 } } }).google?.accounts?.oauth2;
function loadGis(): Promise<void> {
  if (oauth2Api()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load Google sign-in"));
    document.head.appendChild(s);
  });
}
let token: { value: string; at: number } | null = null;
export async function slidesToken(): Promise<string> {
  if (token && Date.now() - token.at < 50 * 60_000) return token.value;
  await loadGis();
  const oauth2 = oauth2Api();
  if (!oauth2 || !backend.googleClientId) throw new Error("Google sign-in isn't available here.");
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: backend.googleClientId!, scope: SCOPE,
      callback: (r) => { if (r.access_token) { token = { value: r.access_token, at: Date.now() }; resolve(r.access_token); } else reject(new Error(r.error || "Google didn't give access")); },
    });
    client.requestAccessToken({ prompt: "" });
  });
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const t = await slidesToken();
  const res = await fetch(`${API}/${path}`, { ...init, headers: { authorization: `Bearer ${t}`, "content-type": "application/json", ...(init?.headers ?? {}) } });
  if (res.status === 404) throw new Error("We couldn't open that presentation. Check the link and that your Google account can edit it.");
  if (res.status === 403) throw new Error("Your Google account can't edit that presentation. Ask for edit access or make a copy.");
  if (!res.ok) throw new Error(`Google Slides answered ${res.status}. Try again.`);
  return res.json() as Promise<T>;
}
export const readPresentation = (id: string) => api<Presentation>(encodeURIComponent(id));
export const writePresentation = (id: string, requests: unknown[]) =>
  requests.length ? api<unknown>(`${encodeURIComponent(id)}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests }) }) : Promise.resolve(null);
