// ── Smoke test: the public screens open on a phone without errors ────────────
// Runs against a built app (vite preview). Usage:
//   npm run build && (npx vite preview --port 4173 &) && node e2e/smoke.mjs http://localhost:4173
// Checks what a first-time visitor touches: homepage, Founder DNA (guest), sign-up
// form rules, public events/tools/privacy, and that private pages ask for sign-in.
// Reads live public data (anon), writes nothing.
import { chromium } from "playwright";

const BASE = (process.argv[2] || process.env.SMOKE_URL || "http://localhost:4173").replace(/\/$/, "");
const results = [];
let failed = 0;

async function check(name, fn) {
  const t0 = Date.now();
  try { await fn(); results.push(`ok    ${name} (${Date.now() - t0} ms)`); }
  catch (e) { failed++; results.push(`FAIL  ${name}: ${String(e?.message || e).split("\n")[0]}`); }
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });

async function open(path) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  return { page, errors };
}

async function noSidewaysScroll(page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 2) throw new Error(`page scrolls sideways by ${over}px`);
}

await check("homepage opens", async () => {
  const { page, errors } = await open("/");
  await page.locator("h1").first().waitFor({ timeout: 15_000 });
  await noSidewaysScroll(page);
  if (errors.length) throw new Error(`script errors: ${errors.join(" | ")}`);
  await page.close();
});

await check("Founder DNA starts without an account", async () => {
  const { page, errors } = await open("/agent0");
  await page.getByRole("button").first().waitFor({ timeout: 15_000 });
  await noSidewaysScroll(page);
  if (errors.length) throw new Error(`script errors: ${errors.join(" | ")}`);
  await page.close();
});

await check("sign-up won't continue until the founder answers", async () => {
  const { page, errors } = await open("/login?signup=1");
  // Step 0: role (founder is the default) → Continue.
  await page.getByRole("button", { name: /continue/i }).first().click({ timeout: 15_000 });
  // Step 1: organisation type. Nothing chosen yet, so Continue must be disabled.
  const next = page.getByRole("button", { name: /continue/i }).last();
  await next.waitFor({ timeout: 10_000 });
  if (await next.isEnabled()) throw new Error("Continue is enabled with nothing chosen");
  await noSidewaysScroll(page);
  if (errors.length) throw new Error(`script errors: ${errors.join(" | ")}`);
  await page.close();
});

for (const path of ["/events", "/tools", "/tools/deck-doctor", "/privacy", "/this-week", "/welcome", "/about", "/africa-funding", "/funding-calls", "/tools/dilution-calculator", "/guides", "/guides/pitch-deck-slides"]) {
  await check(`${path} opens`, async () => {
    const { page, errors } = await open(path);
    await page.locator("h1, h2").first().waitFor({ timeout: 15_000 });
    await noSidewaysScroll(page);
    if (errors.length) throw new Error(`script errors: ${errors.join(" | ")}`);
    await page.close();
  });
}

for (const path of ["/credits", "/dashboard", "/admin/dashboard"]) {
  await check(`${path} asks for sign-in`, async () => {
    const { page } = await open(path);
    await page.waitForURL(/\/login/, { timeout: 15_000 });
    await page.close();
  });
}

// ── What a crawler that runs no JavaScript gets ──────────────────────────────
// With a closing slash: Vercel takes both forms, `vite preview` only finds the folder's page this way.
const text = async (p) => { const r = await fetch(BASE + (/\.\w+$|\/$/.test(p) ? p : `${p}/`)); return { status: r.status, body: await r.text() }; };
await check("public pages are readable without JavaScript, each with its own title", async () => {
  const map = await text("/sitemap.xml");
  const paths = [...map.body.matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
  if (paths.length < 30) throw new Error(`sitemap.xml lists ${paths.length} pages`);
  const titles = new Map();
  for (const p of paths) {
    const { body } = await text(p);
    const title = /<title>([^<]*)/.exec(body)?.[1];
    if (titles.has(title)) throw new Error(`${p} and ${titles.get(title)} share a title`);
    titles.set(title, p);
    if (!["/agent0", "/advisor/apply"].includes(p) && !/<h1[\s>]/.test(body)) throw new Error(`${p} has no heading in its HTML`);
    if (!body.includes(`rel="canonical" href="https://ventureprepservices.com${p}"`)) throw new Error(`${p} doesn't name its own address`);
    if (/name="robots" content="noindex/.test(body)) throw new Error(`${p} is in the sitemap but asks not to be listed`);
  }
});
await check("private pages ask not to be listed, robots.txt points at the sitemap", async () => {
  for (const p of ["/dashboard/", "/login/", "/admin/dashboard/", "/app.html", "/404.html"]) if (!/name="robots" content="noindex"/.test((await text(p)).body)) throw new Error(`${p} can be listed`);
  if (!(await text("/robots.txt")).body.includes("Sitemap: https://ventureprepservices.com/sitemap.xml")) throw new Error("robots.txt has no sitemap line");
});
await check("the finished page never turns into a loading one", async () => {
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__blank = 0;
    const look = () => { if (document.readyState !== "loading") { const h = [...document.querySelectorAll("h1")].some((e) => e.getClientRects().length); if (!h) window.__blank++; } requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  await page.goto(`${BASE}/guides/pitch-deck-slides/`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector("#root[data-page]"), null, { timeout: 10_000 });
  const blank = await page.evaluate(() => window.__blank);
  if (blank > 1) throw new Error(`${blank} frames without a heading`);
  if (await page.locator("#root").count() !== 1) throw new Error("the app didn't take over");
  await page.close();
});
await check("the dilution calculator adds up", async () => {
  const { page } = await open("/tools/dilution-calculator/");
  await page.waitForFunction(() => !document.querySelector("#root[data-page]"), null, { timeout: 10_000 });
  await page.getByLabel(/amount you're raising/i).fill("1000000");
  await page.getByText("Founders go from 90% to 72%. The new investor gets 20%.").waitFor({ timeout: 5_000 });
  await page.close();
});

await browser.close();
console.log(results.join("\n"));
if (failed) { console.error(`${failed} smoke check(s) failed`); process.exit(1); }
console.log("Smoke checks passed");
