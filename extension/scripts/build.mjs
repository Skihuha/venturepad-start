// Builds the Gee extension into dist/ (production) or dist-test/ (--test).
//   production: talks to the VenturePrep Supabase project (publishable key only;
//               public by design, every call still needs the founder's sign-in).
//   --test:     talks to a local stack (GEE_SUPABASE_URL, GEE_PUBLISHABLE_KEY), adds
//               host permission for 127.0.0.1 so browser tests can run without clicks,
//               and exposes the content script's functions to test fixtures.
// Settings can be overridden with GEE_SUPABASE_URL, GEE_PUBLISHABLE_KEY, GEE_SITE_URL.
import { build as esbuild } from "esbuild";
import { build as vite } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync, rmSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const test = process.argv.includes("--test");
// --store: the Chrome Web Store package (the store refuses a "key" field and gives Gee its own id)
// --edge:  the Microsoft Edge Add-ons package (same code; Edge gives its own id too)
const edge = process.argv.includes("--edge");
const store = process.argv.includes("--store") || edge;
if (test && store) throw new Error("A store package can't be a test build.");
const out = join(root, test ? "dist-test" : edge ? "dist-edge" : store ? "dist-store" : "dist");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

function ownBackend() {
  const src = readFileSync(join(root, "../frontend/src/lib/backend-config.ts"), "utf8");
  const block = src.slice(src.indexOf("own: {"), src.indexOf("\"lovable-cloud\": {"));
  const url = block.match(/supabaseUrl:\s*"([^"]+)"/)?.[1];
  const key = block.match(/publishableKey:\s*"([^"]+)"/)?.[1];
  if (!url || !key) throw new Error("Couldn't read the VenturePrep backend settings from frontend/src/lib/backend-config.ts");
  return { url, key };
}

function geeFace() {
  const svg = readFileSync(join(root, "../frontend/public/brand/g/g-avatar.svg"), "utf8");
  const css = svg.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  const clean = svg.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<title>[\s\S]*?<\/title>/, "")
    .replace(/ role="img"/, "").replace(/ aria-label="[^"]*"/, ' aria-hidden="true" focusable="false"');
  if (/<script|on\w+=|href="(?!#)/i.test(clean)) throw new Error("Gee's face SVG has something that doesn't belong in a page");
  return { __GEE_FACE_SVG__: JSON.stringify(clean), __GEE_FACE_CSS__: JSON.stringify(css) };
}

const own = test ? null : ownBackend();
const SUPABASE_URL = process.env.GEE_SUPABASE_URL ?? own?.url;
const KEY = process.env.GEE_PUBLISHABLE_KEY ?? own?.key;
const SITE = process.env.GEE_SITE_URL ?? (test ? "http://127.0.0.1:4173" : "https://ventureprepservices.com");
if (!SUPABASE_URL || !KEY) throw new Error("Test builds need GEE_SUPABASE_URL and GEE_PUBLISHABLE_KEY (see tests/browser/run.mjs).");
if (/service_role|sb_secret_/.test(KEY)) throw new Error("Refusing to build with a secret key. Use the publishable (anon) key.");
try {
  const role = JSON.parse(Buffer.from(KEY.split(".")[1] ?? "", "base64url").toString()).role;
  if (role && role !== "anon") throw new Error(`Refusing to build with a ${role} key.`);
} catch (e) { if (String(e).includes("Refusing")) throw e; }

const define = {
  __GEE_SUPABASE_URL__: JSON.stringify(SUPABASE_URL),
  __GEE_PUBLISHABLE_KEY__: JSON.stringify(KEY),
  __GEE_SITE_URL__: JSON.stringify(SITE),
  __GEE_VERSION__: JSON.stringify(pkg.version),
  __GEE_TEST__: JSON.stringify(test),
  // Gee's head for the in-box badge, as inline SVG (pages never load anything from the
  // extension, and strict page rules on images and inline styles don't hide it)
  ...geeFace(),
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// popup and side panel (React)
await vite({
  configFile: false, logLevel: "warn", root: join(root, "src/panel"), base: "./", publicDir: join(root, "public"),
  plugins: [react()], define, mode: test ? "test" : "production",
  build: { outDir: out, emptyOutDir: false, sourcemap: false, target: "chrome116", minify: !test, assetsInlineLimit: 0, modulePreload: false,
    rollupOptions: { input: { index: join(root, "src/panel/index.html"), popup: join(root, "src/panel/popup.html"),
      offscreen: join(root, "src/panel/offscreen.html"), mic: join(root, "src/panel/mic.html") } } },
});

// content script and service worker (single files, no imports)
for (const [entry, file] of [["src/content/index.ts", "content.js"], ["src/background/sw.ts", "sw.js"]]) {
  await esbuild({ entryPoints: [join(root, entry)], outfile: join(out, file), bundle: true, format: "iife", target: "chrome116", minify: !test, define, logLevel: "warning", legalComments: "none" });
}

const api = new URL(SUPABASE_URL).origin;
// Public key that fixes the unpacked extension's ID (algiceeelbknbelopohdhihoeaijhnda), so
// Google sign-in can return to https://<id>.chromiumapp.org/ (allowed in Supabase Auth's
// redirect list). Not a secret. The Web Store assigns its own ID: when publishing, take the
// store's public key from the developer dashboard, put it here and allow that ID's address too.
const EXTENSION_KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAvlzHaAPOmnjjk8C7yGtdeB+9DqKNG7HUaNiN9JGLqqPKtGFOG2KbucyYWGouJbvBm12e9qE3WAiXk1bqldOktl43MaSZh1/as3Aixaof3slQszo/8cbA6q4WoJ2Q2e6LgMwmm9/NEXaBqz3OB6NtFM3uCXoEIhZ4K+lWEd3GllrmWlbp3Irjxdpi6gVTqfLREvEKy/IW/6xMjuJqDsphCTd2iffLIALLlwmVsrPKVtMNGx52PV81NNo4lQFlRvXX29AZ1vp3eiM5Vr1WmCVv5QfxPpHb0tBDTqORtONO9IM218TKfzX6ZrG6fGW8pKfpKCOh/kD6ZlY5pHr+oOEfeQIDAQAB";
// Form builders funders use: Gee is in their answer boxes from install (Chrome lists these
// sites when Gee is added), including when the form is embedded in a funder's own page.
// Any other site is the founder's choice, one click in Gee's popup.
const FORM_SITES = [
  "https://airtable.com/*", "https://*.typeform.com/*", "https://docs.google.com/forms/*", "https://forms.office.com/*", "https://forms.cloud.microsoft/*",
  "https://form.jotform.com/*", "https://tally.so/*", "https://*.fillout.com/*", "https://forms.zohopublic.com/*", "https://*.paperform.co/*",
];
const manifest = {
  manifest_version: 3,
  name: test ? "Gee by VenturePrep (test build)" : "Gee by VenturePrep",
  short_name: "Gee",
  version: pkg.version,
  description: "Gee reads funding opportunities with you and writes application answers from your VenturePrep Founder Vault. You approve every word.",
  minimum_chrome_version: "116",
  ...(store ? {} : { key: EXTENSION_KEY }),
  icons: { 16: "icons/gee-16.png", 32: "icons/gee-32.png", 48: "icons/gee-48.png", 128: "icons/gee-128.png" },
  action: { default_title: "Gee", default_popup: "popup.html", default_icon: { 16: "icons/gee-16.png", 32: "icons/gee-32.png" } },
  side_panel: { default_path: "index.html" },
  background: { service_worker: "sw.js" },
  permissions: ["sidePanel", "storage", "activeTab", "scripting", "contextMenus", "identity", "offscreen"],
  optional_host_permissions: ["https://*/*", "http://*/*"],
  host_permissions: [...FORM_SITES, ...(test ? ["http://127.0.0.1/*", "http://localhost/*"] : [])],
  content_scripts: [{ matches: FORM_SITES, js: ["content.js"], all_frames: true, run_at: "document_idle" }],
  commands: {
    _execute_action: { suggested_key: { default: "Alt+G" }, description: "Open Gee's popup" },
    "gee-circle": { suggested_key: { default: "Alt+Shift+C" }, description: "Circle something on the page: Gee adds the person or fund to your tracker" },
  },
  content_security_policy: {
    extension_pages: `script-src 'self'; object-src 'self'; base-uri 'none'; frame-ancestors 'none'; connect-src ${api}; img-src 'self' data:; style-src 'self'`,
  },
};
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));

// sanity: no secret values in the output (key values, not words in library comments)
const leaks = (s) => {
  const found = [];
  if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(s)) found.push("sb_secret key");
  for (const jwt of s.match(/eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g) ?? []) {
    try { const role = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).role; if (role && role !== "anon") found.push(`${role} JWT`); } catch { /* not a JWT */ }
  }
  if (/\bgsk_[A-Za-z0-9]{20,}|\bsk_(live|test)_[A-Za-z0-9]{10,}/.test(s)) found.push("API secret");
  return found;
};
const bad = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|html|json|css)$/.test(f)) { const l = leaks(readFileSync(p, "utf8")); if (l.length) bad.push(`${p}: ${l.join(", ")}`); } } };
walk(out);
if (bad.length) throw new Error(`Secret in the build: ${bad.join("; ")}`);
console.log(`Gee ${pkg.version} built into ${out} (${test ? "test" : edge ? "Edge Add-ons" : store ? "Chrome Web Store" : "production"}; API ${api})`);
