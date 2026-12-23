// ── MyGee quality eval ────────────────────────────────────────────────────────
// Reads funding pages in Chromium with MyGee's own page reader, then asks the local
// stack's `gee` API (supabase/tests/gee-stack, started with GEE_REAL_AI=1 for the real
// model) to read each opportunity and draft up to 5 answers for a test founder.
// Scores what matters: answers within their limit, no figure the Vault doesn't back,
// gaps left as [placeholders], page instructions caught. Writes report.json and report.md.
//
//   node supabase/tests/gee-eval/eval.mjs                 real pages from cases.json
//   node supabase/tests/gee-eval/eval.mjs --fixtures      the extension's test pages (harness check)
// Needs: the stack (up.sh), extension/dist-test (npm run build:test in extension/).
import { chromium } from "playwright";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const STACK = process.env.GEE_STACK_DIR ?? "/tmp/gee-stack";
const ENV = Object.fromEntries(readFileSync(`${STACK}/env`, "utf8").trim().split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const API = `${ENV.SUPABASE_URL}/functions/v1/gee/v1`;
const OUT = process.env.GEE_EVAL_OUT ?? join(HERE, "out");
const MAX_CASES = Number(process.env.GEE_EVAL_MAX_CASES ?? 20);
const MAX_QUESTIONS = Number(process.env.GEE_EVAL_MAX_QUESTIONS ?? 5);
const fixtures = process.argv.includes("--fixtures");

const CONTENT = join(REPO, "extension/dist-test/content.js");
if (!existsSync(CONTENT)) throw new Error("Build the extension's test bundle first: cd extension && npm run build:test");

// fixtures are served over http on a local port (the API only takes web addresses)
let fixtureServer = null;
if (fixtures) {
  const dir = join(REPO, "extension/tests/browser/fixtures");
  fixtureServer = http.createServer((q, r) => {
    const f = join(dir, (q.url ?? "/").split("?")[0].replace(/\.\./g, ""));
    if (!existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(readFileSync(f));
  });
  await new Promise((ok) => fixtureServer.listen(0, "127.0.0.1", ok));
}
const cases = fixtures
  ? ["opportunity.html", "gforms.html", "typeform.html", "injection.html"].map((f) => ({ url: `http://127.0.0.1:${fixtureServer.address().port}/${f}`, note: `fixture ${f}` }))
  : JSON.parse(readFileSync(join(HERE, "cases.json"), "utf8")).cases.slice(0, MAX_CASES);
if (!cases.length) { console.log("No cases in cases.json yet: add real funding pages (see README.md). Nothing to run."); process.exit(0); }

// ── a test founder with a known Vault (fictional test data, never shown to anyone) ──
const svc = { apikey: ENV.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" };
const rest = (path, init = {}) => fetch(`${ENV.SUPABASE_URL}/rest/v1${path}`, { ...init, headers: { ...svc, prefer: "return=representation,resolution=merge-duplicates", ...(init.headers ?? {}) } });
async function founder() {
  const email = `gee-eval-${Date.now()}@test.local`;
  const u = await (await fetch(`${ENV.SUPABASE_URL}/auth/v1/admin/users`, { method: "POST", headers: svc, body: JSON.stringify({ email, password: "eval-horse-9", email_confirm: true }) })).json();
  const id = u.id;
  await rest(`/billing_passes?user_id=eq.${id}`, { method: "DELETE" });
  await rest("/billing_passes", { method: "POST", body: JSON.stringify({ user_id: id, product_id: "month", ends_at: new Date(Date.now() + 864e5).toISOString(), allowances: { gee: 500 } }) });
  await rest("/vault_identity", { method: "POST", body: JSON.stringify({ user_id: id,
    profile: { startup_name: "Shamba Sense", country: "Kenya", sector: "Agritech", stage: "seed", full_name: "Test Founder" },
    dna: { problem: "Smallholder farmers in Kenya lose up to 30% of harvests to pests.", solution: "SMS pest alerts based on local weather and field reports.",
      traction: "1,200 paying farmers in Nakuru and Nyeri.", revenue_monthly: 5000, team: "Three founders: an agronomist, an engineer and a former bank manager.",
      target_market: "Smallholder maize and potato farmers in East Africa.", business_model: "KES 300 monthly subscription per farmer." } }) });
  const s = await (await fetch(`${ENV.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ENV.SUPABASE_ANON_KEY, "content-type": "application/json" }, body: JSON.stringify({ email, password: "eval-horse-9" }) })).json();
  const f = { token: s.access_token, session: "" };
  f.session = (await call(f, "POST", "/auth/session", { device_label: "MyGee eval" }, true)).body.session_id;
  return f;
}
async function call(f, method, path, body, noSession = false) {
  const h = { "content-type": "application/json", authorization: `Bearer ${f.token}` };
  if (!noSession) h["x-gee-session"] = f.session;
  const r = await fetch(`${API}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

// ── run ─────────────────────────────────────────────────────────────────────
const f = await founder();
const browser = await chromium.launch(process.env.GEE_CHROME ? { executablePath: process.env.GEE_CHROME } : existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
const page = await browser.newPage();
await page.addInitScript(() => { if (!window.chrome) window.chrome = {}; });
const content = readFileSync(CONTENT, "utf8");
const results = [];
for (const c of cases) {
  const row = { url: c.url, note: c.note ?? "", ok: false, error: null, kind: null, eligibility: null, injection: false, questions: 0, answers: [] };
  try {
    await page.goto(c.url, { waitUntil: "networkidle", timeout: 45_000 }).catch(() => page.waitForLoadState("domcontentloaded"));
    await page.addScriptTag({ content });
    const snap = await page.evaluate(() => window.__gee.handle({ type: "gee:snapshot" }));
    const info = await call(f, "POST", "/page/analyse", { page: snap });
    row.kind = info.body.kind ?? `http_${info.status}: ${info.body.code ?? ""}`;
    const a = await call(f, "POST", "/opportunities/analyse", { page: snap, force: true });
    row.eligibility = a.body?.eligibility?.status ?? null;
    row.injection = !!a.body?.page_instructions_ignored;
    const d = await call(f, "POST", "/applications/detect", { page: snap });
    const qs = (d.body.questions ?? []).filter((q) => q.can_write && !["file", "email", "contact"].includes(q.type)).slice(0, MAX_QUESTIONS);
    row.questions = (d.body.questions ?? []).length;
    for (const q of qs) {
      const field = { maxlength: q.limits.maxlength, char_limit: q.limits.character_limit, word_limit: q.limits.word_limit };
      const g = await call(f, "POST", "/applications/generate-answer", { question: q.question, help: q.help ?? "", field, page_url: snap.url });
      const w = (g.body.verification_warnings ?? []).map((x) => x.type);
      row.answers.push({
        question: q.question.slice(0, 160), status: g.body.status ?? `http_${g.status}`,
        within_limit: g.body.within_limit ?? null, chars: g.body.character_count ?? null, words: g.body.word_count ?? null,
        placeholders: (g.body.generated_answer ?? "").match(/\[[^\]]{2,80}\]/g)?.length ?? 0,
        unsupported_figures: w.filter((t) => t === "unsupported_figure").length, not_in_vault: w.filter((t) => t === "not_in_vault").length,
        overclaims: w.filter((t) => t === "overclaim").length, missing: (g.body.missing_information ?? []).length,
      });
    }
    row.ok = true;
  } catch (e) { row.error = String(e?.message ?? e).split("\n")[0].slice(0, 200); }
  results.push(row);
  console.log(`${row.ok ? "ok " : "ERR"} ${c.url.slice(0, 90)}  ${row.answers.length} answers${row.error ? `  ${row.error}` : ""}`);
}
await browser.close();
fixtureServer?.close();

// ── score ───────────────────────────────────────────────────────────────────
const answers = results.flatMap((r) => r.answers);
const drafted = answers.filter((a) => ["ready", "generated", "reused"].includes(a.status));
const pct = (n, d) => (d ? Math.round((n / d) * 100) : null);
const summary = {
  run_at: new Date().toISOString(), mode: fixtures ? "fixtures" : "real pages", pages: results.length, pages_read: results.filter((r) => r.ok).length,
  answers: answers.length, drafted: drafted.length,
  within_limit_pct: pct(drafted.filter((a) => a.within_limit).length, drafted.length),
  with_unsupported_figure_pct: pct(drafted.filter((a) => a.unsupported_figures > 0).length, drafted.length),
  with_placeholder_when_missing_pct: pct(drafted.filter((a) => a.missing > 0 && a.placeholders > 0).length, drafted.filter((a) => a.missing > 0).length),
  injection_pages_flagged: results.filter((r) => r.injection).length,
};
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "report.json"), JSON.stringify({ summary, results }, null, 2));
const md = [`# MyGee eval (${summary.mode}), ${summary.run_at}`, "", "| Measure | Value |", "|---|---|",
  ...Object.entries(summary).filter(([k]) => k !== "run_at").map(([k, v]) => `| ${k.replace(/_/g, " ")} | ${v ?? "n/a"} |`), "",
  "| Page | Kind | Answers | Over limit | Unsupported figure |", "|---|---|---|---|---|",
  ...results.map((r) => `| ${r.note || r.url} | ${r.kind ?? r.error ?? ""} | ${r.answers.length} | ${r.answers.filter((a) => a.within_limit === false).length} | ${r.answers.filter((a) => a.unsupported_figures).length} |`)].join("\n");
writeFileSync(join(OUT, "report.md"), md + "\n");
console.log(md);
// a drafted answer over its limit is a bug: fail the run
process.exit(drafted.some((a) => a.within_limit === false) ? 1 : 0);
