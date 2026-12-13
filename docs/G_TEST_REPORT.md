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
| Database rules, all files (fresh database) | `psql … < supabase/tests/*_test.sql` (CI: `supabase/tests/run.sh`) | **153 checks, 0 failed**: admin 22, billing 10, data 14, dna 10, **gee 38**, investor_agent 12, rate_limit 5, rls 27, storage 3 |
| Edge Function unit tests (all shared code) | `deno test … _shared/` | **199 passed, 0 failed** (Gee's own: 55) |
| Edge Function type checks | `deno check` on every `*/index.ts` | **31 functions, 0 errors** |
| Gee API end-to-end (real auth, database, functions) | `deno test … supabase/tests/gee-stack/e2e_test.ts` | **38 passed, 0 failed** |
| Extension unit tests (jsdom) | `cd extension && npx vitest run` | **16 passed, 0 failed** |
| Extension in real Chromium against the stack | `cd extension && node --test tests/browser/run.mjs` | **26 passed, 0 failed** |
| Extension type check, production build, zip | `npx tsc --noEmit`, `npm run package` | clean; 12 files, 162 KB |
| Frontend (unchanged by this work) | `tsc -p tsconfig.app.json`, `vite build`, `vitest run` | clean; built; **129 passed** (27 files) |
| Secret scan | `scripts/check-secrets.sh` | No secrets found |

**Total automated checks: 432, all passing.** That is 153 SQL checks, 199 Deno unit tests, 38 API end-to-end tests, 16 extension unit tests and 26 browser tests. The 129 frontend tests and 31 type checks are not included in that total.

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
  - OpenAPI lists all 47 routes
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

## Reading the founder's files and Gee in the answer box (1.0.6)

- Deno unit tests (`_shared/gee/doc_read_test.ts`, 10): a fact is kept only when its quote is on that page (or the next) of the file and every figure in it is in the quote; invented quotes, changed numbers and unknown keys are dropped; one value per file for single facts; decks are read first; facts carry "file, page N" to the founder and the model; gaps are named (no financial model, no unit economics).
- API end-to-end: a founder with only a sign-up profile (company name "paystack") and a 5-page deck: Gee reads the deck once (free, same version not re-read), keeps 6 facts and drops the stand-in model's invented revenue, says it uses the deck as the baseline, shows the profile/deck name conflict, offers both names for a "Company name" box and the deck's country for "Country of operation" (free), and writes a unit-economics answer from the deck's pricing that says there is no financial model. Also: hitting the per-minute limit never blocks signing out.
- SQL: founders see only their own read records, can't change them, and deleting a file deletes its record.
- Browser (real Chromium, page with strict CSP, no side panel open): clicking a short question shows Gee's badge and the Vault's value, inserted on one click, free; a search box gets no badge; a long question is drafted only after "Draft it (1 use)", goes in only on Insert, is counted against its limit while typing, and the same question shows the kept draft without a new use; switching Gee off in settings keeps it out of the boxes.


## The toolbar popup and adding files from Gee (1.0.7)

- Deno unit tests (`_shared/gee/file_text_test.ts`, 7): text from a PDF page by page; a damaged PDF refused; PowerPoint slides in order (slide 10 after slide 9) with entities decoded; Word page breaks; Excel visible sheets only, shared strings and numbers with float noise tidied; a zip bomb (30 MB that compresses to a few KB) refused before it is inflated; CSV quoting and semicolons; long text cut into pages.
- API end-to-end: without a package the upload is refused (402) before the file is looked at; a 3-page deck PDF is stored in the `vault` bucket and `vault_files` (section, "Pitch deck", kind, page text), read at once, free, with "file, page N" on its facts; the same file again isn't stored twice; an Excel model removes the "no financial model" gap and supplies unit economics; `GET /v1/vault/files` shows the three slots; a PowerPoint replacing the deck becomes version 2 and retires what Gee read from version 1; wrong type 415, damaged file 422, JSON instead of a file 415, another founder's file 404, unknown slot 400. The local stack gained a small Storage stand-in (`gateway.mjs`).
- Browser (real Chromium): the toolbar icon opens the popup, never the panel; the popup says Gee is in this site's answer boxes, shows the deck as Gee's base, adds a CSV financial model through the real file chooser and shows it read, at no Gee use; "Open the full Gee panel" hands the panel this tab; without a package Add is disabled with the reason. The suite now closes each test's pages after it.

## Updating Gee while pages are open (1.0.8)

After an update, Chrome leaves the old copy of Gee in pages that were already open, cut off from the extension; in 1.0.7 that copy's card stuck on "Gee is looking in your Vault…". Now the cut-off copy removes itself (and its card says "Gee was updated. Reload this page"), the updated Gee is put into open tabs of allowed sites at once, and a new copy tells any old one to step aside. Browser test: the in-box copy leaves on "gee:retire", stays out, and a new injection works straight away (26 browser tests; the existing draft test timed out once in four full runs).

## Writing from all the founder's files; forms in the popup (1.0.9)

- Deno unit tests (`_shared/gee/knowledge_test.ts`, 7): the traction page ranks above the team page for a traction question; help text decides a one-word label; a broad question leans on the deck's opening pages over a registry extract; excerpts stay inside their size cap; filler sentences are flagged and placeholders aren't; plus `pickDocsToRead` reads any file with text.
- API end-to-end (39): a website spreadsheet with no page text is read from storage and gives unit economics; a CR12 is read and gives the team; a scanned letter is named in the gaps; "Raising" with help text gets the deck's amount, free; "Description" can be drafted and names its pages; a profile that names another company is left out and the founder is told; a filler sentence gets `not_in_vault`. An opportunity check isn't charged again because Gee read another file in between.
- Browser (28): the popup offers "Allow Gee in the 127.0.0.2:4182 form" for a form framed from a site Gee hasn't been given (and ignores a 1-pixel frame); a short box with no ready answer offers "Write it (1 use)" and names the pages, at no use until clicked.

## Scans, every file type, answer shape and wording (1.1.0)

- Deno unit tests (230 in `_shared/`): letter-spaced headings joined ("SIGNED CUSTOMERS", "UNIT ECONOMICS", "PARTNERSHIP AGREEMENT") and normal text left alone; a letter-spaced deck page still backs a quote; a long file is read in parts; gaps don't call the team or traction missing when the pages cover them; JPEG pages found inside a scanned PDF in order; OpenDocument text, sheets and slides, RTF, HTML and TSV read; old .doc refused with the format to save as; long sheets split into pages; the box's instructions give the shape ("Two to three lines" → 2 to 3 sentences, "3-5 bullet points", "In one sentence", "Tagline"), shape problems found and forced without inventing; spec-list sentences detected.
- API end-to-end (42): a scanned LOI is read with OCR in the background (the website's page image for page 1, the JPEG inside the PDF for page 2), then read into a quoted traction fact; a photo added from the extension is read the same way; an old .doc is refused with what to do; "In one sentence" gives one sentence and "3-5 bullet points" gives bullets; a file read by an older reader is read again exactly once; a form question ("Location – Where is the company based?") isn't scored as an eligibility rule; a scan Gee can't read is named after the attempt.
- Browser (29): the popup names a form framed from a site Gee may not enter and offers to allow it; for a form Gee may already enter, it says Gee is ready there, asks for nothing, and Gee appears in that form's answer box.
