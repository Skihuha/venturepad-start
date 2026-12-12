// Tour capture: walks every Gee screen in real Chromium against the local stack and
// saves screenshots of the panel (and of the page beside it) for a visual walkthrough.
// Not a test: a step that fails is logged and the rest go on. Start the stack first
// (supabase/tests/gee-stack/up.sh), then:
//   GEE_TOUR_OUT=<dir> node tests/browser/tour.mjs
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, rmSync, mkdtempSync, mkdirSync } from "node:fs";
import http from "node:http";
import { join, dirname, extname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const FIX = join(ROOT, "tests/browser/fixtures");
const STACK = process.env.GEE_STACK_DIR ?? "/tmp/gee-stack";
const OUT = process.env.GEE_TOUR_OUT ?? join(tmpdir(), "gee-tour");
mkdirSync(OUT, { recursive: true });
const ENV = Object.fromEntries(readFileSync(`${STACK}/env`, "utf8").trim().split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const RUN = Math.random().toString(36).slice(2, 8);
const F = (name) => `http://127.0.0.1:4180/${name}`;

const sql = (q) => execFileSync("psql", [ENV.DATABASE_URL, "-qtAX", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function founder(tag, { noPass = false, empty = false } = {}) {
  const email = `tour-${tag}-${RUN}@test.local`;
  const r = await fetch(`${ENV.SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST", headers: { apikey: ENV.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ email, email_confirm: true }),
  });
  const u = await r.json();
  if (r.status !== 200) throw new Error(JSON.stringify(u));
  const id = u.id;
  if (!noPass) sql(`insert into public.billing_passes (user_id, product_id, ends_at, allowances) values (${lit(id)}, 'month', now() + interval '20 days', '{"gee": 30}'::jsonb)`);
  const profile = { startup_name: "Shamba Sense", country: "Kenya", sector: "Agritech", stage: "seed" };
  if (empty) { // a new founder: the profile only, nothing in the Vault yet
    sql(`insert into public.vault_identity (user_id, profile) values (${lit(id)}, ${lit(JSON.stringify(profile))}::jsonb) on conflict (user_id) do update set profile = excluded.profile`);
    return { id, email };
  }
  const dna = { problem: "Smallholder farmers in Kenya lose up to 30% of harvests to pests.", solution: "SMS pest alerts based on local weather.",
    traction: "1,200 paying farmers in Nakuru and Nyeri.", team: "Three founders: an agronomist, an engineer and a former bank manager.",
    target_market: "Smallholder maize farmers in East Africa.", business_model: "KES 300 monthly subscription per farmer." };
  sql(`insert into public.vault_identity (user_id, profile, dna) values (${lit(id)}, ${lit(JSON.stringify(profile))}::jsonb, ${lit(JSON.stringify(dna))}::jsonb)
       on conflict (user_id) do update set profile = excluded.profile, dna = excluded.dna`);
  for (const [name, section, text] of [["Shamba Pitch Deck 2026.pdf", "overview", "Shamba Sense pitch deck. 1,200 paying farmers."],
    ["Certificate of Incorporation.pdf", "legal", "CERTIFICATE OF INCORPORATION Shamba Sense Limited, registered 4 March 2021"]]) {
    const fid = sql(`insert into public.vault_files (user_id, filename, storage_path, section, file_size) values (${lit(id)}, ${lit(name)}, ${lit(`${id}/${name}`)}, ${lit(section)}, 2048) returning id`);
    sql(`insert into public.vault_file_pages (file_id, version, page_no, text) values (${lit(fid)}, 1, 1, ${lit(text)})`);
  }
  return { id, email };
}

function serve(port, host) {
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript" };
  const s = http.createServer((req, res) => {
    const p = join(FIX, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html");
    if (!p.startsWith(FIX) || !existsSync(p)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" });
    res.end(readFileSync(p));
  });
  return new Promise((r) => s.listen(port, host, () => r(s)));
}

const contexts = [];
async function launch() {
  const dir = mkdtempSync(join(tmpdir(), "gee-tour-"));
  const ext = join(ROOT, "dist-test");
  const ctx = await chromium.launchPersistentContext(dir, {
    executablePath: process.env.GEE_CHROME ?? "/opt/pw-browsers/chromium", headless: true, deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  contexts.push({ ctx, dir });
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent("serviceworker");
  return { ctx, sw, extId: new URL(sw.url()).host };
}

async function open(env, fixture) {
  const page = await env.ctx.newPage();
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto(`${fixture}${fixture.includes("?") ? "&" : "?"}t=${Math.random().toString(36).slice(2, 8)}`);
  const tabId = await env.sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id
    ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id, page.url());
  const panel = await env.ctx.newPage();
  lastPanel = panel;
  await panel.setViewportSize({ width: 400, height: 900 });
  await panel.goto(`chrome-extension://${env.extId}/index.html?tab=${tabId}`);
  return { page, panel };
}

let n = 0;
let lastPanel = null;
const shots = [];
/** Saves the panel and, with `page`, the website beside it. A dialog is shot as the panel
 *  shows it (one screen); anything else from the top, full height (the header is sticky). */
async function shot(name, panel, page, { dialog = false } = {}) {
  const id = `${String(++n).padStart(2, "0")}-${name}`;
  await panel.waitForTimeout(300);
  if (!dialog) { await panel.evaluate(() => window.scrollTo(0, 0)); await panel.waitForTimeout(150); }
  await panel.screenshot({ path: join(OUT, `${id}.png`), fullPage: !dialog });
  if (page) await page.screenshot({ path: join(OUT, `${id}-page.png`) });
  shots.push(id);
  console.log("saved", id);
}
async function step(name, fn) {
  try { await fn(); }
  catch (e) {
    const shown = lastPanel && !lastPanel.isClosed() ? (await lastPanel.locator("body").innerText().catch(() => "")).replace(/\n+/g, " | ").slice(0, 800) : "";
    console.error(`STEP FAILED: ${name}: ${e.message.split("\n")[0]}\n  panel showed: ${shown}`);
  }
}

async function signIn(panel, email, snap) {
  const mail = join(STACK, "mail", `${email.toLowerCase()}.eml`);
  rmSync(mail, { force: true });
  await panel.getByRole("heading", { name: "Sign in with your VenturePrep account" }).waitFor({ timeout: 15_000 });
  if (snap) await shot("sign-in", panel);
  await panel.getByLabel("Email").fill(email);
  await panel.getByRole("button", { name: "Email me a sign-in code" }).click();
  let raw = "";
  for (let i = 0; i < 50 && !raw; i++) { if (existsSync(mail)) raw = readFileSync(mail, "utf8"); else await new Promise((r) => setTimeout(r, 200)); }
  const code = /code:\s*(\d{6,10})\b/i.exec(raw.slice(raw.indexOf("\r\n\r\n")).replace(/=\r?\n/g, ""))?.[1];
  if (!code) throw new Error("no sign-in code arrived");
  await panel.getByLabel("Code").waitFor();
  if (snap) await shot("sign-in-code", panel);
  await panel.getByLabel("Code").fill(code);
  await panel.getByRole("button", { name: "Sign in" }).click();
  await panel.getByRole("tab", { name: "This page" }).waitFor({ timeout: 15_000 });
}

async function writeAnswer(panel, question) {
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  const q = panel.locator(".q").filter({ hasText: question });
  await q.getByRole("button", { name: "Write this answer" }).click();
  await q.getByRole("button", { name: "Write from my Vault (1 use)" }).click();
  return q;
}

// ── the tour ────────────────────────────────────────────────────────────────
execFileSync("node", ["scripts/build.mjs", "--test"], { cwd: ROOT, stdio: "inherit",
  env: { ...process.env, GEE_SUPABASE_URL: ENV.SUPABASE_URL, GEE_PUBLISHABLE_KEY: ENV.SUPABASE_ANON_KEY } });
await esbuild({ entryPoints: [join(FIX, "react-form.jsx")], outfile: join(FIX, "react-form.js"), bundle: true, format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "warning" });
const servers = [await serve(4180, "127.0.0.1"), await serve(4181, "127.0.0.1"), await serve(4182, "127.0.0.2")];
const A = await founder("a");
const NOPASS = await founder("n", { noPass: true });
const EMPTY = await founder("e", { empty: true });
const env = await launch();

await step("sign in", async () => {
  const { panel } = await open(env, F("opportunity.html"));
  await signIn(panel, A.email, true);
  await panel.getByText("This looks like a funding opportunity with an application form.").waitFor({ timeout: 15_000 });
  await shot("page-read", panel);
  await panel.close();
});

await step("analysis", async () => {
  const { page, panel } = await open(env, F("opportunity.html"));
  await panel.getByRole("button", { name: "Check this opportunity (1 use)" }).click({ timeout: 15_000 });
  await panel.getByRole("heading", { name: "Green Harvest Grant 2027" }).waitFor({ timeout: 30_000 });
  await shot("analysis", panel, page);
});

await step("answer", async () => {
  const { page, panel } = await open(env, F("opportunity.html"));
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  await panel.getByRole("heading", { name: /Questions \(\d+\)/ }).waitFor();
  await shot("questions", panel);
  const q = panel.locator(".q").filter({ hasText: "What problem does your startup solve?" });
  await q.getByRole("button", { name: "Write this answer" }).click();
  await q.getByRole("button", { name: "Write from my Vault (1 use)" }).click();
  await q.getByLabel("Your answer (edit freely)").waitFor({ timeout: 30_000 });
  await q.scrollIntoViewIfNeeded();
  await shot("answer-written", panel);
  await q.getByRole("button", { name: "Insert into the form" }).click();
  await panel.getByRole("dialog", { name: "Insert this answer?" }).waitFor();
  await shot("insert-confirm", panel, undefined, { dialog: true });
  await panel.getByRole("dialog").getByRole("button", { name: "Insert" }).click();
  await q.getByText("Inserted. Check it on the page.").waitFor();
  await page.locator("#problem").scrollIntoViewIfNeeded();
  await shot("inserted", panel, page);
});

await step("limits", async () => {
  const { panel } = await open(env, F("limits.html"));
  const q = await writeAnswer(panel, "Describe your traction in at most 12 words");
  const box = q.getByLabel("Your answer (edit freely)");
  await box.waitFor({ timeout: 30_000 });
  await box.fill("word ".repeat(20).trim());
  await q.getByText("This is over the limit.", { exact: false }).waitFor();
  await q.scrollIntoViewIfNeeded();
  await shot("over-limit", panel);
});

await step("data room", async () => {
  const { page, panel } = await open(env, F("uploads.html"));
  await panel.getByRole("button", { name: "Check this opportunity (1 use)" }).click({ timeout: 15_000 });
  await panel.getByRole("heading", { name: "Climate Seed Grant: documents" }).waitFor({ timeout: 30_000 });
  await shot("documents", panel, page);
  await panel.getByRole("button", { name: "Make a Data Room for this" }).click();
  await panel.getByRole("button", { name: /Make the room \(\d\)/ }).waitFor();
  await shot("data-room-pick", panel);
  await panel.getByRole("button", { name: /Make the room \(\d\)/ }).click();
  await panel.getByRole("button", { name: "Create a share link" }).click({ timeout: 15_000 });
  const dlg = panel.getByRole("dialog", { name: "Share this Data Room?" });
  await dlg.getByLabel("Password (optional, 6+ characters)").fill("harvest-2027");
  await shot("share-confirm", panel, undefined, { dialog: true });
  await dlg.getByLabel("I want to share these documents").check();
  await dlg.getByRole("button", { name: "Share" }).click();
  await panel.getByText("Your link").waitFor({ timeout: 15_000 });
  await shot("share-link", panel);
  await panel.getByRole("button", { name: "Turn off" }).click();
  await panel.getByText("Off", { exact: true }).waitFor();
  await shot("share-off", panel);
});

await step("dynamic form", async () => {
  const { page, panel } = await open(env, F("dynamic.html"));
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  await panel.getByRole("heading", { name: "Questions (1)" }).waitFor();
  await page.click("#next");
  await panel.getByText("The form changed.").waitFor({ timeout: 10_000 });
  await shot("form-changed", panel);
});

await step("frame", async () => {
  const { panel } = await open(env, F("iframe.html"));
  await panel.getByText(/This form is inside a frame from another site/).waitFor({ timeout: 15_000 });
  await shot("cross-site-frame", panel);
});

await step("no access", async () => {
  const { panel } = await open(env, "http://127.0.0.2:4182/opportunity.html");
  await panel.getByText("Gee only reads a page when you ask, so it can't see this tab yet.").waitFor({ timeout: 15_000 });
  await shot("site-not-allowed", panel);
});

await step("injection", async () => {
  const { page, panel } = await open(env, F("injection.html"));
  const q = await writeAnswer(panel, "Describe your traction");
  await q.getByText("Check before you use it").waitFor({ timeout: 30_000 });
  await q.scrollIntoViewIfNeeded();
  await shot("planted-instructions", panel, page);
});

await step("applications", async () => {
  const { panel } = await open(env, F("opportunity.html"));
  await panel.getByRole("tab", { name: "Applications" }).click();
  await panel.getByText("My applications").waitFor();
  await panel.waitForTimeout(800);
  await shot("applications", panel);
  await panel.getByRole("button", { name: /Green Harvest Grant 2027/ }).click();
  await panel.getByRole("button", { name: "I submitted this application" }).waitFor();
  await shot("application-detail", panel);
  await panel.getByRole("button", { name: "I submitted this application" }).click();
  await panel.getByRole("dialog").waitFor();
  await shot("submitted-confirm", panel, undefined, { dialog: true });
  await panel.getByRole("dialog").getByRole("button", { name: "Yes, I submitted it" }).click();
  await panel.getByText(/^Submitted \d/).waitFor();
  await shot("submitted", panel);
});

await step("account", async () => {
  const { panel } = await open(env, F("opportunity.html"));
  await panel.getByRole("tab", { name: "Account" }).click();
  await panel.getByRole("button", { name: "Sign out of Gee" }).waitFor();
  await panel.waitForTimeout(800);
  await shot("account", panel);
});

await step("missing information", async () => {
  const env3 = await launch();
  const { panel } = await open(env3, F("missing.html"));
  await signIn(panel, EMPTY.email, false);
  const q = await writeAnswer(panel, "EBITDA margin");
  await q.getByText("Your Vault doesn't have what this question asks for yet.", { exact: false }).waitFor({ timeout: 30_000 });
  await q.scrollIntoViewIfNeeded();
  await shot("missing-information", panel);
});

await step("no package", async () => {
  const env2 = await launch();
  const { panel } = await open(env2, F("opportunity.html"));
  await signIn(panel, NOPASS.email, false);
  await panel.getByText("doesn't include Gee", { exact: false }).first().waitFor();
  await shot("no-package", panel);
});

for (const c of contexts) { await c.ctx.close().catch(() => {}); rmSync(c.dir, { recursive: true, force: true }); }
for (const s of servers) s.close();
console.log(`${shots.length} screens in ${OUT}`);
