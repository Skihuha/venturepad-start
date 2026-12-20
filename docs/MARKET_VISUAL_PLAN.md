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
2. **One hero chart per tab, with one sentence above it** that says what the chart shows, written
   from the data (for example: "Seed rounds in Kenyan fintech were led by N funds this year; M led
   more than one", with the real numbers filled in). Two or three supporting charts below it. Nothing else.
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
10. **Over years: shares, not totals.** A chart over years shows the mix (share of rounds by stage,
    sector or country), which stays true while our coverage grows. Totals by year appear only next
    to the trackers' counts and our coverage line ("we have about 1 in 2 of the rounds Disrupt
    Africa counts").

---

## 3. The tabs (Market, for investors)

Market today has Deals, Market Signals, Patterns and Market Reports. Market Signals has a
founder/advisor/investor switch, and the investor view is four cards. This plan replaces the
investor side with six tabs. Founders and advisors keep their own Signals view: their questions
are different, and the founder's "Your market" view works.

| # | Tab | The question | Hero chart | Supporting | Taps open |
|---|---|---|---|---|---|
| 1 | **Pulse** | What's moving now? | Rounds per month over 24 months: a line that draws in, ending in a "today" dot, with a 3-month average line and the coverage band shaded behind | Sectors heating up and cooling down (dumbbell: last 6 months vs the 6 before); countries ranked (bars, top 8) | the month's or sector's rounds |
| 2 | **Leads** | Who sets the terms in my space? | Lead leaderboard for the filters: horizontal bars of rounds led in 12 months, split by stage, with a sparkline of each lead's pace | New leads this year (first lead in the space); gone quiet (led before, nothing in 12 months); lead mix by investor type (once types are filled) | that investor's led rounds |
| 3 | **Co-investors** | Who would I be in a round with? | Network around a chosen fund: its 15 most frequent co-investors, line thickness = shared rounds, colour = who led | "Lead → follower" pairs (who joins when X leads); syndicates (groups of 3+ that keep appearing together) | the shared rounds, with roles |
| 4 | **Rounds** | What does a round look like? | Round size by stage: for each stage a strip of rounds (one dot per round), median and middle half marked, n shown | Time between rounds (Seed → A, A → B, median months); instruments (equity, SAFE, debt, grant) once filled | rounds at that size and stage |
| 5 | **Outcomes** | What happened after the cheque? | Seed graduation: of companies that raised a seed in year X, how many raised a Series A within 24 months (bars per cohort, n) | Funds whose seed companies raised again most often (min. 5 companies); exits and acquirers (list, growing) | the companies in that cohort |
| 6 | **Reports** | What changed this month? | The published monthly/quarterly report as a page | Trackers' numbers compared with ours | — |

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
| Stage missing (49% in 12 months) | The model fills stage from the article we already cite (same pass as the scope check: deal-radar reads the words behind the round, a rule maps them, unsure → review). Remaining blanks shown as "Not stated" | Rounds tab and stage splits: ≥ 80% of rounds in the window have a stage |
| Instrument missing (73%) | Same pass: equity, SAFE, convertible, debt, grant from the article text | Instruments chart: ≥ 70% filled |
| Investor type unknown (897) | The model types investors from their own website and name (fund, angel network, DFI, bank, corporate, accelerator); unsure → review | "By investor type" splits: ≥ 80% of rounds' investors typed |
| Coverage before 2022 | The history reader keeps going (already running) | Year-over-year views start at 2022; earlier years carry "thin coverage" |
| Exits (4) | The history reader and fund sites look for acquisitions and listings | Exits list: ≥ 20 exits |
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
3. **Pulse and Leads.** Their data is ready today.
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
