// ── A cohort, clicked through in a real browser ──────────────────────────────
// VenturePrep sets a hub up → its admin signs up from the invite → invites a founder → the
// founder joins, chooses what to share, pitches, asks for help → the team answers, plans and
// marks a session → the founder stops sharing and leaves → the cohort ends and is deleted.
// Needs the local stack (up.sh, with the cohort functions) and the web app built against it:
//   VITE_BACKEND=staging VITE_STAGING_SUPABASE_URL=http://127.0.0.1:54321 VITE_STAGING_SUPABASE_KEY=<anon> \
//     npx vite build --outDir <dir> && npx vite preview --outDir <dir> --host 127.0.0.1 --port 4173
//   node supabase/tests/gee-stack/cohort_browser.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const { chromium, devices } = createRequire(import.meta.url)("playwright");
const WEB = "http://127.0.0.1:4173", API = "http://127.0.0.1:54321", MAIL = "http://127.0.0.1:54333/__emails";
const env = Object.fromEntries(readFileSync(`${process.env.GEE_STACK_DIR ?? "/tmp/gee-stack"}/env`, "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const shots = process.argv[2]; if (shots) mkdirSync(shots, { recursive: true });
const run = Date.now().toString(36), PW = "correct-horse-9", mail = (n) => `${n}-${run}@test.local`;
const service = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json", prefer: "resolution=ignore-duplicates" };
const post = async (path, body) => { const r = await fetch(API + path, { method: "POST", headers: service, body: JSON.stringify(body) }); const t = await r.text(); assert.ok(r.ok, `${path} ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const makeUser = (email, name, meta = {}) => post("/auth/v1/admin/users", { email, password: PW, email_confirm: true, user_metadata: { full_name: name, ...meta } });

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const problems = [];
const person = async (who, phone = false) => {
  const ctx = await browser.newContext(phone ? { ...devices["iPhone 13"], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 900 } });
  await ctx.route((u) => u.hostname !== "127.0.0.1", (r) => r.abort());
  await ctx.addInitScript(() => localStorage.setItem("vp_platform_tour_done", "1"));
  const p = await ctx.newPage(); p.setDefaultTimeout(15_000);
  p.on("pageerror", (e) => problems.push(`${who}: ${e.message}`));
  p.on("response", (r) => { if (r.status() >= 500 && r.url().startsWith(API)) problems.push(`${who}: ${r.status()} ${r.url().slice(API.length, API.length + 90)}`); });
  return p;
};
const signIn = async (p, email) => { await p.getByLabel(/^email/i).first().fill(email); await p.locator('input[type="password"]').first().fill(PW); await p.locator('form button[type="submit"]').first().click(); };
const linkFor = async (email) => { for (let i = 0; i < 20; i++) { const m = (await (await fetch(MAIL)).json()).filter((x) => JSON.stringify(x.to).includes(email)).pop(); const t = m && /to=%2Fjoin#[0-9a-f]{64}/.exec(JSON.stringify(m)); if (t) return `${WEB}/?${t[0]}`; await new Promise((r) => setTimeout(r, 300)); } throw new Error(`no invite email for ${email}`); };
const toast = (p, text) => p.getByText(text, { exact: false }).first().waitFor();
const shot = async (p, n) => { if (await p.getByText("Something went wrong on this page").count()) problems.push(`${n}: the page crashed`); const [w, i] = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (w > i + 1) problems.push(`${n}: scrolls sideways (${w} > ${i})`); if (shots) await p.screenshot({ path: `${shots}/${n}.png`, fullPage: true }); };
let n = 0; const step = async (name, fn) => { const t = Date.now(); try { await fn(); console.log(`ok ${++n} ${name} (${Date.now() - t} ms)`); } catch (e) { console.log(`not ok ${++n} ${name}\n${e.stack}`); for (const c of browser.contexts()) for (const [i, p] of c.pages().entries()) if (shots) await p.screenshot({ path: `${shots}/fail-${n}-${browser.contexts().indexOf(c)}-${i}.png` }).catch(() => {}); console.log(problems.join("\n")); await browser.close(); process.exit(1); } };

const boss = await makeUser(mail("boss"), "Boss Admin"); await post("/rest/v1/user_roles", { user_id: boss.id, role: "admin" });
await makeUser(mail("amina"), "Amina Yusuf", { startup_name: "PesaFlow", sector: "fintech", stage: "seed", country: "Kenya", business_model: "b2b" });
const cohortName = `Cohort ${run}`, day = (d) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
const vp = await person("vp"), hub = await person("hub"), amina = await person("founder", true);

await step("VenturePrep makes a cohort and invites the hub's admin", async () => {
  await vp.goto(`${WEB}/login`); await signIn(vp, mail("boss")); await vp.waitForURL(/admin\/dashboard/);
  await vp.goto(`${WEB}/admin/dashboard?tab=programmes`); await vp.getByRole("button", { name: "New cohort" }).click();
  await vp.getByLabel("Hub or accelerator").fill(`Hub ${run}`); await vp.getByLabel("Cohort name").fill(cohortName);
  await vp.getByLabel("Starts").fill(day(-1)); await vp.getByLabel("Ends").fill(day(83)); await vp.getByLabel(/must use two-step/).click();
  await vp.getByRole("button", { name: "Make the cohort" }).click();
  const box = vp.getByTestId("admin-cohort-manage"); await box.getByLabel("Email", { exact: true }).fill(mail("hub")); await box.getByLabel("Name", { exact: true }).fill("Hana Hub");
  await box.getByRole("button", { name: "Send the invite" }).click(); await box.getByText("Invited", { exact: true }).waitFor(); await shot(vp, "admin-manage");
});
await step("the hub's admin signs up from the email and lands in the portal", async () => {
  await hub.goto(await linkFor(mail("hub"))); await hub.getByText(`Hub ${run} invited you`).waitFor(); await shot(hub, "join-staff");
  await hub.getByLabel(/Choose a password/).fill(PW); await hub.getByRole("button", { name: "Create my account" }).click();
  await hub.getByTestId("join-accept").click(); await hub.waitForURL(/portal\/.+\/today/); await hub.getByText("No founders have joined yet").waitFor();
});
await step("they start the programme and invite a founder from a pasted line", async () => {
  await hub.getByRole("link", { name: "Plan", exact: true }).first().click(); await hub.getByRole("button", { name: "Start the programme" }).click(); await toast(hub, "Saved");
  await hub.getByRole("link", { name: "People", exact: true }).first().click(); await hub.getByLabel(/One founder per line/).fill(`${mail("amina")}, PesaFlow, Amina Yusuf`);
  await hub.getByRole("button", { name: "Send the invite" }).click(); await hub.getByText("Waiting to join (1)").waitFor(); await shot(hub, "people");
});
await step("a wrong account can't use the invite; the invited founder signs in and comes back to it", async () => {
  const link = await linkFor(mail("amina"));
  await vp.goto(link); await vp.getByText(`This invite is for`).waitFor();
  await amina.goto(link); await amina.getByRole("button", { name: "I have an account" }).click(); await amina.waitForURL(/login/);
  assert.equal(await amina.getByLabel(/^email/i).first().inputValue(), mail("amina")); await signIn(amina, mail("amina"));
  await amina.waitForURL(/\/join/); await amina.getByTestId("join-accept").waitFor();
  assert.equal(await amina.getByRole("switch", { checked: true }).count(), 0, "sharing starts off"); await shot(amina, "join-founder");
  await amina.getByLabel("My deck and pitch progress").click(); await amina.getByTestId("join-accept").click(); await amina.waitForURL(/programme/);
});
await step("first screen asks the founder's goal, then My programme opens", async () => {
  const uid = JSON.parse(await amina.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith("auth-token"))))).user.id;
  await post("/rest/v1/founder_goals", { user_id: uid, goal: "raise_first" }).catch((e) => { throw new Error(`goal: ${e.message}`); });
  await amina.reload(); await amina.getByTestId("cohort-steps").waitFor(); await shot(amina, "programme-day1");
});
await step("the founder does the starting pitch and it counts", async () => {
  await amina.getByTestId("cohort-milestone").filter({ hasText: "Starting pitch" }).getByRole("link", { name: "Open" }).click();
  await amina.getByTestId("checkpoint-card").waitFor(); await shot(amina, "checkpoint"); await amina.getByTestId("checkpoint-start").click();
  for (let i = 0; i < 3; i++) { await amina.getByLabel("Your answer").fill("We make $2,000 a month from 40 paying shops in Nairobi and margins are 30 percent."); await amina.getByLabel("Send answer").click(); await amina.waitForTimeout(1200); }
  await amina.getByRole("button", { name: /debrief$/ }).click();
  await amina.getByRole("link", { name: "Back to My programme" }).waitFor({ timeout: 30_000 }); await shot(amina, "debrief");
  await amina.getByTestId("share-with-programme").click(); await toast(amina, "Shared with"); await amina.getByRole("link", { name: "Back to My programme" }).click();
  await amina.getByText("Pitch debrief", { exact: false }).first().waitFor();
});
await step("they save their numbers and ask for help", async () => {
  for (const [l, v] of [["Revenue last month", "2000"], ["Paying customers", "40"], ["Full-time staff", "3"], ["Part-time staff", "0"]]) await amina.getByLabel(l).fill(v);
  await amina.getByRole("button", { name: "Save my start numbers" }).click(); await toast(amina, "Numbers saved");
  await amina.getByLabel("What are you stuck on?").fill("How do I price for big shops?"); await amina.getByRole("button", { name: "Ask for help" }).click(); await toast(amina, "Sent to your programme"); await shot(amina, "programme-day2");
});
await step("the hub sees it, opens the shared debrief, comments and gives a to-do", async () => {
  await hub.reload(); await hub.getByRole("link", { name: "Today", exact: true }).first().click(); await hub.getByTestId("attention-help").getByRole("link", { name: "Open" }).click();
  await hub.getByText("Raised since the start").waitFor({ state: "detached" }).catch(() => {}); await hub.getByText("hasn't chosen to share this").first().waitFor();
  await hub.getByTestId("cohort-reports").getByRole("button", { name: "Open" }).click(); await hub.getByText("By subject").waitFor(); await hub.getByLabel("Your comment").fill("Good answer on margins."); await hub.getByRole("dialog").getByRole("button", { name: "Send" }).click(); await toast(hub, "Saved, and the founders were told"); await shot(hub, "report-open"); await hub.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await hub.getByRole("button", { name: "To-do" }).click(); await hub.getByLabel("What should they do?").fill("Write three price options."); await hub.getByRole("button", { name: "Send" }).click(); await toast(hub, "To-do given");
  await hub.getByRole("button", { name: /Mark as answered/ }).click(); await hub.getByText(/Answered/).waitFor();
});
await step("the hub plans a session; the founder replies; the hub marks who came", async () => {
  await hub.getByRole("link", { name: "Sessions", exact: true }).first().click(); await hub.getByRole("button", { name: "Plan a session" }).click();
  const at = new Date(Date.now() + 10 * 60_000), local = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Nairobi", dateStyle: "short", timeStyle: "short" }).format(at).replace(" ", "T");
  await hub.getByLabel("Name", { exact: true }).fill("Pricing clinic"); await hub.getByLabel(/Date and time/).fill(local); await hub.getByLabel(/Meeting link/).fill("https://meet.example.com/x"); await hub.getByRole("button", { name: "Save" }).click(); await toast(hub, "everyone was told");
  await amina.goto(`${WEB}/programme`); await amina.getByRole("button", { name: "I'm coming" }).click(); await amina.locator('button[aria-pressed="true"]', { hasText: "I'm coming" }).waitFor();
  await hub.reload(); await hub.getByRole("button", { name: "Mark attendance" }).click(); await hub.getByRole("group", { name: /Amina/ }).getByRole("button", { name: "Came" }).click(); await hub.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click(); await toast(hub, "Attendance saved"); await hub.getByText("1 of 1 came").waitFor();
});
await step("MyGee: the founder says it in chat, says yes, and the tracker has the date", async () => {
  const uid = JSON.parse(await amina.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith("auth-token"))))).user.id;
  const get = async (q) => (await fetch(`${API}/rest/v1/${q}`, { headers: service })).json();
  const [f] = await get(`founder_profiles?user_id=eq.${uid}&select=id`);
  await post("/rest/v1/crm_investor_entries", { founder_id: f.id, name: "Wanjiru Kamau", organization: "Savannah Fund", stage_id: "outreach" });
  await amina.evaluate(() => scrollTo(0, 0)); await amina.locator('[data-testid="vee-fab"]:not(.opacity-0)').click(); await amina.getByLabel("Message MyGee").fill(`Please follow up with Wanjiru Kamau on ${day(5)}`); await amina.getByLabel("Send", { exact: true }).click();
  const chat = amina.getByRole("dialog", { name: "Chat with MyGee" }); await chat.getByTestId("gee-task-yes").click(); await chat.getByTestId("gee-task-done").waitFor(); await shot(amina, "chat-task");
  assert.equal((await get(`crm_investor_entries?founder_id=eq.${f.id}&select=next_follow_up`))[0].next_follow_up, day(5), "the follow-up date is saved");
});
await step("the founder sees who looked, stops sharing, and leaves", async () => {
  await amina.goto(`${WEB}/programme`); await amina.getByText("Who opened your page").click(); await amina.getByText(/Hana Hub opened/).first().waitFor();
  await amina.getByLabel("My deck and pitch progress").click(); await toast(amina, "Switched off");
  await hub.getByRole("link", { name: "Startups", exact: true }).first().click(); await hub.getByText("Not shared").filter({ visible: true }).first().waitFor();
  await amina.getByRole("button", { name: "Leave this programme" }).click(); await amina.getByRole("dialog").getByRole("button", { name: "Leave" }).click(); await amina.getByText("You're not in a programme right now").waitFor();
});
await step("VenturePrep ends the cohort, closes it, then deletes it", async () => {
  await vp.goto(`${WEB}/admin/dashboard?tab=programmes`); const card = vp.getByTestId("admin-cohort").filter({ hasText: cohortName }); await card.getByRole("button", { name: "Manage" }).click();
  await vp.getByRole("button", { name: "End it" }).click(); await vp.getByRole("dialog").getByRole("button", { name: "End it" }).last().click(); await vp.getByRole("button", { name: "Open it again" }).waitFor();
  await vp.getByRole("button", { name: "Close it" }).click(); await vp.getByRole("dialog").getByRole("button", { name: "Close it" }).last().click();
  await vp.getByRole("button", { name: "Delete", exact: true }).click(); await vp.getByRole("button", { name: "Delete it" }).click(); await card.waitFor({ state: "detached" });
});
await step("a test cohort can be made from Admin; its hub and its mentor sign in and see their own", async () => {
  await vp.getByLabel("An inbox you can open").fill(`tester${run}@test.local`); await vp.getByLabel(/Password for all eight/).fill(PW); await vp.getByRole("button", { name: "Make the test cohort" }).click(); await vp.getByText("Ready. Sign in with any").waitFor({ timeout: 40_000 }); await shot(vp, "admin");
  const t = await person("test hub"); await t.goto(`${WEB}/login`); await signIn(t, `tester${run}+vp-hub@test.local`); await t.waitForURL(/portal\/.+\/today/); await t.getByTestId("cohort-group").waitFor();
  await t.getByRole("link", { name: "Report", exact: true }).first().click(); const [file] = await Promise.all([t.waitForEvent("download"), t.getByRole("button", { name: /Spreadsheet/ }).click()]); assert.match(file.suggestedFilename(), /report\.csv$/);
  await t.emulateMedia({ media: "print" }); await shot(t, "report-print");
  const m = await person("test mentor", true); await m.goto(`${WEB}/login`); await signIn(m, `tester${run}+vp-mentor@test.local`); await m.waitForURL(/portal\/.+\/today/);
  await m.getByText("Next sessions").waitFor(); await shot(m, "mentor-today"); await m.goto(m.url().replace("/today", "/startups"));
  await m.getByText("Test Shamba Credit").filter({ visible: true }).first().waitFor(); assert.equal(await m.getByText("Test Darasa").count(), 0, "a mentor sees only their own startups"); await shot(m, "mentor-startups");
});
await browser.close();
assert.deepEqual([...new Set(problems)], [], "no page errors, server errors or sideways scroll"); console.log(`# ${n} passed`);
