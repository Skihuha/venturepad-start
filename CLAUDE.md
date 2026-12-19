# VenturePrep — Project Map

Fundraising preparation for founders in Africa: Founder DNA, Deck Doctor, Investor
Simulator, Investor Agent, Deal Room, Market Intelligence, funding calls and events,
Founder Vault / Data Room, advisors, and Gee (the giraffe from the logo: AI co-founder chat and in-tool guide; formerly Vee).

*Rewritten 2026-12. Paths are relative to the repository root.*

---

## How the system runs

| Part | Where | Deploys how |
|------|-------|-------------|
| Web app (React + TypeScript + Vite, Tailwind, shadcn/ui, TanStack Query, Zustand) | `frontend/` | Vercel builds every push to `main` with `npm ci` from the root `package-lock.json` (made on Linux; regenerate it on Linux). Lovable's own Publish → Update still works for the `lovable.app` address |
| Database, auth, storage | Supabase project `bujqxjqwhrisugtipdfn` — migrations in `supabase/migrations/` | `.github/workflows/supabase-deploy.yml` on push to `main` (`supabase db push`), after the database tests and a fresh backup (`db-backup.yml`, also nightly) |
| Edge Functions (Deno) | `supabase/functions/<name>/index.ts`, shared code in `_shared/` | Same workflow, after the Deno tests and type checks pass. `verify_jwt` per function is in `supabase/config.toml` |
| Legacy Python API (FastAPI) | `backend/` on Render (`ventureprep-v.onrender.com`) | `ci.yml` → Render deploy. No live screen uses it (Dec 2026); only parked screens (`lib/mvp.ts`) still call it. Don't add new calls to it |

**Browser → backend routing.** Pages call `apiClient` (`frontend/src/lib/api-client.ts`) with
old REST paths. The route table in `frontend/src/lib/cloud-routes.ts` serves them from Supabase
(tables + Edge Functions); the handlers live by feature in `lib/routes/` (content, crm,
advisors, admin, vault, simulation, shared). Anything not in the table falls through to the
Python API. Errors reach pages as one shape `{ detail, error, status_code, code? }`
(`toApiError`); Edge Functions answer `{ error, code }` (`_shared/respond.ts` fills `code` from the
status when a handler gives only `error`).

**Auth.** Supabase email OTP / Google. User tokens are ES256-signed. Functions that check
the user themselves run with `verify_jwt = false` and call `supabase.auth.getUser()`.

**AI.** Edge Functions call models through `supabase/functions/_shared/ai.ts`:
`aiChain(chain, messages, opts)` tries each `provider:model` in turn;
`chainFromEnv("NAME_CHAIN", fallback)` lets a function's chain be changed with an
environment variable. Only `GROQ_API_KEY` is set today; `AI_BACKUP_CHAIN` (or `ANTHROPIC_API_KEY`)
adds a second provider behind every chain. Every model call is logged to `ai_calls` (agent,
model, tokens, time, cost from `AI_PRICES`), shown per agent in Admin › Funnel
(`admin_agent_usage`). What every agent knows about a founder (profile, Vault facts with
sources, Founder DNA, latest deck review, Simulator gaps) comes from `_shared/founder-context.ts`.

---

## Feature map

| Feature | Route | Page | Edge Function / data | Shared logic (tested) |
|---------|-------|------|----------------------|-----------------------|
| Homepage (public) | `/` | `pages/Index.tsx`, sections in `components/landing/` (Hero, TrustedStrip, LiveBand, Problem, Meet Gee, HowItWorks, ToolsShowcase, FinalCTA) | `opportunities`, `networking_events`, `billing_products` (anon read), `public_stats` | |
| Gee, the fundraising scout (the logo giraffe as guide; same character as the chat) | every founder tool, Home, landing | `components/g/` (`GCharacter`, `GAvatar`, `GSpeechBubble`, `GGuidePanel`/Ask G, `GLoading`, `GReaction`, `GContextualHelp`, `GStates`, `GSketchCard`: hand-drawn plan cards, one question per tool, the tracker funnel from the founder's own rows (`lib/sketch.ts`), `GeePointer`: "Ask Gee about this" — right-click (computers), `?` on a focused part, or Ask Gee → "Point at something" then tap (phones); explains the part from `content/gee-anchors.ts`, keyed by its `data-gee` / `data-testid` / `data-tour` name (a test fails if a named part disappears), with a goal line and "Ask a follow-up" into Gee chat (`vp:gee-ask` event); logic in `lib/gee-point.ts`), `styles/g.css`, coat `g-coat.ts` (generated: `scripts/g/gen-coat.py`), hero walk `landing/HeroGee.tsx`, first-visit hello `pages/WelcomePage.tsx` (`/welcome`), confetti `GCelebrate` (real achievements only, once each); SVG exports in `public/brand/g/` (`scripts/g/export-svgs.mjs`) | none: guidance only, from real results | copy `content/g-copy.ts`, persona `config/g-persona.ts`, timings `config/g-motion.ts`, `lib/deck-findings.ts`; notes `docs/G_PERSONA.md` |
| This week (public) | `/this-week` | `pages/ThisWeekPage.tsx` | `lib/this-week.ts` | |
| Founder DNA (answer as a guest; sign up to reveal, report also emailed once) | `/agent0` | `pages/FounderDnaPage.tsx`, `components/dna/DnaReportView.tsx` | `founder-dna` (v3 reports: stage checklist score, raise verdict + matching open funding calls, investor questions → Simulator brief, `dna_fixes` to-dos on Home, "since last time") | `_shared/dna-core.ts` (`questionsFor(stage)`, `CHECKLIST`, `MONEY_FOR`, `PLAN_TOOLS`, `STAGE_PROOF`) |
| Home (dashboard) | `/dashboard` | `pages/DashboardPage.tsx`, `components/dashboard/HomeTop.tsx` (next step, readiness score + history, path checklist, package, deadlines (saved calls and Gee applications), follow-ups, "Gee checked for you" (`GeeChecks.tsx`), Founder DNA blind spots to fix, workspace; old panels under "More on Home") | cloud-routes, `readiness_history`, `dna_fixes`; readiness = DNA 20 + deck 40 + simulator 40 (`compute_readiness`); with a goal, "Your next step" is the first unused tool of the goal's plan (`goalNext`) and `GoalCard` shows the plan as sketch cards | `lib/founder-path.ts`, `lib/goals.ts` |
| Tool previews (public) | `/tools`, `/tools/:slug` (`/guide` redirects) | `pages/ToolPreviewPage.tsx` | | `lib/tools.ts` (catalog used by previews, tool intros, search) |
| Deck Doctor (same deck matched to its last review automatically; "Slide outline (Word)" export; share with an advisor; PDF or .pptx upload; "Download PDF" and share links: anyone with the link sees the score and top 3 changes at `/r/<token>` and signs up to download the full PDF, then lands back there (`rememberSharedReview`); links last 30 days, founder sees opens/downloads and can switch one off; the share email links there too) | `/deck/review`, `/r/:token` (public) | `pages/DeckDoctorPage.tsx`, `components/deck/ShareReviewLink.tsx`, `pages/SharedReviewPage.tsx`, `lib/report-links.ts` | `deck-doctor`; `report-link` (create/revoke/pdf/preview/download); `report_links` (server-written, founder reads own), `report_link_downloads` (server only) | `_shared/deck-core.ts`, `_shared/report-links.ts`, `_shared/review-pdf.ts` (pdf-lib) |
| Deck Rewrite (from a Deck Doctor review: new wording in the founder's own template, nothing else changed; accept/edit/keep per line; .pptx written in place, PDF gets a Word "rewrite sheet", Google Slides written back when `VITE_GSLIDES=1`; options: speaker notes, reorder, add missing slides copied from an existing layout; read-only design notes; one 'deck' unit, refunded when nothing changes or it fails; link from the Gee extension's Your files) | `/deck/rewrite?review=<id>` | `pages/DeckRewritePage.tsx`, `lib/deck-rewrite.ts`, `lib/gslides.ts`, `lib/pptx-zip.ts` | `deck-rewrite` (start/check/decide/apply/remove; chain `DECK_REWRITE_CHAIN`); `deck_rewrites` (server-written; founders read and delete own rows); render service `/deck-compare` (LibreOffice before/after, spill outside changed boxes withdraws the change) | `_shared/pptx-model.ts` (read/write .pptx text in place), `_shared/text-fit.ts` + generated `font-metrics.ts` (`scripts/deck/gen-font-metrics.py`), `_shared/deck-rewrite-core.ts`; fixtures `supabase/tests/deck-fixtures/` (`scripts/deck/make-fixtures.py`); notes `docs/DECK_REWRITE.md` |
| Investor Simulator (voice "talk mode" on phones only; share a debrief with an advisor) | `/simulation` | `pages/SimulationPage.tsx`, `pages/simulation/*` | `sim-room`, `sim-eval` | `_shared/sim-engine.ts`, `_shared/persona-character.ts` |
| Investor Agent | `/investor-agent` | `pages/InvestorAgentPage.tsx` (steps in `pages/investor-agent/`) | `investor-agent` (backers of companies like the founder's first: investors in a round or on a portfolio page of a company in the founder's sector (tags, or description when untagged), recent rounds in the founder's country on top, then elsewhere in Africa, then sectors next to theirs, then claim-only funds (always "worth a try"); "Who backs your sector now" map from `investor_sector_map`, window 2/3/5 years; evidence-first matches with well-known names moved down unless asked for; deep dive from the investor's own site: quotes, public emails, apply page, cheque; charged only for strong/good fits plus 3 free extras; drafts, "Before you pitch them" → Simulator, outcomes → tracker; "Email me these investors" with CSV; `data_drive` nightly cron + admin button fills missing cheque/stages/apply/emails; "Not in a chatbot's answer" check per search, cached in `investor_chatbot_baseline`; the fund's deal team and "Email first" from `investor_team` (levels analyst → managing partner, every person with a source link; removals in `investor_team_removed` via `admin_remove_investor_person`); new funds `fund_news`; pooled reply rates `investor_outcome_stats` from 5 founders; "did they reply?" email in `founder-nudges`); `deal-radar` (daily + backfill cron: reads African funding news, every investor and who led, investor staff quoted, new funds → `deal_radar_ingest`; slow sites get 30 s and one retry, then the feed's own copy of the article; unreadable ones are retried 3 times, 6 h apart, with the reason in `deal_radar_seen.detail`; feeds come from `news_sources` (active rows), and `sme` runs every 3 h read SME Support Centre's funding-news list (`sme_funding_news`, 925 rounds 2021 on) and the articles it cites, falling back to the SME entry with a year-only date when an article is gone; `feeds` runs daily look for news sites' RSS feeds and switch busy ones on; `history` runs every 20 minutes go through 19 news sites' archives back to 2015 (`history_sites`, `history_articles`: WordPress posts API by year, else sitemaps, else the Internet Archive's capture index month by month for sites that refuse us; funding headlines only; reads only while the day's AI calls are under `HISTORY_AI_DAILY`, default 1800; years read in turn by `history_next`; a gone article is read from its Internet Archive copy, which is then cited; progress in Admin › News sources; logic in `_shared/news-history.ts`); list and switches in Admin › News sources (`AdminNewsSources.tsx`, `lib/news-sources.ts`); extractor v2 (`cleanDeal`: roles lead/co-lead/participant/follow-on/debt provider/grant maker, a lead only when the article says so; instrument; amount and currency as written; the words behind each fact) writes `deal_sources`, `deal_facts` and, when two articles disagree, `deal_review`; stages and instruments have one spelling (`_shared/deal-vocab.ts` = SQL `deal_stage_norm` / `deal_instrument_norm`, applied by a trigger); junk names never become investors or companies (`graph_junk_name`); `backfill` re-reads old articles with v2 (`deal_v2_reread_next`), `fx` hourly fills `fx_rates` (`_shared/fx.ts`) so amounts in other currencies get a dollar value at the announcement date (`fx_to_usd`); Admin › Data quality (`AdminDataQuality.tsx`, `lib/data-quality.ts`, RPC `admin_data_quality`) shows coverage, startups per year against Disrupt Africa's counts (`coverage_benchmarks`), the review queue and a person's accuracy checks (`deal_accuracy_checks`); the marked sites in `docs/FUNDING_NEWS_SOURCES.md`; logic in `_shared/news-sources.ts`); `investor_agent_notes` | `_shared/investor-match.ts`, `_shared/agent-core.ts`, `_shared/site-people.ts`, `_shared/investor-edge.ts` |
| Investor side (deal flow) | `/investor/dashboard`; founders: Home intro requests, opt-in on DNA/Deck reports and settings | `InvestorDashboardPage.tsx`, `components/investor/InvestorPanels.tsx`, `FounderInvestorCards.tsx`, admin `AdminFundClaims.tsx` | `investor-dealflow` (claim your fund — auto when email domain matches, else admin; opted-in founders ranked by thesis, anonymous until the founder accepts; 20 intro requests a week; "Founders looking for you"); `intro_requests` | `_shared/dealflow-core.ts` |
| Deal Room (term sheets, calculators) | `/term-sheet` | `pages/DealRoomPage.tsx` | `deal-room` | `_shared/deal-core.ts`, `lib/deal-math.ts` |
| Market Intelligence (Deals explorer first → Signals → Patterns → Reports; investor graph; investor and company profiles; public summary) | `/market-intelligence` (founders, advisors, investors), `/africa-funding` (public) | `pages/MarketIntelligencePage.tsx`, Deals explorer `market-intel/DealsExplorer.tsx` + `ExplorerFilters.tsx` + `RoundSheet.tsx` (`?round=<id>`) + `ExplorerPanels.tsx` (saved searches, questions), `pages/AfricaFundingPage.tsx`, `market-intel/MarketSignalsByRole.tsx`, `InvestorProfilePage.tsx` + `market-intel/InvestorInsights.tsx` (pace, round sizes with n, seed follow-on rate, who it follows / who follows it, companies afterwards, fund vehicles), `CompanyProfilePage.tsx` + `market-intel/RoundHistory.tsx` | cloud-routes `role-signals`; RPC `investor_ready_founders` (opt-in counts); `graph-crawl`, `graph-snapshot`; `rebuild_investor_analytics()` nightly → `investor_relationships`, `investor_stats`, `company_rounds`, `investor_vehicles`, read through `investor_insights` / `company_round_history` (graph viewers); Patterns tab (`market-intel/MarketPatterns.tsx`, `MonthlyReports.tsx`): `rebuild_market_patterns()` nightly → `market_patterns` (11 patterns, each with n) read via `market_pattern`, `market_snapshots` (monthly, frozen), `market_reports` (admin drafts and publishes; `admin_draft_report`, `admin_publish_report`, `market_report_list`); trust: "Report an error" on rounds, profiles and patterns (`market-intel/ReportError.tsx`, `lib/data-trust.ts`; `report_data_error`, 20 a day) → Admin › Error reports (`AdminErrorReports.tsx`) → fixed reports listed on the profile (`data_corrections`); claimed funds confirm their rounds on the investor dashboard (`FundRoundsPanel.tsx`, `fund_confirm_round`; "confirmed by the fund"); public `/methodology` (`MethodologyPage.tsx`); Market plans (`20261231250000_data_plans.sql`): billing products with a `data` allowance (Market Pro month/year, Team, Data licence; start off sale, priced in Admin › Price list via `admin_set_product`), renewal adds time after the current end, seats by email (`data_seats`, `data_seat_set`), `data_plan()`; CSV export (`data_export_deals`, rows per Nairobi month against the plan owner), alerts (`data_alerts`, 2 free; `data_alert_add`; daily email from `market-alerts`, switch `email_prefs.market_alerts`), panel `market-intel/DataPlanPanel.tsx` + Follow on profiles; invoices numbered on payment (`billing_payments.invoice_no`, `billing_invoice`, `/billing/invoice?id=`, issuer from the `invoice_issuer` setting); data API for the Data licence: `data-api` function (`/v1/deals`, `/v1/investors/{slug}`, `/v1/companies/{slug}`, `/v1/patterns/{key}`, spec at `/v1/openapi.json`; 60/min and 10,000/day per key), keys in `data_api_keys` (SHA-256 only, made and revoked in the plan panel; `data_api_key_create`, `data_api_resolve` server-only), logic `_shared/data-api-core.ts`; grow (`20261231270000_grow.sql`): fund websites read by `history` (`history_sites.kind = 'fund'`), investor types from names (`investor_type_source`), claimed funds add rounds (`fund_submit_round` → Admin › Error reports and fund rounds, `admin_fund_submission_decide`), give-to-get pass (`give_to_get_grant`), quarterly reports (`market_reports.period`) ; Market Explorer (`20261231280000_market_explorer.sql`, plan `docs/MARKET_EXPLORER_PLAN.md`): `deals.scope` startup / exit / out_of_scope (rule `deal_scope_rule`, then the model via deal-radar `scope` every 30 min, unsure → review queue; exits always shown, marked, never in round totals, `exits` filter include/exclude/only, also in the data API), duplicates and missing countries to the review queue nightly (`deal_duplicates_scan`, `deal_country_scan`, merge `deal_merge`), recall test (`recall_checks`, `recall_match` nightly, target 80%, Admin › Data quality), trackers' numbers with definitions and ours counted the same way (`coverage_benchmarks.our_rule`, `market_benchmarks`, anon), explorer RPCs `market_explore` (filters in the URL, summary, 20 a page), `market_round`, `market_export`, `market_filter_options`, `market_investor_search`, `investor_shared_rounds` ("Co-invests most with" on investor profiles), saved searches (`data_alerts` kind `search`, daily/weekly, `market_search_save`), questions answered by hand (`market_questions`, Admin › Data quality › Questions, answer emailed hourly by `market-alerts` `{"only":"answers"}`, asker rates it and says if they'd pay), "Missing a round? Tell us" (`ReportError missing`), validation numbers `admin_market_validation`; free while we test: `market_free_export_rows` (1000/month) and `market_free_alerts` (10) in `app_settings`, a plan only raises them | `lib/market-signals.ts`, `lib/market-patterns.ts`, `lib/market-explorer.ts`, `_shared/deal-scope.ts` |
| Funding calls (+ "Raising like you" tab) | `/opportunities` | `pages/OpportunitiesPage.tsx`, `market-intel/RaisingLikeYou.tsx` | `opportunities-feeds`, `opportunities-verify`; cloud-routes `raising-like-you` | `_shared/sme-centre.ts` |
| Events | `/sessions` (in app), `/events` (public) | `GroupSessionsPage.tsx`, `PublicEventsPage.tsx` | `events-feed` | `_shared/events-core.ts` |
| Founder Vault + data rooms | `/project`, `/?d=<token>` (`&preview=1` = founder's "View as investor", nothing recorded) | `ProjectKnowledgePage.tsx`, `DataRoomViewPage.tsx` (rooms open on a welcome cover: founder's welcome or one built from room facts (`autoWelcome`), round, what's inside, optional video, email optional/required/verified per link (`ask_email`); inside: "Start here" + folders closed in reading order (`orderFolders`, founder can reorder), ticks/"New" per device), `components/dataroom/Welcome.tsx` | `dataroom` (events `cover_view`, `folder_open` → founder's "Welcome screen and folders" card; room links can show only some folders via `visible_sections`), `dataroom-intel`; page images drawn by pdf.js 6 in the browser (`vault_files.render_engine`; older ones redrawn on the founder's next Vault visit) | `_shared/dataroom-core.ts` |
| Packages & payments (KES, M-Pesa/card via Paystack; founders see packages, investors and advisors the Market plans; payments list with invoices) | `/credits`, `/billing/invoice` | `pages/CreditsPage.tsx`, `pages/InvoicePage.tsx`, `lib/billing.ts`, `lib/data-plan.ts` | `payments` (checkout, webhook incl. refunds/disputes → `billing_reverse`) | `_shared/payments-core.ts` |
| Gee's background checks ("Gee checked for you" on Home) | `/dashboard` | `components/dashboard/GeeChecks.tsx` | `gee-checks` (cron: daily new funding calls that fit the founder's Founder DNA, deck older than the Vault's numbers; weekly Investor Match re-run → new strong fits, count only, nothing charged); `gee_checks`, `investor_watch`; emails under "reminders" | `_shared/gee-checks-core.ts`, `_shared/investor-search.ts` |
| Gee chat (formerly Vee) | every page (button) | `components/layout/VentureChat.tsx`, `lib/vee.ts` | `vee-chat` (guests get the FAQ in `vee.ts`) | |
| WhatsApp channel posts | admin | `lib/this-week.ts` | `whatsapp-digest` | `_shared/wa-digest.ts` |
| Advisors (founders share a Deck Doctor report or Simulator debrief for comment: `report_shares`, RPCs `share_report_with_advisor`, `advisor_shared_reports`, `comment_on_shared_report`; advisor panel tab "Shared with you") | `/advisors`, `/advisor/*` | `AdvisorsPage.tsx`, `AdvisorPanelPage.tsx`, `components/advisor/` | `advisor-panel` (panel, job status); `advisor_*` tables; storage `advisor-photos`, `advisor-files` | `_shared/advisor-panel-core.ts` |
| Investor tracker (CRM) | `/crm` | `InvestorCRMPage.tsx` | `crm-ai` (outreach, updates, debriefs, match, email check, warm paths, enrich); CSV import; `next_follow_up` | `_shared/site-people.ts`, `lib/crm-csv.ts` |
| Account settings | `/account/settings` | `AccountSettingsPage.tsx`: `TwoStepCard` (two-step sign-in, sign out everywhere, admin rule), `DownloadDataCard` (`export_my_data`), `ExchangeRateCard` (admins) | `account-delete` | `lib/two-step.ts`, `lib/fx.ts` |
| Emails | settings `components/settings/EmailPrefs.tsx`, `/unsubscribe`, `/admin/email` | `lib/email.ts`, `components/email/*` ("Email me this" / share on every report, weekly opt-in; guest DNA by email retired — guests sign up first) | every send goes through `sendLogged` (`_shared/mailer.ts`: per-kind switches in `email_prefs`, one-click unsubscribe, `email_log`, dedupe keys). `send-email` (welcome, admin status/test/catch-up), `email-report`, `email-prefs` (unsubscribe), `email-sweep` (cron: welcome, notices, auto reports, package, new calls, weekly), `founder-nudges`, `opportunity-reminders` | `_shared/email.ts` (design), `welcome.ts`, `report-emails.ts`, `digest-core.ts`, `nudge-core.ts` |
| Funnel analytics | `/admin/funnel` | `pages/AdminFunnelPage.tsx` | RPCs `track_event`, `admin_funnel`; tables `funnel_events`, `analytics_excluded`, `tool_feedback` | `lib/funnel.ts` |
| Articles | `/insights` | `AdvisorInsightsPage.tsx` | `articles` (advisors write own rows), RPCs `article_open`, `article_like_toggle` | |
| Admin | `/admin/*` | `AdminDashboardPage.tsx`, `components/admin/AdminUsers.tsx` (suspend), `AdminChangeLog.tsx` | cloud-routes `adminEngines`, RPCs `admin_stats`, `admin_review_application`, `admin_set_setting`; `admin-users`; `health` (uptime + daily error email) | `_shared/admin-check.ts`, `_shared/health-core.ts` |
| Accelerator portal | `/portal` | `CohortDashboardPage.tsx` | `accelerator` (cohorts, single-use invites, sessions) | |
| Gee Chrome extension ("Gee by VenturePrep", MV3: toolbar popup by default, side panel when asked; not yet on the Web Store) | toolbar popup, answer boxes, side panel | `extension/` (popup `src/panel/popup.tsx`, panel `src/panel/`, content scripts `src/content/`, build `scripts/build.mjs`) | `gee` (57 routes under `/v1`, OpenAPI at `/v1/openapi.json`; access from a billing pass whose `allowances` include `gee`, or the free allowance (`gee_free_uses`, admin setting, default 10 answers); answers in the form's language; investor pages: who they are, fit, a cold email, add to tracker (`/v1/investor/*`); one team seat sees the founder's Vault read-only (`gee_team`, `/v1/team*`); web helper `/gee/helper` and public page `/gee` (`lib/gee-web.ts`)); `gee_*` tables; reuses Vault files and data rooms; reads every Vault file with text (deck, model, CR12, …; website files without page text are read from storage) into `gee_facts` once per version (`gee_document_reads`) and answers from the facts plus the best-matching pages, flagging sentences the files don't back; common form builders (Airtable, Typeform, Google Forms, …) are granted at install, other embedded forms get an Allow button in the popup; founders can add the deck, model and cap table from the popup (`POST /v1/vault/upload`: stored in the `vault` bucket and `vault_files` like a website upload, text extracted on the server); the content script shows Gee in the answer box the founder clicks into (`src/content/inline.ts`, API calls via the service worker) | `_shared/gee/` (`doc-read.ts`: quote- and number-checked facts from files; `file-text.ts`: text of PDF/PPTX/DOCX/XLSX/CSV; `knowledge.ts`: page search and unbacked-sentence check); docs `docs/G_*.md`; local stack + e2e `supabase/tests/gee-stack/`, browser tests `extension/tests/browser/run.mjs` |

**Parked screens.** `frontend/src/lib/mvp.ts` lists old URLs and where they redirect. Pitch
Master and DIY King were deleted (Dec 2026; voice practice is the Simulator's talk mode on phones);
Deck Maker and the standalone calculators are parked (delete a line there to bring one back).

**App shell.** `components/layout/AppLayout.tsx` (desktop pill/sidebar nav, header),
`MobileTabBar.tsx` (phones: Home · Agents · Funding · Investors · More),
the role tour is Gee walking from menu to menu ("Show me around" / Tutorials: `walkWithGee` in `components/g/GeePointer.tsx`, stops from `tourStops` in `lib/gee-walk.ts`, founders' plan tools first; Joyride is gone), `components/g/GeeFollower.tsx` (desktop only: Gee follows the cursor, off-switch in Ask Gee, hides over fields and while typing, reduced motion off), `GContextualHelp` (first tool visit: Gee walks to the one control to start with, `firstVisitStop`), `onboarding/OnboardingFlow.tsx` (founders' first screen: Gee asks how they found us, their goal, the 30-day win and where the raise stands, then shows a 3-tool plan; the hello screen has Gee's colour pick (`GeeColourPicker`, `lib/gee-colour.ts`: `--g-tint` for Gee's ring, bubbles and outline, this device only; also in Ask Gee); typed answers are played back in Gee's words by the `gee-onboard` function (`_shared/onboard-core.ts` checks the line: no invented numbers, links or promises; template line if it fails or takes over 5 s; a typed goal is matched to a goal key), and phones can answer by voice (same function, Whisper via `_shared/stt.ts`, shared with `sim-room`; `lib/gee-onboard.ts`); saved in `founder_goals`, read by `_shared/founder-context.ts`, Home's `GoalCard` and the path order in `lib/founder-path.ts`; choices and plan logic in `lib/goals.ts`),
`tools/ToolIntro.tsx` (intro, sample link, cost, "What's next", "Was this useful?" around every founder tool; first-visit tips now sit in the Ask Gee panel), `AppSearch.tsx` ("/" search),
`auth/GoogleOneTap.tsx` (Google's "Sign in with google.com" prompt for signed-out visitors on public pages; needs the site in the Google client's Authorized JavaScript origins), `OfflineBanner.tsx`, `InstallPrompt.tsx` (PWA, `public/manifest.webmanifest`). Menus use plain names (no agent codes) grouped by job. The desktop bar is Home, Agents, then daily things (Funding, Founder Vault, Market, Events); features marked `onHome` in `lib/feature-registry.ts` (Investor tracker, Advisors) sit in Home's "Your workspace" card instead (phones still list them under More). `ScrollToTop.tsx` opens every new page at the top (Back keeps your place). New founders start with every feature switched on (`DEFAULT_ENABLED_KEYS`). `PublicLayout.tsx` wraps public pages.
`AppLayout` is lazy-loaded so the homepage stays light.

---

## Rules for changes

- **The server owns anything another person sees or pays for.** Scores, badges, ratings,
  counters, payment status and reports are written by Edge Functions or SQL, never by the
  browser; guard triggers (`guard_server_columns`) revert browser writes to them. Add a
  test in `supabase/tests/` when you add such a column.
- **Admin writes** go through RPCs or Edge Functions that check `has_role` /
  `isAdminSession` (`_shared/admin-check.ts`, which applies the two-step rule). Admin
  changes are logged automatically (`admin_audit_log`).
- **Limits:** every new AI or email-sending function uses `_shared/rate-limit.ts`
  (`allow`, `daily`); AI goes through `_shared/ai.ts`, which enforces `AI_DAILY_CALLS`.
  Log server failures with `_shared/error-log.ts`.
- **Dates:** "today" and deadlines are Nairobi days: `nairobiDay()` from `_shared/tz.ts`
  or `lib/tz.ts`, never `toISOString().slice(0, 10)`.
- **Settings an admin can change** (exchange rate, admin two-step rule) live in
  `app_settings`, written only through `admin_set_setting`.
- **Profile facts:** `profiles` owns the name; `founder_profiles` owns sector, stage,
  country and founder type. Triggers keep the copies equal; never invent defaults.

- **Truth only.** No invented users, numbers, testimonials, logos or results. Live
  numbers come from the database. Simulator investors are fictional characters
  (`persona-character.ts`); never present them as real people.
  Lists we read data from (SME Support Centre's funding calls, events and deal news) are
  never named to users: people see the funder's page or the article's own site
  (`lib/opportunity-link.ts`); the list shows only in Admin › News sources.
- **Phones first.** Most users are on phones. Tap targets ≥ 40px, no sideways page
  scroll, long lists paged (20 at a time), nothing hidden behind the tab bar or Gee.
- **Secrets** never go in code, commits or logs. Supabase production access from tools
  is read-only; schema changes go through a migration.
- **Never commit `node_modules`** (it is git-ignored).
- **Gee** is always spelled "Gee" (never G, V or Vee); code names `vee-chat`, `VEE_CHAIN`,
  `lib/vee.ts` stay. Product names: Founder DNA, Deck Doctor, Pitch Simulator, Investor
  Match, Data Room (in Founder Vault), Deal Room. Every line Gee says in the tools lives in
  `content/g-copy.ts`; Gee speaks once at the start of a task, after a real result, or when "Ask Gee" is
  pressed — no timed pop-ups, no promises of a raise. Motion is SVG + CSS only and
  respects reduced motion.
- **Icons** come from `@/components/icons` (Flaticon UIcons as inline SVG, credited in the
  homepage footer). To add one, put its name in `scripts/icons/map.py` and rerun `gen.py`.
  No sparkles, lightning bolts, brains, robots or magic wands: pick the icon for what the
  thing actually does.

## Checks before pushing

```bash
cd frontend && npx tsc --noEmit -p tsconfig.app.json     # must be clean (CI blocks on it)
cd frontend && npx vite build
cd supabase/functions && deno test --allow-all --no-check --node-modules-dir=none _shared/
cd supabase/functions && for f in */index.ts; do deno check --node-modules-dir=none "$f"; done
```

Agent evals (golden sets with a stand-in model; nightly with the real model in `agent-evals.yml`):
`cd supabase/functions && deno test --allow-all --no-check --node-modules-dir=none ../tests/agent-evals/`.

Gee extension: `cd extension && npm ci && npx tsc --noEmit -p tsconfig.json && npx vitest run && npm run package` (CI job `extension`).
Its API and browser suites need the local stack: `supabase/tests/gee-stack/up.sh`, then
`deno test --allow-all --no-check --node-modules-dir=none supabase/tests/gee-stack/e2e_test.ts` and
`cd extension && node --test --test-concurrency=1 tests/browser/run.mjs` (see `docs/G_TEST_REPORT.md`).

Vitest (frontend unit tests) needs the pinned runner, as in CI:
`npm install --no-save vitest@3.2.4 @vitejs/plugin-react-swc@3.11.0 jsdom@29.0.1 && npx vitest run`.

Database rules (RLS, guards, billing, limits, retention) are tested against a throwaway
Postgres in Docker: `supabase/tests/run.sh` (applies every migration, then `tests/*_test.sql`).
Smoke test of the built app: `npx vite preview --host 127.0.0.1 --port 4173 &` then
`node e2e/smoke.mjs http://127.0.0.1:4173` (in `frontend/`). `scripts/check-secrets.sh`
must stay clean. All of these run in CI.

## Where to look

- Sign-up: every field is required except country fields (`lib/signup-validation.ts`); the founder data feeds the investor graph, so don't loosen it.
- Text is 12px minimum (no `text-[10px]` etc.). Errors shown to people go through `lib/human-error.ts`.
- Section anchors: grep `// ── ` (TypeScript) or `# ── ` (Python) to jump to named blocks.
- Plans and incident notes: `docs/` (older PRDs and docs in `docs/archive/`).
- Runbook: `docs/RUNBOOK.md` (backups and restore, health check, admin safety, limits, CSP).
- Audit and its status: `docs/AUDIT_2026-12.md`.
