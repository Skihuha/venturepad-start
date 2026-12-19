# Market Explorer — how investors, advisors and founders see the investor data

*Written 19 Dec 2026. Follows `INVESTOR_DATA_PRODUCT_PLAN.md`, which built the data (phases 0–5).
This plan is about the screens: who opens them, what they are trying to get done, and what
we show them so they would pay for it.*

---

## 1. The goal in one line

An angel, VC, DFI, impact fund, accelerator, corporate or family office deciding where to
put money in Africa opens VenturePrep **before** Crunchbase, because the answers here are
African, sourced line by line, and say who actually led.

## 2. Who opens it and what they need to get done

| Who | What they are trying to do | The questions they bring | What we have for it today |
|-----|---------------------------|--------------------------|---------------------------|
| **VC partner / analyst** | Build a pipeline, pick co-investors, price a round | Which sectors and countries are getting funded now? Who leads Seed / Series A in Kenya fintech? Who follows whom? What is a normal Series A here? Which of last year's seed companies raised again? | Deals list, Patterns (lead → follower, who leads, round sizes, seed → A), investor profiles with co-investors |
| **Angel / angel network** | Find deals to join, find a lead to follow, check a founder's story | Who are the active leads I could follow into a round? Has this company really raised what it says? Who else invested, so I can call them? | Company profile with every round and source, investor profile |
| **DFI / impact fund** | Find where capital is missing, report on the market, find local partners | Where is money not going (country, sector, stage, women-led)? Local vs foreign leads? Which local funds are active and can co-invest? Debt and grant share? | Patterns (local/foreign, instruments, demand vs supply), investor types |
| **Accelerator / programme** | Show their alumni raise; find follow-on investors for a cohort | Who funds companies after programmes like mine? Which of my alumni raised, from whom? | Company rounds, "who follows it" on investor profiles |
| **Corporate / family office** | Understand a market before entering; find funds to back (LP) | Which funds are active and growing? New funds raised? Who is slowing down? | Pace (active / slowing), new funds, fund vehicles |
| **Advisor** | Help founders target the right investors | Who invests in my client's sector and stage right now? Who replies? | Investor Match, investor graph |
| **Founder** | Target investors, benchmark the raise | Who funds companies like mine now? What size is normal at my stage? How long between Seed and A? | Investor Match, Raising like you, Patterns |

The common jobs across all of them, in the order they come up:

1. **See the market** — what is being funded now, where, at what size (and how that is changing).
2. **Find who** — the investors active in my slice, the leads, the co-investors.
3. **Check one deal or one company** — its full round history, every source, who to call.
4. **Keep watch** — tell me when a fund I follow does a deal or my slice moves.
5. **Take it with me** — export, a PDF for an IC memo, the API.

## 3. What others offer (Dec 2026)

| Product | What you get | Price |
|---------|--------------|-------|
| [Crunchbase Pro](https://about.crunchbase.com/pricing) | Global, 4M+ companies; AI search; investor insights and "likely investors"; lists and alerts; exports | $49–99 a month; Business from $199 |
| [Briter Intelligence](https://www.briter.co/products/briter-intelligence) | ~9,000 organisations in Africa; dashboards and filters; deal tracker; downloads, CRM links; Premium has seats, API, data extraction | Mostly free to read; Premium by quote |
| [Africa: The Big Deal](https://thebigdeal.gumroad.com/l/etbeaf) | One Excel file a month: $100K+ deals since 2019 (2,800+), sector, amount, investors, press link | About $215–239 a year (single user); enterprise licence $1,500 |
| Dealroom, PitchBook | Deep global data, Africa thin; enterprise sales | Thousands of dollars a year |

Where we can win, because nobody else in that table does all of it:

- **Who led, in the article's own words.** Others list investors as a flat list; we store lead /
  co-lead / participant / follow-on, with the sentence behind it.
- **A source on every fact**, disagreements shown, a public correction log, funds confirming
  their own rounds.
- **Relationships, not rows**: who follows whom, syndicates, seed → A by investor.
- **The demand side**: founders raising right now (anonymous counts) next to who is investing.
  Nobody else has it.
- **Paid locally**: KES, M-Pesa and card, invoices.
- **One place from reading to acting**: profile → deal team with sources → claimed-fund deal flow.

## 4. What must be true before anyone pays (Phase A0, do first)

A production check on 19 Dec found the following.

- **Scope.** The largest "rounds" of the last 12 months are not startup rounds:
  - a $3.6B acquisition;
  - an IPO;
  - Dangote's refinery (twice);
  - a UK bank (Monzo);
  - a trading company.

  This makes the 12-month total read $11.9B, which no informed reader would believe.

  The fix:
  - every deal gets a **scope**: `startup` (African tech / startup round), `exit`
    (acquisition, IPO), `other` (corporate, project finance, non-African company).
  - Totals, patterns and alerts count `startup` only. Exits get their own list.
  - The extractor and `deal_radar_ingest` set the scope; old rows are classified once, and
    rows that can't be classified go to the review queue.
- **Duplicates.** Moove has two $250M rows a month apart. A same-company, same-amount check
  within 90 days goes to the review queue.
- **Country.** 85 published deals have no country. They are filled from the company's other
  rows or the article, and the rest go to review.
- **Coverage before 2022 is thin.** We have 2 to 20 rounds a year for 2015–2021 (the history
  reader is still working through archives). Every chart before 2022 says "coverage
  building", and the Data quality page shows the count against Disrupt Africa's.
- **A totals check.** Our yearly count and dollar total for startups sit next to a published
  benchmark in Admin › Data quality. We don't sell a year that is more than 30% off without
  saying so on screen.

## 5. The screens

`/market-intelligence` becomes **Market**, with five tabs in the order of the jobs above.
The tabs are the same on phones and computers. Phones get cards and computers get tables;
lists are paged 20 at a time.

### 5.1 Overview (replaces "Market Signals")
- **The headline numbers for the last 12 months:**
  - startup rounds;
  - dollars disclosed;
  - median Seed and Series A;
  - active investors;
  - new funds.

  Each number shows its n and the change against the 12 months before.
- **This month**: a link to the latest published report (monthly or quarterly).
- **Where the money went**: the country map plus the sector × stage heatmap (existing
  components, startup scope only). Tapping a cell opens Deals already filtered.
- **Who is leading now**: the top 10 leads of the last 12 months, with a pace badge.
- **What changed**:
  - momentum (new names, investors slowing down);
  - new funds raised;
  - all of these come from `market_patterns`.
- **For you** (needs a sign-in):
  - founders see "raising like you";
  - investors see their claimed fund's slice;
  - anyone sees their saved searches and follows.

### 5.2 Deals (the explorer)
- **Filters**:
  - country (or region);
  - sector;
  - stage;
  - instrument;
  - amount range;
  - date range;
  - investor (any role / led);
  - local or foreign lead;
  - women-led, when known.

  Filters sit in one row on computers and in a sheet on phones. They are kept in the URL, so
  a filtered view can be shared.
- **Each row shows**:
  - the company;
  - stage and instrument;
  - the amount as written plus USD;
  - the date;
  - the lead(s) first, then the others;
  - the number of sources, with "confirmed by the fund" where it applies.

  Tapping a row opens the round: every source with its sentence, plus disagreements.
- **The summary above the list** changes with the filters: count, total, median, the top
  leads in this slice.
- **Save this search**, which becomes an alert (uses `data_alerts`).
- **Export CSV**, under the plan's monthly limit (`data_export_deals`).
- **Exits**: a separate toggle that shows acquisitions and IPOs.

### 5.3 Investors (the directory, rebuilt)
- **Filters**:
  - type (VC, angel network, DFI, accelerator, family office, corporate, foundation,
    venture debt);
  - HQ (Africa or outside);
  - active in this country, sector or stage in the last 1, 2, 3 or 5 years;
  - leads rounds (yes or no);
  - cheque size.
- **Sorting**: rounds in the last 12 months, rounds led, follow-on rate, newest fund.
- **Each card shows**:
  - name and type;
  - pace;
  - rounds in the last 12 months (led / joined);
  - its top sectors and countries;
  - the last deal and its date.
- **Co-investor finder**: "who invests alongside ___". Pick one or two investors and see the
  funds that appear in the same rounds, with counts and the rounds themselves (from
  `investor_relationships`).
- **Compare**: up to 3 investors side by side (pace, sizes, sectors, follow-on rate).

### 5.4 Patterns and reports
- **The existing Patterns tab**, ordered by question instead of by table:
  - "Who leads, who follows";
  - "Where money goes";
  - "How companies progress";
  - "Who is raising".
- **Reports**: the monthly and quarterly reports, each with a PDF download (plan holders).
- **The funding news list** (today's "Market Reports") moves here as "News" and keeps its
  links to the articles' own sites.

### 5.5 My market (needs a sign-in)
- **Follows**: investors and companies, with what's new since your last visit.
- **Saved searches** and alerts (2 free, more with a plan).
- **Lists**: the user's own named lists of companies or investors. They can be exported and
  sent to the Investor tracker (founders) or the deal-flow pipeline (investors).
- **The plan panel**: seats, exports used, API keys, invoices.

### 5.6 Profiles (upgrade what exists)
- **Investor profile**. It already has the analytics. Add:
  - **"Check a deal with them"**: the deal team with sources (`investor_team`), plus the funds
    it has co-invested with most — the people to call when confirming a deal;
  - **"What worked"**: its companies that raised again, and how fast;
  - **a sourced fact sheet as a PDF** for an IC memo (every number with its source link).
- **Company profile**. Add:
  - **"Due-diligence pack"**: rounds, investors by role, step-ups, every source, every
    correction, and the claimed-fund confirmations, as a PDF with links;
  - **"Who to ask"**: the lead of the last round, and the people from that fund's deal team.

### 5.7 By role: what each person sees first

| Role | Opens on | Emphasis |
|------|----------|----------|
| Investor (any type) | Overview with their claimed fund's slice | Deals, co-investor finder, due-diligence pack |
| Advisor | Investors | Who funds a client's sector and stage |
| Founder | Overview "for you" ("raising like you") | Investor Match stays the action |
| Admin | Overview plus the Data quality link | |

The investor dashboard (`/investor/dashboard`) gets a "Your market this week" card that links
into Market with the fund's sectors already filtered.

## 6. Free vs paid (needs your decision, §10.2 of the data plan)

Proposal:

| Free (signed in) | Market Pro / Team / Data licence |
|------------------|----------------------------------|
| Overview headline numbers and the map | Full Deals explorer beyond the latest 20, all years |
| Latest 20 deals; every profile's last 3 rounds | Full round history and sources on every profile |
| Patterns headlines | Pattern detail (by country × sector), comparisons |
| 2 alerts, follows | More alerts, saved searches, lists |
| | CSV export, PDF fact sheets and due-diligence packs |
| | Co-investor finder and Compare |
| | Team seats (Team); API (Data licence) |

Signed-out visitors see the Overview's headline numbers and one example profile, so the page
sells itself (the same pattern as `/r/<token>` and the tool previews).

## 7. Build order

| Phase | What | Done when |
|-------|------|-----------|
| **A0 Data you can sell** | Scope column and classifier, exits split out, duplicate check, missing countries, "coverage building" before 2022, benchmark check | 12-month totals pass the benchmark check; no non-startup rows in the totals |
| **A Explorer core** | Market tabs restructured; Overview; Deals explorer with URL filters, summary, round sheet, save search, export; startup scope everywhere | A filtered view can be shared and exported; phones show cards, nothing scrolls sideways |
| **B Investors** | Directory rebuilt with filters and sorting, co-investor finder, compare, investor cards with pace | "Who invests alongside X" answers from `investor_relationships` with the rounds listed |
| **C Check a deal** | "Who to ask", due-diligence pack PDF, investor fact-sheet PDF, "What worked" | A PDF has a source link for every number |
| **D My market** | Follows feed, saved searches, lists to tracker / pipeline, role landing, investor dashboard card | Each role opens on its own view |
| **E Sell it** | Free / paid lines applied, signed-out preview, plan prices on sale, Market plans on the landing page and `/tools` | A plan can be bought end to end with M-Pesa and card |

Each phase gets its own PR with tests:

- `supabase/tests/` for anything the server writes or gates;
- vitest for formatting and filters;
- the smoke test for the routes.

## 8. Decisions needed from you

1. **Where the free line sits** (§6). The proposal above is a starting point.
2. **Prices for Market Pro, Team and Data licence** (Admin › Price list). For reference, The
   Big Deal is about $215–239 a year for one person, Crunchbase Pro $588 a year and up.
3. **Whether exits (acquisitions, IPOs) count** as part of "the market" in headlines, or only
   in their own list. The proposal: their own list.
4. **Which benchmark** we check yearly totals against (Disrupt Africa counts are already in
   `coverage_benchmarks`; a dollar benchmark such as The Big Deal or Briter's annual report
   would need its published figure entered by hand).
