# Gee extension and the agents: product and engineering review

*15 December 2026. Two lenses: a product manager deciding what gets this to market, and a
senior engineer deciding what is safe to ship. Every finding names the file it comes from.
Nothing here is built yet: this is a menu. Pick by ID (for example "G-P1, G-S2, A-E1").*

**Legend.** Impact: 🔴 blocks launch · 🟠 high · 🟡 medium · 🟢 nice to have.
Effort: **S** = under a day · **M** = 2–5 days · **L** = 1–3 weeks.

---

## 0. The short version

**Gee extension.** The engineering is better than most v1 extensions I have seen. Permissions
are minimal, tokens never reach the page, every call is checked on the server, Gee never
submits a form, and the tests are real. **It cannot reach a single user today**, though:

- no package includes Gee (`entitlement.ts`, so every founder is told "doesn't include Gee");
- it isn't on the Chrome Web Store;
- the web app never mentions it;
- most of our founders are on phones, where Chrome extensions don't run.

The main risk now is the go-to-market, not the code.

**Agents** (Founder DNA, Deck Doctor, Pitch Simulator, Investor Match, Deal Room). Each one is
strong on its own, and the shared logic is tested. But they don't share one picture of the
founder. The Simulator still reads the deck table of the retired Python API, so it never sees
Deck Doctor's results. Gee's fact ledger isn't used by any agent. The agents that read
third-party web pages have none of the prompt-injection guards that Gee has.

---

## 1. Gee extension today

### What it is

| Part | Where | What it does |
|------|-------|--------------|
| Toolbar popup (default) | `extension/src/panel/popup.tsx` | Gee on this site, the founder's files, "Allow on this site", open the full panel |
| Side panel | `src/panel/App.tsx`, `views/` (ThisPage, AnswerCard, Applications, Files, DataRoom, Account) | Reads an opportunity, fit score, drafts answers, tracks applications, builds data rooms |
| In-box helper | `src/content/inline.ts` | A Gee badge in the answer box the founder clicks into. Short fields: the Vault value right away (free). Long fields: a saved answer, or Draft (1 use). Live word and character counter |
| Page reader | `src/content/reader.ts`, `fields.ts` | Visible text, sections, form fields (shadow DOM, ARIA widgets, same-origin frames), embedded form frames |
| Insertion | `src/content/insert.ts` | Native value setter + input events (React, Vue and Angular see it), rich editors, ARIA dropdowns and radios. Reads back the value to confirm. Never submits |
| Service worker | `src/background/sw.ts` | Right-click "Write this answer with Gee", Google sign-in, all API calls for the in-box helper, registers the content script on allowed sites |
| API | `supabase/functions/gee/` (47 routes, 1,274-line `handlers.ts`) | Auth sessions, entitlement, analyse, detect, suggest, generate, validate, memory, documents, data rooms, tracking, Vault upload and read |
| Shared logic | `supabase/functions/_shared/gee/` | Facts ledger with provenance, document reading (PDF, PPTX, DOCX, XLSX, CSV), page search, unsupported-sentence check, fit rules, injection signals |

### How it gets data

1. **From the page.** Only after a click: `activeTab` (toolbar, shortcut, right-click), a
   per-site grant, or one of the 10 form builders granted at install. The snapshot holds up to
   60k characters of text, 60 sections and 150 fields. The server caps the body at 400k.
2. **From the founder.** `founder_profiles`, `vault_identity`, `gee_facts` (the ledger: file,
   page, quote), `vault_files` plus page text, and saved answers. All are read on the server
   with the service role and scoped to `ctx.uid`.
3. **To the model.** Groq only (`gpt-oss-120b → 20b → qwen`, `GEE_CHAIN`). It gets the relevant
   facts, excerpts, the fenced page text and the question.
4. **Back to the page.** Only text the founder clicked Insert on.

---

## 2. Gee: strengths (keep these)

1. **Least privilege, done properly.** No `<all_urls>`. `optional_host_permissions` per site.
   A strict extension CSP with `connect-src` limited to our API. The build refuses secret keys
   and scans its own output for them (`scripts/build.mjs:43,113`).
2. **Token isolation.** The content script never holds a token. The page talks to the service
   worker, which talks to the API. Each extension sign-in is a `gee_sessions` row tied to the
   Auth session (`session_mismatch`). It can be revoked per device, and suspending an account
   ends every sign-in.
3. **The server decides everything.** Billing state comes from `gee_account_state`. Routes are
   classed open, premium or metered. "Open" routes (read, delete, revoke a link) work even when
   a package has lapsed. That is the right call for trust.
4. **The UI is safe from the page.** The helper lives in a closed shadow root on a
   CSSOM-styled host, so the page's CSS and scripts can't read or restyle Gee's suggestions.
5. **Honesty is built in.** Answers come from Vault facts with sources. Missing facts become
   `[placeholders]`. Unsupported figures are flagged. The fit score says what it rests on and
   that it isn't a prediction. A use is never spent without a click. A failed AI call is
   refunded.
6. **Real tests.** Unit tests, an API end-to-end suite on a real local stack, and browser tests
   in real Chromium against fixtures (Google Forms, Typeform, Airtable, shadow DOM, React, an
   injection page).
7. **Production habits.** Request ids, idempotency keys, timeouts, retries on reads only,
   paging, audit rows with ids only, retention.

---

## 3. Gee: vulnerabilities

| ID | Impact | Finding | Fix | Effort |
|----|--------|---------|-----|--------|
| **G-S1** | 🟠 | **The question label goes to the model unfenced.** `ai-workflows.ts:122` sends `QUESTION: ${p.question}` raw. The page controls the label, and it can be up to 2,000 characters (`schemas.ts:35`). Help text, page text and documents are all fenced; the question isn't. A form can put instructions in a label. | Fence the question and cap it at about 300 characters for the prompt. Run `injectionSignals` on it too. Add a browser fixture with an injected label. | S |
| **G-S2** | 🟠 | **Look-alike "grant" forms.** Anyone can make an Airtable, Typeform or Google Form, and those sites are granted at install. A fake "Apply to our fund" form with a field labelled "Monthly revenue" gets the founder's real figure offered right away (`inline.ts:215` opens the card on focus). The page can't read the card. But the founder is one click from handing private numbers to a stranger, and phishing funders are a real problem in our market. | (a) Show the destination ("Insert into a form on airtable.com, made by …") on the Insert button. (b) A **funder check**: match the page and form owner against our `opportunities` and `investors` data, show "Known funder" or "Gee doesn't know this funder", and offer the auto-open only on known ones. (c) Auto-open only after a real user focus (`isTrusted` pointer or key), never a scripted `.focus()`. | M |
| **G-S3** | 🟡 | **Overlay or clickjacking.** Gee's layer is `position: fixed; z-index: 2147483646/7`. A hostile page can put its own element above it, or draw a fake Gee card. | Render the badge and card in the browser's **top layer** (`popover="manual"` + `showPopover()`, Chrome 114+; our minimum is 116). Nothing on the page can sit above it. | S |
| **G-S4** | 🟡 | **Docs and manifest disagree.** `G_SECURITY_AND_PRIVACY.md:9` and the Web Store checklist say "no content script in the manifest, no host access at install". Since 1.0.9 the manifest grants 10 form-builder sites at install and declares a content script in all their frames (`build.mjs:85–104`). The Web Store disclosure and privacy policy must match what ships. It also adds an install warning ("Read and change your data on airtable.com, …"), which lowers installs. | Choose one: keep the grants and update the docs and disclosure, or go back to optional grants with a one-tap prompt the first time a form site is seen. I'd keep them and fix the docs. | S |
| **G-S5** | 🟡 | **`innerHTML` in the content script.** `inline.ts:229,262,330` build markup with `innerHTML` + `esc()`. That's safe today, but one forgotten `esc()` on page or server text is XSS inside the extension's isolated world. That world can reach `chrome.storage.local`, which holds the refresh token. | Build nodes with `textContent` only and add a lint rule that bans `innerHTML` in `src/content`. Also check whether our minimum Chrome lets us keep tokens out of the content scripts' reach (`storage.setAccessLevel`). If not, keep the refresh token in the worker only. | S |
| **G-S6** | 🟢 | **Duplicate requests sent at the same moment** aren't de-duplicated (known, `http.ts:79`). A double-click race can charge twice before the stored response exists. | Insert a "pending" idempotency row first (the unique key is the lock), then run the request. | S |
| **G-S7** | 🟢 | **CORS `*`** on the API. Bearer auth means it can't be used for CSRF, but nothing needs `*`. | Allow `chrome-extension://<store id>` and `<dev id>` only. | S |
| **G-S8** | 🟢 | **A stray file that fetches a third-party site.** `extension/chk-tmp.mjs` loads `naiban.co/apply` with Playwright. It's a leftover debug script, committed. | Delete it. | S |
| **G-S9** | 🟡 | **The model provider's data terms.** Groq gets founder facts and document excerpts. Its retention and training terms aren't in a privacy policy yet (final audit, blocker 2). | Name Groq in the policy, confirm its zero-retention or no-training terms, and add a second provider (G-E6). | S (owner) |

---

## 4. Gee: what we can do better (engineering)

| ID | Impact | Suggestion | Effort |
|----|--------|-----------|--------|
| **G-E1** | 🟠 | **Version handshake.** An older extension on a newer server, or the reverse, only shows "isn't live yet" (`api.ts:408`). Add `min_extension_version` and `latest` to `/v1/auth/me`. The panel then shows "Update Gee", and the server can refuse old builds with known bugs. | S |
| **G-E2** | 🟠 | **Crash and error reporting from the extension.** Today a failure in a founder's browser is invisible. Send error code, route, version and request id (no page text) to `error_log` through the API. | S |
| **G-E3** | 🟠 | **Product analytics from the extension**, through the existing `track_event`: installed, signed in, first analyse, first draft, inserted, marked submitted, uninstalled (`chrome.runtime.setUninstallURL` to a short "why?" page). Without this we can't tell whether Gee works. | S |
| **G-E4** | 🟡 | **Split `gee/handlers.ts`** (1,274 lines) by area, like `lib/routes/`: auth, opportunities, applications, memory, documents, rooms, tracking, vault. No behaviour change; it makes review and ownership easier. | M |
| **G-E5** | 🟡 | **Semantic answer memory.** Today it's word overlap (known limitation 2). Add pgvector embeddings for saved answers and Vault pages. It also improves "best-matching pages" for drafts. | M |
| **G-E6** | 🟠 | **A second model provider.** Gee and every agent depend on one `GROQ_API_KEY`. `_shared/ai.ts` already supports a second provider. Add one with a data-processing agreement, so a Groq outage or policy change doesn't take the whole product down. | S (config) + owner |
| **G-E7** | 🟡 | **A release pipeline.** CI already builds the zip. Add a manual-approval job that uploads to the Web Store (Chrome Web Store API), checks that the version went up, and swaps in the store `key` and redirect URL (see `build.mjs:77–81`, which still holds the unpacked id). | M |
| **G-E8** | 🟡 | **A quality evaluation set.** The final audit says every AI end-to-end run used the stand-in model. Build a golden set of 15–20 real funding pages and forms, run it nightly on the real chain with a spend cap, and track: answers within limits, placeholders where data is missing, zero invented figures. | M |
| **G-E9** | 🟢 | **Cross-origin frames the founder hasn't allowed:** offer "Open this form in its own tab" with one click (we know the frame's `src`), instead of only explaining why Gee can't read it. | S |
| **G-E10** | 🟢 | **Edge support.** The same MV3 package runs on Microsoft Edge. Publish to Edge Add-ons as well. Many people in our market use Edge on office PCs. | S |

---

## 5. Gee: product (getting it to market)

| ID | Impact | Suggestion | Effort |
|----|--------|-----------|--------|
| **G-P1** | 🔴 | **Decide the offer.** No package includes Gee. Proposal: every signed-in founder gets the free parts (in-box Vault values, counters, saved answers, opportunity read without AI) plus **10 free drafts**. Paid packages add more drafts. Free use is how founders find out Gee is worth paying for. | S (decision + `billing_products` row) |
| **G-P2** | 🔴 | **Web Store launch:** developer account, listing, real screenshots, privacy policy, data disclosure, store key swap, and the store ID added to Supabase Auth redirects (final audit blockers 2, 3, 5). | M (owner + team) |
| **G-P3** | 🔴 | **Make Gee visible in the web app.** Today the frontend never mentions it. Add: a `/gee` page (what it does, install button, a 20-second demo), "Apply with Gee" on every funding call in `/opportunities`, a Gee card in Home's workspace, and an entry in `lib/tools.ts` for search and previews. | M |
| **G-P4** | 🔴 | **The phone gap.** Most founders are on phones, and extensions don't run there. Bring Gee's core into the web app as an **"Application helper"**: paste a link or the questions, Gee lists the questions with their limits, drafts each from the Vault, and the founder copies them. It uses the same `/applications/*` backend. That serves the majority, and the extension becomes the desktop upgrade. | M–L |
| **G-P5** | 🟠 | **One tracker, not two.** Gee's applications (`gee_tracking`) don't appear in the web app's Funding calls, deadlines on Home, or the reminder emails. Join them: an application started in Gee shows on Home with its deadline, and `opportunity-reminders` covers it. | M |
| **G-P6** | 🟠 | **First run with an empty Vault.** Gee is only as good as the Vault. On first sign-in, check the Vault and say plainly: "Add your deck and Gee can answer about 70% of common questions" (measured from the eval set, not invented), with the upload from the popup. | S |
| **G-P7** | 🟠 | **Gee for investor outreach, not only grant forms.** Use Investor Match data in the browser: on a fund's website, "Fit: strong, why, who to email, apply page"; in Gmail or LinkedIn compose, a draft intro from the Vault and the match evidence; one click adds the investor to the tracker. This is what makes Gee daily-use, not seasonal. | L |
| **G-P8** | 🟡 | **Languages.** Many African funders publish in French, Portuguese or Arabic. Detect the form's language and answer in it, with the facts kept exact. | M |
| **G-P9** | 🟡 | **Reuse across applications.** After a submission, offer "Save these answers" as a bundle, and show "You answered this for X in March" first, before a new draft. Part of this exists in memory; it needs to be the headline. | S |
| **G-P10** | 🟢 | **A team seat.** Co-founders share one Vault and one set of answers. This needs a sharing model on the Vault, so it is a later step. | L |

---

## 6. The agents today

| Agent | Function | Page | Shared core (tested) |
|-------|----------|------|----------------------|
| Founder DNA | `founder-dna` (253) | `FounderDnaPage.tsx` | `dna-core.ts` |
| Deck Doctor | `deck-doctor` (211) | `DeckDoctorPage.tsx` (439) | `deck-core.ts` |
| Pitch Simulator | `sim-room` (382), `sim-eval` | `SimulationPage.tsx` + `simulation/*` | `sim-engine.ts`, `persona-character.ts` |
| Investor Match | `investor-agent` (654), `deal-radar` | `InvestorAgentPage.tsx` (913) | `investor-match.ts`, `agent-core.ts`, `site-people.ts`, `investor-edge.ts` |
| Deal Room | `deal-room` (205) | `DealRoomPage.tsx` | `deal-core.ts`, `lib/deal-math.ts` |
| Parked | Pitch Master (voice/video), DIY King, Deck Maker | `lib/mvp.ts` | |

### Strengths

1. Business rules live in shared core files with tests (27 test files in `_shared/`).
2. Scores and credits are written on the server, AI failures are refunded (`founder-dna:160`),
   and simulator investors are clearly fictional (`persona-character.ts`, `scrubNames`).
3. Every model chain can be changed with an environment variable (`chainFromEnv`).
4. Good handoffs already exist: DNA → investor questions → Simulator brief, DNA → `dna_fixes`
   on Home, past Simulator weak spots → the next meeting (`sim-room:117`).
5. Investor Match is evidence-first: quotes checked word for word against the source
   (`site-people.ts:115`), every person has a source link, and well-known names are moved down.

---

## 7. Agents: vulnerabilities and bugs

| ID | Impact | Finding | Fix | Effort |
|----|--------|---------|-----|--------|
| **A-B1** | 🟠 | **The Simulator never sees Deck Doctor's results.** `sim-room/index.ts:105` reads `deck_analyses`, which only the retired Python API writes. Deck Doctor writes `deck_reviews`. So the investor never probes the deck's real gaps, even though the brief has a field for them. | Read the latest done `deck_reviews.result`, mapping the verdict, strengths and critical gaps. Add a test. | S |
| **A-S1** | 🟠 | **No prompt-injection guards where agents read the open web.** `deal-radar` (news articles), the Investor Match deep dive (`site-people.ts`, investor sites) and `crm-ai` enrich have no fencing and no injection detection (no `fence`, `untrusted` or `injection` anywhere in them). Worse, `deal-radar` writes into **shared** tables that every founder sees (`investor_team`, `fund_news`, `deal_investors`). One poisoned article could plant a fake partner or email for everyone. Quotes are already checked word for word; names, roles and emails need the same check. | Move Gee's `fence()` and `injectionSignals()` from `_shared/gee/opportunity.ts` into a general `_shared/untrusted.ts` and use it in every prompt that contains third-party text. Keep only names and emails that appear in the source text. Hold anything flagged for admin review instead of publishing it. | M |
| **A-S2** | 🟡 | **The limits rule isn't followed everywhere.** CLAUDE.md requires `_shared/rate-limit.ts` for every AI function. `sim-room` uses its own hourly turn count and `deal-room` relies on credits; neither imports `rate-limit.ts`. Credits slow people down but don't stop a scripted loop on a big balance. | Add `allow` and `daily` to both. | S |
| **A-S3** | 🟢 | **CORS `*`** on agent functions (`sim-room:25`, `deal-room:19`). Not exploitable with bearer auth, but it could be limited to our web origins. | Use a shared CORS helper with an origin list. | S |
| **A-S4** | 🟡 | **The open audit item 0a still stands:** keys for the old project `eeojaflz…` are in git history of a public repo. The files are gone from the code, but only rotating or deleting that project fixes it. | Owner: delete or pause that project. | S (owner) |

---

## 8. Agents: what we can do better (engineering)

| ID | Impact | Suggestion | Effort |
|----|--------|-----------|--------|
| **A-E1** | 🔴 | **One founder context for every agent and Gee.** The registry promises "every AI agent reads [the Vault]" (`feature-registry.ts:29`). In fact only Deck Doctor reads `vault_identity`. None read Gee's fact ledger (`gee_facts`) or Vault documents, and each agent assembles its own partial picture. Build `_shared/founder-context.ts`: profile + DNA + latest deck review + ledger facts with sources and conflicts + Simulator weak spots + current investor matches, cached per user and invalidated on change. Every agent and Gee then use the same facts, and a correction in one place fixes all of them. | M–L |
| **A-E2** | 🟠 | **Quality evals per agent.** Only the Simulator has an eval (`sim-eval`). Add golden sets: sample decks with known gaps (Deck Doctor recall), DNA answer sets (stable stage and verdict), investor queries with known good matches (Investor Match precision), term sheets with known traps (Deal Room). Run them nightly with a spend cap, and in CI with the stand-in model. | M |
| **A-E3** | 🟡 | **Split the two big Investor Match files** (`InvestorAgentPage.tsx` 913 lines, `investor-agent/index.ts` 654) by step: search, results, deep dive, outreach, map. | M |
| **A-E4** | 🟡 | **One error shape.** Audit item 34: functions answer `{error, code}`, cloud-routes `{detail, status_code}`. Finish the move to one shape. | M |
| **A-E5** | 🟡 | **Usage and cost per agent.** `ai_usage`, `ai_free_usage` and `gee_usage` record usage differently. Merge them into one view (`agent, user, model, tokens, ms, cost, refunded`) and add an admin chart, so pricing decisions rest on real cost per report. | M |
| **A-E6** | 🟢 | **Background agents.** The scheduling is already there (nightly `data_drive`, `deal-radar`, `email-sweep`). Use it for founder jobs: re-run Investor Match weekly and email only new strong fits, flag a funding call that matches the founder's DNA the day it appears, warn when the deck is older than the latest numbers in the Vault. | M |

---

## 9. Agents: product

| ID | Impact | Suggestion | Effort |
|----|--------|-----------|--------|
| **A-P1** | 🟠 | **One guided raise, not five tools.** Founders see a menu of "agents". Turn the path checklist (`lib/founder-path.ts`) into a sequenced plan led by Gee: DNA → fix the deck → rehearse the investors who fit → outreach → data room, with each step passing its results to the next (needs A-E1). The menu stays for people who know what they want. | L |
| **A-P2** | 🟠 | **Say "tools", or make them agents.** They are one-shot tools under the label "Agents". Either rename them in the navigation, or make them agentic: Gee runs the background jobs (A-E6), reports what changed, and asks before acting. I'd do the second; it's what makes the name honest. | S (rename) / M |
| **A-P3** | 🟠 | **Voice practice on phones.** Pitch Master is parked as "outdated", but a voice Simulator is the best mobile feature we could have: founders rehearse out loud on the bus. Add a voice mode to the existing Simulator (browser speech recognition, or Groq Whisper through `_shared/ai.ts`) rather than reviving the old screens. | M |
| **A-P4** | 🟡 | **Deck Doctor → fixed deck.** Deck Maker is parked for lack of templates. A smaller step: Deck Doctor exports its rewrites as a slide-by-slide outline (DOCX or Google Slides) the founder can paste from. | M |
| **A-P5** | 🟡 | **Show progress over time on every report.** DNA has "since last time". Add it to Deck Doctor (versions already exist, `parent_id`) and the Simulator (dimension scores per meeting): "Your traction slide went from 42 to 71". | S–M |
| **A-P6** | 🟡 | **Clean up parked code.** DIY King and the old Pitch Master screens are kept but hidden. Delete what we won't bring back (git keeps the history). That reduces the attack surface and the review load. | S |
| **A-P7** | 🟢 | **Share a result with an advisor.** Let a founder send a Deck Doctor or Simulator report to one of their advisors (`advisor_*` tables exist) for comment. This links two parts of the product that are separate today. | M |

---

## 10. Suggested order (my recommendation, your call)

**Wave 1: safe to ship, about a week.** G-S1, G-S3, G-S5, G-S8, A-B1, A-S2, G-E1, G-E2, G-E3, G-S4.
Small, low-risk fixes plus the measurement we need before launch.

**Wave 2: launch Gee, 2–3 weeks.** G-P1 (your decision), G-P2, G-P3, G-S2, G-P6, G-E8, G-S9 + G-E6.

**Wave 3: reach phones and connect the agents, 3–6 weeks.** G-P4, A-E1, A-S1, G-P5, A-E2.

**Wave 4: the bigger bets.** G-P7 (Gee for investor outreach), A-P1 (guided raise), A-P3 (voice
practice), G-P8 (languages), A-E6 (background agents).

**Decisions only you can make:** G-P1 (pricing and free allowance), G-S4 (keep the install-time
form grants?), G-S9 (model provider terms), A-S4 (old project keys), A-P2 (rename or go
agentic), A-P6 (what to delete).
