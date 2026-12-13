# Gee: final audit

*12 December 2026. Branch `claude/beautiful-ride-xqi0iu`. Nothing deployed to production.*

## Recommendation: **READY FOR STAGING**

The code, database and extension are complete, and every automated suite passes on a fresh database. Production release waits on things only the owner can do, and on two checks automation can't cover. None of them is a code defect.

### Why not "ready for production" yet

| # | Blocker | Who | Notes |
|---|---------|-----|-------|
| 1 | **Which packages include Gee, and how many uses** | Owner | The brief said not to invent pricing. No package includes Gee, so every founder sees "Your current package doesn't include Gee." |
| 2 | **Privacy policy and Web Store data disclosure** | Owner | Must name what Gee reads and sends, the model provider (Groq), retention and deletion. Draft points are in `G_CHROME_WEB_STORE_CHECKLIST.md`. |
| 3 | **Chrome Web Store developer account and listing** | Owner | Account, screenshots of real pages, support contact. |
| 4 | **Real-model quality review** | Owner approves the cost, then the team runs it | All AI end-to-end runs used the local stand-in. 10–20 real funding pages should be checked with the production model chain before launch. |
| 5 | **Manual checks of Chrome's own UI** | Team | The toolbar click and `activeTab`, the right-click menu, the per-site permission prompt, and insertion on Google Forms, Typeform-style pages and WordPress (`G_TEST_REPORT.md` → Manual checks). |
| 6 | **Authorisation to deploy** | Owner | Merging to `main` deploys the migration and function to production. It is safe to deploy dark: no package includes Gee. |

"Staging" here means deploying dark to the production project, since there is no separate staging project. Then turn Gee on for one staff account (`G_DEPLOYMENT_GUIDE.md` steps 1–4).

## Test evidence (real counts)

| Suite | Result |
|-------|--------|
| Database rules (fresh database, 80 migrations) | 150 checks passed (Gee: 35) |
| Edge Function unit tests | 182 passed (Gee: 38) |
| Edge Function type checks | 31 of 31 clean |
| Gee API end-to-end (real Auth, PostgREST, Postgres, functions) | 34 passed |
| Extension unit tests | 16 passed |
| Extension in real Chromium against the stack | 14 passed |
| Frontend tsc, build, unit tests | clean, built, 129 passed |
| Secret scan | clean |

Details, coverage by category, and the 10 defects the tests found and fixed: `G_TEST_REPORT.md`.

## The brief's rules, checked

| Rule | Status | Evidence |
|------|--------|----------|
| No fake AI responses in production | ✅ | Production calls `_shared/ai.ts` only. The stand-in model is reached only via `GROQ_API_BASE` on the local stack. |
| No hardcoded subscription access | ✅ | Access is computed per request from `billing_passes` (`gee_account_state`). The panel only displays it. |
| No credentials in the extension | ✅ | Only the project URL and publishable key. The build refuses secret keys and scans its output. |
| Don't trust browser user ids or plan claims | ✅ | The identity comes from the verified token. API end-to-end test: "browser claims can't bypass the backend". |
| No cross-founder access | ✅ | Every query is scoped by user id; RLS reads only one's own rows. API end-to-end isolation test: 404 on every id route. |
| Don't invent company information | ✅ | Answers come from Vault facts only. With nothing to write from, Gee asks (no charge). Unsupported figures are flagged. |
| Founder approval before inserting or sharing | ✅ | Insert asks for confirmation; sharing needs a ticked confirmation and `confirmed: true` on the server. Both tested in the browser. |
| No automatic submission | ✅ | The content script never submits. "Submitted" needs `confirm_submitted`, enforced by a database CHECK. Tested. |
| Don't bypass third-party security | ✅ | Cross-origin frames are reported, not read. No host access at install; `activeTab` or a per-site grant. |
| Don't skip tests | ✅ | Nothing skipped. Tests that can't be automated are listed as manual checks, not counted. |
| No destructive change without migration and backup | ✅ | Additive migration with a rollback block. Deploys run after a fresh backup. |
| No production deploy without authorisation | ✅ | Nothing deployed. |
| No real secrets in docs | ✅ | Placeholders only (`extension/.env.example`). The secret scan is clean. |

## Security review summary

Full detail: `G_SECURITY_AND_PRIVACY.md`.

- **Auth:**
  - Supabase tokens are kept in extension-only storage
  - Gee sessions are bound to the token's session
  - the founder can end any sign-in
  - logout revokes the refresh token
  - suspension ends every sign-in
- **Injection.** Defended in layers:
  - fencing
  - detectors
  - code-owned decisions
  - figure checks against the Vault
  - nothing happens without the founder

  The browser test uses a model that follows planted instructions, and proves the checks catch it.
- **Limits:**
  - 60 requests a minute per user
  - 60 AI calls an hour and 300 a day
  - the platform-wide AI cap
  - 400k-character bodies
  - fields, headings and sections capped
- **Logs.** Usage and audit rows hold ids, counts and models only. Retention: 13 months, or 1 day for idempotency records.

## Known limitations (accepted for staging)

1. **Concurrent duplicates.** Two requests with the same `Idempotency-Key` sent at the same moment aren't de-duplicated. The extension sends one request per click; a database lock would close this if needed.
2. **Answer memory similarity** is word overlap within Vault categories, not semantic search. That is good enough for repeated questions; embeddings can come later if founders keep many saved answers.
3. **Rich editors** that rebuild their content can reject insertion. Gee reports it and offers Copy.
4. **Forms in cross-origin frames** aren't read, by design. Gee tells the founder to open the form in its own tab.
5. **The fit score is a transparent rule** (eligibility 50, priorities 30, documents 20), not a prediction. The panel says "It is not your chance of being funded."
6. **The opportunity summary is written by the model.** Eligibility, scores and dates are code, but the one-paragraph summary isn't checked sentence by sentence. The founder reads it beside the source page itself, which is open in the same window.

## What was built

| Area | Files |
|------|-------|
| API | `supabase/functions/gee/` (47 routes, OpenAPI at `/v1/openapi.json`) |
| Shared logic | `supabase/functions/_shared/gee/` (text, vault, opportunity, consistency, documents, memory, ai-workflows + tests) |
| Database | `supabase/migrations/20261223090000_gee_extension.sql`, `supabase/tests/gee_test.sql` |
| Local stack | `supabase/tests/gee-stack/` (up, down, gateway, mail sink, stand-in model, API e2e suite) |
| Extension | `extension/` (MV3 side panel, content scripts, build, package, unit and browser tests, fixtures) |
| CI | `.github/workflows/ci.yml`: new `extension` job (types, unit tests, build, zip) |
| Docs | `docs/G_*.md`: audit, plan, architecture, API, schema, security, AI workflows, extension, store checklist, test report, deployment, this audit |
