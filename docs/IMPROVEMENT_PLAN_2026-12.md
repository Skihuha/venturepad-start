# VenturePrep — Stabilisation & Improvement Plan (Dec 2026)

Status: **P1–P3 IMPLEMENTED on branch `claude/nifty-heisenberg-fnovo4`** (decisions: Vee option B; import GreenCape + full CDFI list; Lovable Cloud as the single backend). See §9 for what shipped and how to deploy.

Scope: (1) Google login, (2) Vee chat, (3) "Build your dashboard" on mobile, (4) Opportunities,
(5) Market Intelligence + investor data, (6) competitor review of startuplist.africa.

---

## 0. Architecture reality check (read first)

The app currently runs as **two backends at once**:

| Path | Where it goes in production |
|---|---|
| Routes registered in `frontend/src/lib/cloud-routes.ts` | Lovable Cloud (Supabase project `eeojaflz…`) directly from the browser |
| Every other `apiClient` call | `/api/v1/...` on the **static host**. `vercel.json` rewrites `/(.*)` → `/index.html`, and no `VITE_API_BASE_URL` is set, so these calls get HTML back and fail |

That single fact explains most of the "it doesn't work" reports. **Rule for all work below:**
anything a page needs in production must be served by Lovable Cloud (a table + RLS, an RPC, or an
Edge Function). Code paths that still depend on the Python API either get migrated or are
removed from the UI.

The Python backend's data (deals, companies, backfill rounds, seed CSVs) lives in a **different
database** from Lovable Cloud. That is why Market Intelligence is empty (see §5).

---

## 1. Google login — review & hardening

### What's there now
- `AuthPage.tsx` → `lovable.auth.signInWithOAuth("google")` → `/auth/callback`.
- `AuthCallbackPage.tsx` handles 3 outcomes (PKCE `?code=`, implicit `#access_token`, session already set), with a 20 s safety timer.
- `App.tsx` `hydrateUser()` resolves the role via the cloud `/auth/me` route (`profiles` + `user_roles`).
- New `login_history` table records successful sign-ins.

The timeout/spinner problems from the last few commits look addressed. **These problems remain:**

| # | Severity | Problem | Evidence |
|---|---|---|---|
| A1 | **High** | **Google sign-ups as Investor or Advisor end up as Founder for good.** `handle_new_user` writes `user_roles` from `raw_user_meta_data.role` **when the auth user is inserted**. Google's metadata has no role at that moment, so the row is `founder`. The callback's later `updateUser({data:{role}})` only changes metadata and never changes `user_roles`, and `/auth/me` trusts `user_roles`. | `supabase/migrations/20260928192320_…sql` L35–46; `AuthCallbackPage.tsx` `applyPendingRoleThenFinish` |
| A2 | High | **The role falls back to user-editable metadata.** If `/auth/me` fails or times out, `App.tsx` and `AuthCallbackPage` set `roleConfirmed=true` with `user_metadata.role`, which any user can set to `admin` through `supabase.auth.updateUser`. The admin data is still protected by RLS, but the admin UI and routes would open. | `App.tsx` hydrateUser catch branch; `cloud-routes.ts` `getMe()` L1188 |
| A3 | Medium | The callback can **sit for the full 20 s** when there is no code, no hash and no session (for example a reload of `/auth/callback`, or a broker that redirected without tokens). Nothing fails fast. | `AuthCallbackPage.tsx` else-branch |
| A4 | Medium | The role/profile checks after login (`/advisor/application-status`, `/investor/application-status`, `/personalization/profile`) go to the **Python API**, which is unreachable in production (§0). They fail silently, so new users skip the `complete-profile` and `complete-*-application` steps. | `AuthCallbackPage.tsx` `finish()` |
| A5 | Low | Two listeners (App + callback) both hydrate on `SIGNED_IN`. This works today but is fragile. The comments describe a Python-backend race that no longer applies. | `App.tsx` L186–212 |
| A6 | Low | The Supabase anon key and URL are hard-coded as fallbacks. That's acceptable (they are publishable), but it hides a misconfigured build. Log a warning instead. | `lib/supabase.ts` |

### Plan
1. **Server-side role choice (fixes A1).** Add a `SECURITY DEFINER` RPC `public.claim_signup_role(p_role app_role)`:
   - allowed only for `founder | advisor | investor` (never `admin`);
   - allowed only if the caller's account is less than 30 minutes old **and** the caller has never claimed before. Track this with a `role_claimed_at` column on `profiles`;
   - replaces the caller's `founder` row in `user_roles`.
   The callback calls this RPC instead of relying on `updateUser({data:{role}})`.
   Also backfill existing Google investor/advisor sign-ups: list users whose `raw_user_meta_data.role` differs from their `user_roles` row so an admin can review them. They are **not** changed automatically.
2. **Never trust metadata for authorization (fixes A2).** If `/auth/me` fails: keep `roleConfirmed=false`, show a "Reconnecting…" state, and retry with backoff (1 s, 2 s, 4 s). If it still fails, default to `founder` and never to the metadata role. Remove the `user_metadata.role` fallback in `getMe()`.
3. **Fail fast on an empty callback (fixes A3).** If there is no code, no hash tokens and no session after `getSession()`, wait about 3 s for `onAuthStateChange`, then show "Sign-in link expired — try again".
4. **Move post-login checks to Lovable Cloud (fixes A4).** Read the profile completeness from `profiles` and the application status from the `advisors` and investor-application tables through cloud routes.
5. **One hydration owner (fixes A5).** Pull `hydrateUser` out into `lib/auth-bootstrap.ts` with an in-flight promise per user id, so both App and the callback await the same promise.
6. **Tests:** add unit tests for the callback state machine: code, hash, existing session, error param, empty callback, and pending role for each role. Then run a manual matrix on a real device:

   | Flow | Desktop Chrome | iOS Safari | Android Chrome | In-app browser (WhatsApp/LinkedIn) |
   |---|---|---|---|---|
   | New founder via Google | | | | |
   | New investor via Google (role must stick) | | | | |
   | New advisor via Google + application data | | | | |
   | Returning user | | | | |
   | Cancel at the Google consent screen | | | | |
   | Reload on `/auth/callback` | | | | |

   Note: Google blocks OAuth inside embedded webviews (WhatsApp/Instagram/LinkedIn in-app browsers), which is a common source of "Google login is broken" reports. Detect those browsers and show "Open in your browser" before starting OAuth.

---

## 2. Vee chat — why it's broken, and making it per-user

### Why it doesn't work
`VentureChat.tsx` POSTs to `/chat/ventureprep`. That isn't a cloud route, so in production it hits the static host (§0) and every message fails with "I'm having trouble connecting".

### Why it's unsafe today
- Chat history is stored in `localStorage["vp_cf_mem"]`. That key is **global to the browser, not per user**. If two people use the same laptop, the second sees the first's conversation, and the history survives logout.
- `session_id` is a random per-tab id, not tied to the auth user.
- Vee is mounted inside `AppLayout`, so it renders on signed-in pages. The Python endpoint, though, used `optional_user` and would have answered anonymous callers. That's an open LLM proxy that costs money.

### Options (pick one)

| Option | Behaviour | Pros | Cons |
|---|---|---|---|
| **A. Signed-in only (recommended)** | Vee shows only inside the app after login. History is stored server-side per user. | Simplest and safest; no anonymous LLM spend; history can be personalised using Vault/profile | No pre-signup help on public pages |
| B. Hybrid | Public pages get a **limited guest Vee** that answers only from a fixed FAQ (no LLM, or a small rate-limited one) and says "Sign in to get advice on your startup". Signed-in users get full Vee. | Helps conversion | Two modes to maintain; the guest mode needs rate-limiting by IP |
| C. Public LLM with a login wall after N messages | Anyone can chat; after 3 messages, Vee asks them to log in | Most engagement | Abuse/cost risk; needs captcha + IP limits |

### Plan (Option A, with the B guest FAQ as a later add-on)
1. **Database:** create `vee_conversations(id, user_id, created_at, updated_at, title)` and `vee_messages(id, conversation_id, user_id, role, content, page, created_at)`. RLS: `user_id = auth.uid()` for select and insert, no update, and delete limited to the owner.
2. **Edge Function `vee-chat`** (`verify_jwt = true`):
   - reject when there is no valid JWT (401);
   - load the last 20 messages of the user's active conversation, plus the profile (sector, stage, country) and a short Vault summary;
   - call the LLM through the Lovable AI gateway (key held server-side only);
   - save both messages and return `{reply, escalate_whatsapp, conversation_id}`;
   - rate limit: about 30 messages per user per hour, and per-message length caps.
3. **Frontend:**
   - remove the `localStorage` history; load history from `vee_messages`;
   - on logout or user switch, clear in-memory messages (hook into `useAuthStore`);
   - if there is no session (or the token expired): show "Your session has ended — sign in to keep chatting with Vee" with a Sign-in button instead of the input box;
   - "New conversation" button; set `WA_NUMBER` properly (it currently falls back to `1234567890`).
4. Register `POST /chat/ventureprep` as a cloud route → `supabase.functions.invoke("vee-chat")`, so page code stays the same.

---

## 3. "Build your dashboard" on phones

### What's wrong
- The same `FeaturePicker` is used in onboarding (`LayoutOnboarding.tsx`) and in the dashboard "Add Features" dialog (`DashboardPage.tsx` ~L1235).
- **Onboarding on a phone:** the black brand panel (`p-8`, `text-3xl` heading, step dots) stacks *above* the content in an `85vh` dialog, so the picker starts below the fold. Then come 14 tall cards with long descriptions, and the Save button sits at the very bottom.
- **The dashboard dialog** scrolls the entire dialog (`max-h-[85vh] overflow-y-auto`), so the **Save/Cancel footer scrolls off-screen**. `85vh` on iOS doesn't account for the URL bar, so the bottom can be unreachable.
- Tap targets are fine, but nothing shows how many features are selected, and the long descriptions make the list very tall.

### Plan
1. **Phone (< 640 px): bottom-sheet** using the existing `vaul` `Drawer` component (`components/ui/drawer.tsx`), at `max-h-[92dvh]`.
   - Sticky header: title + segmented tabs **Workspace / AI Agents / Toolbox**, so only one group shows at a time.
   - Compact rows: icon + label + a **switch** on the right. The description is one truncated line, with an ⓘ to expand.
   - **Sticky footer:** "7 selected · Save", inside `env(safe-area-inset-bottom)`.
2. **Desktop/tablet:** keep the dialog, but make the body scroll on its own (`flex flex-col` + `overflow-y-auto` on the body only) so the footer is always visible.
3. **Onboarding:** on phones, hide the brand panel (or shrink it to a 56 px header strip). Step 2 uses the same sheet layout.
4. Build one `ResponsiveModal` wrapper (Dialog on desktop, Drawer on phones) using `use-mobile.tsx`, and reuse it for other heavy modals later.
5. Optional, phase 2: let users **reorder** nav items (move up/down buttons on mobile; avoid drag-and-drop on touch). Store the order in `profiles.enabled_features` as an ordered array.
6. **Check:** Playwright screenshots at 360×740, 390×844 and 768×1024, plus a real iPhone run. The Save button must be visible without scrolling in every state.

---

## 4. Opportunities — the rules are the problem

### What's there now (`cloud-routes.ts` L55–860)
- `VERIFIED_OPPORTUNITIES`: **~24 hard-coded listings inside frontend code**, with **invented deadlines** (for example YC "2027-04-08", Techstars "2027-05-20") and guessed URLs. Some programmes no longer exist; for example, **USAID DIV** was shut down in 2025.
- `isDirectApplicationLink()` checks only the **shape of the URL** (domain list, path keywords like `apply`/`pitch`, or "≥2 path segments"). It never checks that the page is live, still open, or still an application form. So the "Direct Application Links Only" badge promises something the code doesn't verify.
- **Listings with no deadline and no rolling flag pass** the "not expired" filter (`!i.deadline`), so undated stale listings show forever.
- `reportListingLink` only `console.log`s, so user reports of broken links go nowhere.
- `investor-calls` needs `category ∈ {vcs, angels}`; `impact` needs an `is_impact` flag that most DB rows don't have, so those tabs come out wrong or empty.

### New rules (proposed)
Each opportunity must have **all** of these before it shows:

| Rule | Field | Enforcement |
|---|---|---|
| R1 Real source | `source_url` (official page announcing the call) | NOT NULL |
| R2 Application path | `application_url` (form/portal), or `apply_via` = `email` with an address | NOT NULL, checked |
| R3 Time-bound | `deadline` **or** `is_rolling = true` with `rolling_confirmed_at`. Undated, non-rolling = hidden | DB check constraint |
| R4 Fresh | `last_verified_at` within **30 days** (rolling) or the deadline in the future | Query filter |
| R5 Link alive | Nightly job: HEAD/GET the `application_url`. 2 failures in a row → `status='needs_review'` (hidden) | Edge Function on a cron |
| R6 Auto-expire | `deadline < today` → `status='closed'` (kept for history, hidden from the feed) | Cron + query |
| R7 User reports | "Report broken/closed" → `opportunity_reports` table. 3 reports → auto-hide pending admin review | Table + trigger |
| R8 Type | `type ∈ {grant, accelerator, investor_call, competition, fellowship, debt_facility}`, with separate `is_equity_free` and `is_impact` flags | Enum |
| R9 Eligibility | `countries[]`, `sectors[]`, `stages[]`, `founder_types[]`, so filters work and the founder's own profile is highlighted | Arrays |

### Plan
1. Migration: create a new `opportunities` table with the fields above, plus `opportunity_reports`; RLS public read for `status='open'`, admin write.
2. Remove the hard-coded `VERIFIED_OPPORTUNITIES` from `cloud-routes.ts`; read only from the table.
3. **Load real, current opportunities** (accelerators, grants, competitions, open investor calls, debt facilities) across Africa. Each one is researched against its **official page** with the deadline captured, and recorded with `source_url` + `last_verified_at`. Target for the first load: 40–60 live items. **Nothing goes in without a working official URL.** Anything unconfirmed is left out rather than guessed.
4. Edge Function `opportunities-verify` on a daily cron: runs the link check, auto-closes past deadlines, and sends the admin a digest of items needing review.
5. Admin screen: a queue for adding/approving items, plus an "expiring in 7 days" view.
6. UI: show a deadline countdown, "Verified N days ago", "Matches your profile", and a Report button. Rename the badge from "Direct Application Links Only" to "Checked links · updated daily".

---

## 5. Market Intelligence + investor data

### Why it's empty
The cloud routes query `public.deals` and `public.companies`, but **those tables were never created in Lovable Cloud.** The repo migrations create `funding_rounds`, `investor_orgs`, `investor_profile`, etc. The `deals`/`companies` data you collected (~30 backfill scripts, about 110 verified deals, plus `backend/data/seed/*.csv`) was written to the **Python backend's database**. The policy migration `20261124_public_read_rls_policies.sql` skips tables that don't exist, so it did nothing for them. `marketIntelInsights` also returns **hard-coded** top sectors and an average deal size.

### Plan
1. Migration: create `companies` and `deals` in Lovable Cloud matching `backend/app/models/market_intel.py` (plus `deal_investors`), with RLS public read and admin write, and indexes on `date_announced`, `company_id` and `sectors` (GIN).
2. **Data migration:** export from the Python DB if you can give me read access to it (a connection string as an environment secret); otherwise, rebuild from the backfill scripts' `DEALS` lists + `m1_phase2_deals.csv` using a one-off script → SQL seed. Dedupe on (company, round, date ±30 days).
3. Push sector/country filtering into SQL instead of filtering after pagination (today a filtered page can show 3 of 25 rows).
4. Compute `insights` from real data (top sectors, geographies, median deal size, deals per month) through a SQL view. Remove the hard-coded numbers.
5. Empty states that say *why* there's no data, not just a blank page.

### New investor data from your spreadsheets

| File | What it is | Recommendation |
|---|---|---|
| **GreenCape Finance Database v7** | 112 South African green-finance providers: 33 government departments, 21 DFIs, 14 commercial banks, 13 PE, 10 sovereign funds, 7 VC, other. It includes descriptions, instrument (debt/equity/grant/rebate), ticket size in ZAR, sector (Energy, Water, Agriculture, Waste) and contact details. | **Import all 112** into `investor_orgs` + `investor_profile` with `hq_country='ZA'`, `investor_type` mapped, and a `source='GreenCape v7'` provenance row. Grants and rebates from government departments also feed **Opportunities** as `debt_facility`/`grant` items, but only after their links are checked (R1–R5). Contact emails/phones are stored as org-level contacts, admin-visible, and not shown publicly by default. |
| **CDFI Cert List (04-14-2021)** | 1,265 **US** Community Development Financial Institutions: credit unions, banks and loan funds that by law serve low-income US communities. The data is **5+ years old**. | **Don't bulk-import.** African founders can't borrow from US credit unions, and 1,265 irrelevant rows would bury good matches. At most, import the **15 "Venture Capital Fund"** entries tagged `geography=['US']`, `relevance='diaspora/US-entity only'`, and hide them unless the founder has a US entity. |

Also add a `data_source` + `last_verified_at` column to investor rows, so the UI can say "Source: GreenCape 2024 · verified Dec 2026".

---

## 6. Competitor review: StartupList Africa

I couldn't read the site directly: it sits behind a Vercel bot checkpoint that blocks automated browsers. The points below come from its public search listings, pricing page summary and blog, and I haven't checked them first-hand.

| What they have | Notes | What we do about it |
|---|---|---|
| Startup database (reported 3,300–12,800 startups, 51 countries) | The counts differ between pages | We don't need to out-list them. Our edge is **coaching + matching**, not raw directory size |
| Investor directory (~4,500), filterable by cheque size, sector, geography, activity, portfolio count | Strong filtering | Add **cheque size**, **activity (deals in last 12 months)** and **portfolio count** filters to our Investor Finder, computed from `deals` |
| Funding tracker updated daily, by stage/size/investor/year | Built from press releases, filings and founder submissions | Our §5 deals table + a **"Submit your round"** form (moderated) |
| "Ask" natural-language search across all data | AI search | **Vee can do this, and better**, because it also knows the founder's own profile: "Which seed investors in Kenya wrote fintech cheques this year?" → a query over deals/investors |
| Read-only JSON API; CSV export on paid tiers | Starter $299/yr, Pro $999/yr | Not a priority for founders; possible later for accelerators/cohorts (`/portal`) |
| Free tier with limited results; paywall on depth | Freemium | Use credits to gate deep investor profiles/exports, as we already do for agents |

**Where we're already ahead:** pitch simulation, deck review, Founder DNA, advisors. **Things to copy now:** activity-based investor filters, a moderated "submit a deal/startup", visible data freshness, and a "verified" provenance label on every record.

---

## 7. Delivery order & checks

| Phase | Work | Why this order |
|---|---|---|
| **P1 (now)** | §1 A1–A3 role/auth fixes; §2 Vee Option A; §5 tables + data so Market Intel shows data | Broken core flows and a safety issue |
| **P2** | §4 Opportunities schema + rules + first load of real opportunities + daily verifier | Content trust |
| **P3** | §3 mobile picker; GreenCape import; §1 A4–A6 | UX + data growth |
| **P4** | Competitor-inspired filters, deal submission, Vee "ask the data" | Differentiation |

**Checks for every phase:**
- `npm run build` + `vitest` pass;
- new SQL is applied on a branch database first, and RLS is tested as anon, founder and admin (each must see only what it should);
- Playwright smoke test on mobile + desktop viewports: login callback states, Vee signed-out/in, Opportunities tabs non-empty, Market Intel shows deals;
- self code review (`/code-review`) before each push;
- no secrets in the frontend; LLM keys only in Edge Function secrets.

## 8. Decisions needed from you
1. Vee: Option **A** (signed-in only, recommended), **B** (guest FAQ + full Vee after login) or **C**?
2. Market Intel data: can you provide read access to the Python backend's database (as an environment secret, never in chat)? Or should I rebuild from the scripts/CSVs in the repo?
3. CDFI list: skip it, or import only the 15 US VC funds?
4. Database changes: I'll write SQL migrations in `supabase/migrations/`. Do you apply them through Lovable, or should they be applied another way?

---

## 9. What shipped (2026-12-01) and how to deploy

### Deploy steps (Lovable Cloud project `bnqlbdlvxrhqebdmtrsp`)
1. Merge the branch, then ask Lovable to **apply the pending migrations in `supabase/migrations/`** (8 new files, `20261201090000` → `20261201090700`, applied in order). The seed files are idempotent; re-running them only fills empty fields. If Lovable's runner rejects the 1.1 MB `…090500_seed_investor_databases.sql`, paste it into the Cloud SQL editor.
2. Ask Lovable to **deploy the Edge Functions** `vee-chat` and `opportunities-verify` (`supabase/config.toml` holds their JWT settings). `vee-chat` uses `LOVABLE_API_KEY`, which Lovable Cloud provides.
3. Ask Lovable to **schedule `opportunities-verify` daily** with the project's cron secret.
4. Optional: set `VITE_WHATSAPP_NUMBER`. The "Talk to a human" link is now hidden until it's set, instead of pointing to a fake number.
5. As admin, run `select * from admin_list_role_mismatches();` to find existing Google sign-ups stored with the wrong role. Fix each one with `select admin_set_user_role('<user id>', 'investor');`.

### Verified locally
- All migrations applied twice (idempotent) on Postgres 16 with a stub `auth` schema.
- RLS checks, run as anon, founder and admin:
  - role claim works once and can't be used to become admin;
  - applicants can't approve themselves;
  - clients can't write Vee messages;
  - contacts are visible only to signed-in users.
- `tsc` reports 0 errors (3 before); `vitest` passes 13/13; `vite build` succeeds.
- Playwright screenshots against seeded data at 390×844 and 1280×900: feature picker sheet, Opportunities, Investor Finder, funding map, investor profile, Vee guest mode.
- Not verified here: the Edge Functions (no Deno runtime in this container), and real Google sign-in (it needs the live project).

### Data loaded
1,612 investor profiles in total, from three sources:
- 262 from deals and research;
- 112 from GreenCape;
- 1,264 from the CDFI list, tagged `us-only` and hidden unless the founder opts in.

Plus:
- 173 companies.
- 120 deals: 84 published with sources, and 36 `pending_review` from the M1/E2 CSVs, whose source links don't look like real article URLs.
- 8 live opportunities with official links. 12 legacy listings are held back as `needs_review`.

Regenerate the seed files with `python3 -I supabase/seed-src/build_seed.py --greencape <xlsx> --cdfi <xlsx>`.

### Still on the Python API (not yet migrated)
These still call the Python API: simulation, deck review/build, voice/video analysis, agent0 report generation, the advisor jobs/payments flows, and the email-OTP verify step in `AuthPage`. In production, `apiClient` now shows "This feature isn't available yet" for them instead of failing silently. Next phase: move each one to an Edge Function, one at a time.

---

## 10. Speed: measure before moving (added 2026-12-01)

**Why the old Supabase setup felt slow:**
- **The AI path, mostly.** The Render simulation is fast because it uses Groq `openai/gpt-oss-20b` and streams the reply (SSE).
- **Region distance.** Supabase has no African region, and a project's region can't be changed after creation.
- **Chatty sign-in.** It made 3 sequential calls (`getUser` → `user_roles` → `profiles`), and `getUser()` was used in 7 places.
- **Render free plan.** If the service is on it, it sleeps and the first request takes 30–60 s.

**Shipped:**
- **`/admin/latency`, an admin-only speed test page.** Open it on a phone and a laptop where founders are, press "Run all", then "Copy results". It measures, from that device:
  - network distance;
  - a database read;
  - the session check, in the browser and from the server;
  - role + profile load;
  - an Edge Function round trip, with the function's region and its function-to-database time;
  - time to first AI word through the Lovable gateway and through Groq;
  - the Render `/health` endpoint;
  - any candidate Supabase project (paste its URL + publishable key) to compare regions before creating the real one.
- **`latency-ping` Edge Function.** It's public for the ping; the AI tests are admin-only. The Groq test needs `GROQ_API_KEY` set on the project.
- **Fewer round trips, on any backend:**
  - `get_me()` RPC returns role + profile in one call (migration `20261201090800_get_me.sql`), with a fallback to two parallel queries until it's applied;
  - the app reads the session locally instead of calling `getUser()` (RLS still verifies the JWT on every query);
  - simultaneous sign-in lookups share one request;
  - account settings reuse the profile that was just loaded.

**Targets:**
- network ≤ 250 ms
- database read ≤ 300 ms
- sign-in profile ≤ 600 ms
- function round trip ≤ 400 ms
- first AI word ≤ 1–1.5 s

**Decision rule:**
- Create the single backend project in whichever region scores best from founders' devices (most likely London or Frankfurt).
- Put Render in the same region.
- Keep the simulation on Groq + streaming.
- Move a feature off Render only if the test shows it's at least as fast.

---

## 11. Move to our own Supabase project (done 2026-12-01)

**Finding:** the live site (`venture-prep-start.lovable.app`) was never on Lovable Cloud. Its build fell back to the old project **vprep** (`eeojaflz…`, eu-west-1), so that project held the real users and data. That also explains the Google login failures: Lovable's broker issues Lovable Cloud sessions.

**New backend: VentureprepStart (`bujqxjqwhrisugtipdfn`, eu-west-1).** Everything below was applied through the Management API, and each migration is recorded in `supabase_migrations.schema_migrations`:
- **Schema:**
  - all `supabase/migrations`;
  - `login_history` and the `vault` bucket;
  - 27 app tables from vprep, recreated from vprep's own catalog with **owner-scoped RLS** (`20261201091000_legacy_app_tables.sql`).
- **Security fix:** vprep let the public anon key read and modify every founder's Founder DNA, simulations, advisor messages and pitch reports. The new policies restrict each row to its owner (directly, via `founder_profiles` / `advisor_profiles`, or via the advisor request) plus admins. Anonymous Founder DNA sessions stay reachable for 24 h.
- **Data copied from vprep:**
  - 54 auth users + 55 identities, with the same IDs and password hashes, so nobody re-registers;
  - roles restored from `public.users`: 3 admin, 3 advisor, 5 investor, 43 founder;
  - all 27 app tables (1,033 prompts, 483 Founder DNA answers, 42 founder profiles, 27 simulations, …);
  - 860 articles, 62 events, 515 investor listings;
  - 505 companies and 341 deals merged into the new model.
- **Totals now:**
  - 1,925 investors;
  - 527 companies;
  - 390 deals, of which 334 are published (news-scraped deals with sources are published; pending and rejected keep their status);
  - 274 legacy grant/accelerator listings held for admin review.
- **Edge Functions:** `vee-chat`, `latency-ping` and `opportunities-verify` are deployed. AI goes through `_shared/ai.ts` (Groq if `GROQ_API_KEY` is set, otherwise the Lovable gateway), and calls are pinned to eu-west-1 next to the DB: function → DB went from 350–860 ms to about 60 ms.
- **Scheduling:** pg_cron runs `opportunities-verify` daily at 04:17 UTC, using Vault secrets. The first run checked 8 links: 7 OK, 1 bot-walled (inconclusive).
- **Auth:**
  - site URL is the Lovable domain;
  - redirects allow the live site, Lovable previews and localhost;
  - Google is enabled.
- **Frontend:** `lib/backend-config.ts` is the single switch. The default is the own project; `VITE_BACKEND=lovable-cloud` rolls back. Google sign-in uses Supabase OAuth, and the Python API points to Render.
- **CI/CD:**
  - `ci.yml` was invalid (`secrets` used in a job-level `if`), which is why every run "failed" with no jobs. It's fixed and actionlint-clean;
  - the frontend job no longer needs a lockfile and now runs the unit tests;
  - DB-dependent canonical-schema tests are opt-in (`RUN_DB_TESTS=1`);
  - `supabase-deploy.yml` applies migrations and deploys functions on merges to `main`.

**Remaining (owner actions):**
1. Supabase → Edge Functions → Secrets: add `GROQ_API_KEY`. Vee answers "not configured" until it's set.
2. Supabase → Authentication → SMTP: add Resend. The built-in mailer only sends 2 emails/hour.
3. Merge to `main`, then **Publish** in Lovable. Users sign in once more, to the same accounts.
4. Render cut-over:
   - point `ventureprep-v` at this repo (`backend/`);
   - set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` and `DATABASE_URL` to the new project;
   - move to a paid instance when budget allows.
5. GitHub secrets for auto-deploy: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`, plus `RENDER_SERVICE_ID` / `RENDER_API_KEY`.
6. Copy the 12 files in vprep's `ventureprep-uploads` bucket (needs both projects' service keys).
7. Keep vprep running until the new setup is verified, then pause it.
