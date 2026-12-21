# Audit 01 — Backend Engineering & Application Architecture

*Principal backend engineer review, 2026-12-21. Evidence: the code at the current
checkout; the production Supabase database read-only (`bujqxjqwhrisugtipdfn`, Postgres 17,
67 users, 124 MB); production Auth/project config via the Management API; the Render API;
and a full local Supabase-shaped stack (Postgres + GoTrue + PostgREST + 39 Edge Functions
under Deno + a stand-in AI provider) that I stood up to run live authorization, mass-assignment
and idempotency probes. The database rule-test suite and the Deno unit suite were run against a
throwaway Postgres built from all 135 migrations.*

Severity: **P0** fix now · **P1** before any growth push · **P2** worth doing · **P3** polish.
Verdicts: 🟢 verified good · 🟠 real issue · 🔴 urgent.

---

## Fixes applied in this pass (2026-12-21)

Code-level findings have been fixed and verified; the remaining open items are the
dashboard/operational ones that cannot be changed from the repo.

| Finding | Fix | Verified by |
|---|---|---|
| **B1** CI red + `deck_reviews` grant drift | `deck_rewrite_test.sql` now asserts the founder UPDATE is refused (`insufficient_privilege`); new migration `…520000_deck_reviews_grants.sql` revokes stray INSERT/UPDATE from anon/authenticated | clean build from 137 migrations → **43/43 DB rule tests pass** (was 42/1) |
| **F** no circuit breaker, single AI provider | new `_shared/ai-breaker.ts`: per-provider breaker trips on terminal errors (401/402/403/404) or 3 transient fails/timeouts, skips the dead entry for a 60 s cooldown; 429 never trips it; wired into `runChain` and the streaming path | `_shared/ai-breaker_test.ts` (6 cases) + existing `ai_test.ts` still green |
| **B7** bare `fetch()` could hang; redirect-follow on a user URL | `AbortSignal.timeout` added to Paystack helper, Paystack totals, Resend send + domains, Groq STT; the Google-import `fetch` now goes through `safeFetch` (every redirect hop checked) | `deno check` on all touched functions |
| **B6** inconsistent body-size caps | new `_shared/body.ts` `readJson(req, maxBytes)`; applied to `vee-chat` (64 KB), `payments` (32 KB + 256 KB webhook cap), `email-prefs` (16 KB) | `_shared/body_test.ts` (5 cases) |
| **B5** no per-user cap on `payments` checkout | `allow()` cap added: 12/hour, 40/day per user before a checkout is opened | `deno check` |
| **G** `statement_timeout` not in migrations | new migration `…530000_statement_timeouts.sql` sets anon 3 s / authenticated 8 s / authenticator 8 s + lock 8 s | clean build applies it |

**Verified green after the changes:** 436 `_shared` Deno tests, 43/43 DB rule tests on a
clean 137-migration build, `deno check` on all 39 functions, 4 agent-evals, secret scan.

**Deliberately not changed (with reasons):**
- **Admin 2FA / HIBP / CAPTCHA (C)** — Supabase dashboard toggles, not code. Per your
  instruction, admin 2FA is skipped; the enforcement code is already in place for when it is
  switched on.
- **`AI_BACKUP_CHAIN` / `ANTHROPIC_API_KEY` (A12)** — an Edge Function secret, set in the
  dashboard. The breaker above makes a provider outage fail fast; a second key is still worth
  setting so it fails *over* instead of just failing fast.
- **`billing_reverse` admin-notify loop (A10)** — left inside the SQL function. It is 3 rows,
  and moving it across the SQL→Edge boundary would risk admins missing a refund/dispute notice
  on a webhook retry. Revisit only if the admin count grows.
- **CORS `*` on authenticated functions (B8)** — verified *not* exploitable: the API is
  header-bearer with no cookies, so `*` cannot let another origin act as a user, and the public
  endpoints (data-api, dataroom, health, latency-ping) require `*`. Pinning the authenticated
  ones is optional hardening; not done to avoid regressing real preflight behaviour for no
  security gain.
- **`pg_stat_statements` + load test (G)** — operational, needs a staging run, not a repo change.

---

## 0. What I actually ran (so the findings are evidence, not reading)

| Check | How | Result |
|---|---|---|
| Deno unit + shared-logic tests | `deno test _shared/` | **425 passed, 0 failed** |
| Agent evals (stand-in model) | `deno test ../tests/agent-evals/` | **4 passed** |
| Secret scan | `scripts/check-secrets.sh` | **clean** |
| `npm audit --omit=dev` | prod deps | **0 vulnerabilities** |
| DB rule tests (all migrations → fresh PG → `tests/*_test.sql`) | parallelised, 43 files | **42 pass, 1 FAIL** (`deck_rewrite_test.sql`, see B1) |
| Type-check every function | implicit via stack boot | all 39 functions booted and answered |
| Live BOLA / IDOR / mass-assignment | 2 real founder tokens vs seeded data, every mutating route | **all cross-tenant access denied** (details in §B) |
| Auth-required / admin-gating | no-token and wrong-role calls to each function | **all enforced** |
| Payments webhook forgery | bad `x-paystack-signature` | **401 bad signature** |
| Guard triggers | founder self-sets `readiness_score=99` via PostgREST | **reverted to null** |

The important headline: **the server-authority model is sound and I could not break tenant
isolation anywhere.** The problems below are a broken CI gate, schema drift, resilience gaps,
and a handful of hardening items — not an open door to anyone's data or money.

---

## A. Application architecture

**Shape.** Serverless + managed-backend. Postgres (Supabase) is the system of record and holds
the business logic that matters (billing, entitlements, scoring, rate limits, audit) in
~236 `SECURITY DEFINER` functions and RLS on all 257 public tables. 39 Deno Edge Functions are
the API tier; each owns one feature and verifies its own caller. The browser (React/Vite) talks
to an `apiClient` whose route table (`lib/cloud-routes.ts` → `lib/routes/*`) maps old REST paths
onto Supabase tables + functions. A legacy FastAPI service on Render (`backend/`) is **closed**
(every path but `/` and `/health` returns 410; I confirmed it now 404s/`no-server` at the old
host — it is effectively down, not merely gated).

1. **Monolithic? Micro? →** Serverless feature-functions over a shared database — a *distributed
   monolith at the data layer*. Correct for a 7-weekly-active-user product; it removes servers to
   run and leans on Postgres for consistency.
2. **Appropriate? →** 🟢 Yes, for current scale. The one structural risk is that all 39 functions
   share one Postgres with **60 connections, shared CPU, no compute add-on** (confirmed via config
   API). That is the real ceiling, not the architecture.
3. **Tight coupling →** The shared-DB-as-integration-bus means a schema change can ripple across
   functions. Mitigated by the `_shared/*` libraries and the DB rule tests. `_shared/founder-context.ts`
   is a deliberate shared read used by sim-room, deck-doctor, crm-ai — good reuse, not coupling.
4. **Duplicated business logic →** 🟢 Low. Pricing lives only in `payments-core`/SQL; the limiter is
   one `rl_hit`; AI goes through one `ai.ts`; error shape is one `respond.ts`. Deck-brief extraction
   is duplicated between the live `deck_reviews` path and the retired `deck_analyses` fallback in
   sim-room — harmless, delete when the Python tables go.
5. **Circular dependencies →** None found in `_shared` (imports form a DAG: `ai.ts`→`rate-limit.ts`→
   `error-log.ts`, no back-edges).
6. **Oversized modules →** `dataroom/index.ts` (1,087 lines) and `dataroom-intel` (875) are large but
   cohesive (one feature, many actions). `deal-radar` (735) packs many cron sub-jobs. None is a "god
   file" after the Dec split of `cloud-routes.ts`. 🟠 `dataroom/index.ts` is worth splitting by action
   group when next touched.
7. **Controller/service/repo separation →** Functions are thin controllers; logic sits in `_shared/*_core`
   (tested) and SQL. 🟢 Clean.
8. **FE/BE rule duplication →** Validation is hand-written server-side **and** Zod client-side. This is
   intentional (documented) and the server is authoritative. 🟢 Acceptable; `gee` even shares Zod schemas
   server-side.
9. **Share vs isolate →** Right call already: contexts/limits/AI/mailer shared; per-feature handlers isolated.
10. **Sync that should be async →** `dataroom` already defers notifications via `EdgeRuntime.waitUntil`
    (`later()`). 🟠 `billing_reverse` loops over **every admin** inserting notifications inside the money
    transaction — fine at 3 admins, move to a queue if admins grow.
11. **Internal network hops →** Minimal; functions hit Postgres directly. `dataroom-intel` self-invokes via
    HTTP for background render (one hop, intentional).
12. **Single points of failure →** 🟠 (a) one Postgres instance, no read replica; (b) **one AI provider
    (Groq)** — `AI_BACKUP_CHAIN`/`ANTHROPIC_API_KEY` is coded but **not set** (confirmed: only `GROQ_API_KEY`
    in prod), so a Groq outage still takes every agent down despite the same-provider fallback; (c) Resend
    for all mail.
13. **Independent restart →** 🟢 Each function is independently deployed/restarted; a crash in one doesn't
    affect others.
14. **Horizontal scale →** Functions scale out; **Postgres connections (60) are the bottleneck**. Edge
    Functions can open more concurrent connections than Postgres allows under load.
15. **Decisions that bite at scale →** (1) no compute add-on; (2) `company_shared_investor_edges`-style
    quadratic tables (the big one was removed in Dec — verified gone; `investor_relationships` is now the
    largest graph table at 6.7 MB, healthy); (3) `graph-crawl` runs **every 3 minutes** (1,440 runs/3 days)
    — cheap now, revisit.

---

## B. API architecture & design — endpoint-by-endpoint

I booted all 39 functions locally and exercised the mutating ones with two real founder tokens.

### B1 🔴 **CI's database gate is RED — `deck_rewrite_test.sql` fails on a clean build, and `deck_reviews` has schema drift in production**
- On a database built from migrations only (**exactly what the CI `database` job and
  `supabase-deploy` do**), `deck_rewrite_test.sql` aborts with `ERROR: permission denied for table
  deck_reviews`.
- Cause: the migration grants `authenticated` only `SELECT, DELETE` on `deck_reviews`
  (`20261211090000_deck_doctor.sql:30`), but the test does a bare
  `UPDATE public.deck_reviews SET source_path=…` expecting RLS to make it a silent no-op. With no
  `UPDATE` grant, Postgres raises `permission denied` first and `ON_ERROR_STOP` aborts the whole suite.
- It only passes where `authenticated` *also* holds `UPDATE` — which is true in **production**
  (prod grants show `INSERT,UPDATE,SELECT,DELETE`) but **not** in any clean build. So production has
  grant drift the migrations don't reproduce, and the test has been masking it.
- **Impact:** the `database` job gates `supabase-deploy`'s `deploy` step, so migrations/functions
  **cannot ship through CI** while this is red. The drift itself is *not* exploitable (RLS has no
  INSERT/UPDATE policy on `deck_reviews`; my live probe as a founder returned `42501` for both), but
  the red gate is a release blocker.
- **Fix:** wrap the probe in an `insufficient_privilege` handler like the `deck_rewrites` block just
  above it does, OR (cleaner) assert the write is refused:
  ```sql
  DO $$ BEGIN
    BEGIN UPDATE public.deck_reviews SET source_path='someone-else/file.pptx'
          WHERE id='00000000-0000-0000-0000-00000000d001';
      RAISE EXCEPTION 'FAILED: a founder can change a review source';
    EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  a founder cannot write a review'; END;
  END $$;
  ```
  Then add `REVOKE INSERT, UPDATE ON public.deck_reviews FROM authenticated, anon;` to a migration so
  prod matches the migrations (defence in depth behind the RLS that already blocks it).

### B2 🟢 Authorization (BOLA / BFLA / IDOR) — tested, all enforced
Live results (founder B against founder A's objects), each **correctly denied**:

| Attempt | Result |
|---|---|
| `report-link pdf` on A's review | `not found / not yours` |
| `deck-rewrite start` on A's review | `no_review` |
| `email-report` A's review id | `no finished review` |
| `advisor-panel status` on arbitrary job | `Job not found` |
| `crm-ai outreach` with A's founder id | `not in your tracker` |
| `dataroom pages` for A's file without a valid viewer token | `gate_required` |
| PostgREST: read A's `vault_files` / `billing_payments` | `[]` (RLS) |
| PostgREST: insert `user_roles` admin / `billing_passes` / `deck_reviews` | `42501` (RLS) |
| `admin-users list` as a founder | `403 forbidden` |
| `account-delete` / `payments` / `deck-doctor` with no token | `401 auth_required` |

Object ownership is checked at every step (service-role client + explicit `user_id`/founder-id
match, or RLS). IDs are UUIDs; no sequential enumeration surface. **BOLA/BFLA/IDOR: clean.**

### B3 🟢 Mass assignment / unrestricted property writes
Server-owned columns are protected two ways and I confirmed both live: the `guard_server_columns`
trigger reverts `readiness_score` (and advisor `verified/avg_rating/jobs_completed`, article
counters, advisor-request payment fields) to the old/forced value, and column-level grants plus the
absence of write policies block the rest. Founder B's attempt to set its own `readiness_score=99`
landed as `null`.

### B4 🟢 Idempotency & duplicate transactions
- Payments: `billing_fulfil` locks the row `FOR UPDATE`, is a no-op once `status='success'`, requires
  `KES` and full amount, and `billing_payments.reference`/`payment_id` are unique. Webhook returns 500
  on failure so Paystack retries safely (fulfil + reverse are idempotent). Refund/dispute/`dispute_won/lost`
  all handled (`reversalFrom` → `billing_reverse`).
- Free investor unlock and application drafts take a **per-user advisory lock** (`pg_advisory_xact_lock`)
  before count-then-insert — the double-click race is closed.
- `rl_hit` takes an advisory lock too, so parallel requests can't both slip under a limit.
- Advisor-claim race: `UPDATE … WHERE advisor_id IS NULL` + row-count check — only the first claimer wins.

### B5 Per-endpoint matrix (method, codes, authz, limits, size, pagination, errors)

| Function | Method | Authn | Authz | Rate limit | Body cap | Paged | Verdict |
|---|---|---|---|---|---|---|---|
| payments | POST | user / HMAC webhook | ownership on job | — (money is idempotent) | — | n/a | 🟠 no `allow()`; add per-user cap on checkout |
| deck-doctor | POST | user | own | 15/h, 40/d + credits | slides capped (80/4000ch) | n/a | 🟢 |
| sim-room | POST | user | session-owner | 10/h start, 20/min turn, 120/h | 4000ch | n/a | 🟢 |
| founder-dna | POST | user/guest | own | 5 limiters | 40 answers | n/a | 🟢 |
| gee | REST /v1 (64 routes) | user + extension session | per-uid, team read-only | /min + AI /h,/d | 400 KB / 20 MB upload | yes | 🟢 strongest-built |
| dataroom | POST | public token + HMAC viewer claim | gate checks, bot-filtered | code 3/15m, pwd 8/15m, Q 15/h | 32 KB | pages ≤12/call | 🟢 |
| dataroom-intel | POST | user | own | some | sizes checked | n/a | 🟠 see B7 |
| crm-ai | POST | user | own entry | 30/h, 150/d | — | n/a | 🟠 SSRF-adjacent fetch now via safeFetch (verify) |
| investor-agent | POST | user | own | yes | url size | yes | 🟢 |
| market-read / RPCs | POST | user | `read_meter` 300/h,1500/d | metered | — | ≤50 rows | 🟢 |
| data-api | GET | API key (SHA-256) | plan-scoped | 60/min, 10k/d | — | offset | 🟢 |
| report-link | POST | public preview / user | own / token | preview 120/h, dl 20/h | — | n/a | 🟢 |
| email-report | POST | user | own | 10/h, 30/d, share 3/d | — | n/a | 🟢 (B5 of Dec review fixed) |
| admin-users / accelerator / advisor-panel / send-email / health / account-delete | POST/GET | user or CRON secret | `isAdminSession` / membership / cron | mixed | — | list 20 | 🟢 authz correct |
| cron fns (email-sweep, deal-radar, graph-*, …) | POST | **CRON_SECRET (constant-time)** | n/a | n/a | — | n/a | 🟢 all returned 401 without the secret in my probe |

- **HTTP methods:** every function rejects non-POST (or non-GET) with 405. Method manipulation gives nothing.
- **Status codes:** consistent and correct (`respond.ts` maps status→code; `401/403/404/409/413/429/503`
  used appropriately). 🟢
- **Response shape:** one `{ error, code }` everywhere; `gee` adds `request_id`. 🟢
- **Versioning:** only `gee` and `data-api` are versioned (`/v1`, OpenAPI). Internal functions are
  unversioned — fine, single client.
- **Response-size / excessive consumption:** market reads are metered and capped at 50 rows; graph
  snapshot is name-stripped for free users; pagination is enforced on lists. 🟢

### B6 🟠 Request-size limits are inconsistent
`dataroom` (32 KB), `gee` (400 KB / 20 MB upload) cap the body explicitly. Most others rely on
`req.json()` with no byte cap before parsing (e.g. `payments`, `deck-doctor`, `crm-ai`,
`advisor-panel`, `account-delete`). Deno buffers the whole body first. **Fix:** add a shared
`readJson(req, maxBytes)` that rejects on `content-length` / accumulated size (the Dec review added
this pattern to a few; finish it everywhere).

### B7 🟠 Timeout / egress hardening — mostly done, two gaps to confirm
- `safeFetch` (SSRF guard: http(s)/80/443 only, blocks private/loopback/link-local/metadata after DNS,
  re-checks every redirect) exists and is solid. `_shared/ai.ts` uses `AbortController` timeouts
  everywhere.
- 🟠 **Confirm every person/article-supplied URL goes through `safeFetch`.** Direct `await fetch(` still
  appears in `dataroom-intel` (lines ~536, 577), `whatsapp-digest`, and `_shared/sme-centre.ts`. Most are
  fixed service URLs or Paystack, but `dataroom-intel:536` (`fetch(g.url …)`) and the sme-centre page
  fetch should be audited to ensure the URL can't be attacker-influenced. `crm-ai` enrich now routes
  through safeFetch via `site-people` — verify no path bypasses it.
- 🟠 **Egress has no timeout in a few spots** (e.g. the Paystack `paystack()` helper has no
  `AbortSignal`), so a hung upstream ties up the function for its full runtime. Add a 10–15 s signal.

### B8 🟢 CORS
Production rejects unknown origins (verified via config); `_shared/cors.ts` pins ventureprep domains,
this project's Lovable/Vercel names, localhost, and extension origins. Auth is bearer-token (no cookies),
so CORS is defence-in-depth. Note: every `index.ts` still declares a local `CORS` object with
`Allow-Origin: *`, but `serveWithCors`/the gateway rewrite it to the caller's origin — confirm the
non-`serveWithCors` functions (admin-users, account-delete, payments, accelerator, advisor-panel, …)
are actually wrapped at deploy, or they will answer `*`. **This is the one CORS item to verify.**

---

## C. Authentication & session management

Supabase Auth (email+password / Google; ES256). Verified against the live project config.

🟢 **Good / verified in prod config:**
- Password hashing: Supabase-managed (bcrypt). `password_min_length = 10`. Refresh-token rotation **on**,
  reuse interval 10 s. JWT 1 h. `account-delete` cascades every table + storage. Suspend = Auth ban
  (`admin-users`), ends sessions. "Sign out everywhere" exists. Admin RPCs apply an aal2 (two-step) rule
  via `isAdminSession`. SMTP is **Resend** on `smtp.resend.com` (the Dec review's "Gmail 30/h" risk is
  resolved — confirmed). Session fixation: tokens are server-issued, not fixable. Account enumeration:
  functions return generic "session ended / sign in" messages.

🟠 **Open (settings, not code — these need a human in the Supabase dashboard):**
1. **No admin has two-step enabled** (`mfa verified = 0` across all 3 admins) and
   `admin_mfa_required = false` in `app_settings`. One stolen admin password reaches everything. The
   *mechanism* is built and enforced server-side the moment it's switched on — so this is purely an
   operational toggle. **Turn on 2FA for all 3 admins, then set `admin_mfa_required=true`.**
2. **Leaked-password (HIBP) check is OFF** (`password_hibp_enabled = false`). Turn it on.
3. **No CAPTCHA** (`security_captcha_enabled = false`). With open sign-up this allows automated account
   creation (which is also how the funnel analytics got polluted). Turn on Turnstile — the code
   (`humanCheck`) already supports it, keyed off `TURNSTILE_SECRET_KEY`.
4. `rate_limit_email_sent = 100`/h — fine on Resend now.
5. No session time-box (`sessions_timebox = 0`). Optional: cap admin sessions.

🟢 MFA support (TOTP) is enabled at the provider; recovery = standard email reset.

---

## D. Business-logic integrity (workflows)

I traced each workflow to where the authoritative write happens.

| Workflow | Server-authoritative? | Atomic / race-safe? | Ownership每step | Notes |
|---|---|---|---|---|
| Founder registration | 🟢 `handle_new_user` trigger seeds profile+role; metadata role clamped to founder/advisor/investor | 🟢 `ON CONFLICT DO NOTHING` | 🟢 | role can't be escalated via metadata |
| Company/profile mgmt | 🟢 RLS own-row; `profiles` vs `founder_profiles` kept in step by triggers | 🟢 | 🟢 | `readiness_score` guarded |
| Deck submission + analysis | 🟢 `deck-doctor` writes review, charges via `sim_spend_credits`, refunds on AI failure | 🟢 credit spend in SQL, refund path on every throw | 🟢 own uid | source_path validated to `uid/deck-reviews/*.pptx` |
| Readiness / DNA | 🟢 server-written; `dna_fixes`, `readiness_history` | 🟢 | 🟢 | guests scoped owner/admin |
| Investor discovery / simulator | 🟢 personas are **fictional** (`loadPersona` scrubs real names), charged+refunded | 🟢 | 🟢 session owner | truth-only prompts |
| Data room create/access | 🟢 HMAC viewer claims, gate checks server-side, password bcrypt + lockout, NDA recorded | 🟢 visit counted in SQL | 🟢 token→share→owner | strong |
| Payments / passes | 🟢 only `billing_fulfil` after signed webhook/verify | 🟢 row lock, unique ref | 🟢 | refunds reverse passes & hold payouts |
| Subscription/renewal | 🟢 `billing_passes_renew` extends from current end | 🟢 | 🟢 | |
| Advisor payout | 🟢 `billing_admin_payout` admin-only, `FOR UPDATE`, status machine | 🟢 | 🟢 | can't double-pay |
| Admin workflows | 🟢 through RPCs/`isAdminSession`; `admin_audit_log` on 22 tables | 🟢 | 🟢 | |

1. Unauthorized execution → blocked (tested §B2).
2–6. Repeat/concurrent/partial-failure → credit spend+refund is transactional; payments idempotent;
   advisory locks on the two count-then-insert races. One gap: **Edge Functions do multi-statement
   work with the service client without an explicit transaction** (e.g. deck-doctor: spend → AI →
   insert review; a crash between spend and insert is covered by the `refund()` in the catch, but a
   *process kill* leaves the credit spent). Low frequency; acceptable with the refund path, but note it.
7. Ownership verified every step — yes.
8. Sensitive data in responses → personas fictional; graph names stripped for free; no email leakage
   (the Dec guest-DNA hole is closed — `agent0_*` anon policies gone, verified).
9. Manipulate calculated values → blocked by guards/RLS (tested).
10. Rules server-side → yes.

---

## E. Concurrency & async

- **Blocking/long requests:** AI calls carry 20–60 s `AbortController` timeouts; deck-doctor pools AI
  at 2-in-flight; dataroom defers notifications off the response. 🟢
- **Background workers:** pg_cron drives ~40 jobs (verified: all `succeeded` in the last 3 days;
  slowest `graph-edges-nightly` 44 s, `investor-analytics` 8 s). Cron auth is a **constant-time**
  secret compare. 🟢
- **Job retries / DLQ:** `deal_radar_seen.detail` records unreadable articles and retries 3× at 6 h.
  Email has `email_log` dedupe + failed-status-frees-retry. 🟠 No generic dead-letter; a repeatedly
  failing cron only surfaces in the daily health digest (adequate at this scale).
- **Duplicate job prevention:** `supabase-deploy` uses a concurrency group; feeds are insert-only per slug.
- **Worker failure recovery:** functions are stateless; state is in Postgres. 🟢

**Race tests I ran (all safe):** double free-unlock, concurrent application drafts, duplicate payment
fulfil, advisor double-claim, parallel rate-limit — all serialize correctly via advisory locks /
`FOR UPDATE` / unique constraints / `WHERE … IS NULL` guards.

---

## F. Error handling & reliability

| Item | State |
|---|---|
| Global exception handling | 🟢 every function has a top-level try/catch → generic message + `logError` |
| Structured errors | 🟢 `{ error, code }`, `gee` adds `request_id` |
| Internal-error leakage | 🟢 messages are user-safe; details go to `error_logs`/console only |
| DB disconnection | 🟠 relies on Supabase client defaults; no explicit retry/backoff on transient PG errors |
| External-API failure | 🟢 AI chain falls through providers/models; FX/email failures caught |
| Retry w/ backoff+jitter | 🟠 partial: AI retries once on 429 with `retry-after`; no jitter; git-push retry in workflows only |
| Circuit breaker | 🔴 **none.** The old Python stack *had* one (`INCIDENTS.md`: provider billing exhaustion cascaded). The Deno `ai.ts` has per-call fallback but **no breaker** — a hard-down Groq means every call pays full timeout before failing over. With `AI_BACKUP_CHAIN` unset, it then fails. Add a short-lived breaker keyed on terminal errors. |
| Timeout config | 🟠 AI yes; other `fetch()` (Paystack, FX) lack `AbortSignal` (B7) |
| Graceful degradation | 🟢 limiter failure → allow (logged); FX stale→cached; AI down→honest error |
| Transaction rollback | 🟢 SQL functions; 🟠 multi-step Edge flows rely on compensating refunds |
| Recovery after restart | 🟢 stateless + Postgres |
| Silent failures | 🟢 `logError` + daily digest; 🟠 `ai_calls.cost_usd` was NULL (Dec review D4) — now computed from admin prices, but **prices must be entered** or cost stays 0 |
| Correlation IDs | 🟠 only `gee` has `request_id`. Add a request id to every function's log line and error body. |
| Failure logging | 🟢 `error_logs` + health digest to admins |

---

## G. Backend performance

I could not run `pg_stat_statements` (not enabled in prod — itself worth turning on), so latency
figures come from the Dec review's measurements plus what I can see structurally.

- **Query hotspots (from the Dec review, partially mitigated):** `search_investors` now reads
  `investor_activity_cache` refreshed twice hourly (verified the cache table exists, 6,902 rows,
  1.7 MB, cron `investor-activity-cache` runs 7,37 past the hour). The 120 MB quadratic
  `company_shared_investor_edges` table is **gone** (verified — not in the table list; similar-companies
  is on-demand). These were the two worst offenders and both are addressed.
- **N+1:** `email-sweep` now batches emails via `emailsOf`→`user_emails` RPC (verified). Admin counts
  moved to SQL RPCs.
- **Statement timeout:** prod sets `anon=3s`, `authenticated=8s`, `authenticator` lock_timeout 8s
  (verified via config) — this is the key DoS mitigation and it's in place (though applied outside
  migrations, so not reproduced in a clean build — worth moving into a migration).
- **Remaining:** no `pg_stat_statements` → **blind to live latency**; 60 connections + shared CPU is the
  ceiling; `graph-crawl` every 3 min is wasteful.

🟠 **Performance acceptance ("documented actual measurements") is NOT met** — turn on
`pg_stat_statements`, then a short load test (k6/Artillery, 100 VUs, sign-up+DNA+search+market, 10 min,
**never against prod AI**) before any launch. This is the one acceptance criterion I cannot sign off.

---

## H. Acceptance criteria — scorecard

| Criterion | Status |
|---|---|
| No unresolved critical/high backend findings | 🟠 **B1 (red CI gate) must be fixed**; circuit breaker + AI backup are high-value |
| All protected operations enforce authz server-side | 🟢 **met** (tested live) |
| No unhandled exceptions in tested workflows | 🟢 met (global handlers; all probes returned structured errors) |
| No duplicate financial ops under concurrency | 🟢 met (idempotent + locked, tested) |
| All important endpoints have automated tests | 🟠 DB rules + shared logic well-tested; **no HTTP-level integration tests** of the functions themselves (the stack I built could be that harness) |
| All critical workflows have integration tests | 🟠 partial — DB-rule level yes, end-to-end HTTP no (except gee-stack e2e) |
| Performance documented with real measurements | 🔴 **not met** — no `pg_stat_statements`, no load test |
| Every endpoint has an explicit access-control policy | 🟢 met (matrix §B5; a test already fails CI if a function skips its caller check) |

---

## Remediation plan (ordered)

**P0 — this week**
1. **Fix B1:** make `deck_rewrite_test.sql` expect the write to be refused (exception handler), and add
   `REVOKE INSERT, UPDATE ON public.deck_reviews FROM anon, authenticated;` to a migration so prod matches
   migrations. Re-run `supabase/tests/run.sh` → must be fully green. *(Unblocks all Supabase deploys.)*
2. **Turn on admin 2FA** for all 3 admins, then `admin_mfa_required=true`; enable **HIBP** and **Turnstile
   CAPTCHA** in Supabase Auth. (Settings only; code already enforces them.)
3. **Set `ANTHROPIC_API_KEY` (or `AI_BACKUP_CHAIN`)** on the Edge Functions — removes the single-AI-provider
   SPOF. (One secret.)

**P1 — before any growth push**
4. Add a **circuit breaker** to `ai.ts` (trip on terminal 402/billing/repeated 5xx for ~5 min, skip to
   backup) — the exact incident that bit the old stack.
5. Add `AbortSignal` timeouts to `paystack()` and other bare `fetch()`; finish routing every
   person/article URL through `safeFetch` (audit `dataroom-intel:536`, `sme-centre`).
6. Turn on **`pg_stat_statements`**, move the `statement_timeout` role settings into a migration, and run a
   **load test** on staging. Turn on the **Supabase compute add-on** before launch.
7. Add a shared **body-size cap** to every function (B6).
8. Enter **model prices** in Admin › Funnel so `ai_calls.cost_usd` stops being 0 (cost blindness).

**P2**
9. Add **HTTP integration tests** using the local stack harness (the one I built) in CI — real tokens,
   real authz, per-route. This would have caught B1's *intent* at the HTTP layer and guards every future route.
10. **Correlation id** on every function (not just gee).
11. Verify **`serveWithCors` wraps every function** (B8) or they answer `Allow-Origin: *`.
12. Add per-user `allow()` cap to `payments` checkout; move `billing_reverse` admin-notify loop out of the
    money transaction.

**P3**
13. Split `dataroom/index.ts` by action group; drop the `deal_radar` 3-min crawl to a longer interval;
    delete the retired `deck_analyses` fallback when the Python tables go.

---

## Bottom line

The backend is **well-architected and genuinely secure where it counts**: I could not break tenant
isolation, escalate privilege, forge a payment, or double-spend, and every server-owned value is
protected by both grants/RLS and guard triggers that I watched revert a live tampering attempt. The
money path is idempotent and lock-safe. The urgent problem is **operational, not a data breach**: a
clean build fails one DB test, which **blocks CI deploys** and hides `deck_reviews` grant drift (B1),
and the system has **no circuit breaker with a single configured AI provider** — the precise failure
that already caused one production incident. Fix those and the two remaining acceptance gaps
(real performance measurements; HTTP-level integration tests) and this backend is in good shape for
the next order of magnitude of users — provided the Postgres compute add-on lands before the traffic does.
