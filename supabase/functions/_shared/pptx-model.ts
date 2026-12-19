// ── PowerPoint model for Deck Rewrite (pure; pptx-model_test.ts) ─────────────
// Reads a .pptx (its XML parts, already unzipped by the caller) into text boxes:
// where each box is, how big, its font and size, and its paragraphs with their styled
// spans. Writes new words back by replacing only the runs inside the paragraphs that
// changed; every other byte of every part stays as it was. The founder's design (theme,
// layouts, pictures, charts, positions, colours, fonts, animations) is never touched.
//
// Runs in Deno (deck-rewrite) and in the browser (Deck Doctor reads a .pptx for review).
// Elements are matched by local name, so unusual namespace prefixes still read.
import { knownFont as knownFontName } from "./text-fit.ts";

// ── XML (just enough to find elements and their byte ranges) ─────────────────
export interface XNode {
  name: string;          // as written, e.g. "a:p"
  local: string;         // without prefix, e.g. "p"
  attrs: Record<string, string>;
  start: number; end: number;            // outer range in the source string
  innerStart: number; innerEnd: number;  // content range (equal for self-closing)
  children: XNode[];
}

const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const localOf = (n: string) => n.slice(n.indexOf(":") + 1);

export function parseXml(xml: string): XNode {
  const root: XNode = { name: "#root", local: "#root", attrs: {}, start: 0, end: xml.length, innerStart: 0, innerEnd: xml.length, children: [] };
  const stack: XNode[] = [root];
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) break;
    if (xml.startsWith("<?", lt)) { i = xml.indexOf("?>", lt) + 2; continue; }
    if (xml.startsWith("<!--", lt)) { i = xml.indexOf("-->", lt) + 3; continue; }
    if (xml.startsWith("<![CDATA[", lt)) { i = xml.indexOf("]]>", lt) + 3; continue; }
    if (xml.startsWith("<!", lt)) { i = xml.indexOf(">", lt) + 1; continue; }
    // find the end of the tag, skipping quoted attribute values
    let j = lt + 1, q = "";
    while (j < xml.length) {
      const c = xml[j];
      if (q) { if (c === q) q = ""; } else if (c === '"' || c === "'") q = c; else if (c === ">") break;
      j++;
    }
    const tag = xml.slice(lt + 1, j);
    i = j + 1;
    if (tag.startsWith("/")) {
      const node = stack.pop();
      if (!node || stack.length === 0) throw new Error("bad xml");
      node.innerEnd = lt;
      node.end = i;
      continue;
    }
    const self = tag.endsWith("/");
    const body = self ? tag.slice(0, -1) : tag;
    const sp = body.search(/\s/);
    const name = sp < 0 ? body : body.slice(0, sp);
    const attrs: Record<string, string> = {};
    if (sp >= 0) for (const m of body.slice(sp).matchAll(ATTR)) attrs[m[1]] = decodeXml(m[2] ?? m[3] ?? "");
    const node: XNode = { name, local: localOf(name), attrs, start: lt, end: i, innerStart: i, innerEnd: i, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!self) stack.push(node);
  }
  if (stack.length !== 1) throw new Error("bad xml");
  return root;
}

export const decodeXml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (_m, e: string) => {
  const l = e.toLowerCase();
  if (l === "lt") return "<"; if (l === "gt") return ">"; if (l === "amp") return "&"; if (l === "quot") return '"'; if (l === "apos") return "'";
  const cp = l.startsWith("#x") ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
  return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
});
export const encodeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  // characters XML 1.0 can't hold
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

export const kids = (n: XNode | null | undefined, local: string) => (n ? n.children.filter((c) => c.local === local) : []);
export const kid = (n: XNode | null | undefined, local: string) => (n ? n.children.find((c) => c.local === local) ?? null : null);
export function path(n: XNode | null | undefined, ...locals: string[]): XNode | null {
  let cur = n ?? null;
  for (const l of locals) { cur = kid(cur, l); if (!cur) return null; }
  return cur;
}
export function descendants(n: XNode, local: string, out: XNode[] = []): XNode[] {
  for (const c of n.children) { if (c.local === local) out.push(c); descendants(c, local, out); }
  return out;
}
const num = (v: string | undefined, d: number) => { const x = Number(v); return v !== undefined && v !== "" && Number.isFinite(x) ? x : d; };

// ── Package paths ────────────────────────────────────────────────────────────
export type PptxFiles = Record<string, string>;
export const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const CT = {
  slide: "application/vnd.openxmlformats-officedocument.presentationml.slide+xml",
  notes: "application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml",
};
/** Which zip entries the model needs as text (everything else is left as bytes). */
export const wantedPart = (name: string) =>
  name === "[Content_Types].xml" || name === "ppt/presentation.xml" || name === "ppt/_rels/presentation.xml.rels"
  || /^ppt\/(slides|slideLayouts|slideMasters|notesSlides|notesMasters|theme)\/(_rels\/)?[^/]+\.xml(\.rels)?$/.test(name);

export function resolvePath(from: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop(); else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}
export const relsPath = (p: string) => { const i = p.lastIndexOf("/"); return `${p.slice(0, i)}/_rels/${p.slice(i + 1)}.rels`; };

export interface Rel { id: string; type: string; target: string; external: boolean }
export function readRels(files: PptxFiles, part: string): Rel[] {
  const xml = files[relsPath(part)];
  if (!xml) return [];
  return descendants(parseXml(xml), "Relationship").map((r) => ({
    id: r.attrs.Id, type: (r.attrs.Type ?? "").split("/").pop() ?? "", target: r.attrs.Target ?? "", external: r.attrs.TargetMode === "External",
  }));
}
const relTarget = (files: PptxFiles, part: string, type: string) => {
  const r = readRels(files, part).find((x) => x.type === type && !x.external);
  return r ? resolvePath(part, r.target) : null;
};

// ── The model ────────────────────────────────────────────────────────────────
export type Role = "title" | "subtitle" | "headline" | "body" | "text" | "cell";
export type Locked = "vertical" | "wordart" | "footer" | "empty" | "math" | "field";

export interface Para {
  i: number;               // index among the box's paragraphs
  text: string;            // with style markers: "{1}40%{/1} month on month"
  plain: string;           // without markers
  styles: number;          // distinct run styles (1 = all the same)
  bolds: boolean[];        // per style index: bold?
  level: number;
  sizePt: number;          // dominant size, after the box's shrink-to-fit scale
  font: string | null;     // resolved typeface
  bold: boolean;
  width: number;           // usable line width in EMU (box minus insets and indent)
  locked?: Locked;
}
export interface Box {
  id: string;              // "s3:12" (slide 3, shape id 12), "s3:7:r1c2" for a table cell
  slide: number;
  name: string;
  role: Role;
  x: number; y: number; w: number; h: number;   // EMU, on the slide
  wrap: boolean;
  autofit: "shrink" | "grow" | "none";
  paras: Para[];
  locked?: Locked;
}
export interface SlideModel {
  n: number;               // 1-based position in the show
  path: string;            // ppt/slides/slideK.xml
  hidden: boolean;
  notesPath: string | null;
  notes: string;
  boxes: Box[];
  pictures: number;
  pictureArea: number;     // share of the slide covered by pictures (0..1+)
  charts: number;
  tables: number;
  diagrams: number;        // SmartArt
  textInImage: boolean;    // looks like the slide's words are part of a picture
  cloneable: boolean;      // only text boxes: can be copied to make a missing slide
  text: string;            // reading-order text, for the review
}
export interface DeckModel {
  slideW: number; slideH: number;
  slides: SlideModel[];
  fonts: { major: string | null; minor: string | null };
  hasNotesMaster: boolean;
  notesMasterPath: string | null;
  unknownFonts: string[];
}

export class PptxError extends Error { constructor(message: string, public code: "not_pptx" | "damaged" | "empty") { super(message); } }

interface Ctx {
  files: PptxFiles;
  trees: Map<string, XNode>;
  fonts: DeckModel["fonts"];
  defaultStyle: XNode | null;      // presentation.xml defaultTextStyle
}
function tree(ctx: Ctx, part: string): XNode | null {
  let t = ctx.trees.get(part);
  if (t) return t;
  const xml = ctx.files[part];
  if (!xml) return null;
  t = parseXml(xml);
  ctx.trees.set(part, t);
  return t;
}

// Placeholders on a layout or master, by idx and type.
interface Ph { type: string; idx: string | null; node: XNode }
function placeholders(root: XNode | null): Ph[] {
  if (!root) return [];
  return descendants(root, "sp").map((sp): Ph | null => {
    const ph = path(sp, "nvSpPr", "nvPr", "ph");
    return ph ? { type: ph.attrs.type ?? "obj", idx: ph.attrs.idx ?? null, node: sp } : null;
  }).filter((x): x is Ph => !!x);
}
const masterType = (t: string) => (t === "ctrTitle" || t === "title" ? "title" : t === "dt" || t === "ftr" || t === "sldNum" ? t : "body");
function matchPh(list: Ph[], type: string, idx: string | null, byIdx: boolean): XNode | null {
  if (byIdx && idx !== null) { const hit = list.find((p) => p.idx === idx); if (hit) return hit.node; }
  const t = masterType(type);
  return list.find((p) => p.type === type)?.node ?? list.find((p) => masterType(p.type) === t)?.node ?? null;
}

interface Xf { x: number; y: number; w: number; h: number }
function xfrmOf(sp: XNode | null, frame = false): Xf | null {
  const x = frame ? kid(sp, "xfrm") : path(sp, "spPr", "xfrm");
  const off = kid(x, "off"), ext = kid(x, "ext");
  if (!off || !ext) return null;
  return { x: num(off.attrs.x, 0), y: num(off.attrs.y, 0), w: num(ext.attrs.cx, 0), h: num(ext.attrs.cy, 0) };
}
type Transform = (f: Xf) => Xf;
const identity: Transform = (f) => f;
function groupTransform(grp: XNode, outer: Transform): Transform {
  const x = path(grp, "grpSpPr", "xfrm");
  const off = kid(x, "off"), ext = kid(x, "ext"), chOff = kid(x, "chOff"), chExt = kid(x, "chExt");
  if (!off || !ext || !chOff || !chExt) return outer;
  const ox = num(off.attrs.x, 0), oy = num(off.attrs.y, 0);
  const cx = num(chOff.attrs.x, 0), cy = num(chOff.attrs.y, 0);
  const sx = num(chExt.attrs.cx, 0) ? num(ext.attrs.cx, 0) / num(chExt.attrs.cx, 1) : 1;
  const sy = num(chExt.attrs.cy, 0) ? num(ext.attrs.cy, 0) / num(chExt.attrs.cy, 1) : 1;
  return (f) => outer({ x: ox + (f.x - cx) * sx, y: oy + (f.y - cy) * sy, w: f.w * sx, h: f.h * sy });
}

// A paragraph property looked up along the inheritance chain (shape → layout → master
// placeholder → master text styles → presentation default).
interface Chain { lists: Array<XNode | null> }   // lstStyle-like nodes, most specific first
function lvlProps(chain: Chain, level: number): XNode[] {
  const out: XNode[] = [];
  for (const l of chain.lists) { const p = kid(l, `lvl${level + 1}pPr`); if (p) out.push(p); }
  return out;
}
function firstAttr(nodes: Array<XNode | null>, attr: string): string | undefined {
  for (const n of nodes) if (n && n.attrs[attr] !== undefined) return n.attrs[attr];
  return undefined;
}

// ── Runs and styles in one paragraph ─────────────────────────────────────────
/** A run's formatting with noise that doesn't change how it looks removed. */
function styleKey(rPr: string): string {
  return rPr.replace(/\s(lang|altLang|dirty|err|noProof|smtClean|smtId|bmk)="[^"]*"/g, "").replace(/\s+/g, " ").replace(/\s*\/>/, "/>");
}
export interface ParaRuns {
  p: XNode;
  pPr: XNode | null;
  endPr: XNode | null;
  styles: string[];            // outer XML of the first rPr for each style (index 0 = most text)
  styleKeys: string[];
  text: string;                // marked
  plain: string;
  hasField: boolean;
  hasMath: boolean;
  brRPr: string | null;
  replaceFrom: number; replaceTo: number;   // the range rewritten when the text changes
}
export function paraRuns(xml: string, p: XNode): ParaRuns {
  const pPr = kid(p, "pPr");
  const endPr = kid(p, "endParaRPr");
  const items: Array<{ key: string; rPr: string; text: string }> = [];
  let hasField = false, hasMath = false, brRPr: string | null = null;
  for (const c of p.children) {
    if (c.local === "r") {
      const rPr = kid(c, "rPr");
      const rPrXml = rPr ? xml.slice(rPr.start, rPr.end) : "";
      const t = kid(c, "t");
      items.push({ key: styleKey(rPrXml), rPr: rPrXml, text: t ? decodeXml(xml.slice(t.innerStart, t.innerEnd)) : "" });
    } else if (c.local === "br") {
      const rPr = kid(c, "rPr");
      if (rPr && brRPr === null) brRPr = xml.slice(rPr.start, rPr.end);
      items.push({ key: "\n", rPr: "", text: "\n" });
    } else if (c.local === "fld") {
      hasField = true;
      const t = kid(c, "t");
      items.push({ key: "#fld", rPr: "", text: t ? decodeXml(xml.slice(t.innerStart, t.innerEnd)) : "" });
    } else if (c.local !== "pPr" && c.local !== "endParaRPr") {
      hasMath = true; // mc:AlternateContent (equations) or anything we don't understand
    }
  }
  // style 0 = the style with the most characters
  const chars = new Map<string, number>();
  const firstRPr = new Map<string, string>();
  for (const it of items) {
    if (it.key === "\n" || it.key === "#fld") continue;
    chars.set(it.key, (chars.get(it.key) ?? 0) + it.text.length);
    if (!firstRPr.has(it.key)) firstRPr.set(it.key, it.rPr);
  }
  const order = [...firstRPr.keys()];
  const main = order.reduce<string | null>((b, k) => (b === null || (chars.get(k) ?? 0) > (chars.get(b) ?? 0) ? k : b), null);
  const keys = main === null ? [] : [main, ...order.filter((k) => k !== main)];
  let text = "", plain = "";
  for (const it of items) {
    plain += it.text;
    if (it.key === "\n" || it.key === "#fld") { text += it.text; continue; }
    const s = keys.indexOf(it.key);
    text += s > 0 ? `{${s}}${it.text}{/${s}}` : it.text;
  }
  // merge adjacent spans of the same style: "{1}a{/1}{1}b{/1}" → "{1}ab{/1}"
  text = text.replace(/\{\/(\d+)\}\{\1\}/g, "");
  const replaceFrom = pPr ? pPr.end : p.innerStart;
  const replaceTo = endPr ? endPr.start : p.innerEnd;
  return {
    p, pPr, endPr, styles: keys.map((k) => firstRPr.get(k) ?? ""), styleKeys: keys, text, plain,
    hasField, hasMath, brRPr, replaceFrom, replaceTo,
  };
}

/** "{1}40%{/1} growth" → segments with style indexes. Unknown or unbalanced markers are dropped. */
export function parseMarked(text: string, styles: number): Array<{ text: string; style: number }> {
  const out: Array<{ text: string; style: number }> = [];
  const re = /\{(\/?)(\d+)\}/g;
  let cur = 0, last = 0;
  for (const m of text.matchAll(re)) {
    const s = Number(m[2]);
    if (m.index! > last) out.push({ text: text.slice(last, m.index), style: cur });
    last = m.index! + m[0].length;
    if (m[1]) { if (s === cur) cur = 0; }
    else if (s > 0 && s < styles) cur = s;
  }
  if (last < text.length) out.push({ text: text.slice(last), style: cur });
  return out.filter((x) => x.text.length);
}
export const stripMarkers = (t: string) => t.replace(/\{\/?\d+\}/g, "");

// ── Reading the deck ─────────────────────────────────────────────────────────
export function readDeck(files: PptxFiles): DeckModel {
  if (!files["ppt/presentation.xml"]) throw new PptxError("This isn't a PowerPoint file.", "not_pptx");
  const ctx: Ctx = { files, trees: new Map(), fonts: { major: null, minor: null }, defaultStyle: null };
  let pres: XNode;
  try { pres = tree(ctx, "ppt/presentation.xml")!; } catch { throw new PptxError("We couldn't read this PowerPoint file.", "damaged"); }
  const presEl = kid(pres, "presentation");
  const sz = kid(presEl, "sldSz");
  const slideW = num(sz?.attrs.cx, 12192000), slideH = num(sz?.attrs.cy, 6858000);
  ctx.defaultStyle = kid(presEl, "defaultTextStyle");
  const presRels = readRels(files, "ppt/presentation.xml");
  const relById = new Map(presRels.map((r) => [r.id, r]));
  const ids = kids(kid(presEl, "sldIdLst"), "sldId");
  const notesMasterRel = presRels.find((r) => r.type === "notesMaster");
  const notesMasterPath = notesMasterRel ? resolvePath("ppt/presentation.xml", notesMasterRel.target) : null;

  // theme fonts (from the first slide master's theme)
  const firstMaster = presRels.find((r) => r.type === "slideMaster");
  if (firstMaster) {
    const mPath = resolvePath("ppt/presentation.xml", firstMaster.target);
    const themePath = relTarget(files, mPath, "theme");
    const theme = themePath ? tree(ctx, themePath) : null;
    if (theme) {
      const fs = descendants(theme, "fontScheme")[0];
      ctx.fonts.major = path(fs, "majorFont", "latin")?.attrs.typeface || null;
      ctx.fonts.minor = path(fs, "minorFont", "latin")?.attrs.typeface || null;
    }
  }

  const unknown = new Set<string>();
  const slides: SlideModel[] = [];
  ids.forEach((sid, idx) => {
    const rel = relById.get(sid.attrs["r:id"] ?? Object.entries(sid.attrs).find(([k]) => localOf(k) === "id" && k.includes(":"))?.[1] ?? "");
    if (!rel) return;
    const sPath = resolvePath("ppt/presentation.xml", rel.target);
    let root: XNode | null = null;
    try { root = tree(ctx, sPath); } catch { root = null; }
    if (!root) return;
    slides.push(readSlide(ctx, root, sPath, idx + 1, slideW, slideH, unknown));
  });
  if (!slides.length) throw new PptxError("This PowerPoint file has no slides.", "empty");
  return { slideW, slideH, slides, fonts: ctx.fonts, hasNotesMaster: !!(notesMasterPath && files[notesMasterPath]), notesMasterPath, unknownFonts: [...unknown] };
}

function readSlide(ctx: Ctx, root: XNode, sPath: string, n: number, slideW: number, slideH: number, unknown: Set<string>): SlideModel {
  const files = ctx.files;
  const xml = files[sPath];
  const sld = kid(root, "sld");
  const layoutPath = relTarget(files, sPath, "slideLayout");
  const masterPath = layoutPath ? relTarget(files, layoutPath, "slideMaster") : null;
  const layoutPh = placeholders(layoutPath ? tree(ctx, layoutPath) : null);
  const masterRoot = masterPath ? tree(ctx, masterPath) : null;
  const masterPh = placeholders(masterRoot);
  const txStyles = path(masterRoot, "sldMaster", "txStyles");
  const notesPath = relTarget(files, sPath, "notesSlide");

  const boxes: Box[] = [];
  const seen = new Map<string, number>();
  let pictures = 0, pictureArea = 0, charts = 0, tables = 0, diagrams = 0, otherShapes = 0;
  const spTree = path(sld, "cSld", "spTree");

  const walk = (container: XNode | null, t: Transform) => {
    for (const el of container?.children ?? []) {
      if (el.local === "grpSp") { walk(el, groupTransform(el, t)); continue; }
      if (el.local === "AlternateContent") { // mc:Choice / mc:Fallback: read the fallback's shapes only to count
        otherShapes++;
        continue;
      }
      if (el.local === "pic") {
        pictures++;
        const f = xfrmOf(el);
        if (f) { const g = t(f); pictureArea += (g.w * g.h) / (slideW * slideH); }
        continue;
      }
      if (el.local === "graphicFrame") {
        const data = descendants(el, "graphicData")[0];
        const uri = data?.attrs.uri ?? "";
        if (/chart/.test(uri)) { charts++; continue; }
        if (/diagram/.test(uri)) { diagrams++; continue; }
        const tbl = kid(data, "tbl");
        if (tbl) { tables++; readTable(ctx, xml, el, tbl, t, n, seen, boxes, unknown); continue; }
        otherShapes++;
        continue;
      }
      if (el.local !== "sp") { if (el.local !== "nvGrpSpPr" && el.local !== "grpSpPr") otherShapes++; continue; }
      const box = readShape(ctx, xml, el, t, n, seen, layoutPh, masterPh, txStyles, unknown);
      if (box) boxes.push(box);
    }
  };
  walk(spTree, identity);

  // the headline: on slides without a title placeholder, the biggest text near the top
  if (!boxes.some((b) => b.role === "title")) {
    const live = boxes.filter((b) => !b.locked && b.paras.some((p) => p.plain.trim()));
    const sizes = live.map((b) => Math.max(...b.paras.map((p) => p.sizePt)));
    const big = Math.max(0, ...sizes), small = Math.min(...sizes);
    // the top-most of the large texts in the upper part of the slide
    const top = live.map((b, i) => ({ b, s: sizes[i] }))
      .filter((x) => x.b.y < slideH * 0.4 && x.s >= big * 0.7 && (x.s > small || live.length === 1))
      .sort((a, b) => a.b.y - b.b.y)[0];
    if (top) top.b.role = "headline";
  }

  const notes = notesPath && files[notesPath] ? notesText(ctx, notesPath) : "";
  const reading = boxes.slice().sort((a, b) => (Math.abs(a.y - b.y) < slideH * 0.03 ? a.x - b.x : a.y - b.y));
  const text = reading.map((b) => b.paras.map((p) => p.plain).filter((s) => s.trim()).join(" \n ")).filter(Boolean).join(" \n ");
  const words = text.replace(/\s+/g, "").length;
  const live = boxes.filter((b) => !b.locked);
  const titled = live.some((b) => b.role === "title" || b.role === "headline");
  return {
    n, path: sPath, hidden: sld?.attrs.show === "0", notesPath, notes, boxes, pictures, pictureArea, charts, tables, diagrams,
    textInImage: words < 25 && pictureArea > 0.45,
    cloneable: !pictures && !charts && !tables && !diagrams && !otherShapes && titled && live.length >= 2 && live.length <= 4,
    text,
  };
}

function readShape(ctx: Ctx, xml: string, sp: XNode, t: Transform, slide: number, seen: Map<string, number>,
  layoutPh: Ph[], masterPh: Ph[], txStyles: XNode | null, unknown: Set<string>): Box | null {
  const txBody = kid(sp, "txBody");
  if (!txBody) return null;
  const cNvPr = path(sp, "nvSpPr", "cNvPr");
  const ph = path(sp, "nvSpPr", "nvPr", "ph");
  const phType = ph ? ph.attrs.type ?? "obj" : null;
  const layoutSp = ph ? matchPh(layoutPh, phType!, ph.attrs.idx ?? null, true) : null;
  const masterSp = ph ? matchPh(masterPh, phType!, null, false) : null;
  const id = uniqueId(seen, `s${slide}:${cNvPr?.attrs.id ?? "x"}`);
  const f = xfrmOf(sp) ?? xfrmOf(layoutSp) ?? xfrmOf(masterSp);
  if (!f) return null;
  const g = t(f);

  const bodies = [kid(sp, "txBody"), kid(layoutSp, "txBody"), kid(masterSp, "txBody")];
  const bodyPrs = bodies.map((b) => kid(b, "bodyPr"));
  const styleList = phType ? (masterType(phType) === "title" ? kid(txStyles, "titleStyle") : ["dt", "ftr", "sldNum"].includes(phType) ? kid(txStyles, "otherStyle") : kid(txStyles, "bodyStyle")) : kid(txStyles, "otherStyle");
  const chain: Chain = { lists: [...bodies.map((b) => kid(b, "lstStyle")), styleList, phType ? null : ctx.defaultStyle] };

  const role: Role = !phType ? "text" : masterType(phType) === "title" ? "title" : phType === "subTitle" ? "subtitle" : "body";
  let locked: Locked | undefined;
  if (phType && ["dt", "ftr", "sldNum"].includes(phType)) locked = "footer";
  const vert = firstAttr(bodyPrs, "vert");
  if (vert && vert !== "horz") locked = "vertical";
  if (bodyPrs.some((b) => kid(b, "prstTxWarp"))) locked = "wordart";
  return buildBox(ctx, xml, txBody, chain, bodyPrs, { id, slide, name: cNvPr?.attrs.name ?? "", role, ...g }, locked, unknown, phType && masterType(phType) === "title" ? "major" : "minor");
}

function uniqueId(seen: Map<string, number>, base: string) {
  const k = (seen.get(base) ?? 0) + 1;
  seen.set(base, k);
  return k === 1 ? base : `${base}#${k}`;
}

function buildBox(ctx: Ctx, xml: string, txBody: XNode, chain: Chain, bodyPrs: Array<XNode | null>,
  head: { id: string; slide: number; name: string; role: Role; x: number; y: number; w: number; h: number },
  locked: Locked | undefined, unknown: Set<string>, defaultFont: "major" | "minor",
  insets?: { l: number; r: number }): Box {
  const lIns = insets?.l ?? num(firstAttr(bodyPrs, "lIns"), 91440);
  const rIns = insets?.r ?? num(firstAttr(bodyPrs, "rIns"), 91440);
  const wrapOn = firstAttr(bodyPrs, "wrap") !== "none";
  let autofit: Box["autofit"] = "none", fontScale = 1;
  for (const b of bodyPrs) {
    const nf = kid(b, "normAutofit"), gr = kid(b, "spAutoFit"), no = kid(b, "noAutofit");
    if (nf) { autofit = "shrink"; fontScale = num(nf.attrs.fontScale, 100000) / 100000; break; }
    if (gr) { autofit = "grow"; break; }
    if (no) break;
  }
  const paras: Para[] = kids(txBody, "p").map((p, i) => {
    const runs = paraRuns(xml, p);
    const level = num(runs.pPr?.attrs.lvl, 0);
    const lv = [runs.pPr, ...lvlProps(chain, level)];
    const defRPrs = [kid(runs.pPr, "defRPr"), ...lvlProps(chain, level).map((n) => kid(n, "defRPr"))];
    const mainRPr = runs.styles[0] ? parseXml(runs.styles[0]).children[0] ?? null : null;
    const sizeRaw = num(mainRPr?.attrs.sz, num(firstAttr(defRPrs, "sz"), 1800));
    const boldRaw = (mainRPr?.attrs.b ?? firstAttr(defRPrs, "b")) === "1";
    let font = kid(mainRPr, "latin")?.attrs.typeface ?? null;
    if (!font) for (const d of defRPrs) { const l = kid(d, "latin"); if (l?.attrs.typeface) { font = l.attrs.typeface; break; } }
    font = resolveFont(ctx, font, defaultFont);
    if (font && !knownFontName(font)) unknown.add(font);
    const marL = num(firstAttr(lv, "marL"), 0), indent = num(firstAttr(lv, "indent"), 0);
    const width = Math.max(0, head.w - lIns - rIns - marL - Math.max(0, indent));
    const bolds = runs.styles.map((s) => {
      const n = s ? parseXml(s).children[0] : null;
      return (n?.attrs.b ?? firstAttr(defRPrs, "b")) === "1";
    });
    const plainTrim = runs.plain.trim();
    const pl: Locked | undefined = runs.hasMath ? "math" : runs.hasField ? "field" : !plainTrim ? "empty" : undefined;
    return {
      i, text: runs.text, plain: runs.plain, styles: Math.max(1, runs.styles.length), bolds: bolds.length ? bolds : [boldRaw],
      level, sizePt: (sizeRaw / 100) * fontScale, font, bold: boldRaw, width, ...(pl ? { locked: pl } : {}),
    };
  });
  const hasText = paras.some((p) => p.plain.trim());
  const allLocked = paras.every((p) => p.locked);
  return {
    ...head, wrap: wrapOn, autofit, paras,
    ...(locked ? { locked } : !hasText ? { locked: "empty" as Locked } : allLocked && paras.some((p) => p.locked === "math") ? { locked: "math" as Locked } : {}),
  };
}

function resolveFont(ctx: Ctx, f: string | null, dflt: "major" | "minor"): string | null {
  if (!f) return dflt === "major" ? ctx.fonts.major ?? ctx.fonts.minor : ctx.fonts.minor;
  if (f.startsWith("+mj")) return ctx.fonts.major;
  if (f.startsWith("+mn")) return ctx.fonts.minor;
  return f;
}
function readTable(ctx: Ctx, xml: string, frame: XNode, tbl: XNode, t: Transform, slide: number, seen: Map<string, number>, boxes: Box[], unknown: Set<string>) {
  const f = xfrmOf(frame, true);
  if (!f) return;
  const g = t(f);
  const frameId = path(frame, "nvGraphicFramePr", "cNvPr")?.attrs.id ?? "t";
  const cols = kids(kid(tbl, "tblGrid"), "gridCol").map((c) => num(c.attrs.w, 0));
  const totalW = cols.reduce((a, b) => a + b, 0) || 1;
  const sx = g.w / totalW;
  let y = g.y;
  kids(tbl, "tr").forEach((tr, r) => {
    const h = num(tr.attrs.h, 0);
    let x = g.x, col = 0;
    kids(tr, "tc").forEach((tc) => {
      const span = Math.max(1, num(tc.attrs.gridSpan, 1));
      const w = cols.slice(col, col + span).reduce((a, b) => a + b, 0) * sx;
      const c = col;
      col += span;
      const merged = tc.attrs.hMerge === "1" || tc.attrs.vMerge === "1";
      const body = kid(tc, "txBody");
      if (!merged && body) {
        const tcPr = kid(tc, "tcPr");
        const box = buildBox(ctx, xml, body, { lists: [kid(body, "lstStyle")] }, [kid(body, "bodyPr")],
          { id: uniqueId(seen, `s${slide}:${frameId}:r${r}c${c}`), slide, name: `Table cell ${r + 1}.${c + 1}`, role: "cell", x, y, w, h },
          undefined, unknown, "minor", { l: num(tcPr?.attrs.marL, 91440), r: num(tcPr?.attrs.marR, 91440) });
        boxes.push(box);
      }
      x += w;
    });
    y += h;
  });
}

function notesText(ctx: Ctx, notesPath: string): string {
  const root = tree(ctx, notesPath);
  const xml = ctx.files[notesPath];
  if (!root) return "";
  const body = descendants(root, "sp").find((sp) => path(sp, "nvSpPr", "nvPr", "ph")?.attrs.type === "body");
  const tb = kid(body, "txBody");
  return kids(tb, "p").map((p) => paraRuns(xml, p).plain).join("\n").trim();
}

/** Every slide's paragraphs and their XML handles, for writing (same order and ids as readDeck). */
function locateParas(files: PptxFiles, sPath: string, slide: number): Map<string, Array<{ runs: ParaRuns }>> {
  const xml = files[sPath];
  const root = parseXml(xml);
  const out = new Map<string, Array<{ runs: ParaRuns }>>();
  const seen = new Map<string, number>();
  const walk = (container: XNode | null) => {
    for (const el of container?.children ?? []) {
      if (el.local === "grpSp") { walk(el); continue; }
      if (el.local === "sp") {
        const tb = kid(el, "txBody");
        if (!tb) continue;
        // readShape skips shapes with no position anywhere; ids still count the same way
        const id = uniqueId(seen, `s${slide}:${path(el, "nvSpPr", "cNvPr")?.attrs.id ?? "x"}`);
        out.set(id, kids(tb, "p").map((p) => ({ runs: paraRuns(xml, p) })));
      } else if (el.local === "graphicFrame") {
        const tbl = kid(descendants(el, "graphicData")[0], "tbl");
        if (!tbl) continue;
        const frameId = path(el, "nvGraphicFramePr", "cNvPr")?.attrs.id ?? "t";
        kids(tbl, "tr").forEach((tr, r) => {
          let col = 0;
          kids(tr, "tc").forEach((tc) => {
            const span = Math.max(1, num(tc.attrs.gridSpan, 1));
            const c = col;
            col += span;
            const body = kid(tc, "txBody");
            if (tc.attrs.hMerge === "1" || tc.attrs.vMerge === "1" || !body) return;
            const id = uniqueId(seen, `s${slide}:${frameId}:r${r}c${c}`);
            out.set(id, kids(body, "p").map((p) => ({ runs: paraRuns(xml, p) })));
          });
        });
      }
    }
  };
  walk(path(kid(root, "sld"), "cSld", "spTree"));
  return out;
}

// ── Writing ──────────────────────────────────────────────────────────────────
export interface ParaEdit { box: string; para: number; text: string }   // text with style markers
export interface NewSlide {
  from: number;                     // slide number to copy (must be cloneable)
  after: number;                    // place after this slide number (0 = first)
  texts: Record<string, string[]>;  // source box id → paragraphs (markers allowed); boxes not listed are emptied
  notes?: string[];
}
export interface WriteOpts {
  edits: ParaEdit[];
  notes?: Record<number, string[]>;   // slide number → paragraphs added to the speaker notes
  notesHeading?: string;
  order?: number[];                   // original slide numbers in the new order
  newSlides?: NewSlide[];
}
export interface WriteResult { files: PptxFiles; applied: number; skipped: Array<{ box: string; para: number; why: string }>; added: number }

/** Build the runs for a paragraph's new text, reusing the paragraph's own run formatting. */
export function runsXml(r: ParaRuns, text: string, prefix: string): string {
  const segs = parseMarked(text, r.styles.length || 1);
  const rPrFor = (s: number) => r.styles[s] ?? r.styles[0] ?? "";
  let out = "";
  for (const seg of segs) {
    const parts = seg.text.split("\n");
    parts.forEach((part, k) => {
      if (k > 0) out += r.brRPr ? `<${prefix}:br>${r.brRPr}</${prefix}:br>` : `<${prefix}:br>${rPrFor(0)}</${prefix}:br>`;
      if (part) out += `<${prefix}:r>${rPrFor(seg.style)}<${prefix}:t>${encodeXml(part)}</${prefix}:t></${prefix}:r>`;
    });
  }
  return out;
}
const prefixOf = (n: XNode) => (n.name.includes(":") ? n.name.slice(0, n.name.indexOf(":")) : "a");

/** Splice replacements into a string (ranges must not overlap). */
function splice(xml: string, reps: Array<{ from: number; to: number; text: string }>): string {
  reps.sort((a, b) => b.from - a.from);
  let out = xml;
  for (const r of reps) out = out.slice(0, r.from) + r.text + out.slice(r.to);
  return out;
}

function applyEdits(xml: string, located: Map<string, Array<{ runs: ParaRuns }>>, edits: ParaEdit[], skipped: WriteResult["skipped"]): { xml: string; applied: number } {
  const reps: Array<{ from: number; to: number; text: string }> = [];
  for (const e of edits) {
    const paras = located.get(e.box);
    const p = paras?.[e.para];
    if (!p) { skipped.push({ box: e.box, para: e.para, why: "not found" }); continue; }
    if (p.runs.hasField || p.runs.hasMath) { skipped.push({ box: e.box, para: e.para, why: "locked" }); continue; }
    if (stripMarkers(e.text) === p.runs.plain && e.text === p.runs.text) continue;
    reps.push({ from: p.runs.replaceFrom, to: p.runs.replaceTo, text: runsXml(p.runs, e.text, prefixOf(p.runs.p)) });
  }
  return { xml: splice(xml, reps), applied: reps.length };
}

export function writeDeck(files: PptxFiles, model: DeckModel, opts: WriteOpts): WriteResult {
  const out: PptxFiles = {};
  const get = (p: string) => out[p] ?? files[p];
  const skipped: WriteResult["skipped"] = [];
  let applied = 0;

  // 1. text edits, slide by slide
  const bySlide = new Map<number, ParaEdit[]>();
  for (const e of opts.edits) {
    const n = Number(/^s(\d+):/.exec(e.box)?.[1]);
    if (!n) { skipped.push({ box: e.box, para: e.para, why: "bad id" }); continue; }
    (bySlide.get(n) ?? bySlide.set(n, []).get(n)!).push(e);
  }
  for (const [n, edits] of bySlide) {
    const s = model.slides.find((x) => x.n === n);
    if (!s) { for (const e of edits) skipped.push({ box: e.box, para: e.para, why: "no slide" }); continue; }
    const r = applyEdits(get(s.path), locateParas(files, s.path, n), edits, skipped);
    if (r.applied) { out[s.path] = r.xml; applied += r.applied; }
  }

  // 2. speaker notes
  for (const [nStr, lines] of Object.entries(opts.notes ?? {})) {
    const s = model.slides.find((x) => x.n === Number(nStr));
    if (!s || !lines.length) continue;
    addNotes(files, out, model, s.path, s.notesPath, lines, opts.notesHeading ?? "");
  }

  // 3. new slides copied from an existing slide's layout
  const newIds: Array<{ after: number; rid: string; sldId: number }> = [];
  for (const ns of opts.newSlides ?? []) {
    const src = model.slides.find((x) => x.n === ns.from);
    if (!src || !src.cloneable) continue;
    const made = cloneSlide(files, out, model, src, ns);
    if (made) newIds.push({ after: ns.after, ...made });
  }

  // 4. order (and placing the new slides)
  if (opts.order?.length || newIds.length) reorder(files, out, model, opts.order ?? model.slides.map((s) => s.n), newIds);

  return { files: out, applied, skipped, added: newIds.length };
}

function addNotes(files: PptxFiles, out: PptxFiles, model: DeckModel, slidePath: string, notesPath: string | null, lines: string[], heading: string) {
  const get = (p: string) => out[p] ?? files[p];
  const para = (t: string) => `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${encodeXml(t)}</a:t></a:r></a:p>`;
  if (notesPath && get(notesPath)) {
    const xml = get(notesPath);
    const root = parseXml(xml);
    const body = descendants(root, "sp").find((sp) => path(sp, "nvSpPr", "nvPr", "ph")?.attrs.type === "body");
    const tb = kid(body, "txBody");
    if (!tb) return;
    const existing = kids(tb, "p").map((p) => paraRuns(xml, p).plain).join("").trim();
    const pf = prefixOf(kids(tb, "p")[0] ?? { name: "a:p" } as XNode);
    const p = (t: string) => `<${pf}:p><${pf}:r><${pf}:rPr lang="en-US" dirty="0"/><${pf}:t>${encodeXml(t)}</${pf}:t></${pf}:r></${pf}:p>`;
    const add = [...(existing ? [p(""), ...(heading ? [p(heading)] : [])] : []), ...lines.map(p)].join("");
    if (!existing) {
      // replace the empty paragraphs
      const ps = kids(tb, "p");
      const from = ps.length ? ps[0].start : tb.innerEnd, to = ps.length ? ps[ps.length - 1].end : tb.innerEnd;
      out[notesPath] = splice(xml, [{ from, to, text: add }]);
    } else {
      out[notesPath] = splice(xml, [{ from: tb.innerEnd, to: tb.innerEnd, text: add }]);
    }
    return;
  }
  if (!model.hasNotesMaster || !model.notesMasterPath) return;
  // a new notes page for this slide
  const nums = Object.keys({ ...files, ...out }).map((k) => /^ppt\/notesSlides\/notesSlide(\d+)\.xml$/.exec(k)?.[1]).filter(Boolean).map(Number);
  const k = Math.max(0, ...nums) + 1;
  const nPath = `ppt/notesSlides/notesSlide${k}.xml`;
  out[nPath] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${lines.map(para).join("")}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
  out[relsPath(nPath)] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/notesMaster" Target="${relTargetFrom(nPath, model.notesMasterPath)}"/><Relationship Id="rId2" Type="${REL}/slide" Target="${relTargetFrom(nPath, slidePath)}"/></Relationships>`;
  addRel(files, out, slidePath, "notesSlide", relTargetFrom(slidePath, nPath));
  addOverride(files, out, `/${nPath}`, CT.notes);
}

/** A relative Target from one part to another ("../notesMasters/notesMaster1.xml"). */
export function relTargetFrom(from: string, to: string): string {
  const a = from.split("/").slice(0, -1), b = to.split("/");
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill(".."), ...b.slice(i)].join("/");
}
function addRel(files: PptxFiles, out: PptxFiles, part: string, type: string, target: string): string {
  const rp = relsPath(part);
  const xml = out[rp] ?? files[rp] ?? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
  const used = new Set([...xml.matchAll(/Id="([^"]+)"/g)].map((m) => m[1]));
  let k = used.size + 1;
  while (used.has(`rId${k}`)) k++;
  const id = `rId${k}`;
  out[rp] = xml.replace(/<\/Relationships>\s*$/, `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/></Relationships>`);
  return id;
}
function addOverride(files: PptxFiles, out: PptxFiles, partName: string, type: string) {
  const p = "[Content_Types].xml";
  const xml = out[p] ?? files[p];
  if (!xml || xml.includes(`PartName="${partName}"`)) return;
  out[p] = xml.replace(/<\/Types>\s*$/, `<Override PartName="${partName}" ContentType="${type}"/></Types>`);
}

function cloneSlide(files: PptxFiles, out: PptxFiles, model: DeckModel, src: SlideModel, ns: NewSlide): { rid: string; sldId: number } | null {
  const all = { ...files, ...out };
  const nums = Object.keys(all).map((k) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(k)?.[1]).filter(Boolean).map(Number);
  const k = Math.max(0, ...nums) + 1;
  const nPath = `ppt/slides/slide${k}.xml`;
  // the copy's text: listed boxes get their paragraphs, others are emptied
  const xml = files[src.path];
  const located = locateParas(files, src.path, src.n);
  const reps: Array<{ from: number; to: number; text: string }> = [];
  for (const [boxId, paras] of located) {
    const want = ns.texts[boxId] ?? [];
    paras.forEach((p, i) => {
      if (p.runs.hasField || p.runs.hasMath) return;
      if (i < want.length) reps.push({ from: p.runs.replaceFrom, to: p.runs.replaceTo, text: runsXml(p.runs, want[i], prefixOf(p.runs.p)) });
      else if (i === 0) reps.push({ from: p.runs.replaceFrom, to: p.runs.replaceTo, text: "" });
      else reps.push({ from: p.runs.p.start, to: p.runs.p.end, text: "" });   // drop extra paragraphs
    });
  }
  out[nPath] = splice(xml, reps);
  // relationships: the same layout (and anything else the slide used), never its notes
  const srcRels = files[relsPath(src.path)];
  if (srcRels) out[relsPath(nPath)] = srcRels.replace(/<Relationship [^>]*Type="[^"]*\/notesSlide"[^>]*\/>/g, "");
  addOverride(files, out, `/${nPath}`, CT.slide);
  const rid = addRel(files, out, "ppt/presentation.xml", "slide", relTargetFrom("ppt/presentation.xml", nPath));
  const pres = out["ppt/presentation.xml"] ?? files["ppt/presentation.xml"];
  const used = [...pres.matchAll(/<[\w:]*sldId\s[^>]*\bid="(\d+)"/g)].map((m) => Number(m[1]));
  const sldId = Math.max(255, ...used) + 1;
  // add at the end now; reorder() places it
  out["ppt/presentation.xml"] = pres.replace(/(<\/(?:[\w]+:)?sldIdLst>)/, (m) => {
    const pf = /<([\w]+:)?sldIdLst/.exec(pres)?.[1] ?? "p:";
    return `<${pf}sldId id="${sldId}" r:id="${rid}"/>${m}`;
  });
  if (ns.notes?.length) addNotes(files, out, model, nPath, null, ns.notes, "");
  return { rid, sldId };
}

function reorder(files: PptxFiles, out: PptxFiles, model: DeckModel, order: number[], added: Array<{ after: number; rid: string; sldId: number }>) {
  const xml = out["ppt/presentation.xml"] ?? files["ppt/presentation.xml"];
  const root = parseXml(xml);
  const list = kid(kid(root, "presentation"), "sldIdLst");
  if (!list) return;
  const items = kids(list, "sldId");
  const original = items.slice(0, model.slides.length).map((n) => xml.slice(n.start, n.end));
  const extra = new Map(added.map((a) => [a.sldId, items.find((n) => n.attrs.id === String(a.sldId))]));
  // keep every original slide exactly once: the given order, then any left out
  const seq = [...new Set(order.filter((n) => n >= 1 && n <= original.length))];
  for (let n = 1; n <= original.length; n++) if (!seq.includes(n)) seq.push(n);
  const parts: string[] = [];
  const place = (after: number) => {
    for (const a of added.filter((x) => x.after === after)) { const node = extra.get(a.sldId); if (node) parts.push(xml.slice(node.start, node.end)); }
  };
  place(0);
  for (const n of seq) { parts.push(original[n - 1]); place(n); }
  out["ppt/presentation.xml"] = xml.slice(0, list.innerStart) + parts.join("") + xml.slice(list.innerEnd);
}
