#!/usr/bin/env node
// ── After `vite build`: public pages as real HTML ────────────────────────────
// Writes dist/<path>/index.html for every public page (words, title, description, address,
// structured data), app.html (the empty app, for private and shared addresses), 404.html and
// sitemap.xml. The pages themselves come from src/prerender.tsx.
//
// If the database can't be reached: a production build on Vercel stops, so the version that
// is live stays live; anywhere else the pages are left as the plain app, with a warning.
// PRERENDER=off skips the step (say, to ship a fix while the database is down).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const MIN_WORDS = 60;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fileFor = (p) => (p === "/" ? path.join(dist, "index.html") : path.join(dist, ...p.split("/").filter(Boolean), "index.html"));

const template = fs.readFileSync(path.join(dist, "index.html"), "utf8");
const ROOT = /<div id="root">[\s\S]*?<\/main>\s*<\/div>/;
if (!ROOT.test(template)) throw new Error('index.html: no <div id="root"> with its plain description');
// What Google's sign-in review reads. Stays on the homepage for visitors without JavaScript.
const signIn = /<h2[^>]*>How VenturePrep uses Google Sign-In<\/h2>\s*<p>[\s\S]*?<\/p>/.exec(template)?.[0];
if (!signIn) throw new Error("index.html: the Google Sign-In paragraph is gone; Google's app review needs it");

function head(html, seo, url) {
  const set = (h, re, value) => { if (!re.test(h)) throw new Error(`index.html: nothing matches ${re}`); return h.replace(re, (_, a, b) => a + esc(value) + b); };
  let h = html;
  h = set(h, /(<title>)[^<]*(<\/title>)/, seo.title);
  h = set(h, /(<meta name="description" content=")[^"]*(")/, seo.description);
  h = set(h, /(<meta property="og:url" content=")[^"]*(")/, url);
  for (const p of ["property=\"og", "name=\"twitter"]) {
    h = set(h, new RegExp(`(<meta ${p}:title" content=")[^"]*(")`), seo.title);
    h = set(h, new RegExp(`(<meta ${p}:description" content=")[^"]*(")`), seo.description);
  }
  return h;
}
const shell = template.replace(ROOT, () => '<div id="root"></div>').replace("</title>", '</title>\n    <meta name="robots" content="noindex" />');

function write(file, html) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, html); }
function shells() {
  // Private pages and the empty app: never listed by search engines.
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (!["assets", "brand"].includes(e.name) || dir !== dist) walk(f); }
    else if (e.name === "index.html" && dir !== dist) fs.writeFileSync(f, shell);
  });
  walk(dist);
  fs.writeFileSync(path.join(dist, "app.html"), shell);
  fs.writeFileSync(path.join(dist, "404.html"), shell);
}

shells();
if (process.env.PRERENDER === "off") { console.warn("prerender: skipped (PRERENDER=off)"); process.exit(0); }

// Browser names some modules read when they load. Nothing here is a real browser.
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 }; };
globalThis.localStorage = store(); globalThis.sessionStorage = store();

const vite = await createServer({ root, configFile: path.join(root, "vite.config.js"), server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom", resolve: { conditions: ["module-sync"] }, ssr: { noExternal: ["react-router-dom", "react-router"] }, logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
let failed = false;
try {
  const m = await vite.ssrLoadModule("/src/prerender.tsx");
  const { pages, missing } = await m.listPages();
  if (missing.length) console.warn(`prerender: not in the database yet, so left out: ${missing.join(", ")}. They appear on the next build.`);
  const built = [], problems = [];
  // Eight at a time: quick, and gentle on the database.
  const queue = [...pages];
  await Promise.all(Array.from({ length: 8 }, async () => { for (let p; (p = queue.shift());) built.push(await m.buildPage(p)); }));
  built.sort((a, b) => a.path.localeCompare(b.path));

  const seen = new Map();
  for (const b of built) {
    for (const [what, v] of [["title", b.seo.title], ["description", b.seo.description]]) {
      const k = `${what}:${v}`;
      if (seen.has(k)) problems.push(`${b.path} has the same ${what} as ${seen.get(k)}`);
      seen.set(k, b.path);
    }
    if (b.html === null) continue;
    const main = (/<main[\s\S]*<\/main>/.exec(b.html)?.[0] ?? "").replace(/<(svg|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ");
    const words = main.split(/\s+/).filter(Boolean).length;
    if (!/<h1[\s>]/.test(b.html)) problems.push(`${b.path} has no main heading`);
    if (words < MIN_WORDS) problems.push(`${b.path} has only ${words} words of its own`);
    if (/sme-?support/i.test(b.html + b.data)) problems.push(`${b.path} names a list we read from`);
  }
  if (problems.length) { failed = true; throw new Error(`public pages aren't right:\n  ${problems.join("\n  ")}`); }

  for (const b of built) {
    const url = m.SITE_URL + b.path;
    let h = head(template, b.seo, url);
    h = h.replace("</head>", () => `  <link rel="canonical" href="${esc(url)}" />\n${b.ld ? `    <script type="application/ld+json" id="vp-ld">${b.ld}</script>\n` : ""}  </head>`);
    h = b.html === null
      ? h.replace(ROOT, () => '<div id="root"></div>')
      : h.replace(ROOT, () => `<div id="root" data-page="${esc(b.path)}">${b.html}</div>\n    <script type="application/json" id="vp-data">${b.data}</script>${b.path === "/" ? `\n    <noscript>${signIn}</noscript>` : ""}`);
    write(fileFor(b.path), h);
  }
  write(path.join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${built.map((b) => `  <url><loc>${esc(m.SITE_URL + b.path)}</loc>${b.updated ? `<lastmod>${b.updated}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`);
  console.log(`prerender: ${built.length} public pages, sitemap.xml, 404.html`);
} catch (e) {
  if (failed || process.env.VERCEL_ENV === "production" || process.env.PRERENDER === "strict") { console.error(e); failed = true; }
  else console.warn(`prerender: skipped, public pages stay as the plain app. ${e?.stack ?? e}`);
} finally { await vite.close(); }
process.exit(failed ? 1 : 0);
