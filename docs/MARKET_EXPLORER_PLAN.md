# Market Explorer — critique and plan

*19 Dec 2026. Follows `INVESTOR_DATA_PRODUCT_PLAN.md` (phases 0–5, built). The first version of
this file was a list of screens. This version starts by taking it apart, and then plans only
what survives.*

---

## Part 1 — The critique

### 1.1 What we are saying vs what we think we are saying

**What we think we are saying:** "Build the whole explorer first, so we know what we have,
then decide what to charge."

**What it actually says:** "Keep building, so the question 'will anyone pay for this, and is
it good enough to pay for?' can wait."

We don't need screens to know what we have. One query tells us (production, 19 Dec 2026):

| 2025 | Rounds | Dollars | Definition |
|------|--------|---------|------------|
| **VenturePrep** | **117** | **$1.09B** | everything published (scope not yet split) |
| [Disrupt Africa](https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf) | 178 startups | $1.64B | tech startups; a floor, not a full count |
| [Africa: The Big Deal](https://guardian.ng/?p=2760592) | Q1 alone: 163 deals | ~$3.2B | startups, $100K+ deals, incl. debt and grants |
| [Briter](https://techcabal.com/2026/01/26/local-investors-tech-investment/) | 635 disclosed (+365 undisclosed) | $3.8B | disclosed deals plus estimated undisclosed |
| [Partech](https://partechpartners.com/news/2025-partech-africa-tech-vc-report-african-tech-funding-rebounds-to-us41b-driven-by-record-debt-activity-and-disciplined-equity-growth) | 462 equity + 107 debt | $4.1B | tech, equity + debt |

So:

- **By deal count, we hold roughly one round in five** of what the trackers count for 2025.
- **By dollars, we hold roughly a third.**
- For 2015–2021 we hold 2–20 rounds a year, against Disrupt Africa's 125–564 startups.
- What we do hold includes rows that are not startup rounds:
  - a $3.6B acquisition;
  - an IPO;
  - Dangote's refinery (twice);
  - Monzo, a UK bank;
  - a duplicated $250M Moove round.

**What we have is a strong engine (sources, roles, relationships) running on a fifth of the
market.**

### 1.2 Where the reasoning breaks

**1. The plan was written from imagined users.**
- It lists seven personas and five jobs, and not one of them came from a conversation.
- Usage says otherwise:
  - Market was opened 11 times, by 6 people, in the last 60 days;
  - we have 5 investor accounts and 3 advisor accounts;
  - the paywall was seen 14 times;
  - nobody has asked to buy data.
- The personas table is a guess dressed as research.

**2. Every advantage we claimed needs coverage we don't have.**
- "Who led, in the article's own words" and "who follows whom" are only better than a flat list
  if the list is nearly complete.
- A VC's first move in any data product is to look up **their own fund and portfolio**. With
  one round in five, most funds find their profile missing most of their deals within 30
  seconds, and they never come back.
- The same applies to "who is leading now", "pace: slowing" and "co-investors": computed on 20%
  of the deals, these aren't just incomplete, they are **wrong**. A fund that did 8 deals shows
  as "slowing" because we saw 2 of them.

**3. We would be selling less than a $215 spreadsheet.**
- The Big Deal sells an Excel file with 2,800+ deals since 2019 for about $215–239 a year
  ([listing](https://thebigdeal.gumroad.com/l/bQSRD/africabigdeal)).
- Briter is mostly free to read, with Premium by quote
  ([pricing](https://www.briter.co/pricing)).
- We have about 770 published rounds since 2019, 332 of them in 2026, and some of those are out of scope.
- A live explorer on fewer rows than a cheap spreadsheet loses on the first comparison, however
  good the screens are.

**4. "Investors" is not one customer.**

| Who | Pays for data? | What they actually buy |
|-----|----------------|------------------------|
| Angels, angel networks | Rarely | Deal flow, not data |
| African VCs | A little. They already use Briter (free) and Big Deal (cheap) | A faster answer to "who co-invests / who leads X" |
| DFIs, impact funds, LPs, foundations | Yes, they have budgets for market studies | Sourced numbers for reports and investment committee papers, gap analysis, custom cuts |
| Consultancies, corporates entering Africa | Yes | Market sizing, lists, custom research |
| Accelerators | Some, from donor money | Proof their alumni raised; follow-on investors |
| Founders | Our 50 users | Investor Match, which we already have |

The plan built one explorer for all of them. The buyers with budgets (DFIs, LPs,
consultancies) want **trusted totals and exports for reports**, not a co-investor finder.

**5. Five tabs and about 25 features is the "bulky without things to do" product you said you
don't want.**
- Overview, Deals, Investors, Patterns, My market, compare, lists, two kinds of PDF,
  role landings...
- None of it was ranked by evidence that someone wants it.

**6. The benchmark plan compared numbers that don't measure the same thing.**
- Disrupt Africa counts *startups* and calls it a floor.
- Big Deal counts $100K+ *deals*, including debt and exits.
- Partech counts *tech* equity + debt.
- Briter adds *estimated undisclosed* deals.

Showing their numbers next to ours only means something if we compute **our number under each
one's definition**.

**7. Exits.**
- You decided exits count in the market, clearly labelled, with a switch to leave them out.
- That fixes acquisitions and IPOs, but it doesn't fix the refinery or the UK bank. Those are
  **out of scope**, not exits.
- So three classes are needed: startup round, exit, and out of scope (hidden from everything).

### 1.3 What we are avoiding, and what it costs

| Avoiding | Cost of another month of it |
|----------|-----------------------------|
| **Talking to the people who would pay** | Another month of building against guesses. Everything since phase 0 was built without one buyer conversation. |
| **Closing the coverage gap** | Every screen we add shows wrong numbers more widely. The first investors who look up their own fund are lost, and they talk to each other. |
| **Putting a public number out** | No credibility and no distribution. Big Deal and Briter built their names by publishing numbers people quote. Ours are quoted by no one. |
| **Deciding who the buyer is** | Pricing "at the end" turns into pricing for nobody. |

### 1.4 What people already there do differently

- **Africa: The Big Deal** started as a free monthly newsletter with the numbers. Trust came
  first, then a cheap dataset, then enterprise licences.
- **Briter** keeps reading free and makes money from premium seats, the API and **custom
  research for DFIs and corporates**.
- **Crunchbase** won on coverage first and features second. Its paid hooks are search, lists,
  alerts and export, the boring workflow ([pricing](https://about.crunchbase.com/pricing)).

None of them launched with a five-tab explorer on partial data.

### 1.5 What we know, what we think, what we must find out

| Claim | Status | How we find out | By when |
|-------|--------|-----------------|---------|
| Our 2025–2026 coverage is ~20% of deals | **Known** (query + benchmarks) | — | done |
| Roles, sources and relationships are rarer than a flat investor list | Known (Big Deal/Briter list investors flat) | — | done |
| Investors will look up their own fund first | Strong belief | Watch the first 10 sessions; ask in interviews | Interview week |
| DFIs / consultancies will pay for sourced exports and custom cuts | Belief | 10 conversations, 3 paid custom answers (concierge) | 4 weeks |
| VCs want "who co-invests with X / who leads X" | Belief | Same interviews; usage of the co-investor page | 4 weeks |
| We can reach 80%+ of 2025–2026 rounds | **Unknown** — the key risk | Recall test (§2.1) each week | Weekly |
| Funds will add their own rounds (give-to-get) | Unknown | Claimed funds that use "Add a round" | 8 weeks |
| Founders want investor-side market data | Doubtful; they want Investor Match | Keep Investor Match as their door | — |

---

## Part 2 — The plan that survives the critique

### 2.0 The rule

**Coverage before screens; one buyer before ten personas; three things that work before five
tabs.**

### 2.1 Step 1 — Data you can stand behind (starts now)

1. **Scope on every deal.**
   - The classes are `startup` (an African tech/startup round), `exit` (acquisition, IPO,
     secondary sale) and `out_of_scope` (corporate or project finance, a non-African company,
     public markets).
   - The extractor sets the scope on new rows; old rows are classified once.
   - Unsure rows go to the review queue.
   - `out_of_scope` rows are hidden everywhere.
2. **Exits are counted in the market, labelled, with a switch.**
   - Every total says "including N exits ($X)".
   - One switch, "Leave out exits", applies across Market, and it is part of the URL.
3. **Duplicates**: the same company with a similar amount within 90 days goes to review.
4. **Missing countries**: filled from the company's other rows; the rest go to review.
5. **Recall test, the number that runs this plan.**
   - Each week, take 50 rounds named publicly by the trackers (their monthly posts and reports
     name deals) and check how many we have, with the right lead and amount.
   - Show recall in Admin › Data quality. The target is **80% for 2025–2026** before anything
     is sold.
   - Every miss goes into a queue the history reader and the source list work from.
6. **Coverage push, ordered by what the recall test misses.**
   - Add the news sites the misses came from.
   - Read fund websites (already started).
   - Lean on claimed funds to add their rounds.
7. **Benchmarks: all of them, compared fairly.**
   - Add Big Deal, Briter, Partech and AVCA next to Disrupt Africa in `coverage_benchmarks`.
     For each: year, count, dollars, the **definition** and the link.
   - Show our own number **computed under each definition** (startups that raised; $100K+
     deals incl. exits; tech equity + debt) next to theirs. Show this in Admin first, and in
     public once recall is ≥ 80%.

### 2.2 Step 2 — Ten conversations (runs alongside step 1, same weeks)

- **Who:** 3 African VCs, 2 angel networks, 2 DFIs / impact funds, 2 accelerators, and 1
  consultancy or corporate. Start with the 5 investor accounts we have and the funds that
  claimed their profiles.
- **Script:** what decision did you make last month that needed market data? Where did you
  get it? What was wrong with it? What did it cost you (money, time)? What would you have paid
  for the answer?
- **Concierge test:**
  - Each person names one real question ("who led Kenyan agritech seed in 2025?").
  - We answer it within 48 hours from our data, with sources, as a CSV or PDF.
  - We ask whether they would pay for the next one.
- **Output:** a table of their questions, ranked by how often they come up and whether money
  is attached. **That table, not this file, decides what gets built in step 3.**

### 2.3 Step 3 — The product, at its smallest

Unless the interviews say otherwise, the smallest product that does a full job has three parts.

1. **Deals explorer** (one screen, at `/market-intelligence`, Deals first):
   - **Filters**:
     - country or region;
     - sector;
     - stage;
     - instrument;
     - amount range;
     - date range;
     - investor (any role or led);
     - the exits switch.
   - Filters are kept in the URL, so a view can be shared.
   - **A summary that follows the filters**: count, total, median, the top 5 leads in this
     slice. Every number shows its n, and "coverage building" appears where recall is under
     80%.
   - **Each row**: company, stage, amount as written plus USD, date, leads first, the number of
     sources. Tapping a row opens every source with its sentence.
   - **Save this search**, which becomes a weekly email (the existing `data_alerts`).
   - **Export CSV** (the existing `data_export_deals`).
   - Phones get cards and computers a table; pages of 20.
   - This is the Big Deal spreadsheet, but live, filtered, sourced and with roles.
2. **Investor page as the "check it" page**:
   - It already has pace, sizes, follow-on rate and co-investors.
   - Add **"Co-invests most with"**, with the shared rounds listed (from
     `investor_relationships`). That answers "who do I call to confirm this deal" and "who can
     I syndicate with".
   - Add **a "Last updated" line and "Missing a round? Tell us"**, which turns each visit into
     a coverage report (the existing `report_data_error`).
3. **The weekly email is the product for most people.**
   - Investors live in email.
   - A saved search sends "N new rounds in your slice this week", with leads and sources.
   - This already exists in `market-alerts`; it only needs to be fed by saved searches from
     the explorer.

What stays as it is: Patterns and reports (they exist) and company pages (they exist).

What waits until a conversation asks for it, so it is **not built now**:
- an Overview redesign;
- compare;
- lists;
- PDF fact sheets and due-diligence packs;
- role landing pages;
- a "My market" tab.

### 2.4 Step 4 — Be quoted (once recall ≥ 80%)

- **A public monthly number:**
  - a page and a post: "Startup funding in Africa, November 2026: N rounds, $X, top leads";
  - every round links to its source;
  - the definition is stated and the trackers' numbers sit beside ours.
- It is free, shareable, and it is how the Big Deal and Briter built trust.
- Monthly reports already exist (`admin_publish_report`). This makes them public with a link
  into the explorer.
- It ships with a **signed-out preview**: the monthly numbers and one filtered view.

### 2.5 Step 5 — Price (last, as decided)

- By then we will know who the buyer is from steps 2–3. Usage will show which actions (export,
  saved searches, API) people come back for.
- The plans in Admin › Price list stay off sale until then.

### 2.6 How we know it is working

| Measure | Target before selling |
|---------|----------------------|
| Recall, 2025–2026 (weekly test) | ≥ 80% of named rounds, right lead and amount |
| Out-of-scope rows in totals | 0 |
| Conversations held / paid concierge answers | 10 / 3 |
| People who save a search or export in a week | 15 |
| People who come back in a second week | 50% of the above |
| Funds adding or confirming rounds | 10 |

## Part 3 — Decisions already made (19 Dec)

- **Prices come last**, after the product is built and used.
- **Exits are part of the market**, always labelled, with a switch to leave them out.
- **Benchmarks:**
  - Disrupt Africa, and the others too: Big Deal, Briter, Partech, AVCA;
  - each shown with its definition;
  - our number is computed under each definition.

## Part 4 — Built (19 Dec): steps 1–4, everything free

Prices (step 5) wait for what people do with it.

**Step 1, data you can stand behind** (`supabase/migrations/20261231280000_market_explorer.sql`):
- Every deal has a scope: startup, exit or out of scope. A rule decides the clear cases; the model reads the rest (deal-radar `scope`, every 30 minutes), and unsure answers go to the review queue. Out of scope means rejected, and it can be undone.
- Exits are counted apart everywhere: explorer totals, patterns, investor analytics, reports and the data API (`exits=include|exclude|only`).
- Duplicates and missing countries are found nightly and go to the review queue; a person merges or fills them.
- Recall test:
  - rows pasted from trackers' public posts go to Admin › Data quality › Recall;
  - they are matched nightly, with a target of 80%;
  - misses that have a link are read by deal-radar `queue`.
- Benchmarks:
  - Partech, Briter, Big Deal, AVCA and Disrupt Africa, each with its definition;
  - our number is counted under each tracker's rule (`market_benchmarks`).

**Step 2, conversations:**
- "Ask us" in Deals sends a question to Admin › Data quality › Questions.
- A person answers it, and the answer is emailed within the hour.
- The asker says whether it helped and whether they'd pay. These answers are the price signal.

**Step 3, the smallest product** (Market › Deals, first tab):
- Filters live in the URL:
  - search, country or region, sector, stages, when, amount, instrument;
  - investor, with "only when they led";
  - exits, and sort.
- The summary shows:
  - rounds and the dollars disclosed;
  - the median round and the number of companies;
  - exits apart, with "Leave exits out";
  - top leads, by year and by stage;
  - a coverage line against a tracker.
- The list shows 20 at a time: cards on phones, a table on wider screens.
- The round sheet (`?round=`) shows:
  - the amount as written;
  - each investor with their role and the article's words;
  - facts and sources;
  - where sources disagree, and corrections;
  - "Report an error".
- Save search sends a weekly or daily email. CSV export allows 1,000 free rows a month. You can also copy the link.
- Investor profiles show "Co-invests most with", with the shared rounds. Investor and company profiles have "Missing a round? Tell us".

**Step 4, the public number:**
- `/africa-funding`, for signed-out visitors, shows:
  - the last 12 full months;
  - how complete we are (recall);
  - the trackers compared with us;
  - the published reports.
- It is linked from the homepage footer and from Market.

**What needs a person:**
- Paste tracker rounds into Recall each week.
- Answer questions within two working days.
- Clear the review queue: scope, duplicates, countries.
- Hold the ten conversations.
- Watch Admin › Data quality › "Is anyone using it?" before setting any price.

## Sources

- [Partech 2025 Africa Tech VC report](https://partechpartners.com/news/2025-partech-africa-tech-vc-report-african-tech-funding-rebounds-to-us41b-driven-by-record-debt-activity-and-disciplined-equity-growth)
- [Briter Africa Investment Report 2025](https://www.briter.co/insights/reports/africa-investment-report-2025) and the [TechCabal summary](https://techcabal.com/2026/01/26/local-investors-tech-investment/)
- [Disrupt Africa, African Tech Startups Funding Report 2025](https://engineeringnews.co.za/article/funding-for-tech-startups-in-africa-up-46-in-2025-after-two-years-of-declines-2026-02-03)
- [Africa: The Big Deal 2025 total](https://guardian.ng/?p=2760592), [Q1 2025](https://www.ntu.edu.sg/cas/news-events/news/detail/start-up-funding-in-africa-surges-yoy-in-h1-2025), [dataset listing](https://thebigdeal.gumroad.com/l/bQSRD/africabigdeal)
- [Briter pricing](https://www.briter.co/pricing), [Briter Intelligence](https://www.briter.co/products/briter-intelligence)
- [Crunchbase pricing](https://about.crunchbase.com/pricing)
