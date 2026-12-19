# African deal data that investors pay for: plan

December 2026. Product manager and engineering plan for turning the deals, investors and
people we already collect into a product an investor would pay for instead of (or next to)
Crunchbase, PitchBook or Briter. Builds on `INVESTOR_GRAPH_PLAN.md` (the graph) and
`INVESTOR_COMMAND_CENTER_PLAN.md` (the investor dashboard); this plan is about the **data
product**: what we collect, how it becomes trustworthy, what patterns we sell, and to whom.

---

## 1. The bet in one paragraph

Global databases are thin on Africa: they miss small rounds, grants and debt, they often show
a round without saying who led it, and they rarely show where a number came from. We already
read African funding news every day and keep a link to the source for each deal. If every
round has its lead and co-investors, every investor has a profile built from those rounds,
and every number links to its sources, then an analyst can answer questions the others
can't:
- who leads whom;
- which seed investors' companies go on to raise a Series A;
- which funds are active right now;
- where local money stops and foreign money starts.

That answer set is the product. Charts are only the way to show it.

---

## 2. Where we stand (production, 19 Dec 2026, read-only)

| | Count | What it means |
|---|---|---|
| Deals | 422 (388 published) | 339 with an amount, 407 with a stage, all dated (405 to the day) |
| Deals by year | 2020: 11 · 2021: 16 · 2022: 29 · 2023: 16 · 2024: 17 · 2025: 13 · 2026: 320 | History before 2026 is very thin |
| Investors / companies | 5,475 / 7,399 | Most came from lists and portfolio pages, not rounds |
| Investor-in-round links | 821 | Lead 88 · participant 204 · **unknown 529** |
| Rounds with a known lead | 72 (17%) | The weakest point for a "who leads whom" product |
| Rounds with no investor named | 134 | Either the article named none or we didn't extract them |
| Portfolio links / deal-team people / new funds | 12,967 / 464 / 10 | |
| Investors with a deal in our data | 571 | The rest are profiles without rounds |
| SME funding-news list | 925 rows, 2021–2026 (223 / 196 / 125 / 144 / 132 / 105), 284 sites | Reading now; see §4.1 |

**Fixed today:**
1. **Duplicate investors.** When two investors shared a name, the graph made another copy
   every time it re-read an article. "Catalyst Fund" had reached 74 rows. One round listed it
   60 times, and it was paired with itself 1,916 times in the co-investor counts. Migration
   `20261231120000_graph_one_node_per_name.sql` stops this and folds about 75 empty copies.
2. **SME Support Centre's name.** It no longer shows anywhere users look: funding calls,
   events or deal sources.

**Still wrong (Phase 0):**
- **Instrument values are messy.** The same thing is spelled several ways ("Priced Equity",
  "priced_equity"), and one row has a URL in the instrument field.
- **Junk investor names.** Some investors are named "Book a demo" or "Ventures".
- **Investor types.** 2,938 investors have type "unknown".

---

## 3. Who pays, and what they get that they can't get elsewhere

| Buyer | The job they hire us for | What they pay others today |
|---|---|---|
| Associates and principals at Africa-focused VCs | Find deals before others: who just raised, who is about to, who co-invests with us, who to call for the next round | Briter starts at about $1,999 a year ([Briter pricing](https://www.briter.co/pricing)); Crunchbase Pro is about $49–99 a month ([privateequitylist](https://privateequitylist.com/intelligence/md/crunchbase-pricing), [vcbeast](https://vcbeast.com/pitchbook-vs-crunchbase)) |
| DFIs, LPs and fund-of-funds | Check a fund manager's real track record: rounds led, follow-on rate, co-investors | PitchBook seats are reported at about $12k–32k a year ([landbase](https://www.landbase.com/blog/pitchbook-pricing)) |
| Foreign funds entering Africa | Who are the local leads they can follow, by country and sector | PitchBook / Crunchbase |
| Corporates, banks, consultancies, journalists | Market sizing and reports with sources they can cite | Briter reports, bespoke research |
| Founders (our existing users) | Investor Match, already sold in packages | — (this product feeds them too) |

**Why us (the wedge):**
1. **Sources on every fact.** Each amount, date and investor role links to the article it
   came from. When several articles agree, we say so.
2. **Africa-first coverage.** Small rounds, grants, venture debt and local angels are
   included, not just the rounds that reach TechCrunch.
3. **Lead and co-investors on each round**, so the co-investor graph has direction: who
   leads and who follows.
4. **People.** The partner quoted on the deal and the fund's deal team
   (`investor_team`, 464 people today).
5. **Founder demand.** Founder DNA, the Simulator and opt-ins show what founders are raising
   for, by sector and country, in anonymous totals only. None of the competitors has this.
6. **Price.** About half of Briter's entry price, in USD or KES, with a free tier that is
   actually useful.

---

## 4. Data: where it comes from and how we extract it

### 4.1 Sources (all already wired, unless marked new)

| Source | Today | Next |
|---|---|---|
| Deal Radar daily feeds (`news_sources`, 11 active) | ~1–5 deals a day | `feeds` job switches on busy sites' RSS (171 news sites listed) |
| SME funding-news list (925 rounds, 2021–2026, never shown to users) | Being read now: 40 articles every 12 minutes, falling back to the list entry with a year-only date when the article is gone | Every 3 h for new rows (cron `deal-radar-sme`) |
| The 284 sites the SME list cites | Marked in `docs/FUNDING_NEWS_SOURCES.md` | **New:** archive/sitemap crawl of the top 30 news sites for 2019–2026 funding articles (history depth) |
| Fund websites (portfolio, team, news pages) | `graph-crawl`, `data_drive`, `site-people` | Read fund "news" pages for rounds they announce themselves |
| Company press pages (58 company domains in the list) | — | **New:** read only when cited, to confirm the amount and lead |
| Funders' pages (DFIs, grant makers: 23 domains) | — | **New:** grant and debt programmes' "portfolio/recipients" pages |
| Funds' own submissions (claim your fund, `AdminFundClaims`) | Claim flow exists | **New:** "Add or correct a round" for claimed funds (give-to-get, §7.4) |

We keep facts and a link, never the article's text. Everything shown to users cites the
original site, never a list we read it from (rule in `CLAUDE.md`).

### 4.2 Extraction v2: one deal record, every field with its evidence

Today `dealPrompt` → `cleanDeal` → `deal_radar_ingest` keeps a fact only if it appears in the
text. v2 keeps that rule and adds:

- **Roles.** The values become lead, co-lead, participant, follow-on (existing investor),
  debt provider, grant maker and unknown. The test for "lead" is the article's own words:
  led / co-led / anchored.
- **Per-field evidence.** Each of amount, currency, round, date, lead and the investors
  gets the quote it came from, stored in a new `deal_facts` table (deal, field, value,
  quote, source url, extractor version).
- **Multiple sources per deal.** A new `deal_sources` table records every article that
  reported the deal. When articles disagree on a field, the deal goes to the review queue
  and the most-cited value wins. Confidence = number of independent sites.
- **Normalised vocabularies.** These live in `_shared/deal-vocab.ts` with tests:
  - stage (pre-seed … Series D+, growth, debt, grant);
  - instrument (equity, SAFE, convertible, venture debt, grant, bond, securitisation);
  - sector taxonomy (one list, used by founders and investors alike);
  - ISO country codes.
- **Currency.** The original amount and currency are kept, and the USD value uses the rate
  on the announcement date (`lib/fx.ts` holds today's rate only, so a small daily rate
  table is needed).
- **Re-reading old rounds.** The 529 "unknown" roles are re-read from their source articles
  with the v2 prompt. This costs one AI call per article and is cheap at our volumes.

### 4.3 Entity resolution (one real-world investor = one node)

- **Done today:** an ambiguous name goes to the best-known node, and name-only copies are
  folded nightly (`graph_fold_name_only`).
- **Next:**
  - **Fund vehicles** ("Novastar Ventures Fund II") roll up to the firm, in a new
    `investor_vehicles` table.
  - **Angels vs firms:** the existing `entity_kind` field marks individual angels apart from
    firms.
  - **Junk-name filter** ("Book a demo", "Ventures", single generic words), applied before a
    node is created.
  - **Admin merge queue:** `graph_merge_candidates` exists, but nobody can act on it yet. It
    needs a screen in Admin.
- **Measure it:** the share of round links that point at a node with a website.

### 4.4 Quality: numbers we watch (Admin › Data quality, new)

| Measure | Today | Target by Phase 3 |
|---|---|---|
| Rounds with a named lead (when the article names one) | 17% of all rounds | ≥ 70% |
| Rounds with an amount | 80% | ≥ 85% (undisclosed stays undisclosed) |
| Rounds with sector and country | 98% / 87% | 100% / 98% |
| Accuracy, by a person checking 50 random rounds a week against the source | not measured | ≥ 95% per field |
| Time from article to deal in the data | ~1 day for feeds | median < 24 h |
| Rounds per year 2021–2025 | 13–29 | ≥ 300 (the SME list alone adds ~820) |

### 4.5 History back to 2015 (do this before billing)

Investors study 6–7 year patterns. Today 2026 has 320 rounds, while 2020–2025 have only
11–29 each, so no pattern in §6 is honest yet.

**How many rounds there are to find.** These yearly counts are our benchmark: when our count
for a year is near theirs, that year is covered.
- Disrupt Africa's funding report counted **125 startups funded in 2015 ($185.7m)**
  ([Techpoint](https://techpoint.africa/2016/01/12/african-tech-startups-raised-over-185-7m-in-2015/)).
  The yearly report has run every year since, so we have a count for each year.
- Digest Africa counts about 1,311 deals from 2015–2019
  ([Digest Africa](https://digestafrica.com/top-10-rounds-2015-to-2019)).
- StartupList Africa shows about 6,976 rounds in all
  ([StartupList Africa](https://www.startuplist.africa/fundings)).

Realistic target: **5,000–7,000 rounds from 2015 to 2026**, with 125–400 a year before 2019.

**Where the rounds come from, in order of trust.**
1. **Our own reading of the original articles (main route; built 19 Dec 2026, runs every 20 minutes; sites that refuse us are listed from the Internet Archive).** The news sites that covered
   African rounds in 2015 still host those articles: Disrupt Africa, TechCabal, Techpoint,
   Ventureburn, TechMoran, WeeTracker, TechCrunch and others among the 171 news sites in
   `news_sources`.
   - New Deal Radar action `history {site, year}`: list the site's articles for one year
     from its sitemap, its date archive (`/2015/`) or its funding tag pages. Keep the
     funding ones by title, then read them with the same `dealPrompt`. Source and date come
     from the article itself.
   - Articles that are gone are read from the Internet Archive copy, with the archive link
     kept as the source.
   - Cost: one AI call per article. About 10,000 candidate articles over 4 years fits the
     daily AI ceiling if spread over 2–3 weeks.
2. **Lists of rounds as leads, never as the source.**
   - The databases: SME funding news (2021+, being read now), StartupList Africa (2015+,
     paid PRO, has an API), Klari (free), Africa: The Big Deal (2019+, paid Excel), Digest
     Africa.
   - We use them only to see which rounds we are missing. Then we find and read the
     original article, so every round still cites its first-hand source, as with SME.
   - Copying a database's rows needs its licence. Ask StartupList Africa and The Big Deal
     for a data licence or partnership if we want their rows directly.
3. **Fund and company websites.**
   - Portfolio pages (12,967 links today) often give the investment year.
   - Funds' own news pages announce their rounds.
   - These fill in the investors on rounds whose articles named none.
4. **Funds' own records (give to get, §7.4).** The only way to get undisclosed amounts for
   older rounds right.

**Done when:** each year from 2015 to 2025 reaches at least 80% of the yearly counts
published by Disrupt Africa and Partech, and the Admin › Data quality page shows rounds per
year next to those benchmarks.

---

## 5. The graph and the profiles

### 5.1 Data model additions (migrations)

- `deal_sources`: (deal, url, site, published_on, roles stated). Many per deal.
- `deal_facts`: field-level provenance (see 4.2).
- `investor_relationships`: one row per pair of investors. It records:
  - rounds together;
  - first and last time together;
  - how often A led with B following (and the reverse);
  - sectors and countries of those rounds.
  
  It is rebuilt nightly from `deal_investors` and replaces counting pairs on the fly.
- `investor_stats`: per investor per year. It records:
  - rounds;
  - rounds led;
  - median and range of the round sizes they joined (shown as "round size", never as
    "their cheque" unless the article states the cheque);
  - stage, sector and country mix;
  - share of the money that was local or foreign (from `hq_country`).
- `company_rounds`: each company's rounds in order. It records the round number, time
  since the last round, the size step-up, and which investors returned.
- `market_snapshots`: monthly totals by country, sector and stage, frozen once a month ends,
  so reports don't change behind people's backs.

All are written by SQL and Edge Functions only (the server owns numbers people pay for), with
tests in `supabase/tests/`.

### 5.2 Investor profile (every investor in any round gets one, co-investors included)

1. **Who they are.** Type, HQ, website, fund vehicles and fund sizes, and the fund-news
   timeline ("Fund II, $40m, Mar 2026").
2. **Activity.**
   - rounds per quarter as a sparkline;
   - led vs joined;
   - last round with its date;
   - "active / slowing / dormant", from 90-day vs 12-month pace.
3. **What they back.** Stage, sector and country mix over time, and the round sizes they
   joined (median and range, with *n* shown).
4. **Who they invest with.**
   - top co-investors, with counts and the rounds behind each count;
   - **who they follow** (rounds others led that they joined);
   - **who follows them**.
   
   Each name links to that investor's own profile.
5. **Portfolio outcomes.** For each company:
   - did it raise again;
   - how long after;
   - who led the next round;
   - did this investor come back.
   
   From that we get a follow-on rate: "of their seed companies since 2021, x of y raised
   again within 24 months", always with *n*.
6. **People.** The deal team, levels and sources (exists), and who was quoted on which deal.
7. **How to reach them.** Apply page and public emails (exist), plus warm paths through
   shared co-investors.
8. **Sources.** Every number opens the rounds behind it, and every round opens its articles.

Thin profiles (a name from one article) still show what we know and say "1 round on record".
The nightly crawl then reads their site (exists: `graph-crawl`).

### 5.3 Company profile

Round history in order (round, date, amount, lead, others, sources), total raised, time
between rounds, investors who came back, and look-alike companies (exists: investor peers).

---

## 6. Patterns: what we sell beyond charts

Each pattern is a nightly SQL view with a test. Every result is shown with *n*, the years it
covers, and a coverage warning when *n* < 10. We never extrapolate.

| Pattern | Question it answers | Built from |
|---|---|---|
| **Lead → follower map** | "When Partech leads, who comes in?" / "Who will lead my portfolio's next round?" | `investor_relationships` (directed) |
| **Recurring syndicates** | Groups of 3+ investors that keep appearing together | Frequent sets over `deal_investors` |
| **Graduation rate** | Of a fund's (or a country's) seed companies, how many raised a Series A, and how fast | `company_rounds` |
| **Who leads Series A in Kenya fintech** | The local lead market by country × sector × stage | `investor_stats` |
| **Local vs foreign money** | Share of rounds and dollars with a local lead, by country and year | Investor HQ vs company country |
| **Momentum** | Funds speeding up or going quiet, and new names in the last 90 days | `investor_stats` by quarter |
| **Fund cycle** | A fund announced a close and has done n rounds since (signals dry powder) | `fund_news` + rounds |
| **Round-size benchmarks** | Median and quartiles by stage, sector, country and year | `deals` |
| **Time between rounds** | Typical gap from seed to A by sector and country | `company_rounds` |
| **Debt and grant shift** | Share of non-equity funding over time | Instrument |
| **Demand vs supply gap** | Sectors and countries where many founders are raising (our users, anonymous totals) but few investors are active | Founder DNA / opt-ins vs `investor_stats` |
| **Warm path** | The shortest co-investor chain from your fund to a target fund or company | Graph search (exists: `get_graph_neighborhood`) |

The demand-vs-supply gap and the warm path use data only we have. Lead them in sales.

---

## 7. The product investors use

### 7.1 Screens (Market Intelligence grows into this)

1. **Deals explorer.** Filters (date, country, sector, stage, instrument, size, investor,
   lead only), saved searches, 20 rows a page, CSV export (paid), and sources on every row.
2. **Investor profiles** (5.2) and **company profiles** (5.3).
3. **Syndicate map.** The investor graph around one investor, with leads and follows as
   arrows (`NetworkCanvas` exists).
4. **Patterns.** One page per pattern from §6, each with a plain sentence on top ("In 2025,
   62% of Kenyan Series A rounds had a foreign lead (n = 21)"), the chart, then the rows.
5. **Alerts.** By email, through `sendLogged` and the weekly digest:
   - a new round in your sector or country;
   - a fund you watch led a round;
   - a portfolio company of yours raised.
6. **Monthly report.** Generated from `market_snapshots` with sources and checked by a
   person before it goes out. Free as a teaser; the full version is paid.
7. **API.** Read-only keys per team, the same style as the Gee API (`/v1`, OpenAPI), with
   rate limits from `rate-limit.ts`.

### 7.2 Free vs paid (proposal, to decide in §10)

| | Free (signed in) | Pro (one person) | Team (5 seats) | Data licence / API |
|---|---|---|---|---|
| Deals | Last 30 days, headline fields | Full history, all fields, sources | Same | Bulk + API |
| Profiles | Basic | Full: patterns, follow-on, people | Same + shared notes | — |
| Exports and alerts | — | CSV 500 rows/month, 10 alerts | 5,000 rows, shared alerts | Unlimited |
| Price (proposal) | 0 | $49/month or $490/year (KES equivalent) | $1,500/year | From $5,000/year |

Payments: Paystack already takes card and M-Pesa. Today's packages are one-off with no
subscription (`pricing-plan.md`). Investors expect annual plans with invoices, which means
adding renewable passes (`billing` allowances with an end date) and invoicing.

### 7.3 Trust features (what makes it worth paying for)

- A **methodology page**: sources, what counts as a round, how leads are decided, how
  often data updates, and known gaps.
- **"Report an error"** on every number. It goes to a review queue, and corrections are
  logged publicly per profile ("corrected 3 Jan from the fund's own announcement").
- **Claimed funds** can confirm or correct their own rounds (claiming exists); a badge
  shows "confirmed by the fund".

### 7.4 Give to get

Funds that add or confirm their rounds get Pro free while they keep adding. This is how
Crunchbase and Briter grew, and it is the only way to get undisclosed amounts right.

---

## 8. Phases (each ends with something people can use)

| Phase | Weeks | Build | Done when |
|---|---|---|---|
| **0. Clean + history** | 1–3 | Finish the SME read. Fix instrument and stage vocabularies with a migration that maps the old values. Junk-name filter. Re-read the 529 unknown roles. Admin › Data quality page with §4.4 numbers. `history` action back to 2015 (§4.5) | Leads on ≥ 40% of rounds; no duplicate investors; each year 2015–2025 at ≥ 80% of published yearly counts |
| **1. Extract v2** | 2–4 | `deal_sources`, `deal_facts`, v2 prompt and roles, multi-source merge and review queue, daily FX table, history crawl of the top 30 sites, fund "news" pages | ≥ 1,500 rounds 2019–2026; 50-row weekly accuracy check ≥ 95% |
| **2. Profiles** | 4–7 | `investor_relationships`, `investor_stats`, `company_rounds`, `investor_vehicles`; investor profile v2 (5.2), company profile round history | Every investor in a round has a profile with co-investors, leads and follows, and follow-on |
| **3. Patterns** | 7–10 | Nightly views for §6, pattern pages, `market_snapshots`, first monthly report | 8 patterns live with *n* and sources; one report published |
| **4. Paid product** | 10–13 | Plans and seats, renewable passes and invoices, exports, alerts, API keys, methodology page, "Report an error" | 10 funds in a free pilot; 3 paying by week 13 |
| **5. Grow** | ongoing | Give-to-get, a person reviewing data weekly, quarterly reports, new sources | Retention of pilot funds; rounds/year coverage vs Briter's published counts |

**Built so far (19 Dec 2026):**
- **Phase 0:**
  - duplicate investors folded;
  - SME Support Centre's name removed from everything users see;
  - the SME list being read every 3 hours;
  - `history` back to 2015, every 20 minutes, with the Internet Archive for sites that refuse us;
  - one spelling per stage and instrument (`_shared/deal-vocab.ts`, `deal_stage_norm` /
    `deal_instrument_norm`, applied to every write and to old rows);
  - junk names refused (`graph_junk_name`) and removed;
  - Admin › Data quality: coverage against targets, startups per year next to Disrupt
    Africa's counts, review queue, accuracy check.
- **Phase 1:**
  - extractor v2: roles, instrument, original currency, and the words behind each fact,
    checked against the article;
  - `deal_sources`, `deal_facts`, `deal_review`;
  - `fx_rates` (currency-api daily from March 2024, ECB back to 2015) and `fx_to_usd`;
  - every old article re-read with v2, rounds with an unknown role first (`deal_v2_reread_next`).

  All of this is in migration `20261231200000_deal_data_v2.sql` (with
  `20261231210000_data_quality.sql`).
- **Phase 2:**
  - `investor_relationships` (directed: who led, who joined), `investor_stats` (per year,
    local vs foreign), `company_rounds` and `investor_vehicles` (numbered funds roll up to
    the firm), rebuilt nightly by `rebuild_investor_analytics()`
    (`20261231220000_investor_analytics.sql`);
  - investor profile: pace (active / slowing / no rounds in 12 months), round sizes joined
    with n, seed follow-on rate, who it follows and who follows it, its companies afterwards,
    activity from 2015;
  - company profile: rounds in order with leads, others, returning investors, months
    between rounds, step-up and every source.
- **Phase 3:**
  - eleven patterns rebuilt nightly by `rebuild_market_patterns()` into `market_patterns`
    (`20261231230000_market_patterns.sql`): lead → follower, syndicates, seed → Series A
    by country, who leads Seed / Series A by country × sector, local vs foreign leads,
    momentum and new names, new funds and their rounds since, round sizes (median and
    middle half), months seed → Series A, debt and grant share, founders raising vs
    investors active (anonymous, sectors with 5+ founders only);
  - every number with its n, marked under 10; read through `market_pattern()` by graph
    viewers;
  - `market_snapshots`: monthly totals frozen from December 2026;
  - monthly report: an admin builds the draft (`admin_draft_report`), reads it and
    publishes it (`admin_publish_report`); only published reports are shown;
  - Market › Patterns tab (`MarketPatterns.tsx`, `MonthlyReports.tsx`, `lib/market-patterns.ts`).
- **Phase 4 (trust):** `/methodology`; "Report an error" on every round, profile and pattern
  (`data_error_reports`, Admin › Error reports); fixed reports listed publicly on the
  profile (`data_corrections`); claimed funds confirm their rounds ("confirmed by the
  fund") (`20261231240000_data_trust.sql`).
- **Phase 4 (plans):** Market Pro (month, year), Team (5 seats) and Data licence as billing
  products, **off sale until prices are decided** (§10.1; set in Admin › Price list);
  renewal adds time after the current end; seats by email; CSV export counted per month;
  alerts (2 free, more with a plan) emailed daily by `market-alerts`, with Follow on
  investor and company profiles; numbered invoices with the buyer's details
  (`20261231250000_data_plans.sql`). What is free to read is unchanged until §10.2 is
  decided.
- **Phase 4 (API):** read-only `data-api` (`/v1/deals`, investors, companies, patterns,
  OpenAPI at `/v1/openapi.json`) for Data licence keys; keys kept as SHA-256 only, 5 per
  person, revocable, stop when the plan ends (`20261231260000_data_api.sql`).
- **Phase 5 (grow)** (`20261231270000_grow.sql`):
  - fund websites in the history reader: funds with 3+ published rounds since 2019 and a
    website become `history_sites` of kind `fund` (`history_add_fund_sites`, 40 to start);
  - investor type read from the name when nothing better is known (DFI, angel network,
    accelerator, family office, foundation, venture debt, bank, government, VC), marked
    "(from its name)" on the profile; only investors in a published round or portfolio;
  - claimed funds add their own rounds (`fund_submit_round`, 30 a day); an admin approves
    or rejects them in Admin › Error reports and fund rounds; approved rounds go through
    `deal_radar_ingest` and are marked "confirmed by the fund";
  - give-to-get: a fund that confirms 5 rounds or has 2 rounds approved in 90 days gets
    30 days of Market Pro (`data_contributor`, `give_to_get_grant()`, nightly);
  - quarterly reports next to the monthly ones (`market_reports.period`).

---

## 9. What it takes

- **People.**
  - A data reviewer, about 10 h a week: the 50-row accuracy check, the review queue and
    merge decisions.
  - Design time for the explorer and pattern pages.
  - Five friendly funds for the pilot.
- **AI cost.**
  - About one model call per article. The SME history is about 900 calls, re-reading old
    roles about 400, and the daily flow is about 50–150.
  - All of this is well under the 3,000-calls-a-day ceiling (`AI_DAILY_CALLS`), and costs
    are logged in `ai_calls`.
  - Re-reading for v2 is a one-off of about 2,000 calls.
- **Infrastructure.**
  - Nightly SQL views on Supabase. These are fine at today's size; a compute upgrade
    becomes likely past about 50k rounds.
  - The API reuses the Gee API patterns.
- **Legal.**
  - We store facts and links, not article text.
  - We respect robots.txt and paywalls.
  - Each source gets a takedown path.
  - Terms of use for the data licence need to be written: no resale, attribution.
- **Rules that apply** (`CLAUDE.md`): the server writes every number, tests go in
  `supabase/tests/`, admin writes go through checked RPCs, truth only, phones first, lists
  paged 20 at a time.

---

## 10. Decisions needed

1. **Price and billing.** Annual subscriptions for investors, which would be a first for
   VenturePrep, or packages only? And should we price in USD with KES shown, or the other way
   round?
2. **What is free.** Is 30 days of deals plus basic profiles enough to pull people in
   without giving the product away?
3. **Pilot funds.** Which 5–10 funds should we invite, and who makes the introductions?
4. **Show investors to founders.** The same profiles would power Investor Match. Should
   founders see the full investor profile (patterns included) or a lighter one?
5. **Data reviewer.** In-house or part-time contractor?
6. **Name.** A brand for the data product, or keep it inside Market Intelligence?
