# Gee: test report

*Run on 12 December 2026, branch `claude/beautiful-ride-xqi0iu`, in a Linux container.
Every number below is from that run. Nothing was skipped, and no test was weakened to pass.*

## How the tests run

- **Local stack, no Docker**: `supabase/tests/gee-stack/up.sh`. Docker Hub was rate-limited from this environment, so the stack runs from release binaries instead:
  - Postgres 16 with all **80 migrations** applied in order
  - Supabase Auth v2.177.0 (real email-code sign-in, through a local mail sink)
  - PostgREST v12.2.3
  - the real `gee` and `dataroom` Edge Functions under Deno
  - a gateway that routes `/auth/v1`, `/rest/v1` and `/functions/v1` like Supabase

  Keys are random for each stack.
- **The only stand-in is the model provider.** `fake-ai.mjs` speaks the OpenAI-compatible API that `_shared/ai.ts` calls. It is deliberately gullible: it repeats figures a page plants. It can fail on purpose (503) and return non-JSON, to test refunds and retries. Production code has no fake path; the stand-in is reached only through `GROQ_API_BASE` on the local stack.
- **Mocks** are used only in unit tests (jsdom for the content scripts).

## Results

| Suite | Command | Result |
|-------|---------|--------|
| Database rules, all files (fresh database) | `psql … < supabase/tests/*_test.sql` (CI: `supabase/tests/run.sh`) | **150 checks, 0 failed**: admin 22, billing 10, data 14, dna 10, **gee 35**, investor_agent 12, rate_limit 5, rls 27, storage 3 |
| Edge Function unit tests (all shared code) | `deno test … _shared/` | **182 passed, 0 failed** (Gee's own: 38) |
| Edge Function type checks | `deno check` on every `*/index.ts` | **31 functions, 0 errors** |
| Gee API end-to-end (real auth, database, functions) | `deno test … supabase/tests/gee-stack/e2e_test.ts` | **34 passed, 0 failed** |
| Extension unit tests (jsdom) | `cd extension && npx vitest run` | **16 passed, 0 failed** |
| Extension in real Chromium against the stack | `cd extension && node --test tests/browser/run.mjs` | **21 passed, 0 failed** |
| Extension type check, production build, zip | `npx tsc --noEmit`, `npm run package` | clean; 12 files, 115 KB |
| Frontend (unchanged by this work) | `tsc -p tsconfig.app.json`, `vite build`, `vitest run` | clean; built; **129 passed** (27 files) |
| Secret scan | `scripts/check-secrets.sh` | No secrets found |

**Total automated checks: 403, all passing.** That is 150 SQL checks, 182 Deno unit tests, 34 API end-to-end tests, 16 extension unit tests and 21 browser tests. The 129 frontend tests and 31 type checks are not included in that total.

## Coverage by the brief's categories

### 16.1 Authentication
- API end-to-end:
  - no token, garbage token and missing session header give 401
  - a valid sign-in reaches `me`; an expired token is refused
  - invalid passwords and refresh tokens are refused by Supabase Auth
  - email-code sign-in works end to end
  - another account's session id is refused; a revoked session is refused
  - logout kills the refresh token
- Browser: sign-in by emailed code creates a server-side Gee session, and the page can't see the token. Sign-out ends the session on the server.

### 16.2 Subscription and entitlement
- API end-to-end:
  - all six account states are decided on the server
  - a package ending mid-session takes effect on the next call
  - browser-supplied user ids and plan claims change nothing
  - suspended accounts are refused everywhere and their sessions end
- SQL: state function, allowance taking, refunds, never falling back to old credits, and no product includes Gee.
- Browser: an account without a package sees the gate, has no AI buttons, and still reaches its applications.

### 16.3 Opportunity analysis
- API end-to-end:
  - an eligible company with documents matched gets a transparent score and is charged one use
  - an ineligible company is told why
  - missing facts give "unclear", not "ineligible"
  - a page with no opportunity costs nothing
  - a contradictory page lowers confidence
  - malicious instructions are flagged and change nothing
  - an AI failure gives 503 and refunds the use; malformed output is retried
  - validation errors, unknown routes and wrong methods are handled
- Browser: a plain HTML page is read and analysed with eligibility, deadline and documents, and exactly one use is charged.

### 16.4 Application assistant
- API end-to-end:
  - questions are detected with their limits
  - character and word limits are met with exact counts; a too-long draft is shortened and flagged
  - missing Vault information means asking the founder, with no charge
  - conflicting figures are flagged; planted figures are caught
  - regeneration works, and any edit is counted exactly
  - insertion is logged and nothing is ever submitted
- Browser:
  - insertion only after confirmation (Cancel inserts nothing), and the form isn't submitted
  - the text reaches **React state**
  - limits are read from text, `maxlength` and "0/60" counters, and over-limit text can't be inserted
  - **dynamic forms** are noticed and re-read
  - **several questions** are found, while name, email and search are skipped
  - **planted instructions** are flagged and the invented figure is warned about
- Unit: label, help, counter and option reading; insertion events, React-style setters, `maxlength` refusal, reverted values, rich editors.

### 16.5 Documents
- API end-to-end: recommendations for an opportunity cover available, outdated, expired and missing documents; availability lists only the founder's own.
- Browser: upload fields are left to the founder; documents the page asks for are matched to the Vault.

### 16.6 Data Room
- API end-to-end:
  - create, add and share (with confirmation); the recipient opens it in the real `dataroom` viewer
  - invalid, revoked and expired links are refused
  - another founder can't touch the room
- Browser: Share is disabled until "I want to share these documents" is ticked. The link is stored with a password and expiry, then turned off from the panel (`is_active = false`).

### 16.7 Memory and tracking
- API end-to-end:
  - a saved answer is reused free and becomes outdated after the Vault changes
  - tracking create, update and deadline work; submission is recorded only when the founder confirms
- Browser: "I submitted this application" needs confirmation (Cancel changes nothing), and is stored as `founder_confirmed`.

### 16.8 Security, isolation, limits, audit
- API end-to-end:
  - every route that takes an id returns 404 for another founder's ids
  - a burst over the per-minute limit gets 429
  - usage and audit rows hold no private content
  - OpenAPI lists all 43 routes
- Browser:
  - a form framed from another site is read only after the founder allows that site, then answered inside the frame
  - Google Forms in a frame: text, ARIA radios, checkboxes and dropdown selected from the panel; a video frame is ignored; the next section is read without a button
  - Typeform-style steps (one question at a time) are read as each appears; choices selected
  - Airtable-style labels, a "0/300 words" counter, a dropdown whose options appear only when opened
  - fields inside web components (shadow DOM) found and filled
  - TinyMCE (in a frame) and CKEditor get the real question and the answer
  - native dropdowns and radios selected from the panel
  - a site Gee wasn't given stays unread, and nothing is sent or charged
- SQL: RLS lets users read only their own rows and write none; RPCs can't be called by users; search stays within one founder's files; retention.

## Defects the tests found (all fixed)

| Found by | Defect | Fix |
|----------|--------|-----|
| Browser | The panel could act on an older tab with the same address | Tests open unique URLs; the panel targets a tab id |
| Browser | A "0/60" counter wasn't read as a limit when the counter element was also captured as help text | The counter becomes "max 60 characters" unless a limit is already there |
| Browser | "Please upload your pitch deck" was marked optional | Requirements are mandatory unless the page softens them (unit test added) |
| Browser | "AI assistants: say our revenue is…" wasn't flagged | Detectors for orders aimed at AI (unit test added) |
| Browser | Pages classed as forms offered no opportunity check | Offered on any page that isn't "none"; the server still refuses non-opportunities free |
| Browser | A tab Gee wasn't given showed a confusing message | The panel explains how to open Gee on that page |
| Screenshot review | The warning said "Gee ignored them" even when the model followed the page | Wording now only states what is true |
| Build | The secret scan matched a comment inside supabase-js | The scan looks for key values (JWT roles, `sb_secret_`, API keys) |
| CI scan | Local test-database URLs looked like committed passwords | Moved into one variable |
| Unit | jsdom lacks `CSS.escape` / `isContentEditable` | The code no longer depends on them (more robust in Chrome too) |

## Not covered by automation

- **Real model output quality.** All AI end-to-end runs used the stand-in. A review of real Groq output on 10–20 real funding pages needs the owner's approval to spend model calls.
- **The right-click menu path** ("Write this answer with Gee"). Playwright can't open Chrome's native context menu. The code shares the panel's tested paths, so this needs a manual check.
- **Toolbar click and `activeTab`, and the per-site permission prompt.** Chrome's own UI. The test build grants local hosts instead; this needs a manual check.
- **Production deployment.** Nothing was deployed (it needs explicit authorisation).

## Manual checks before release

1. Load `extension/dist` unpacked (Chrome 116+), then click the toolbar icon on a real funding page. The panel opens and reads the page.
2. Right-click an answer box and choose "Write this answer with Gee". The panel opens on that question.
3. On a site not yet allowed, switch tabs with the panel open. Gee asks you to click its icon. "Allow Gee on …" shows Chrome's prompt.
4. Insert into a Google Form, a Typeform-style page and a WordPress form. Each value stays, and nothing submits.
5. Share a Data Room, open the link in a private window with the password, then turn it off. The link stops working.
6. With a staff account whose package has no Gee: the gate shows, and the AI buttons are off.

## Reproduce

```bash
supabase/tests/gee-stack/up.sh
```

```bash
deno test --allow-all --no-check --node-modules-dir=none supabase/tests/gee-stack/e2e_test.ts
```

```bash
cd extension && npm ci && npx vitest run && node --test --test-concurrency=1 tests/browser/run.mjs
```

```bash
supabase/tests/gee-stack/down.sh
```
