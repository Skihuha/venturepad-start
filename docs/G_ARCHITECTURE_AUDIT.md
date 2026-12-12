# Gee browser extension: architecture audit of the existing platform

*2026-12-12. Inspected from the code in this repository, not from older docs.*

The brief calls the product "G". The product's mascot was renamed **Gee** in December 2026
and `CLAUDE.md` requires that spelling in anything people read, so the extension ships as
**Gee by VenturePrep**. Code names use `gee` (`gee-*` tables, the `gee` Edge Function,
`extension/`).

## 1. Existing architecture (what actually runs)

| Layer | What exists | Evidence |
|---|---|---|
| Web app | React 18 + TypeScript + Vite, Tailwind with HSL tokens, shadcn/ui, TanStack Query, Zustand | `frontend/` |
| Primary backend | **Supabase**: Postgres 15 with RLS, Auth, Storage, Deno Edge Functions (30 functions) | `supabase/functions/*`, `supabase/migrations/*` (79 files) |
| Legacy backend | FastAPI on Render, `HTTPBearer` (not `OAuth2PasswordBearer`). No live screen calls it; `CLAUDE.md` forbids new calls | `backend/app/auth.py` |
| Browser → API | `apiClient` maps old REST paths to Supabase tables or functions (`lib/cloud-routes.ts`). Edge Functions answer `{ error, code }` | `frontend/src/lib/api-client.ts` |
| Auth | Supabase Auth: email OTP and Google. ES256 user JWTs (1 hour) and rotating refresh tokens. Functions that check the user run with `verify_jwt = false` and call `auth.getUser()`. Suspension uses Auth's ban (`admin-users`) | `supabase/config.toml`, `functions/admin-users` |
| Billing | Paystack (M-Pesa and card) in KES. **One-off packages, not renewing subscriptions.** `billing_products` (price list with `allowances` JSON) → `billing_payments` → `billing_passes` (valid `starts_at`–`ends_at`, `allowances`, `used`) → `billing_usage`. `billing_take()` draws one unit; `sim_refund_credits()` gives a failed call back; `billing_reverse()` ends a pass on refund or chargeback; new users get a 7-day `welcome` pass | `20261212090000_billing_packages.sql`, `20261220093000_refunds_disputes.sql`, `functions/payments` |
| Founder Vault: facts | `vault_identity` (one row per user): `profile` JSON (startup_name, sector, stage, country, full_name) and `dna` JSON (problem, solution, target_market, business_model, traction, revenue_monthly, team, fundraising_ask_usd, use_of_funds, geography). `founder_profiles` holds sector, stage, country, founder_type, business_model, traction_summary, target_raise_usd, monthly_revenue_range, funding_raised_range, operating_countries, website | `pages/ProjectKnowledgePage.tsx` `IdentityPanel`, `legacy_app_tables.sql` |
| Founder Vault: documents | `vault_files` (private `vault` bucket, path `<uid>/…`), versions (`vault_file_versions`), page text with a generated `tsvector` and GIN index (`vault_file_pages`), OCR status for scanned pages (`ocr_status`, `low_text_pages`), render pipeline | `dataroom_platform.sql`, `dataroom_v2.sql`, `dataroom_v3.sql` |
| Data Room | Rooms (`dataroom_rooms`, `dataroom_room_items`). Links (`dataroom_shares`): 128-bit random token, expiry, on/off switch, bcrypt password (hashed by trigger), download switch, NDA, email check, allow/block domains. View logs (`dataroom_views`, `dataroom_page_views`, `dataroom_access_attempts`). The public viewer (`dataroom` function, `/?d=<token>`) enforces `is_active` and `expires_at` server-side on every request | `functions/dataroom/index.ts:151` |
| AI | `_shared/ai.ts`: `aiChain(chain, messages, {json})` tries `provider:model` in turn (Groq, Lovable, Anthropic). `chainFromEnv` overrides it; `AI_DAILY_CALLS` is the app-wide budget. Only `GROQ_API_KEY` is set | `_shared/ai.ts`, `_shared/rate-limit.ts` |
| Limits and logs | `allow()` / `daily()` rate limits (DB-backed), `logError()` → `error_log`, `admin_audit_log` | `_shared/rate-limit.ts`, `_shared/error-log.ts` |
| Tests | Deno unit tests per `_shared/*_test.ts`; SQL rule tests in `supabase/tests/*_test.sql` (Docker); Vitest; Playwright smoke | `CLAUDE.md` "Checks before pushing" |
| Deploy | Vercel builds `main`; `supabase-deploy.yml` pushes migrations and functions after tests and a backup | `.github/workflows/` |

## 2. Reusable services

- **Auth**: Supabase accounts, OTP and sessions. The extension signs in with the same accounts. No second user table.
- **Billing**: passes and `billing_take` become the entitlement engine. A new allowance unit `gee` sits beside `deck`, `meeting` and `investor`.
- **Vault facts**: `vault_identity` and `founder_profiles` are the company profile.
- **Vault documents** and their **OCR'd page text**, plus full-text search, feed document intelligence and narrative retrieval.
- **Data Room**: rooms, links, revocation, expiry, passwords and access logs are reused as they are. Recipients use the existing viewer.
- **AI**: `aiChain` and `chainFromEnv`; budget enforcement; JSON mode.
- **Rate limiting, error logging, the Nairobi-day helper** (`_shared/tz.ts`).
- **Brand**: the Gee artwork (`public/brand/g/*.svg`, app icon PNGs) and the colour tokens in `frontend/src/index.css`.

## 3. Missing infrastructure

1. A way to revoke an extension sign-in on its own: a server-side extension session table bound to the Auth session id.
2. A G entitlement: no product contains it, and there is no account-state function covering suspended, expired and no-entitlement accounts.
3. **Provenance for Vault facts.** `vault_identity` has no per-field source, date or verification status, and conflicts (for example two revenue figures) can't be recorded. Needed: a fact ledger.
4. Opportunity, application, question, answer and approved-answer (memory) storage.
5. Usage and cost records per G call; a G audit log; idempotency keys.
6. A browser extension (none exists) and a page-reading, field-detection and insertion engine.
7. A function that searches a founder's own page text from a service context (RLS can't be used there).

## 4. Integration opportunities

- Data Room links that Gee creates are ordinary `dataroom_shares` rows, so they appear in Founder Vault → Links, and are logged and revocable there as well.
- Applications Gee tracks can later appear on Home next to funding-call deadlines.
- Facts the founder adds in the extension go into the same fact ledger the website can show.
- Founder DNA's `vault_identity.dna` fields are reused directly.

## 5. Technical limitations

- **No renewing subscriptions.** Passes are one-off and time-limited. "Cancelled but within paid period" maps to "an active pass": nothing renews, so every pass behaves like a cancelled subscription that is still paid up. "Expired" means every pass has ended. A refunded or charged-back pass ends immediately (`billing_reverse`).
- **No pgvector** in the project, and no embedding provider key (only Groq, which has no embeddings API). Retrieval is structured lookup for facts plus Postgres full-text search (`tsvector`) for narrative and documents. pgvector is the upgrade path once an embedding key exists.
- **Edge Functions** have a wall-clock limit (about 150 s), so a long analysis must stay inside one model call of under about 25 s.
- The **Data Room token is stored in plain text** (an existing design; the viewer looks links up by token). It is 128-bit random and RLS-protected, but not hashed at rest.
- **The Chrome extension can't read cross-origin iframes** without broad host permissions. Gee reports them instead of reading them.
- **Docker Hub is rate-limited** in this build environment, so the Docker-based SQL test runner couldn't pull its image. A local Postgres 16 stack is used instead (see `G_TEST_REPORT.md`).

## 6. Security concerns found

- Edge Functions use the service-role key, so **ownership must be enforced in code**, not only by RLS. Gee's data layer adds `user_id = <verified uid>` to every query, and tests try cross-account IDs.
- The Data Room token is not hashed at rest (see section 5).
- Supabase access tokens stay valid until they expire (up to 1 hour) after a ban or sign-out. Gee checks the extension session and the ban on every request, so revocation takes effect immediately for Gee.
- Webpage text is untrusted, so prompt injection is possible. Gee fences the text, never gives the model other founders' data, and checks every number in an answer against the Vault.

## 7. Recommended architecture

```
Chrome extension (MV3, side panel, React)
  ├─ supabase-js Auth (email code) ── Supabase Auth (existing)
  ├─ content script, injected only on request: page reader, field finder, inserter
  └─ HTTPS → Edge Function `gee` (/functions/v1/gee/v1/...)
        ├─ authenticate (auth.getUser) → extension session check → account state (ban, pass)
        ├─ entitlement policy per route (read and delete stay open; AI and new shares need `gee`)
        ├─ cores in _shared/gee/*.ts (pure, unit tested)
        │    vault retrieval + provenance + conflicts │ opportunity analyst │ question reader
        │    answer generator │ limit optimiser │ consistency checker │ document analyst │ memory
        ├─ aiChain (existing) with JSON output, validation, retry
        └─ Postgres: gee_* tables + existing vault_*, dataroom_*, billing_*
```

One Edge Function with a router, not microservices. The legacy FastAPI is left alone, as `CLAUDE.md` requires.

## 8. Implementation sequence

See `G_IMPLEMENTATION_PLAN.md`. In short: migration and SQL tests → cores and Deno tests → the `gee` function → local stack end-to-end tests → extension (auth, reader, insertion, UI) → browser tests → docs and final audit.

## 9. Database changes

One additive migration, `20261223090000_gee_extension.sql`. It adds new `gee_*` tables, RPCs `gee_account_state`, `gee_take`, `gee_search_pages` and `gee_purge_idempotency`, and a `billing_unit` entry for the `gee` features. Nothing existing is dropped or rewritten. Rollback steps are at the top of the file. See `G_DATABASE_SCHEMA.md`.

## 10. Dependencies and external services

| Need | Status |
|---|---|
| Supabase project, Auth and Storage | Exists |
| `GROQ_API_KEY` | Set in production (per `CLAUDE.md`) |
| **Which packages include Gee, and how many uses** | **Owner decision.** No product contains `gee`; the brief forbids inventing pricing. Until an admin adds `"gee": N` to a product's `allowances`, nobody is entitled |
| Chrome Web Store developer account (US$5 one-off) | Human action |
| Privacy policy page covering the extension | Human action (draft in `G_SECURITY_AND_PRIVACY.md`) |
| Malware scanning of uploads | Not available in the stack. Gee never uploads files, and uploads stay on the website's existing flow |
