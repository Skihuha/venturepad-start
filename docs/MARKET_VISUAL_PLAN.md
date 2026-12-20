# Market, shown — how investors see the data

*20 Dec 2026. Follows `MARKET_EXPLORER_PLAN.md` (Deals explorer built). This is about turning
what we hold into screens an investor understands in five minutes and wants to come back to.*

---

## 1. What we actually hold (production, 20 Dec 2026)

| | Number | What it means for charts |
|---|---|---|
| Published deals | 795 (315 in 2026, 117 in 2025, 116 in 2024, 106 in 2023, fewer than 55 a year before 2022) | Any line over years shows **our reading growing**, not the market. 2026 reads $5.3B against 2025's $1.0B. Drawn as-is, that "boom" is a lie. |
| Startup rounds, last 12 months, with no stage | 158 of 321 (49%) | A stage chart today hides half the rounds. Stage must be filled first, or "Not stated" shown as its own bar. |
| Deals with no instrument | 577 of 795 (73%) | An equity/debt/SAFE chart isn't ready. |
| Investors with no type | 897 of 1,398 (in 519 rounds) | "Angels vs VCs" can't be drawn honestly yet: 10 angel rounds is our reading gap, not the market. |
| Exits | 4 | An exits tab would be nearly empty. Exits belong inside other views until the history reader finds more. |
| Rounds with a named lead | 465 of 795 (58%) | Good enough for "who leads", if n is shown. |
| Investor relationships | 10,874 | **This is our edge.** Nobody else in African data shows who co-invests with whom, who follows whom, and the rounds behind each link. |
| Countries, last 12 months | NG 73, ZA 54, EG 50, KE 45, unknown 38 | Strong enough for country views. |
| Every number | Links to the article it came from | **The other edge.** Every bar can open the rounds and their sources. |

**Conclusion.** The edge is not the totals. An investor already has Partech's and Briter's totals
for free. What they can't get anywhere else:
1. who leads and who follows, in their sector and stage, this year;
2. who they would be in a round with, and on which companies;
3. what happened to companies after their seed round;
4. the article behind every number, one tap away.

Totals appear only as context, with the coverage line next to them.

---

## 2. Principles: how it stays clear and doesn't overwhelm

1. **One question per tab.** The tab's name is the question.
2. **Each tab is a dashboard, in the same order every time:**
   1. **Tiles.** Four numbers that answer the tab's question, each showing the change since the
      period before.
   2. **What changed.** Three sentences picked from the charts below by the size of the change,
      for example "Debt's share of rounds went from 18% to 31% this quarter". Each opens the
      chart it came from.
   3. **The main chart**, with one sentence above it saying what it shows, written from the
      numbers.
   4. **Breakdowns.** Six to nine smaller charts. Each splits the main chart's measure one way: by
      stage, instrument, size, country, sector, investor type, or local vs foreign.
   5. **Lists.** Ranked names, at most 10, with "See all" opening Deals.

   The breakdowns are what make it interesting. The main chart says *how much*; the breakdowns say
   *what it's made of*.
3. **One filter bar for all tabs** (region/country, sector, stage, period, exits on/off). It sits
   above the tabs and keeps its values as you move between them. The filters people already use
   in Deals become the filters for every chart.
4. **Every mark is a door.** Tapping a bar, a point or a line between two investors opens Deals
   with those rounds, and each round opens its sources. This is the demo moment.
5. **n under every number.** "Median seed $2.3M (n = 53)". Under 10 is marked "few rounds — read
   with care", as the Patterns tab already does.
6. **No chart claims what the data can't hold.** A view stays hidden until its data is good enough
   (section 5). Where a gap remains, it is drawn as its own grey "Not stated" bar, never left out
   silently.
7. **Motion means something.**
   - On a tab's first view, lines draw in and bars grow, in about 600 ms.
   - On a filter change, marks move to their new values, so the eye sees what changed.
   - New rounds since your last visit pulse once.
   - Nothing loops. With "reduce motion" on, the numbers just change.
   - These are Recharts animations plus CSS. Recharts is already installed; no new library is needed.
8. **"Live" means visible freshness, not a ticking counter.**
   - "Updated 14 min ago · 23 new rounds this week" sits at the top. Tapping it shows those rounds.
   - Lines end in a dot at today's date.
9. **Phones first.**
   - Every chart reads at 390px wide.
   - Long lists become ranked bars of at most 10, with "See all" opening Deals.
   - No chart scrolls sideways.
   - Tooltips work by tap.
10. **Tap to focus the whole tab.** Tapping a part of any breakdown (Seed, Kenya, venture debt)
    redraws every chart on the tab for that part, with a chip at the top ("Seed ×") to undo it.
    Tapping it again, or "See rounds", opens Deals.
11. **Over years: shares, not totals.** A chart over years shows the mix (share of rounds by stage,
    sector or country), which stays true while our coverage grows. Totals by year appear only next
    to the trackers' counts and our coverage line ("we have about 1 in 2 of the rounds Disrupt
    Africa counts").

---

## 3. The tabs (Market, for investors)

Market today has Deals, Market Signals, Patterns and Market Reports. Market Signals has a
founder/advisor/investor switch, and the investor view is four cards. This plan replaces the
investor side with six tabs. Founders and advisors keep their own Signals view: their questions
are different, and the founder's "Your market" view works.

Every tab follows the same layout:
- **Computers:** tiles in one row, then "What changed", then the main chart across the full width,
  then the breakdowns three to a row, then the lists.
- **Phones:** everything stacked. The first four breakdowns show, then "Show 5 more signals".

In the tables below, **Ready** means our data is good enough today. **After the fill** means it
waits for the stage, instrument or investor-type pass in section 5. Until then that chart doesn't
show.

### Tab 1 · Pulse: what's moving now?

**Tiles:**
- rounds in the last 90 days;
- dollars disclosed in them;
- median round;
- companies raising for the first time.

Each tile shows the change against the 90 days before.

**Main chart:** rounds per month over 24 months. The line draws in and ends in a "today" dot,
with a 3-month average and the coverage band behind it. A switch changes it to dollars per month.
Rounds and dollars are never shown on two axes at once.

| Breakdown | Chart | Data |
|---|---|---|
| By stage | share of rounds per quarter, stacked to 100% (Pre-Seed → Growth, plus "Not stated") | After the fill |
| By instrument | share of rounds per quarter: equity, SAFE / note, venture debt, grant | After the fill |
| By size | share of rounds per quarter: under $1M, $1–5M, $5–20M, over $20M | Ready (about 230 rounds with an amount in the last 12 months) |
| By country | top 8 countries ranked by rounds, each with its own 24-month sparkline | Ready |
| By sector | heating up and cooling down: last 6 months against the 6 before, one dumbbell per sector | Ready |
| Debt vs equity money | dollars per quarter, venture debt beside equity (side by side, one axis) | After the fill |
| Local vs foreign lead | share of rounds led by an African-based fund, per quarter | Ready (`local_foreign` pattern) |
| First-time raisers | share of rounds that are the company's first on record, per quarter | Ready |
| Exits | exits per quarter, as markers on their own row under the main chart | Ready, few (4) |

**Lists:** the week's new rounds, live, with "new" on ones since your last visit; the month's
largest rounds.

### Tab 2 · Leads: who sets the terms in my space?

**Tiles:**
- funds that led a round in 12 months;
- share of rounds with a named lead;
- the top 5 leads' share of all leads (how concentrated it is);
- leads new this year.

**Main chart:** lead ranking for the filters. Horizontal bars of rounds led in 12 months, each
bar split by stage, each fund with a small line of its pace.

| Breakdown | Chart | Data |
|---|---|---|
| Top leads per stage | four small ranked lists side by side: Pre-Seed, Seed, Series A, Series B+ (top 5 each) | After the fill |
| By investor type | who leads: VC, DFI, accelerator, angel network, bank, corporate (share of rounds) | After the fill (types) |
| African vs foreign leads | share of rounds per quarter | Ready |
| How concentrated | the top 5 leads' share of all leads, per year | Ready |
| Round size each fund leads | one row per top fund: dots for its led rounds, median marked | Ready |
| Funds × countries | grid: top 10 funds by top 8 countries, shade = rounds led | Ready |
| Funds × sectors | the same grid by sector | Ready |
| New leads | funds whose first lead in this space was this year, by quarter | Ready |
| Gone quiet | led before, nothing in 12 months: when they last led | Ready |

**Lists:** the most active leads this quarter; new leads; gone quiet.

### Tab 3 · Co-investors: who would I be in a round with?

**Fund picker.** It starts on the investor's own fund when they have claimed it; anyone can search
for a fund.

**Tiles:**
- funds it has invested alongside;
- shared rounds;
- its most frequent partner;
- the share of its rounds with a repeat partner.

**Main chart:** a network around the fund. Its 15 most frequent co-investors, line thickness for
shared rounds, colour for who led. It moves into place on load; tap a line to see the rounds.

| Breakdown | Chart | Data |
|---|---|---|
| Partners by stage | who it invests with at Seed, Series A and Series B+ (three short ranked lists) | After the fill |
| Who follows its leads | when this fund leads, who joins, ranked | Ready (576 lead roles) |
| Whose leads it follows | when it joins, who led, ranked | Ready |
| Lead → follower grid | the space's top 8 leads × top 8 followers, shade = times together | Ready |
| Round size of the syndicate | investors per round, by stage (count bars) | Ready |
| African vs foreign partners | share of its partners, per year | Ready |
| Repeat syndicates | groups of 3+ funds that keep appearing together, with how often | Ready (`syndicates` pattern) |
| New partners this year | funds it hadn't invested alongside before | Ready |

**Lists:** shared rounds with the selected partner, with each fund's role.

### Tab 4 · Rounds: what does a round cost?

**Tiles:**
- median Seed;
- median Series A;
- Seed → Series A step-up;
- median months from Seed to Series A.

**Main chart:** round size by stage. One dot per round, the median and middle half marked, n
under each stage, on a log scale for dollars (marked clearly).

| Breakdown | Chart | Data |
|---|---|---|
| Size by country | the same chart for the top 6 countries, one small chart each | After the fill |
| Size by sector | median by sector at Seed and at Series A | After the fill |
| Size over time | median Seed and median Series A per year since 2022, one line each | After the fill |
| Equity vs debt sizes | the same stage, equity rounds beside debt rounds | After the fill |
| Investors per round | count by stage | Ready |
| Months between rounds | spread of Seed → A and A → B gaps | Ready (`time_between` pattern) |
| Written in local currency | share of rounds announced in KES, NGN, ZAR, EGP… against USD | Ready |
| Size bands per stage | how many rounds are under $1M, $1–5M, and so on at each stage | After the fill |

**Lists:** the largest rounds at each stage this year.

### Tab 5 · Outcomes: what happened after the cheque?

**Tiles:**
- share of seed companies that raised a Series A within 24 months;
- median months to do it;
- exits on record;
- the share of seed backers who came back in the next round.

**Main chart:** seed graduation. For each seed year from 2022, the share of companies that raised
again within 24 months, with n per year.

| Breakdown | Chart | Data |
|---|---|---|
| By country | graduation rate for the top 6 countries (n shown; hidden under 10) | Ready, small n |
| By sector | the same by sector | Ready, small n |
| By seed size | did bigger seeds graduate more? (size bands) | Ready |
| By who led the seed | African vs foreign seed lead | Ready |
| Funds whose companies raise again | per fund, at least 5 seed companies | Ready (`graduation` pattern) |
| Who leads the next round | after this fund's seed, who led the Series A | Ready (`lead_follower` pattern) |
| Time to next round | spread of months | Ready |
| Exits | by sector and by type (acquisition, listing), with acquirers listed | Waits for ≥ 20 exits |

**Lists:** recent exits; the companies in the cohort you tapped.

### Tab 6 · Reports: what changed this month?

**Main chart:** this month against last month and the same month last year, on rounds, dollars
and median round.

**Breakdowns:**
- the month's top 5 countries, sectors and leads, each with its own small chart;
- the trackers' numbers against ours, a pair of bars per tracker per year, with each definition.

**List:** past monthly and quarterly reports.

Deals (the explorer) stays first: it is where every tap lands.

**Why this split works.**
- Each tab answers what an investor asks in a partner meeting, in the order they ask it: what's
  hot → who leads → who would I invest with → what does a round cost → does it work.
- Each one makes sense on its own.
- They share one filter bar, so "Kenya, fintech, seed" set once frames all six.

---

## 4. The five-minute demo with an investor

1. **Set their space.** In the filter bar: their region, sector and stage. Every tab now speaks
   about them.
2. **Pulse.** "Here's your space month by month. These sectors are heating up." Tap the busiest
   month: there are the rounds.
3. **Leads.** "These funds led seed in your space this year. Here's where you rank. These are new
   this year." Tap a fund: its rounds open in Deals.
4. **Co-investors.** Pick their own fund. "You co-invested with these funds most. When this fund
   leads, these follow." Tap a line: the shared rounds and who led each.
5. **Open one round.** The amount as the article wrote it, the investors with their roles, the
   quote behind "led by", the sources. "Every number traces to this."
6. **Save the view.** "Get the new rounds in your space every Monday."

The exit question to ask them is: "What would you need here to stop doing this by hand?" The
answer goes into the Questions queue, and from there into prices (step 5 of the explorer plan).

---

## 5. Data before charts: what must be filled first

A chart ships only when its data passes its bar. The background work below raises the data to it.

| Gap | Fix | Bar to show the chart |
|---|---|---|
| Stage missing (49% in 12 months) | The newer reader (extractor v2) re-reads the article we already cite, rounds missing stage or instrument first; it records the stage only when the article states it. Remaining blanks shown as "Not stated" | Stage splits: ≥ 80% of rounds in the window have a stage, **or** ≥ 80% have been re-read (what is still blank is blank in the article, and shows as its own "Not stated" band). Rounds tab: ≥ 80% stated |
| Instrument missing (73%) | Same pass: equity, SAFE, convertible, debt, grant from the article text | Instruments chart: ≥ 70% filled |
| Investor type unknown (897) | The model types investors from their name, website, description and the articles' words about them (fund, angel network, DFI, bank, corporate, accelerator); unsure stays unknown and isn't asked again | "By investor type" splits: ≥ 80% of rounds' investors typed |
| Coverage before 2022 | The history reader keeps going (already running) | Year-over-year views start at 2022; earlier years carry "thin coverage" |
| Exits (4) | The history reader and fund sites look for acquisitions and listings | Exits list: ≥ 20 exits |
| Lead's home country (most leads have none on file) | Look up where lead investors are based | Local vs foreign lead split: ≥ 50% of rounds name a lead whose base is known |
| Duplicates (23 in review) | An admin merges them (Admin › Data quality) | Pulse and Leads: no open duplicates in the window |

---

## 6. Build order

1. **Data pass.** Stage, instrument and investor type filled by the model with sources; the bars
   above shown in Admin › Data quality, so we can see when each chart unlocks.
2. **Shell.**
   - The shared filter bar above the tabs, in the URL like Deals.
   - The "Updated … · n new this week" line.
   - Drill-through from any chart into Deals.
   - One chart frame component with: the title as a question, the one-sentence takeaway, n, "how
     we count", "Report an error", and the animation rules.
3. **Pulse and Leads, complete:** tiles, "What changed", the main chart, every breakdown marked
   Ready, and the lists. Breakdowns that wait for the fill show up as their data passes its bar.
4. **Co-investors.** We have the relationships. The network view reuses the graph page's layout,
   scoped to one fund.
5. **Rounds**, once stage passes 80%. **Outcomes**, once graduation has n ≥ 10 per cohort.
6. **Founders' and advisors' views** borrow the same chart frames. The founder's "Your market"
   becomes Pulse and Leads seen from the founder's side.

Each step ships on its own and is used by real people before the next one starts. Usage of each
tab is tracked (`market_*` funnel events), so we learn which views investors come back to.

---

## 7. Rules every chart follows

- One y-axis. Never two scales on one chart. Two measures (rounds and dollars) are two charts, or
  a toggle.
- Colour follows the thing, not its rank. A sector keeps its colour when filters change.
- Labels and numbers are in the text colour; a coloured mark beside a name carries identity.
- At most 8 colours. A 9th series folds into "Other".
- Status colours (good, warning) are never reused as series colours.
- Every chart has a table view ("Show as table") for screen readers and for copying.
- Dark and light modes each get their own checked palette (run through the palette check before
  shipping).
- Text is at least 12px. Taps are at least 40px. Tooltips open on tap on phones.

---

## 8. Built (December 2026)

- **Data fill.** Re-reads put rounds from the last 24 months that miss stage or instrument first,
  hourly, 20 articles a run. Investor types come from the model every 20 minutes (sure answers
  only). Each deal-radar action has its own hourly limit, so the scope check no longer starves
  news reading. Progress against each bar: Admin › Data quality › "Data for the Market charts".
- **Pulse** (Tab 1), complete: filter bar shared with Deals through the URL, focus chips,
  "Updated … · n added this week", tiles, "What changed", the main chart (rounds or dollars, 3-month
  average, this month shaded, exits row, tap a month → its rounds in Deals), breakdowns (countries,
  sectors, size, first-time raisers, exits; stage, instrument, debt vs equity and local vs foreign
  lead appear as their data passes its bar), and the new and largest rounds.
- On 20 Dec 2026 (432 rounds in 24 months): stage stated 54%, re-read 14%, instrument 30%, lead
  base known on 6% of rounds. Those four charts wait in "Coming as the data fills".
- **Leads** (Tab 2), complete: tiles (funds that led, share of rounds with a named lead, top 5's
  share, first lead in our records this year), the ranking (bars split by stage once stage passes
  its bar; pace line on computers), top-5 share per year, round sizes each fund leads, funds ×
  countries and × sectors grids (tap a column to focus), first leads per quarter, and the lists
  (most active this quarter, new leads, gone quiet). Waiting on data on 20 Dec 2026: top leads per
  stage (59% of led rounds have a stage), by investor type (64% typed), Africa vs abroad (12%).
  No change against the year before is shown on this tab: the new news sources name leads less
  often, so the lead share fell from 76% to 48% because of our reading, not the market. Counts
  of "new" leads are labelled "first lead in our records" for the same reason.
- **Co-investors** (Tab 3), complete: fund picker (the investor's claimed fund first, search for
  any fund, suggestions otherwise; `?fund=` in the URL), tiles (funds alongside, its rounds and
  how many it led, most frequent partner, share of rounds with a repeat partner), the network of
  its 15 most frequent partners (line thickness = shared rounds, colour = who led, moves into place
  once, tap a partner → every round with both and each fund's role), who joins its leads, whose
  leads it joins, syndicate size, repeat syndicates, partners by stage, the space's lead →
  follower grid (8 × 8, last 24 months; tap a column to open that fund), and new partners this
  year. Norrsken22 on 20 Dec 2026: 16 rounds, 10 led, 69 partners, 75% with a repeat partner; by
  stage shows (15 of 16 have a stage); Africa vs abroad waits (5 of 69 partners have a known home
  country).

## 9. Investor experience (December 2026)

An investor (angel, VC, DFI) comes to answer: what is happening in my space, who leads, who
would I invest with, and which founders want me. So:

- **Menu = the views.** Home · Deals · Funding trends · Lead investors · Co-investors · Reports
  (phones: Home · Deals · Trends · More). The page drops its tab strip for investors. "Market
  Signals" (an older per-role summary that the views now cover) and the news list are gone.
- **Names people understand.** Pulse → Funding trends; Leads → Lead investors.
- **Home reads the market through the thesis**: tiles, rounds per month by stage, new rounds and
  who leads in that space, one sector and place at a time; then founders looking for you and deal
  flow, then the fund (claim, confirm rounds, its co-investors), then the thesis.
- **Funding trends** opens on rounds (or dollars) per month split by stage, with the total and its
  3-month average one tap away; then the latest and largest rounds; then "Where is the money
  going?" and "What kind of rounds?"; exits last. 45% of rounds didn't state a stage on 20 Dec
  2026, shown in grey rather than hidden.
- **Co-investors starts with the whole market** (59% of rounds that name an investor had two or
  more; 126 pairs came back together), so it is useful before anyone has a fund in mind. A
  claimed fund still opens on itself, with "Whole market" one tap away.


## 10. Moving charts (December 2026)

Bars said little. The views now lead with charts that show shape and motion, drawn in SVG at
the real width (text stays 12px), moving once on load with CSS only and still under reduced
motion. Data: `market_visuals(filters)` (52 Nairobi weeks; every country's rounds in 12 months
and the last 30 days; up to 600 rounds with an amount).

| Chart | Where | Replaces |
|-------|-------|----------|
| Heartbeat: rounds per week, the line draws itself, last week pulses, ticker of newest rounds | Funding trends top, investor Home | nothing (new) |
| Stage stream: 24 months by stage as a streamgraph, stages switch on and off | Funding trends main chart, investor Home | stacked bars |
| Africa pulse map: bubble per country by rounds, ring on countries with a round in 30 days | Funding trends › Where | top-8 sparkline list (kept as fallback) |
| Size swarm: one dot per round on a log scale, colour = stage, median line, no-amount count stated | Funding trends › What kind | size-band share bars |
| Lead bubbles: packed by rounds led, colour = kind of investor | Lead investors top | nothing (ranking kept below) |
| Flow bands: lead → follower, point at a fund to follow its bands | Co-investors (whole market and a fund's space) | 8×8 heat grid |

Count charts are lollipops; first-time raisers is an area. Every chart keeps its table,
How we count and Report an error.
