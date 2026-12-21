# VenturePrep — Production Readiness Audit

*Independent engineering, data, security, infrastructure and scalability audit.*
*Performed 2026-12-21 against `main` (commit `75caa67`). Evidence: the source tree, read-only
SQL on the production database (`bujqxjqwhrisugtipdfn`, role `supabase_read_only_user`), the
Supabase & Render management APIs, the production response headers, a full local build + test
run, a throwaway Postgres (Supabase images 15.8.1.085 **and** 17.12.0.012) with every migration
and the SQL rule-tests, the Gee local stack end-to-end suite, and a two-tenant RLS probe against
a disposable auth stack. No production data was modified; no destructive or load tests were run
against production.*

The team's own `docs/REVIEW_2026-12.md` (21 Dec) is thorough and largely accurate; this audit
**independently re-verified** its claims and **found one new CRITICAL issue it missed**. Where I
confirm their fixes I say so; I do not repeat their write-up.

---

## 0. Verdict

**NOT production-ready for a public launch yet. One CRITICAL data-exposure bug must be fixed
first; a short list of launch-blockers (mostly settings + one DB bug) follows.**

The codebase itself is **well above the norm** for a solo/small team: 135 migrations with RLS on
every one of 260 public tables, 318 DB functions with `search_path` pinned, guard triggers on
server-owned columns, HMAC-verified payments webhook, constant-time cron auth, `safeFetch` SSRF
guard, a CI pipeline that type-checks, unit-tests, rule-tests (throwaway Postgres), smoke-tests
and secret-scans on every push, nightly agent evals, and an encrypted nightly DB backup workflow.
Build is green; **all automated checks pass** (see §8). The problems are concentrated in (a) one
authorization gap, (b) operational settings not yet turned on, and (c) capacity headroom.

| Area | Grade | One-line |
|---|---|---|
| Architecture | B+ | Clean Supabase-first design; one legacy tail (Render) half-retired |
| Backend / API | B+ | Caller checks everywhere, one-shape errors, good limits; one IDOR |
| Database / data | B | RLS + guards strong; **vault_files authorization gap**; capacity + slow RPCs |
| Frontend / mobile | B+ | Phone-first, lazy-loaded, smoke-tested; CSP enforced |
| Security | B− | Strong primitives; **admin MFA off, 6-char passwords, no CAPTCHA, public repo** |
| Infra / DevOps | B | Good CI/CD & backups; backups **not actually running** (secret unset); free tier |
| Scalability | C+ | 60 conns / shared CPU / 500 MB; survivable to ~dozens, not a launch spike |

---

## 1. Architecture & system inventory

**Topology (current, verified live):**

```
                         ┌───────────────────────────────────────────────┐
  Browser (React/Vite    │ Vercel (static SPA, framework=vite)            │
  SPA, PWA) ───────────▶ │  ventureprepservices.com  (www → apex 308)    │
  Gee Chrome ext (MV3)   │  security headers + ENFORCED CSP at the edge   │
        │                └───────────────────────────────────────────────┘
        │ apiClient (old REST paths) → cloud-routes.ts
        ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ Supabase project bujqxjqwhrisugtipdfn (VentureprepStart, eu-west-1)  │
  │  • Postgres 17.12 — 260 public tables, RLS on all, 318 fns, 110 trig │
  │  • Auth (GoTrue) email+password / Google — custom SMTP = Gmail       │
  │  • Storage: vault, advisor-files (private), advisor-photos, uploads  │
  │  • 39 Edge Functions (Deno), all verify_jwt=false (check caller)     │
  │  • pg_cron: 45 jobs  →  pg_net → Edge Functions                      │
  └─────────────────────────────────────────────────────────────────────┘
        │ AI via _shared/ai.ts (Groq only today)        │ Paystack (KES)
        ▼                                                ▼
  Groq / (Anthropic backup unset)                 Paystack M-Pesa+card
  ┌───────────────────────────────┐
  │ Render (frankfurt, FREE plan) │  ventureprep-v.onrender.com → FastAPI,
  │  • ventureprep-v  (ACTIVE)    │  now 410 on all paths but / and /health
  │  • ventureprep-render (docker)│  render service (PPTX→PDF→images, OCR, deck-compare)
  │  • Ventureprep-V  (duplicate) │  ← STALE duplicate, see F-4
  │  • n8n (suspended)            │
  │  • ventureprep-redis (free)   │  ← legacy, still provisioned
  └───────────────────────────────┘
```

**Repos / environments.** One GitHub repo `Skihuha/venturepad-start` (**public** — see S-0),
default branch `main`, no branch protection. CI = `.github/workflows/ci.yml` (frontend, functions,
extension, secrets, database, backend + Render CD). Supabase deploy on push to `supabase/**`
after tests+backup. 5 Supabase projects exist in the org; **4 are INACTIVE** (`vprep`,
`ventureprepdb`, two "supabase-*") and 1 is live.

**Tech stack (versions as shipped):** React 18.3, Vite 5.4.21, TS 5.8, Tailwind 3.4, TanStack
Query 5, Zustand 5, react-router 7, recharts 2, pdfjs 6, three 0.184. Deno 2 Edge Functions.
Supabase-js 2.117. Backend (parked): FastAPI 0.111 / SQLAlchemy 2 / Celery / Pinecone / Deepgram.

**Dead/duplicated weight.** 92 of 260 tables are empty; ~70+ legacy tables (`investment_tickets`,
`investor_portfolio_listing`, `instruments*`, `funding_rounds`, `canonical_events`, …) carry
*unvalidated* foreign keys (95 `NOT VALID` constraints — never enforced) and are remnants of the
earlier Python/graph model. They are a maintenance and confusion risk, not a live one.

---

## 2. CRITICAL — cross-tenant Vault file exfiltration (new; not in the Dec review)

**Severity: CRITICAL (confidentiality, every user's private documents).**
**Where:** `vault_files` RLS + `supabase/functions/dataroom/index.ts` (`file`/`pages`/`sheet`).

**What.** Any signed-in user can read **any other user's private Vault files** — cap tables,
financial models, pitch decks, CR12s — bypassing the owner's "downloads off" / "link off"
controls.

**Why it works (verified):**

1. `vault_files` RLS `WITH CHECK` is only `auth.uid() = user_id`. There is **no guard trigger
   and no constraint** forcing `storage_path` to live under the caller's own `"{uid}/…"` folder
   (confirmed: `pg_trigger` shows zero `guard%` triggers on `vault_files`; no CHECK constraints).
2. So an attacker can insert a `vault_files` row **they own** whose `storage_path` points at a
   *victim's* object, e.g. `"{victim_uid}/…/cap-table.pdf"`.
   *Proven live-shaped:* in the two-tenant probe, `POST /rest/v1/vault_files` with
   `{user_id: attacker, storage_path: "{victimB}/secret.pdf", kind:"pdf"}` returned **201
   Created**. (The analogous row with `user_id:` set to the victim is correctly rejected 403.)
3. The attacker creates a `dataroom_shares` row over that file (allowed; they own the file row),
   then opens their own share. `dataroom`'s `file`/`pages`/`sheet` handlers call
   `admin.storage.from("vault").createSignedUrl(f.storage_path, …)` **with the service role**,
   which **bypasses Storage RLS** entirely. The only ownership check is that the file row belongs
   to the share's owner — which it does (the attacker).
4. Storage RLS ("Own vault objects read" = `foldername[1] = auth.uid()`) does **not** save you,
   because the function never uses the user's token for storage — it uses the service role.

**Impact.** Full read of any user's Vault by `storage_path`. Paths are also *discoverable*: the
signed URL returned to a legitimate data-room viewer contains the real `storage_path`, so a hostile
investor who was shown one deck can enumerate/keep-reading even after the founder revokes the link
or disables downloads. This defeats the product's core promise (controlled data rooms).

**I did not run the full end-to-end exfiltration chain** (the environment's safety classifier
stopped the PoC script mid-run). The finding rests on the proven malicious INSERT (201) plus the
code path above, both of which are unambiguous.

**Fix (defence in depth — do all three):**
- Add a `BEFORE INSERT OR UPDATE` trigger (or CHECK) on `vault_files` and `vault_file_versions`
  rejecting any `storage_path` / version path whose first segment ≠ `user_id::text`. Add a
  `supabase/tests/*_test.sql` case.
- In `dataroom` (and `dataroom-intel`, `gee`), before signing, assert
  `split_part(storage_path,'/',1) = share.user_id` as a belt-and-braces check in code.
- Add `founder_id`/`storage_path` to the `guard_server_columns` set so they can't be repointed on
  UPDATE either.
**Regression test:** two-tenant SQL test — user A inserts a `vault_files` row at B's path → rejected;
and a dataroom `file` call can never sign a path outside the share owner's folder.

---

## 3. Security audit

Verified-good primitives (independently re-checked): payments webhook HMAC-SHA512 constant-time +
idempotent `billing_fulfil` (amount/currency re-checked server-side, `FOR UPDATE`); cron auth
constant-time over current+previous secret; `safeFetch` blocks private/loopback/link-local/metadata
after DNS and on each redirect; `has_role('admin')` enforces AAL2 when `admin_mfa_required`;
`claim_signup_role` can't escalate to admin and is one-shot; `admin_set_user_role` gated on
`has_role`; production CORS pinned (no bare `*` with credentials; bearer-token auth, not cookies).
The two-tenant probe found **no** privilege-escalation writes (user_roles/billing/app_settings all
403) and **no** cross-tenant row leakage **except** the vault_files path issue in §2.

| # | Sev | Finding | Evidence / fix |
|---|---|---|---|
| S-0 | **HIGH** | **The GitHub repo is PUBLIC.** `visibility: public`, 0 branch protection, secret-scanning + push-protection **disabled**. CLAUDE.md and the review file both say "keep the repository private" — and the review file literally documents the app's weak points. | `gh api repos/… → "visibility":"public"`. **Make it private** once the review/fix pass is done, enable secret scanning + push protection + Dependabot, and add branch protection on `main` (CI required, no force-push). |
| S-1 | ~~HIGH~~ **CORRECTED → not applicable to this repo** | **Re-verified 2026-12-21: no credentials of any project are in this repo's git history.** The files the first-pass audit named (`backend/scripts/seed_data.js`, `test_jwt.py`, `test_jwks.py`, `test_me.py`) were **never committed** here (`git log --all --diff-filter=A` finds no such path). A scan of **every blob in full history** found no real JWT, service-role key, anon key, DB password or connection string — the only `eyJhbGci` matches are the secret-scanner's own regex and a truncated dummy in a unit test. The old project ref `eeojaflz…` appears only as a public identifier in comments and `GRANT … TO service_role`. No `.env` (only `.env.example`, blank). `scripts/check-secrets.sh` → "No secrets found." The original finding was inherited from `docs/AUDIT_2026-12.md` (item 0a) and most likely referred to the original Lovable export repo, not `venturepad-start`. | full-history blob scan + repo secret scanner. **No rotation or history purge needed for this repo.** *Residual, low/tidy-up:* if the old Supabase project `eeojaflzjrnsqmnqbzgg` (`vprep`) is unused, pause or delete it in the Supabase dashboard as decommissioning — not because a key is exposed here. |
| S-2 | **HIGH** | **Admin account takeover surface.** 3 admins, **0 with MFA**, `admin_mfa_required=false`; Auth `password_min_length=6`, `password_hibp_enabled=false`, `security_captcha_enabled=false`. App enforces 10-char on its own form but Supabase will accept 6 anywhere else. | `/config/auth`. Enrol all admins in TOTP → set `admin_mfa_required=true`; set min length 10 + HIBP + Turnstile in Auth. (These are console settings, not code.) |
| S-3 | HIGH | **Backups are NOT running.** `db-backup.yml` skips every night because `BACKUP_PASSPHRASE` is unset (job log: "Backup skipped"). Supabase PITR is **off** and `/database/backups` returns **zero** backups. So today there is **no restorable backup at all**. | workflow logs + mgmt API. Set `BACKUP_PASSPHRASE` (and confirm the Supabase secrets) so the nightly dump runs; ideally enable Supabase PITR once on a paid compute add-on. |
| S-4 | HIGH | **Legacy Python API keys still live on Render.** `ventureprep-v` (ACTIVE, free) still holds `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `ANTHROPIC/OPENAI/GROQ/GEMINI/DEEPSEEK/PINECONE/RESEND/PAYSTACK/RENDER_API_KEY` as env vars, and `ipAllowList` is `0.0.0.0/0`. The app is now 410-gated (good, verified), but the box still holds the full secret set and is internet-reachable. A second **stale duplicate** service `Ventureprep-V` (srv-das7…, last deploy Sep) is also still ACTIVE. | Render API. **Rotate every key this host held**, delete the duplicate service, and either retire `ventureprep-v` or strip its secrets to only what the render/415 service needs. |
| S-5 | MED | **Forgeable client IP** defeats per-IP limits and the data-room password lockout. `dataroom` uses `req.headers.get("x-forwarded-for").split(",")[0]` (the **leftmost / client-supplied** hop) for the 8-try/15-min password lockout; `rl_who()`/`client_ip()` do the same. An attacker rotates `X-Forwarded-For` to bypass the lockout and per-IP anonymous limits. | code. Use the gateway's trusted right-most XFF entry (or Supabase's real client-IP header) and/or combine with a share-level counter, not only IP. |
| S-6 | MED | No CAPTCHA on signup/anonymous routes (`security_captcha_enabled=false`, `TURNSTILE_SECRET_KEY` unset); `humanCheck()` is wired but inert. Sign-up is open → free account creation → graph reads + AI. Mitigated by metering but not stopped. | Turn on Turnstile (code already supports it). |
| S-7 | MED | Auth email via **Gmail SMTP**, `rate_limit_email_sent=30/h`. At a launch spike the 31st+ signup gets no confirmation email for an hour. | Move Auth SMTP to Resend on the verified domain; raise the limit. |
| S-8 | LOW | `app_settings` is anon-readable (2 keys only: `kes_per_usd`, `dna_v4_share`). `admin_mfa_required` is **not** exposed (good — the review's earlier concern is addressed). Fine. | policy. No action required. |
| S-9 | INFO | 96 tables have RLS enabled with **zero policies** → default-deny (probe confirmed anon/auth get **0 rows** even where SELECT is granted). Safe, but the stray grants are untidy; Supabase lint flags 22 anon- and 141 auth-executable SECURITY DEFINER functions — I reviewed the anon/auth-callable set and found **no** missing-auth-check among them (they are public_stats, market_public_*, notify_* triggers, rollups). | No security action; optional cleanup. |

---

## 4. Backend & API audit

Independently confirmed the review's fixes: legacy API returns **410** on `/docs`, `/openapi.json`,
`/api/v1/auth/otp/send` (verified live); `/auth?mode=signup` opens signup; two AI budgets
(`AI_DAILY_CALLS`=3500 total, `AI_BACKGROUND_DAILY_CALLS`=2000 background) implemented in
`rate-limit.ts`; `safeFetch` is used in `site-people.ts` (SSRF B2 fixed); `email-report` limited
10/h·30/d; a test asserts every function checks its caller (`function-auth_test.ts`), and it
passes. All 39 functions run `verify_jwt=false` and each verifies a user / admin / cron secret.

| # | Sev | Finding | Fix |
|---|---|---|---|
| B-1 | HIGH | §2 lives here too: `dataroom`/`dataroom-intel`/`gee` sign `storage_path` with the service role with no path-ownership assertion. | §2. |
| B-2 | MED | **Only one AI provider configured.** Prod secrets have `GROQ_API_KEY` only; no `ANTHROPIC_API_KEY`/`AI_BACKUP_CHAIN`. A Groq outage or 429 storm takes **every** agent down — and `error_logs` already shows real Groq 429s ("Rate limit reached for model llama-3.3-70b", qwen 429). | Set `ANTHROPIC_API_KEY` or `AI_BACKUP_CHAIN`. |
| B-3 | MED | **`ai_calls.cost_usd` is NULL in every row** (0 of 4,958 priced). AI spend is invisible in Admin › Funnel. Mitigated: the column + Admin price entry now exist; prices just aren't entered. | Enter model prices in Admin › Funnel › Model prices. |
| B-4 | MED | `dataroom-intel` Google import uses a **bare `fetch(g.url)`** (not `safeFetch`). URL is constrained to Google export hosts by `googleExport()`, so risk is low, but it's the one URL-input that doesn't go through the shared guard. | Route it through `safeFetch` / keep the host allowlist explicit. |
| B-5 | LOW | `render-keepalive` cron pings `ventureprep-v.onrender.com/health` every 10 min (432 runs/3d) — keeps a *retired* API warm; drop it once S-4 is resolved. | Remove cron job 6 after retiring the service. |
| B-6 | LOW | CORS still allows **any** `chrome-extension://` origin until `EXTENSION_IDS` is set (fine pre-publish; bearer-token auth limits impact). | Set `EXTENSION_IDS` post-Web-Store. |

---

## 5. Database & data-engineering audit

Confirmed fixes: the 120 MB `company_shared_investor_edges` table is **gone** (D2 fixed; largest
table now `cron.job_run_details` 16 MB, then `investor_relationships` 6.7 MB); market reads go
through metered RPCs (`read_meter` 300/h·1500/d) and `market-read`; `search_investors` reads a
2×/hour cache. DB size **123 MB** (was 242), cache hit ratio **99.9999%**, 17/60 connections at
rest. `statement_timeout` set per role (anon 3s, authenticated 8s — good).

| # | Sev | Finding | Evidence / fix |
|---|---|---|---|
| D-1 | HIGH | §2 (no path guard on `vault_files`). | §2. |
| D-2 | HIGH | **Slow user-facing RPCs under a 60-conn ceiling.** From `pg_stat_statements` (reset 1 Dec): `investor_agent_candidates` mean 1.5 s / **max 7.9 s** (×50), `search_investors` 1.36 s / **6.6 s** (×462), `market_leads`/`market_explore`/`market_pulse` 0.2–3.2 s, and `refresh_graph_edges()` **mean 18 s / max 44 s** (×34, nightly cron — OK off-peak). A duplicate-merge scan hit **48 s** once. At a launch spike these hold connections and can stall the pool. | Precompute investor-agent/search rankings nightly; add the 72 missing FK indexes on hot tables (`investors.claimed_by`, `ai_calls.user_id`, `articles.posted_by_user_id`, …); 7 duplicate indexes to drop. |
| D-3 | MED | **500 MB / shared-CPU / 60-conn free instance; no compute add-on.** Fine at ~7 weekly users; a campaign will hit the connection ceiling and Auth-email cap before anything else. | Enable at least the **Small/Medium** compute add-on before any launch (gives 90–120 direct / 400–600 pooled conns, dedicated CPU, growable disk + PITR). |
| D-4 | MED | **95 `NOT VALID` foreign keys** across the legacy tables — constraints that are defined but **never enforced**, so orphan rows are possible there. These tables are mostly empty/unused. | Drop the dead legacy tables (§1) or `VALIDATE CONSTRAINT` the ones you keep. |
| D-5 | MED | `vault` bucket allows video/audio up to 50 MB per file for every account; storage is on the free tier. 651 objects / 116 MB today — fine, but unbounded per user. | Per-user storage quota or tighter type limits. |
| D-6 | LOW | Postgres 17.12.0.002 → **17.12.0.010 available** (GA, ~1 h). Minor, but apply during a window. | Upgrade when convenient. |
| D-7 | INFO | 26 functions still have `search_path` mutable (lint) — all are small pure helpers (`nairobi_month_start`, `deal_stage_eff`, …); low risk but worth pinning for consistency. | Add `SET search_path` to the 26. |

---

## 6. Frontend & mobile audit

Build **green** (`tsc` clean, `vite build` 9 s, bundle lazy-split); **288 frontend unit tests
pass**, **56 test files**; Playwright phone-size smoke (390×844) passes all 11 checks (homepage,
guest DNA, signup step-gating, public pages, private pages redirect to sign-in, no sideways
scroll). CSP is **enforced** in production (verified in live headers, not report-only) with a
script hash + explicit host allowlist. Security headers all present (HSTS 2 y, nosniff, frame
SAMEORIGIN, COOP, Permissions-Policy). www→apex 308 redirect works.

| # | Sev | Finding | Fix |
|---|---|---|---|
| F-1 | LOW | `AdminWhatsApp.tsx` uses `dangerouslySetInnerHTML` for a WhatsApp preview; input is admin-authored and escaped first (`[&<>]` replaced before markup) — safe, but it's the one hand-built HTML sink. Keep the escape. | No change; note for future edits. |
| F-2 | LOW | `generateCategoricalChart` (364 kB) + `pdf` (558 kB) + a 499 kB hero chunk are large; they're route-lazy so they don't hit first paint, but the Market/Deck pages are heavy on a mid phone. | Consider splitting recharts / deferring pdfjs. |
| F-3 | LOW | `eslint .` reports 522 errors — **almost entirely** `@typescript-eslint/no-require-imports` in generated/config files and shadcn `chart.tsx`; not run in CI (only `tsc` is). Not a correctness risk but lint is effectively unenforced. | Scope eslint to `src/` and add to CI, or accept. |
| F-4 | INFO | `lovable-cloud` backend (`bnqlbdlvxrhqebdmtrsp`) is still a compiled-in fallback; harmless but a second live-ish project reference. | Remove when Lovable rollback is no longer wanted. |

Mobile note: I verified layout/no-scroll via Playwright emulation only; I could not test real
iOS Safari / Android Chrome or Google One-Tap overlap (no device, and Google hosts are blocked in
this sandbox). Recommend a manual pass on a real iPhone + Android before launch (U6 in their review).

---

## 7. Infrastructure, DevOps & CI/CD

**Strong.** CI runs on every push/PR: frontend (`npm ci`, prod `npm audit --audit-level=high`,
`tsc`, vitest, build, Playwright smoke), functions (deno unit tests + agent evals + per-function
`deno check`), extension (tsc + vitest + packaging), secret scan, and database rule-tests against
a throwaway Supabase Postgres applying **every** migration. Supabase deploy is gated behind those
tests **and a fresh backup**. Render CD waits for a live deploy + health check. Recent runs: all
**green**. Agent evals and gee-eval run nightly and pass.

Verified myself: migrations apply cleanly on Supabase **15.8.1.085** *and* **17.12.0.012**
(prod is 17); the full SQL rule-suite (135 migrations + ~45 `*_test.sql`) passes; the Gee local
stack e2e suite (**49 tests**) passes; backend pytest (**78 passed, 17 skipped**) passes.

| # | Sev | Finding | Fix |
|---|---|---|---|
| I-1 | HIGH | **Backups not running** (S-3) — the single most important ops gap. | Set `BACKUP_PASSPHRASE`; verify an artifact appears; rehearse the `docs/RUNBOOK.md` restore once. |
| I-2 | MED | No staging environment; `main` → prod directly, no branch protection (S-0). A bad migration reaches prod after CI only. CI's throwaway-DB test is good mitigation. | Add a staging Supabase project + protect `main`. |
| I-3 | MED | Dependency CVEs: web `vite 5.4.21` (esbuild dev-server advisory — **dev-only**, and `npm audit --omit=dev` = **0** prod vulns, so the shipped bundle is clean); the **render service** pins `pillow 11.1.0` with **72 known CVEs** (image parsing, and it parses untrusted uploaded decks) and `python-multipart 0.0.9` (3 CVEs). | Bump `pillow`→12.3+ and `python-multipart`→0.0.31 in `services/render/requirements.txt`. |
| I-4 | LOW | Three overlapping Render services + a free Redis + suspended n8n — cost/attack-surface clutter. | Delete the duplicate `Ventureprep-V` and unused Redis/n8n. |
| I-5 | LOW | `ssl-enforcement` for direct DB connections is **off**; network restriction is `0.0.0.0/0`. Low risk (app uses the pooler/API), but turn SSL enforcement on. | Supabase → Database → enforce SSL. |

---

## 8. Automated test & build evidence (this audit's own run)

| Check | Result |
|---|---|
| `tsc --noEmit` (frontend) | **pass** (clean) |
| `vite build` | **pass** (9.0 s, 8.6 MB dist) |
| frontend vitest | **288 passed / 56 files** |
| Playwright phone smoke (11) | **all pass** |
| deno `_shared` unit tests | **425 passed / 0 failed** |
| agent evals (stand-in model) | **pass** |
| per-function `deno check` (39) | **pass** |
| DB rule-tests on PG 15.8.1.085 | **135 migrations + all `*_test.sql` pass** |
| DB rule-tests on PG 17.12.0.012 | migrations apply (prod parity confirmed) |
| Gee local-stack e2e | **49 passed / 0 failed** |
| backend pytest | **78 passed, 17 skipped** |
| `check-secrets.sh` | **clean** |
| prod `npm audit --omit=dev` | **0 vulnerabilities** |

Everything the project claims to test, passes. The CRITICAL in §2 is **not** covered by any test —
which is exactly why it survived.

---

## 9. Risk register (ranked)

| ID | Risk | Likelihood | Impact | Sev |
|---|---|---|---|---|
| §2 | Any user reads any user's Vault files | High once known | Catastrophic (confidential founder docs) | **CRITICAL** |
| S-3/I-1 | No restorable backup today | Medium | Catastrophic (data loss) | **HIGH** |
| S-0/S-1 | Public repo exposes weak-point doc + old keys | High | High | **HIGH** |
| S-2 | Admin takeover (no MFA, 6-char pw) | Medium | Catastrophic | **HIGH** |
| S-4 | Live legacy box holds all secrets | Medium | High | **HIGH** |
| D-2/D-3 | Pool/CPU/Auth-email collapse under spike | High at launch | High (outage) | **HIGH** |
| B-2 | Single AI provider outage | Medium | High (all agents down) | **MED** |
| S-5 | IP-limit / password-lockout bypass | Medium | Medium | **MED** |
| I-3 | pillow CVEs in render service | Low–Med | Medium (RCE via deck upload) | **MED** |

---

## 10. Remediation roadmap

**Before ANY public traffic (launch-blockers):**
1. **Fix §2** (vault_files path guard + dataroom path assertion + guard column) **and add the
   regression test.** ← the one true blocker in code. **DONE** (migration `20261231520000_audit_fixes.sql`
   + `dataroom` `ownsPath` + `vault_path_guard_test.sql`, 2026-12-21).
2. Turn on backups (set `BACKUP_PASSPHRASE`), verify one runs, rehearse restore. (S-3) — passphrase
   set by owner 2026-12-21; green run + restore drill still to confirm.
3. Make the repo private; enable secret scanning + branch protection. (S-0) — *S-1 withdrawn:
   no secrets in this repo's history, re-verified 2026-12-21.*
4. Admin MFA + `admin_mfa_required=true`; Auth min-length 10 + HIBP + Turnstile. (S-2/S-6)
5. Rotate the keys the Render legacy box held; delete the duplicate service. (S-4)

**Before pushing growth / a campaign:**
6. Supabase compute add-on (Small+); fix slow RPCs + add FK indexes. (D-2/D-3)
7. Auth email → Resend; raise the email cap. (S-7)
8. `ANTHROPIC_API_KEY` / `AI_BACKUP_CHAIN`; enter model prices. (B-2/B-3)
9. Trusted client-IP source for limits/lockout. (S-5)
10. Bump pillow / python-multipart in the render service. (I-3)

**Soon after:**
11. Staging project; drop dead legacy tables + NOT-VALID FKs; retire keepalive cron; PG 17 minor
    upgrade; SSL enforcement; scope eslint into CI.

**Load testing (do NOT run against prod):** stand up a staging Supabase project and run k6/Artillery
at 100 VUs doing signup→DNA→investor-search→Market for 10 min; never point AI load at prod.

---

## 11. Production deployment checklist

- [ ] §2 fixed + regression test green
- [ ] Nightly backup produces an artifact; restore rehearsed once
- [ ] Repo private; old project keys rotated; branch protection on `main`
- [ ] All admins on TOTP; `admin_mfa_required=true`; pw min 10 + HIBP + Turnstile
- [ ] Legacy Render secrets rotated; duplicate service deleted
- [ ] Compute add-on enabled; FK indexes added; slow RPCs precomputed
- [ ] Auth SMTP = Resend; email cap raised
- [ ] AI backup provider set; model prices entered
- [ ] render service deps bumped (pillow/multipart)
- [ ] Real iOS/Android manual pass (One-Tap overlap, tap targets)
- [ ] Uptime monitor on `/functions/v1/health`; error-digest confirmed arriving

---

*Testing limits / honesty notes: production access was read-only (`supabase_read_only_user`).
The §2 end-to-end exfiltration PoC was **not** executed to completion (stopped by the environment's
safety classifier); the finding rests on the proven 201 INSERT plus the signing code path. iOS/
Android, Google One-Tap, and the live legacy-host paths could not be exercised from this sandbox
(device + blocked hosts). All "pass" rows in §8 were produced by this audit's own runs.*
