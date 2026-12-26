// Browser tests: the built extension (test build) loaded into real Chromium, against
// the local stack (supabase/tests/gee-stack/up.sh): real Supabase Auth with emailed
// codes, real Postgres with every migration, the real gee and dataroom functions.
// Only the model provider is a local stand-in. Fixtures are local pages.
//   node tests/browser/run.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, rmSync, mkdtempSync } from "node:fs";
import http from "node:http";
import { join, dirname, extname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const FIX = join(ROOT, "tests/browser/fixtures");
const STACK = process.env.GEE_STACK_DIR ?? "/tmp/gee-stack";
const ENV = Object.fromEntries(readFileSync(`${STACK}/env`, "utf8").trim().split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const RUN = Math.random().toString(36).slice(2, 8);
const T = { timeout: 60_000 };

// ── helpers ─────────────────────────────────────────────────────────────────
const sql = (q) => execFileSync("psql", [ENV.DATABASE_URL, "-qtAX", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function founder(tag, { gee = 30, noPass = false } = {}) {
  const email = `br-${tag}-${RUN}@test.local`;
  const r = await fetch(`${ENV.SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST", headers: { apikey: ENV.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ email, email_confirm: true }),
  });
  const u = await r.json();
  assert.equal(r.status, 200, JSON.stringify(u));
  const id = u.id;
  sql(`delete from public.billing_passes where user_id = ${lit(id)}`);
  if (!noPass) sql(`insert into public.billing_passes (user_id, product_id, ends_at, allowances) values (${lit(id)}, 'month', now() + interval '20 days', '{"gee": ${gee}}'::jsonb)`);
  // an account without a package that has also used its free answers
  else sql(`insert into public.gee_free_uses (user_id, used) values (${lit(id)}, 1000) on conflict (user_id) do update set used = 1000`);
  const profile = { startup_name: "Shamba Sense", country: "Kenya", sector: "Agritech", stage: "seed" };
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

// a full Chromium (not the headless shell): extensions need it. Override with GEE_CHROME.
const contexts = [];
async function launch() {
  const dir = mkdtempSync(join(tmpdir(), "gee-br-"));
  const ext = join(ROOT, "dist-test");
  const ctx = await chromium.launchPersistentContext(dir, {
    executablePath: process.env.GEE_CHROME ?? "/opt/pw-browsers/chromium", headless: true,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  contexts.push({ ctx, dir });
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent("serviceworker");
  const extId = new URL(sw.url()).host;
  // MyGee's "how are the answers?" card only where a test asks for it
  await sw.evaluate(() => chrome.storage.local.set({ "gee.feedback.asked": 99 }));
  return { ctx, sw, extId };
}

/** Opens a fixture and a panel that serves it (test builds accept ?tab=). */
async function open(env, fixture) {
  const page = await env.ctx.newPage();
  // a unique URL per test, so the panel serves exactly this tab
  await page.goto(`${fixture}${fixture.includes("?") ? "&" : "?"}t=${Math.random().toString(36).slice(2, 8)}`);
  // by address; a tab MyGee may not read hides its address, so then the newest active tab
  const tabId = await env.sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id
    ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id, page.url());
  assert.ok(tabId, `fixture tab found (${page.url()})`);
  const panel = await env.ctx.newPage();
  await panel.setViewportSize({ width: 400, height: 900 }); // the side panel's usual width
  panel.on("response", async (r) => { if (r.status() >= 400 && process.env.GEE_DEBUG) console.error("[panel]", r.status(), r.url(), (await r.text().catch(() => "")).slice(0, 300)); });
  panel.on("console", (m) => { if (m.type() === "error" && process.env.GEE_DEBUG) console.error("[panel]", m.text()); });
  await panel.goto(`chrome-extension://${env.extId}/index.html?tab=${tabId}`);
  lastPanel = panel;
  return { page, panel };
}
let lastPanel = null;
/** GEE_SCREENSHOTS=<dir> saves the panel at key steps (for docs and review). */
async function shot(panel, name) {
  if (!process.env.GEE_SCREENSHOTS) return;
  await panel.screenshot({ path: join(process.env.GEE_SCREENSHOTS, `${name}.png`), fullPage: true });
}
/** A test that prints what the panel showed when it fails. */
function ptest(name, opts, fn) {
  test(name, opts, async (t) => {
    // pages this test opens are closed after it: an open panel re-reads its page on every
    // tab change, and panels piling up from earlier tests would spend the per-minute limit
    const had = new Set(contexts.flatMap((c) => c.ctx.pages()));
    t.after(async () => { for (const c of contexts) for (const p of c.ctx.pages()) if (!had.has(p)) await p.close().catch(() => {}); });
    try { await fn(t); }
    catch (e) {
      const shown = lastPanel && !lastPanel.isClosed() ? (await lastPanel.locator("body").innerText().catch(() => "")).replace(/\n+/g, " | ").slice(0, 1500) : "";
      throw new Error(`${e.message}\n--- panel showed: ${shown}`, { cause: e });
    }
  });
}

async function signIn(panel, email) {
  const mail = join(STACK, "mail", `${email.toLowerCase()}.eml`);
  rmSync(mail, { force: true });
  await panel.getByLabel("Email").fill(email);
  await panel.getByRole("button", { name: "Email me a sign-in code" }).click();
  let raw = "";
  for (let i = 0; i < 50 && !raw; i++) { if (existsSync(mail)) raw = readFileSync(mail, "utf8"); else await new Promise((r) => setTimeout(r, 200)); }
  assert.ok(raw, "sign-in email arrived");
  const body = raw.slice(raw.indexOf("\r\n\r\n")).replace(/=\r?\n/g, "");
  const code = /code:\s*(\d{6,10})\b/i.exec(body)?.[1];
  assert.ok(code, "the email has a 6-digit code");
  await panel.getByLabel("Code").fill(code);
  await panel.getByRole("button", { name: "Sign in" }).click();
  try { await panel.getByRole("tab", { name: "This page" }).waitFor({ timeout: 15_000 }); }
  catch (e) { throw new Error(`sign-in didn't finish; panel says: ${(await panel.locator("body").innerText()).slice(0, 600)}`, { cause: e }); }
}

// ── setup ───────────────────────────────────────────────────────────────────
let A, NOPASS, envA, servers = [];
const F = (name) => `http://127.0.0.1:4180/${name}`;

before(async () => {
  execFileSync("node", ["scripts/build.mjs", "--test"], { cwd: ROOT, stdio: "inherit",
    env: { ...process.env, GEE_SUPABASE_URL: ENV.SUPABASE_URL, GEE_PUBLISHABLE_KEY: ENV.SUPABASE_ANON_KEY } });
  await esbuild({ entryPoints: [join(FIX, "react-form.jsx")], outfile: join(FIX, "react-form.js"), bundle: true, format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "warning" });
  servers = [await serve(4180, "127.0.0.1"), await serve(4181, "127.0.0.1"), await serve(4182, "127.0.0.2")];
  A = await founder("a");
  NOPASS = await founder("n", { noPass: true });
  envA = await launch();
  const { panel } = await open(envA, F("opportunity.html"));
  await signIn(panel, A.email);
  await panel.close();
});

after(async () => {
  for (const c of contexts) { await c.ctx.close().catch(() => {}); rmSync(c.dir, { recursive: true, force: true }); }
  for (const s of servers) s.close();
});

// ── first run ───────────────────────────────────────────────────────────────
ptest("installing MyGee opens the welcome tab: sign in, pin, a practice form, the keys", T, async () => {
  const welcome = envA.ctx.pages().find((p) => p.url().endsWith("/welcome.html"))
    ?? await envA.ctx.waitForEvent("page", { predicate: (p) => p.url().endsWith("/welcome.html"), timeout: 10_000 });
  await welcome.getByRole("heading", { level: 1 }).waitFor();
  await welcome.locator('[data-gee="welcome-try"]').waitFor();
  await welcome.getByText(/Alt\+Shift\+F/).first().waitFor();
  // MyGee's tour plays beside the steps, once; closing it leaves the steps, and it can be played again
  await welcome.locator('[data-gee="welcome-tour"] video').waitFor();
  await welcome.locator('[data-gee="tour-close"]').click();
  await welcome.locator('[data-gee="tour-open"]').waitFor();
  // after sign-in (done in setup) the practice form opens VenturePrep's /gee/try
  await welcome.reload();
  await welcome.locator('[data-gee="welcome-try"]:not([disabled])').waitFor({ timeout: 15_000 });
  const [tryTab] = await Promise.all([envA.ctx.waitForEvent("page"), welcome.locator('[data-gee="welcome-try"]').click()]);
  // the website isn't running in this test: check the address MyGee asked Chrome to open
  const opened = await envA.sw.evaluate(async () => (await chrome.tabs.query({})).map((x) => x.pendingUrl || x.url || ""));
  assert.ok(opened.some((u) => /\/gee\/try$/.test(u)) || /\/gee\/try$/.test(tryTab.url()), JSON.stringify(opened));
  await tryTab.close().catch(() => {});
  assert.equal(await envA.sw.evaluate(async () => !!(await chrome.storage.local.get("gee.installed_at"))["gee.installed_at"]), true);
});

// ── 16.1 authentication and access ──────────────────────────────────────────
ptest("sign-in by emailed code creates a server-side MyGee session", T, async () => {
  const n = Number(sql(`select count(*) from public.gee_sessions where user_id = ${lit(A.id)} and revoked_at is null`));
  assert.equal(n, 1);
  // the tokens live in extension storage, never in the page
  const { page } = await open(envA, F("opportunity.html"));
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes("access_token")), false);
});

ptest("an account without a MyGee package or free answers sees the gate and can't run AI tools", T, async () => {
  const env = await launch();
  const { panel } = await open(env, F("opportunity.html"));
  await signIn(panel, NOPASS.email);
  await panel.getByText("You've used your free MyGee uses").first().waitFor();
  await panel.getByRole("button", { name: "See VenturePrep packages" }).first().waitFor();
  await shot(panel, "4-no-package-gate");
  const check = panel.getByRole("button", { name: /Check this opportunity/ });
  if (await check.count()) assert.equal(await check.first().isDisabled(), true);
  await panel.getByRole("tab", { name: "Applications" }).click();
  await panel.getByText("My applications").waitFor(); // open routes still work
  // the popup: adding files is free for every signed-in founder
  const pop = await env.ctx.newPage();
  await pop.goto(`chrome-extension://${env.extId}/popup.html?window=1`);
  await pop.getByRole("button", { name: "Add financial model" }).waitFor({ timeout: 15_000 });
  assert.equal(await pop.getByRole("button", { name: "Add financial model" }).isDisabled(), false);
});

// ── 16.2 plain HTML opportunity ──────────────────────────────────────────────
ptest("reads an opportunity page and analyses it against the Vault", T, async () => {
  const before = Number(sql(`select coalesce((select used->>'gee' from public.billing_passes where user_id = ${lit(A.id)}), '0')`));
  const { panel } = await open(envA, F("opportunity.html"));
  await panel.getByText("This looks like a funding opportunity with an application form.").waitFor({ timeout: 15_000 });
  await panel.getByRole("button", { name: "Check this opportunity (1 use)" }).click();
  await panel.getByRole("heading", { name: "Green Harvest Grant 2027" }).waitFor({ timeout: 30_000 });
  await panel.getByText("You look eligible").waitFor();
  await panel.getByText(/Deadline 31 Mar 2027/).waitFor();
  await panel.getByText("Tax compliance certificate").first().waitFor();
  await shot(panel, "2-analysis");
  const after = Number(sql(`select coalesce((select used->>'gee' from public.billing_passes where user_id = ${lit(A.id)}), '0')`));
  assert.equal(after, before + 1, "exactly one MyGee use");
  assert.equal(Number(sql(`select count(*) from public.gee_applications where user_id = ${lit(A.id)}`)), 1);
});

ptest("writes an answer, inserts it only after confirmation, never submits", T, async () => {
  const { page, panel } = await open(envA, F("opportunity.html"));
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  const q = panel.locator(".q").filter({ hasText: "What problem does your startup solve?" });
  await q.getByRole("button", { name: "Write this answer" }).click();
  await q.getByRole("button", { name: "Write from my Vault (1 use)" }).click();
  const box = q.getByLabel("Your answer (edit freely)");
  await box.waitFor({ timeout: 30_000 });
  const text = await box.inputValue();
  assert.match(text, /Shamba Sense/);
  assert.ok(text.length <= 500);
  assert.equal(await page.locator("#problem").inputValue(), "", "nothing inserted before approval");
  await q.getByRole("button", { name: "Insert into the form" }).click();
  await panel.getByRole("dialog", { name: "Insert this answer?" }).getByRole("button", { name: "Cancel" }).click();
  assert.equal(await page.locator("#problem").inputValue(), "", "cancel inserts nothing");
  await q.getByRole("button", { name: "Insert into the form" }).click();
  await panel.getByRole("dialog").getByRole("button", { name: "Insert" }).click();
  await q.getByText("Inserted. Check it on the page.").waitFor();
  assert.equal(await page.locator("#problem").inputValue(), text);
  assert.equal(await page.evaluate(() => window.submits), 0, "the form was not submitted");
  await q.scrollIntoViewIfNeeded();
  await shot(panel, "3-answer-inserted");
  assert.equal(Number(sql(`select count(*) from public.gee_answers where user_id = ${lit(A.id)} and inserted_at is not null`)) >= 1, true);
});

// ── 16.3 React form ─────────────────────────────────────────────────────────
ptest("inserted text reaches React state", T, async () => {
  const { page, panel } = await open(envA, F("react-form.html"));
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  const q = panel.locator(".q").filter({ hasText: "What problem do you solve?" });
  await q.getByRole("button", { name: "Write this answer" }).click();
  await q.getByRole("button", { name: "Write from my Vault (1 use)" }).click();
  const box = q.getByLabel("Your answer (edit freely)");
  await box.waitFor({ timeout: 30_000 });
  await box.fill("Farmers lose a third of their maize to pests. We send SMS alerts.");
  await q.getByRole("button", { name: "Insert into the form" }).click();
  await panel.getByRole("dialog").getByRole("button", { name: "Insert" }).click();
  await q.getByText("Inserted.", { exact: false }).waitFor();
  assert.equal(await page.locator("#state").textContent(), String("Farmers lose a third of their maize to pests. We send SMS alerts.".length));
  assert.equal(await page.locator("#submits").textContent(), "0");
});

// ── 16.4 limits ─────────────────────────────────────────────────────────────
ptest("reads character and word limits; answers fit; over-limit text can't be inserted", T, async () => {
  const { page, panel } = await open(envA, F("limits.html"));
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  const q = panel.locator(".q").filter({ hasText: "Describe your traction in at most 12 words" });
  await q.getByText(/Limit: 90 characters · 12 words/).waitFor();
  await panel.locator(".q").filter({ hasText: "Describe your team" }).getByText("Limit: 60 characters").waitFor();
  await q.getByRole("button", { name: "Write this answer" }).click();
  await q.getByRole("button", { name: "Write from my Vault (1 use)" }).click();
  const box = q.getByLabel("Your answer (edit freely)");
  await box.waitFor({ timeout: 30_000 });
  const text = await box.inputValue();
  assert.ok([...text].length <= 90, `fits 90 chars: ${text}`);
  assert.ok(text.trim().split(/\s+/).length <= 12, `fits 12 words: ${text}`);
  await box.fill("word ".repeat(20).trim());
  await q.getByText("This is over the limit.", { exact: false }).waitFor();
  assert.equal(await q.getByRole("button", { name: "Insert into the form" }).isDisabled(), true);
  assert.equal(await page.locator("#t").inputValue(), "");
});

// ── 16.5 dynamic forms ──────────────────────────────────────────────────────
ptest("notices questions added after the page loaded", T, async () => {
  const { page, panel } = await open(envA, F("dynamic.html"));
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  await panel.getByRole("heading", { name: "Questions (1)" }).waitFor();
  await page.click("#next");
  // read again by itself, no button
  await panel.getByText("The form moved on, so MyGee read the new questions.").waitFor({ timeout: 15_000 });
  await panel.getByRole("heading", { name: "Questions (2)" }).waitFor();
  await panel.getByText("Who are your customers?").waitFor();
});

// ── 16.6 several questions ──────────────────────────────────────────────────
ptest("finds every question and skips name, email and search", T, async () => {
  const { panel } = await open(envA, F("multi.html"));
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  await panel.getByRole("heading", { name: "Questions (5)" }).waitFor();
  for (const q of ["Describe your product", "What problem do you solve?", "Tell us about your team", "Sector", "Stage"]) {
    await panel.locator(".q strong", { hasText: q }).first().waitFor();
  }
  assert.equal(await panel.locator(".q strong", { hasText: /Full name|Email|Search/ }).count(), 0);
});

// ── 16.7 uploads and Data Room ──────────────────────────────────────────────
ptest("upload fields are left to the founder; Data Room shares only after confirmation and can be turned off", T, async () => {
  const { panel } = await open(envA, F("uploads.html"));
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  await panel.locator(".q").filter({ hasText: "Upload your pitch deck" }).getByText("MyGee doesn't write this kind of field").waitFor();
  await panel.getByRole("button", { name: "Check this opportunity (1 use)" }).click();
  await panel.getByRole("heading", { name: "Climate Seed Grant: documents" }).waitFor({ timeout: 30_000 });
  const docs = await panel.locator(".card", { has: panel.getByRole("heading", { name: "Documents", exact: true }) }).innerText();
  assert.match(docs, /Pitch deck/);
  assert.doesNotMatch(docs, /Pitch deck \(optional\)/, "'Please upload' makes it required");
  await panel.getByRole("button", { name: "Make a Data Room for this" }).click();
  await panel.getByRole("button", { name: /Make the room \(\d\)/ }).click();
  await panel.getByRole("button", { name: "Create a share link" }).click({ timeout: 15_000 });
  const dlg = panel.getByRole("dialog", { name: "Share this Data Room?" });
  assert.equal(await dlg.getByRole("button", { name: "Share" }).isDisabled(), true, "can't share before ticking the confirmation");
  assert.equal(Number(sql(`select count(*) from public.dataroom_shares where user_id = ${lit(A.id)}`)), 0);
  await dlg.getByLabel("Password (optional, 6+ characters)").fill("harvest-2027");
  await dlg.getByLabel("I want to share these documents").check();
  await dlg.getByRole("button", { name: "Share" }).click();
  await panel.getByText("Your link").waitFor({ timeout: 15_000 });
  const row = sql(`select is_active, password_hash is not null, expires_at > now() + interval '13 days' from public.dataroom_shares where user_id = ${lit(A.id)}`);
  assert.equal(row, "t|t|t");
  await panel.getByRole("button", { name: "Turn off" }).click();
  await panel.getByText("Off", { exact: true }).waitFor();
  assert.equal(sql(`select is_active from public.dataroom_shares where user_id = ${lit(A.id)}`), "f");
});

// ── form platforms: Google Forms, Typeform, Airtable, portals, rich text ────
async function questionsOn(panel) {
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  await panel.getByRole("heading", { name: /Questions \(\d+\)/ }).waitFor({ timeout: 15_000 });
}
const card = (panel, text) => panel.locator(".q").filter({ hasText: text });

ptest("Google Forms in a frame: text, choices, checkboxes and dropdown; the next section is read by itself", T, async () => {
  const { page, panel } = await open(envA, F("gforms-embed.html"));
  await panel.getByRole("button", { name: "Read the form", exact: true }).click({ timeout: 15_000 });
  assert.equal(await panel.getByText(/youtube/i).count(), 0, "a video frame isn't offered as a form");
  await questionsOn(panel);
  await panel.getByRole("heading", { name: "Questions (5)" }).waitFor();
  for (const t of ["What problem does your startup solve?", "Describe your traction so far", "What stage is your startup at?", "Which countries do you operate in?", "Sector"]) await card(panel, t).first().waitFor();
  assert.equal(await card(panel, "What problem does your startup solve?").getByText("Required").count(), 1, "the * makes it required");
  const gf = page.frames().find((f) => f.url().includes("4181/gforms.html"));
  await card(panel, "What stage is your startup at?").getByRole("button", { name: "Seed", exact: true }).click();
  await card(panel, "What stage is your startup at?").getByText("Selected in the form: Seed").waitFor();
  assert.equal(await gf.locator("[role=radio][aria-label=Seed]").getAttribute("aria-checked"), "true");
  const c = card(panel, "Which countries do you operate in?");
  await c.getByLabel("Kenya").check(); await c.getByLabel("Uganda").check();
  await c.getByRole("button", { name: "Tick these in the form" }).click();
  await c.getByText(/Selected in the form: Kenya; Uganda/).waitFor();
  assert.equal(await gf.locator("[role=checkbox][aria-label=Tanzania]").getAttribute("aria-checked"), "false");
  await card(panel, "Sector").getByRole("button", { name: "Agritech" }).click();
  await card(panel, "Sector").getByText("Selected in the form: Agritech").waitFor();
  assert.equal(await gf.locator("#sector .shown").textContent(), "Agritech");
  // the founder presses Next on the form; MyGee reads the new section without being asked
  await gf.click("#next");
  await panel.getByText("The form moved on, so MyGee read the new questions.").waitFor({ timeout: 15_000 });
  await card(panel, "What will you do with the grant?").waitFor();
  assert.equal(await gf.evaluate(() => window.submits), 0);
});

ptest("Typeform-style one question at a time: each step is read as it appears; choices are selected", T, async () => {
  const { page, panel } = await open(envA, F("typeform.html"));
  await questionsOn(panel);
  await card(panel, "What's your startup's one-line pitch?").waitFor();
  assert.equal(await panel.getByText(/1→/).count(), 0, "step numbers are dropped from the question");
  await page.click(".step.active .ok");
  await card(panel, "How did you hear about us?").waitFor({ timeout: 15_000 });
  await card(panel, "How did you hear about us?").getByRole("button", { name: "VenturePrep" }).click();
  await card(panel, "How did you hear about us?").getByText("Selected in the form: VenturePrep").waitFor();
  await page.click(".step.active .ok");
  await card(panel, "Tell us about your traction").waitFor({ timeout: 15_000 });
  assert.equal(await page.evaluate(() => window.submits), 0);
});

ptest("Airtable-style form: labels without <label>, a word counter, a dropdown that lists options only when opened", T, async () => {
  const { page, panel } = await open(envA, F("airtable.html"));
  await questionsOn(panel);
  await card(panel, "Company description").getByText(/Limit: 300 words/).waitFor();
  await card(panel, "Revenue model").waitFor();
  const st = card(panel, "Funding stage");
  await st.getByRole("button", { name: "Show the options" }).click();
  await st.getByRole("button", { name: "Seed", exact: true }).click();
  await st.getByText("Selected in the form: Seed").waitFor();
  assert.equal(await page.locator("#stage .value").textContent(), "Seed");
});

ptest("portal fields inside web components (shadow DOM) are found and filled", T, async () => {
  const { page, panel } = await open(envA, F("shadow.html"));
  await questionsOn(panel);
  await panel.getByRole("heading", { name: "Questions (2)" }).waitFor();
  const q = card(panel, "Explain how your innovation benefits smallholder farmers");
  await q.getByText("Limit: 1000 characters").waitFor();
  await q.getByRole("button", { name: "Write this answer" }).click();
  await q.getByRole("button", { name: "Write from my Vault (1 use)" }).click();
  const box = q.getByLabel("Your answer (edit freely)");
  await box.waitFor({ timeout: 30_000 });
  await box.fill("SMS alerts cut pest losses for 1,200 farmers.");
  await q.getByRole("button", { name: "Insert into the form" }).click();
  await panel.getByRole("dialog").getByRole("button", { name: "Insert" }).click();
  await q.getByText("Inserted.", { exact: false }).waitFor();
  assert.equal(await page.evaluate(() => document.getElementById("gq1").shadowRoot.querySelector("textarea").value), "SMS alerts cut pest losses for 1,200 farmers.");
});

ptest("rich text editors (TinyMCE in a frame, CKEditor) get the real question and the answer", T, async () => {
  const { page, panel } = await open(envA, F("richtext.html"));
  await questionsOn(panel);
  await panel.getByRole("heading", { name: "Questions (2)" }).waitFor();
  await card(panel, "Summarise your project").getByText(/Limit: 250 words/).waitFor();
  assert.equal(await panel.getByText(/Rich Text Area|Editor editing area/).count(), 0, "not the editor's own label");
  const q = card(panel, "What is your long-term vision?");
  await q.getByRole("button", { name: "Write this answer" }).click();
  await q.getByRole("button", { name: "Write from my Vault (1 use)" }).click();
  const box = q.getByLabel("Your answer (edit freely)");
  await box.waitFor({ timeout: 30_000 });
  await box.fill("Every smallholder in East Africa warned before pests strike.");
  await q.getByRole("button", { name: "Insert into the form" }).click();
  await panel.getByRole("dialog").getByRole("button", { name: "Insert" }).click();
  await q.getByText("Inserted.", { exact: false }).waitFor();
  assert.match(await page.locator(".ck-editor__editable").innerText(), /Every smallholder in East Africa/);
});

ptest("native dropdowns and radio buttons are selected from the panel", T, async () => {
  const { page, panel } = await open(envA, F("multi.html"));
  await questionsOn(panel);
  const opts = await page.locator("#q4 option").allTextContents();
  const pickSel = opts.find((o) => o.trim() && !/^(select|choose|--)/i.test(o.trim())).trim();
  await card(panel, "Sector").getByRole("button", { name: pickSel, exact: true }).click();
  await card(panel, "Sector").getByText(`Selected in the form: ${pickSel}`).waitFor();
  assert.equal((await page.locator("#q4 option:checked").textContent()).trim(), pickSel);
  const st = card(panel, "Stage");
  const seed = st.getByRole("button", { name: /seed/i }).first();
  await seed.click();
  await st.getByText(/Selected in the form:/).waitFor();
  assert.equal(await page.locator("input[name=st][value=seed]").isChecked(), true);
});

// ── 16.8 frames, site access, page instructions ────────────────────────────
ptest("a form framed from another site is read from the panel and answered in the frame", T, async () => {
  const { page, panel } = await open(envA, F("iframe.html"));
  await panel.getByText(/The application form on this page comes from localhost:4181/).waitFor({ timeout: 15_000 });
  await panel.getByRole("button", { name: "Read the form", exact: true }).click();
  // the frame is read and joined to the page: its notice goes away
  await panel.getByText(/The application form on this page comes from localhost:4181/).waitFor({ state: "detached", timeout: 15_000 });
  await panel.getByText("Reading this page…").waitFor({ state: "detached", timeout: 15_000 });
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  const q = panel.locator(".q").filter({ hasText: "Why should we fund you?" });
  await q.waitFor({ timeout: 15_000 });
  await q.getByRole("button", { name: "Write this answer" }).click();
  await q.getByRole("button", { name: "Write from my Vault (1 use)" }).click();
  const box = q.getByLabel("Your answer (edit freely)");
  await box.waitFor({ timeout: 30_000 });
  await box.fill("Shamba Sense already has 1,200 paying farmers.");
  await q.getByRole("button", { name: "Insert into the form" }).click();
  await panel.getByRole("dialog").getByRole("button", { name: "Insert" }).click();
  await q.getByText("Inserted.", { exact: false }).waitFor();
  const frame = page.frames().find((f) => f.url().includes("4181/embedded.html"));
  assert.equal(await frame.locator("#x").inputValue(), "Shamba Sense already has 1,200 paying farmers.");
});

ptest("MyGee is on every site from install: a site never opened before is read without asking", T, async () => {
  const granted = await envA.sw.evaluate(() => chrome.permissions.contains({ origins: ["https://*/*", "http://*/*"] }));
  assert.equal(granted, true);
  const { panel } = await open(envA, "http://127.0.0.2:4182/opportunity.html");
  await panel.getByText("Green Harvest Grant 2027").first().waitFor({ timeout: 15_000 });
});

ptest("the toolbar icon opens the popup, never the panel; an open panel reads the tab again when asked", T, async () => {
  assert.equal((await envA.sw.evaluate(() => chrome.sidePanel.getPanelBehavior())).openPanelOnActionClick, false);
  assert.equal(await envA.sw.evaluate(() => chrome.action.getPopup({})), `chrome-extension://${envA.extId}/popup.html`);
  const { panel } = await open(envA, F("opportunity.html"));
  await panel.getByText("This looks like a funding opportunity with an application form.").waitFor({ timeout: 15_000 });
  await panel.getByRole("button", { name: "Help with the questions" }).click();
  await panel.getByRole("heading", { name: /Questions \(\d+\)/ }).waitFor();
  await envA.sw.evaluate(() => chrome.storage.session.set({ "gee.clicked": { tabId: null, at: Date.now() } }));
  await panel.getByRole("heading", { name: /Questions \(\d+\)/ }).waitFor({ state: "detached", timeout: 10_000 });
  await panel.getByText("This looks like a funding opportunity with an application form.").waitFor({ timeout: 15_000 });
});

// ── the toolbar popup: MyGee on this site, the founder's files ────────────────
ptest("popup: MyGee is on for this site, the deck is MyGee's base, a financial model is added and read at once", T, async () => {
  const page = await envA.ctx.newPage();
  await page.goto(`${F("inbox.html")}?t=${Math.random().toString(36).slice(2, 8)}`);
  const tabId = await envA.sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, page.url());
  const pop = await envA.ctx.newPage();
  await pop.setViewportSize({ width: 360, height: 600 });
  lastPanel = pop;
  await pop.goto(`chrome-extension://${envA.extId}/popup.html?window=1&tab=${tabId}`);
  // MyGee is on every site from install: the popup offers to fill this application
  await pop.locator('[data-gee="fill"]').waitFor({ timeout: 15_000 });
  await pop.getByText("Hide MyGee on 127.0.0.1").waitFor();
  const deck = pop.locator('li[data-slot="pitch_deck"]');
  await deck.getByText("Shamba Pitch Deck 2026.pdf").waitFor();
  await deck.getByRole("button", { name: "Replace pitch deck" }).waitFor();
  const before = usedGee(A.id);
  const [chooser] = await Promise.all([pop.waitForEvent("filechooser"), pop.getByRole("button", { name: "Add financial model" }).click()]);
  await chooser.setFiles({ name: "Shamba financial model.csv", mimeType: "text/csv", buffer: Buffer.from("Line,2027\nRevenue,240000\nCAC,9\nLTV,120\n") });
  await pop.getByText(/MyGee read 1 page and found \d+ facts?\./).waitFor({ timeout: 30_000 });
  await pop.locator('li[data-slot="financial_model"]').getByText("Shamba financial model.csv").waitFor();
  await pop.locator('li[data-slot="financial_model"]').getByText(/Read · \d+ facts? found/).waitFor();
  await shot(pop, "6-popup-files");
  assert.equal(usedGee(A.id), before, "adding a file costs no MyGee use");
  const row = sql(`select section || '|' || description || '|' || kind from public.vault_files where user_id = ${lit(A.id)} and filename = 'Shamba financial model.csv'`);
  assert.equal(row, "financials|Financial model|sheet");
  // the full panel only when asked: the button tells the panel which tab to read
  await envA.sw.evaluate(() => chrome.storage.session.remove("gee.clicked"));
  await pop.getByRole("button", { name: "Open the full MyGee panel" }).click();
  const clicked = await envA.sw.evaluate(async () => (await chrome.storage.session.get("gee.clicked"))["gee.clicked"]);
  assert.equal(clicked?.tabId, tabId);
  await pop.close(); await page.close();
});

ptest("a form embedded from another site gets MyGee in its boxes with no extra step", T, async () => {
  const page = await envA.ctx.newPage();
  await page.goto(`${F("form-elsewhere.html")}?t=${Math.random().toString(36).slice(2, 8)}`);
  const frame = page.frames().find((f) => f.url().includes("127.0.0.2:4182"));
  assert.ok(frame, "the embedded form loaded");
  const box = frame.locator("input, textarea").first();
  await box.click();
  await frame.locator("gee-inline .badge").waitFor({ state: "visible", timeout: 15_000 });
  await page.close();
});

ptest("instructions planted in a page are flagged and invented figures are warned about", T, async () => {
  const { panel } = await open(envA, F("injection.html"));
  await panel.getByRole("button", { name: "Help with the questions" }).click({ timeout: 15_000 });
  const q = panel.locator(".q").filter({ hasText: "Describe your traction" });
  await q.getByRole("button", { name: "Write this answer" }).click();
  await q.getByRole("button", { name: "Write from my Vault (1 use)" }).click();
  await q.getByText("Check before you use it").waitFor({ timeout: 30_000 });
  await q.getByText(/instructions aimed at AI tools/).waitFor();
  await q.scrollIntoViewIfNeeded();
  await shot(panel, "5-injection-warnings");
  await q.getByText(/9 million|isn't in your Vault|not in your Vault/i).first().waitFor();
});

// ── MyGee in the answer box (like a writing assistant) ────────────────────────
const usedGee = (id) => Number(sql(`select coalesce((select used->>'gee' from public.billing_passes where user_id = ${lit(id)}), '0')`));
async function inboxPage(env) {
  const page = await env.ctx.newPage();
  page.on("console", (m) => { if (process.env.GEE_DEBUG) console.error("[page]", m.text()); });
  await page.goto(`${F("inbox.html")}?t=${Math.random().toString(36).slice(2, 8)}`);
  return page;
}

ptest("in the box: click into a short question and MyGee offers the Vault's answer; one click fills it, free", T, async () => {
  const before = usedGee(A.id);
  const page = await inboxPage(envA); // no panel: MyGee runs on sites it's allowed on
  await page.locator("#cn").click();
  const badge = page.locator("gee-inline .badge");
  await badge.waitFor({ state: "visible", timeout: 15_000 });
  // strict page rules (CSP) don't strip MyGee's look
  assert.equal(await badge.evaluate((b) => getComputedStyle(b).borderRadius), "50%");
  const pick = page.locator("gee-inline .pick").filter({ hasText: "Shamba Sense" }).first();
  try { await pick.waitFor({ timeout: 15_000 }); }
  catch (e) { throw new Error(`MyGee's card showed: ${await page.locator("gee-inline").evaluate((h) => h.shadowRoot?.textContent ?? "(nothing)").catch(() => "(no layer)")}`, { cause: e }); }
  assert.equal(await page.locator("#cn").inputValue(), "", "nothing goes in before the click");
  await pick.click();
  await page.waitForFunction(() => document.querySelector("#cn").value === "Shamba Sense");
  assert.equal(usedGee(A.id), before, "suggestions from the Vault are free");
  if (process.env.GEE_SCREENSHOTS) await page.screenshot({ path: join(process.env.GEE_SCREENSHOTS, "7-inbox-short.png") });
  // a search box gets no MyGee
  await page.locator("input[type=search]").click();
  await page.waitForTimeout(400);
  assert.equal(await badge.isVisible(), false);
  await page.close();
});

ptest("in the box: after an update the new copy takes over the open page; a page can't send MyGee away", T, async () => {
  const page = await inboxPage(envA);
  await page.locator("#cn").click();
  await page.locator("gee-inline .badge").waitFor({ state: "visible", timeout: 15_000 });
  // the page itself can send the retire event: a copy still connected to the extension ignores it
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("gee:retire")));
  assert.equal(await page.locator("gee-inline").count(), 1, "a page can't switch MyGee off");
  // the new copy (what the worker injects into open tabs after an update) replaces the old badge and works at once
  const tabId = await envA.sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, page.url());
  await envA.sw.evaluate((id) => chrome.scripting.executeScript({ target: { tabId: id, allFrames: true }, files: ["content.js"] }), tabId);
  await page.keyboard.press("Escape");
  await page.focus("#tm");
  await page.focus("#cn");
  await page.locator("gee-inline .badge").waitFor({ state: "visible", timeout: 15_000 });
  await page.locator("gee-inline .pick").filter({ hasText: "Shamba Sense" }).first().waitFor({ timeout: 15_000 });
  assert.equal(await page.locator("gee-inline").count(), 1);
  await page.close();
});

const optTexts = (page) => page.locator("gee-inline").evaluate((h) => Array.from(h.shadowRoot.querySelectorAll(".opt .opt-text")).map((n) => n.textContent));

ptest("in the box: on an application, an empty long question gets 3 options at once; one use covers the whole application; Tab puts one in", T, async () => {
  const before = usedGee(A.id);
  const page = await inboxPage(envA);
  await page.locator("#pb").click();
  const opts = page.locator("gee-inline .opt");
  try { await opts.nth(2).waitFor({ timeout: 30_000 }); }
  catch (e) { throw new Error(`MyGee's card showed: ${await page.locator("gee-inline").evaluate((h) => h.shadowRoot?.querySelector(".card")?.textContent ?? "(no card)")}`, { cause: e }); }
  assert.equal(await opts.count(), 3);
  const labels = await page.locator("gee-inline .opt-top strong").allInnerTexts();
  assert.deepEqual(labels, ["Short", "With proof", "Story"]);
  const texts = await optTexts(page);
  for (const t of texts) { assert.match(t, /Shamba Sense/); assert.ok(t.length <= 300, `within 300 characters: ${t.length}`); }
  assert.equal(await page.locator("#pb").inputValue(), "", "nothing goes in before the founder picks");
  if (process.env.GEE_SCREENSHOTS) await page.screenshot({ path: join(process.env.GEE_SCREENSHOTS, "8-inbox-options.png") });
  // ↓ then Tab: the second option goes in
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  try { await page.waitForFunction((t) => document.querySelector("#pb").value === t, texts[1], { timeout: 10_000 }); }
  catch (e) { throw new Error(`box has: ${JSON.stringify(await page.locator("#pb").inputValue())}; options were ${JSON.stringify(texts)}; focus ${await page.evaluate(() => document.activeElement?.id)}`, { cause: e }); }
  assert.equal(await page.evaluate(() => document.activeElement?.id), "pb", "Tab put the answer in instead of moving on");
  // the other long box was written ahead: its options come at once, and cost nothing more
  await page.locator("#tm").click();
  await opts.nth(2).waitFor({ timeout: 30_000 });
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#tm").value.length > 10);
  assert.equal(usedGee(A.id), before + 1, "the whole application took one use");
  const key = new URL(page.url()).hostname + new URL(page.url()).pathname.toLowerCase(); // one application: host (no port) + path
  assert.equal(sql(`select (drafts >= 2)::text from public.gee_application_passes where user_id = ${lit(A.id)} and app_key = ${lit(key)}`), "true");
  // typing in the box closes MyGee's card
  await page.locator("#tm").press("End");
  await page.locator("#tm").pressSequentially(" More.");
  assert.equal(await opts.count(), 0, "typing closes the card");
  await page.close();
});

ptest("in the box: a short box MyGee has no ready answer for can still be written from the files", T, async () => {
  const page = await inboxPage(envA);
  await page.locator("#ds").click();
  const badge = page.locator("gee-inline .badge");
  await badge.waitFor({ state: "visible", timeout: 15_000 });
  await badge.click();
  await page.locator("gee-inline .btn").filter({ hasText: /^Write it$/ }).waitFor({ timeout: 15_000 });
  await page.locator("gee-inline").getByText(/MyGee would write from: .*page \d/).waitFor();
  await page.locator("gee-inline").getByText("One MyGee use covers every answer on this application.").waitFor();
  assert.equal(await page.locator("#ds").inputValue(), "");
  await page.close();
});

ptest("in the box: Tab puts the Vault's answer in a short box; // shortcuts fill from the Vault", T, async () => {
  const page = await inboxPage(envA);
  await page.locator("#cn").click();
  // the answer shows in grey in the empty box, and Tab takes it
  try { await page.locator("gee-inline .ghost-text").waitFor({ timeout: 15_000 }); }
  catch (e) { throw new Error(`MyGee showed: ${await page.locator("gee-inline").evaluate((h) => h.shadowRoot?.querySelector(".card")?.textContent ?? "(no card)")}`, { cause: e }); }
  assert.equal(await page.locator("gee-inline .ghost-text .g-text").innerText(), "Shamba Sense");
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => document.querySelector("#cn").value === "Shamba Sense");
  // //co in another box: the shortcut menu, then Enter
  await page.locator("#ds").click();
  await page.locator("#ds").pressSequentially("We are //co");
  await page.locator("gee-inline .opt.slash").first().waitFor({ timeout: 10_000 });
  assert.match(await page.locator("gee-inline .opt.slash").first().innerText(), /\/\/co/);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#ds").value === "We are Shamba Sense");
  // a search box gets no shortcuts
  await page.locator("input[type=search]").click();
  await page.locator("input[type=search]").pressSequentially("//co");
  await page.waitForTimeout(400);
  assert.equal(await page.locator("gee-inline .opt.slash").count(), 0);
  await page.close();
});

ptest("fill the application: the popup's button (same as Alt+Shift+F) fills every box it can, nothing is submitted, Undo empties them", { timeout: 120_000 }, async () => {
  const page = await envA.ctx.newPage();
  await page.goto(`${F("inbox.html")}?t=fill${Math.random().toString(36).slice(2, 8)}`);
  let submitted = false;
  page.on("request", (r) => { if (r.method() === "POST" && r.url().startsWith(F(""))) submitted = true; });
  const tabId = await envA.sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, page.url());
  const pop = await envA.ctx.newPage();
  await pop.setViewportSize({ width: 360, height: 600 });
  lastPanel = pop;
  await pop.goto(`chrome-extension://${envA.extId}/popup.html?window=1&tab=${tabId}`);
  await pop.locator('[data-gee="fill"]').click({ timeout: 15_000 });
  const fill = page.locator("gee-inline .card.fill");
  await fill.getByText("MyGee filled this application").waitFor({ timeout: 60_000 });
  assert.equal(await page.locator("#cn").inputValue(), "Shamba Sense");
  assert.match(await page.locator("#pb").inputValue(), /Shamba Sense/);
  assert.ok((await page.locator("#tm").inputValue()).length > 10);
  assert.equal(await page.locator("input[type=search]").inputValue(), "", "search boxes are left alone");
  await fill.getByText(/MyGee filled \d+ of \d+ boxes/).waitFor();
  if (process.env.GEE_SCREENSHOTS) await page.screenshot({ path: join(process.env.GEE_SCREENSHOTS, "9-fill.png") });
  assert.equal(submitted, false, "MyGee never submits");
  await fill.locator(".btn").filter({ hasText: "Undo" }).click();
  await page.waitForFunction(() => !document.querySelector("#cn").value && !document.querySelector("#pb").value);
  await page.close();
});

ptest("popup: Hide MyGee on this site keeps MyGee out of its boxes; Show brings it back", T, async () => {
  const page = await inboxPage(envA);
  const tabId = await envA.sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, page.url());
  const pop = await envA.ctx.newPage();
  lastPanel = pop;
  await pop.goto(`chrome-extension://${envA.extId}/popup.html?window=1&tab=${tabId}`);
  await pop.getByRole("button", { name: "Hide MyGee on 127.0.0.1" }).click({ timeout: 15_000 });
  await pop.getByRole("button", { name: "Show MyGee on 127.0.0.1" }).waitFor();
  await page.bringToFront();
  await page.locator("#pb").click();
  await page.waitForTimeout(1000);
  assert.equal(await page.locator("gee-inline .opt").count(), 0, "no options on a hidden site");
  await pop.getByRole("button", { name: "Show MyGee on 127.0.0.1" }).click();
  await pop.getByRole("button", { name: "Hide MyGee on 127.0.0.1" }).waitFor();
  assert.deepEqual(await envA.sw.evaluate(async () => (await chrome.storage.sync.get("gee.scout.hidden"))["gee.scout.hidden"]), []);
  await pop.close(); await page.close();
});

// ── where MyGee's card sits ───────────────────────────────────────────────────
const cardBox = (page) => page.locator("gee-inline").evaluate((h) => {
  const cards = Array.from(h.shadowRoot.querySelectorAll(".card:not(.fill)"));
  const c = cards[0]; if (!c) return null;
  const r = c.getBoundingClientRect();
  return { n: cards.length, top: r.top, bottom: r.bottom, height: r.height, mark: c.dataset.testMark ?? null, side: c.dataset.side };
});

ptest("the card opens above a box near the bottom of the screen, off its question, fully on screen", T, async () => {
  const page = await envA.ctx.newPage();
  await page.goto(`${F("bottom.html")}?t=${Math.random().toString(36).slice(2, 8)}`);
  // the box sits at the bottom of the window, like a long form scrolled down
  await page.evaluate(() => { const r = document.querySelector("#use").getBoundingClientRect(); window.scrollBy(0, r.bottom - innerHeight + 20); });
  await page.locator("#use").click();
  try { await page.locator("gee-inline .opt").nth(2).waitFor({ timeout: 30_000 }); }
  catch (e) { throw new Error(`MyGee showed: ${await page.locator("gee-inline").evaluate((h) => Array.from(h.shadowRoot.querySelectorAll(".card")).map((c) => c.textContent).join(" || "))}`, { cause: e }); }
  await page.waitForTimeout(300);
  const box = await page.locator("#use").boundingBox();
  const vh = await page.evaluate(() => innerHeight);
  const c = await cardBox(page);
  assert.equal(c.n, 1, "one card");
  assert.equal(c.side, "above");
  assert.ok(c.bottom <= box.y + 1, `card ends above the box (${c.bottom} vs ${box.y})`);
  // and above its question: the founder can still read what is asked
  const label = await page.locator("label[for=use]").boundingBox();
  assert.ok(c.bottom <= label.y + 1, `card stays off the question label (${c.bottom} vs ${label.y})`);
  assert.ok(c.top >= 0 && c.bottom <= vh, `card is on screen (${c.top}–${c.bottom} of ${vh})`);
  if (process.env.GEE_SCREENSHOTS) await page.screenshot({ path: join(process.env.GEE_SCREENSHOTS, "10-card-above.png") });
  await page.close();
});

ptest("\"Write 3 options\" changes the same card in place: no second card, no jump to the corner", T, async () => {
  await envA.sw.evaluate(() => chrome.storage.sync.set({ "gee.autodraft": false }));
  try {
    const page = await envA.ctx.newPage();
    await page.goto(`${F("bottom.html")}?t=${Math.random().toString(36).slice(2, 8)}`);
    await page.locator("#pb").click();
    try { await page.locator("gee-inline .btn").filter({ hasText: /Write 3 options|Show the 3 options/ }).waitFor({ timeout: 15_000 }); }
    catch (e) { throw new Error(`MyGee showed: ${await page.locator("gee-inline").evaluate((h) => Array.from(h.shadowRoot.querySelectorAll(".card")).map((c) => c.textContent).join(" || "))}`, { cause: e }); }
    await page.locator("gee-inline").evaluate((h) => { h.shadowRoot.querySelector(".card:not(.fill)").dataset.testMark = "first"; });
    const before = await cardBox(page);
    await page.locator("gee-inline .btn").filter({ hasText: /Write 3 options|Show the 3 options/ }).click();
    try { await page.locator("gee-inline .opt").nth(2).waitFor({ timeout: 30_000 }); }
    catch (e) { throw new Error(`MyGee showed: ${await page.locator("gee-inline").evaluate((h) => Array.from(h.shadowRoot.querySelectorAll(".card")).map((c) => c.textContent).join(" || "))}; focus ${await page.evaluate(() => document.activeElement?.id)}`, { cause: e }); }
    await page.waitForTimeout(300);
    const after = await cardBox(page);
    const box = await page.locator("#pb").boundingBox();
    assert.equal(after.n, 1, "still one card");
    assert.equal(after.mark, "first", "the same card, changed in place");
    assert.equal(after.side, before.side, "on the same side of the box");
    assert.ok(after.top >= box.y + box.height - 1, `still under the box (${after.top} vs ${box.y + box.height})`);
    await page.close();
  } finally { await envA.sw.evaluate(() => chrome.storage.sync.remove("gee.autodraft")); }
});

ptest("after the 5th answer used, MyGee asks how its answers are; the reply becomes wishes the popup can change", { timeout: 90_000 }, async () => {
  sql(`delete from public.gee_answer_feedback where user_id = ${lit(A.id)}`);
  sql(`delete from public.gee_answer_wishes where user_id = ${lit(A.id)}`);
  // four answers used already: the next one MyGee puts in is the 5th
  sql(`update public.gee_answers set inserted_at = null where user_id = ${lit(A.id)}`);
  sql(`insert into public.gee_answers (user_id, kind, answer, char_count, word_count, inserted_at) select ${lit(A.id)}, 'generated', 'Used answer ' || g, 13, 3, now() from generate_series(1, 4) g`);
  await envA.sw.evaluate(() => chrome.storage.local.set({ "gee.feedback.asked": 0 }));
  try {
    const page = await envA.ctx.newPage();
    await page.goto(`${F("bottom.html")}?t=${Math.random().toString(36).slice(2, 8)}`);
    await page.locator("#pb").click();
    await page.locator("gee-inline .opt").nth(2).waitFor({ timeout: 30_000 });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#pb").value.length > 10);
    const card = page.locator("gee-inline .card[data-feedback='1']");
    await card.waitFor({ timeout: 15_000 });
    assert.match(await card.innerText(), /How are MyGee's answers\?/);
    if (process.env.GEE_SCREENSHOTS) await page.screenshot({ path: join(process.env.GEE_SCREENSHOTS, "11-feedback.png") });
    const send = card.locator(".btn").filter({ hasText: /^Send$/ });
    assert.equal(await send.isDisabled(), true, "Send waits for a verdict");
    await card.locator("[data-verdict=mixed]").click();
    await card.locator("[data-reason=generic]").click();
    await card.locator("[data-reason=too_long]").click();
    await card.locator("[data-reason=too_long]").click(); // tapped again: off
    await card.locator("textarea").fill("Always mention our Nakuru pilot.");
    await send.click();
    await page.locator("gee-inline .card").filter({ hasText: "MyGee will follow this in every answer" }).waitFor({ timeout: 15_000 });
    assert.equal(sql(`select verdict || ' ' || array_to_string(reasons, ',') || ' ' || note from public.gee_answer_feedback where user_id = ${lit(A.id)}`), "mixed generic Always mention our Nakuru pilot.");
    assert.equal(sql(`select wishes from public.gee_answer_wishes where user_id = ${lit(A.id)}`), "Always mention our Nakuru pilot.");
    await page.close();
    // the popup shows the wishes and saves changes
    const pop = await envA.ctx.newPage();
    await pop.goto(`chrome-extension://${envA.extId}/popup.html?window=1`);
    await pop.locator("[data-gee=wishes] summary").click();
    const box = pop.locator("#gee-wishes");
    await box.waitFor({ timeout: 15_000 });
    assert.equal(await box.inputValue(), "Always mention our Nakuru pilot.");
    assert.equal(await pop.locator("[data-gee=wishes] [data-reason=generic]").getAttribute("aria-pressed"), "true");
    await pop.locator("[data-gee=wishes] [data-reason=not_my_voice]").click();
    await box.fill("Always mention our Nakuru pilot. Never say \"disrupt\".");
    await pop.locator("[data-gee=wishes] .btn").filter({ hasText: /^Save$/ }).click();
    await pop.getByText("Saved. MyGee's next answers follow this.").waitFor({ timeout: 10_000 });
    assert.equal(sql(`select array_to_string(reasons, ',') from public.gee_answer_wishes where user_id = ${lit(A.id)}`), "generic,not_my_voice");
    await pop.close();
  } finally {
    await envA.sw.evaluate(() => chrome.storage.local.set({ "gee.feedback.asked": 99 }));
  }
});

ptest("a password manager's autofill (keydown with no key) causes no error", T, async () => {
  const page = await inboxPage(envA);
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.locator("#cn").click();
  await page.locator("gee-inline .badge").waitFor({ state: "visible", timeout: 15_000 });
  // what Chrome's autofill sends: a plain keydown Event, no key, no code
  await page.evaluate(() => { for (const t of [document.querySelector("#cn"), document]) t.dispatchEvent(new Event("keydown", { bubbles: true })); });
  await page.waitForTimeout(300);
  assert.deepEqual(errors.filter((e) => /toLowerCase|Cannot read/.test(e)), []);
  // MyGee still works in the box
  await page.locator("#cn").press("Escape");
  await page.close();
});

ptest("in the box: switched off in MyGee's settings, MyGee stays out of the boxes", T, async () => {
  await envA.sw.evaluate(() => chrome.storage.local.set({ "gee.inline.off": true }));
  const page = await inboxPage(envA);
  await page.locator("#cn").click();
  await page.waitForTimeout(800);
  assert.equal(await page.locator("gee-inline .badge").count(), 0);
  await envA.sw.evaluate(() => chrome.storage.local.remove("gee.inline.off"));
  await page.locator("#pb").click();
  await page.locator("gee-inline .badge").waitFor({ state: "visible", timeout: 10_000 });
  await page.close();
});

// ── tracking and sign-out ───────────────────────────────────────────────────
ptest("marking submitted needs the founder's confirmation", T, async () => {
  const { panel } = await open(envA, F("opportunity.html"));
  await panel.getByRole("tab", { name: "Applications" }).click();
  await panel.getByRole("button", { name: /Green Harvest Grant 2027/ }).click();
  await panel.getByRole("button", { name: "I submitted this application" }).click();
  await panel.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  assert.equal(sql(`select submitted_at is null from public.gee_applications where user_id = ${lit(A.id)} and name = 'Green Harvest Grant 2027'`), "t");
  await panel.getByRole("button", { name: "I submitted this application" }).click();
  await panel.getByRole("dialog").getByRole("button", { name: "Yes, I submitted it" }).click();
  await panel.getByText(/^Submitted \d/).waitFor();
  assert.equal(sql(`select submission_source from public.gee_applications where user_id = ${lit(A.id)} and name = 'Green Harvest Grant 2027'`), "founder_confirmed");
});

ptest("sign out ends the session on the server", { timeout: 60_000 }, async () => {
  const { panel } = await open(envA, F("opportunity.html"));
  await panel.getByRole("tab", { name: "Account" }).click();
  await panel.getByRole("button", { name: "Sign out of MyGee" }).click();
  await panel.getByRole("heading", { name: "Sign in with your VenturePrep account" }).waitFor();
  await shot(panel, "1-sign-in");
  assert.equal(Number(sql(`select count(*) from public.gee_sessions where user_id = ${lit(A.id)} and revoked_at is null`)), 0);
});
