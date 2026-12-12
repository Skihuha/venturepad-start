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

for (const path of ["/events", "/tools", "/privacy", "/this-week", "/welcome"]) {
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

await browser.close();
console.log(results.join("\n"));
if (failed) { console.error(`${failed} smoke check(s) failed`); process.exit(1); }
console.log("Smoke checks passed");
