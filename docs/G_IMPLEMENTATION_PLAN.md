# Gee browser extension: implementation plan

Each task lists what it depends on and how we know it is done. Status is kept current in
`G_FINAL_AUDIT.md`.

| # | Task | Depends on | Acceptance criteria |
|---|---|---|---|
| P0 | Audit | none | `G_ARCHITECTURE_AUDIT.md` lists what exists, what's reused and what's missing |
| P1.1 | Migration `gee_extension.sql`: tables, RLS, RPCs | P0 | Applies on a clean DB after all 79 migrations; applies twice without error; rollback block documented |
| P1.2 | SQL rule tests `supabase/tests/gee_test.sql` | P1.1 | Users can read only their own `gee_*` rows and can't write any. `gee_account_state` reports every state. `gee_take` draws only from passes with `gee` and never from old credits. Users can't call the RPCs |
| P2.1 | Account state and entitlement policy (`_shared/gee/entitlement.ts`) | P1.1 | Unit tests for 8 account states × open, premium and usage routes |
| P2.2 | Extension sessions: register, check, list, revoke, log out | P1.1 | A revoked or logged-out session gets 401 `session_revoked` on its next call (e2e) |
| P3 | Vault retrieval (`vault.ts`): facts with provenance, conflicts, categories, full-text search | P1.1 | Conflicting revenue figures are flagged, not chosen. Missing facts are listed. Another founder's data never appears (e2e) |
| P4 | Opportunity analyst (`opportunity.ts`): page cleaning, injection fencing, criteria extraction (AI), deterministic eligibility comparison, fit score with reasons | P3 | Eligible, ineligible and unknown are told apart by code; the score has its reasons; no success probability |
| P5 | Question reader, answer generator, limit optimiser, consistency checker | P3 | Counts are exact in code. Over-limit answers are trimmed or flagged. Numbers not in the Vault are flagged. Missing facts are asked for, not invented |
| P6 | Edge Function `gee`: router, validation, errors, request ids, rate limits, usage, audit, idempotency, OpenAPI | P2–P5 | `deno check` clean; every route in `G_API_REFERENCE.md` answers; e2e suite passes on the local stack |
| P7 | Extension foundation: MV3, side panel, auth (email code), entitlement screens | P6 | `npm run build` gives a loadable extension; Playwright loads it and the side panel renders |
| P8 | Page reader and field detection (`extension/src/content/*`) | P7 | Unit tests (jsdom) and browser tests on 7 fixtures: plain HTML, React, dynamic, limits, many questions, uploads, cross-origin iframe |
| P9 | Insertion with framework events and read-back check | P8 | React-controlled input keeps the inserted text after re-render; nothing is ever submitted |
| P10 | Document intelligence: requirement parsing, Vault matching, expiry and age checks | P3 | Unit tests: available, missing, expired, wrong type; e2e recommends the founder's own files only |
| P11 | Data Room from the extension: create room, add documents, share (expiry, password, download), revoke, logs | P6 | e2e: the link works in the real `dataroom` viewer logic; revoked or expired links are refused; another founder's files are refused |
| P12 | Memory and tracking: save, search, reuse with staleness, status changes, submission only on founder confirmation | P6 | e2e covers each; cross-account ids return 404 |
| P13 | Security pass, docs, production build, Web Store checklist, final audit | all | `G_FINAL_AUDIT.md` with real test counts and a release recommendation |

## Decisions made without asking (documented assumptions)

1. **Backend is a Supabase Edge Function**, not FastAPI. The FastAPI service is legacy and `CLAUDE.md` forbids new calls to it. Paths keep the brief's shape under `/functions/v1/gee/v1/...`.
2. **Login goes through Supabase Auth directly** (email code), so `/auth/login` and `/auth/refresh` are handled by Supabase's own token endpoints. `gee` adds session registration, `me`, `status`, the session list, revoke and logout.
3. **Entitlement means an active billing pass with a `gee` allowance.** Each AI operation uses one unit; reading, deleting, status changes and revoking links never do.
4. **Company = founder account.** The platform has one company per founder (`founder_profiles.user_id`), so `company_id` is the user id.
5. **No embeddings yet.** Structured facts plus Postgres full-text search.
6. **Opportunity analysis and answers cost one `gee` unit each.** Detection, validation, document matching on already-analysed pages, memory search and data-room actions cost nothing but still need the entitlement (except reads, revoke and delete).
