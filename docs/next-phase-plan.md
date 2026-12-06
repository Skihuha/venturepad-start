# Next phase: Deal Room pricing help, Deck Doctor pushback, Founder DNA with receipts

December 2026. Three features, each planned from what the code does today. The aim
throughout: a founder who knows nothing should still finish, understand why, and
know what to do next.

## Built (December 2026)

- **Founder DNA v2** (`/agent0`): 12 new questions (9 taps, 3 written), roast tone by
  default, junk-answer checks, one AI follow-up per written answer, 8 Founder Types,
  report with receipts quoting the founder's words. First report free, re-take 5
  credits. Code: `supabase/functions/_shared/dna-core.ts`, `founder-dna` function,
  `FounderDnaPage.tsx`. Old reports still open (legacy view).
- **Deck Doctor on Supabase** (`/deck/review`; old one at `/deck/review/classic`): PDF
  read in the browser, free format check, per-slide pushback with "replace this → with
  this", structure map by stage, top 5 changes, numbers checked across slides, drafts
  for missing slides, ask check against Vault and Deal Room, version comparison.
  Invented numbers are replaced by "[your number]". 8 credits (4 per new version),
  refunded on failure. Code: `_shared/deck-core.ts`, `deck-doctor` function,
  `deck_reviews` table, `DeckDoctorPage.tsx`.
- **Deal Room**: "?" explain card on every term with a worked example in the deal's
  currency (`lib/deal-explain.ts`); "Price my round" on the plan path — 5 questions →
  deal type, valuation range (raise ÷ typical share sold, shown as maths, not a market
  price), ownership now / after / after next round, draft terms, a script
  (`lib/deal-pricing.ts`); sample term sheet tour on the start screen.
  Benchmarks shown with source, link and period (Carta seed dilution 19.5%, Aug 2025;
  Briter median African deal ~US$1M, Jan–Aug 2025; Partech average African seed
  ~US$1.7M, 2025). No reliable published median African seed valuation was found, so
  none is shown. The sources were read from search excerpts; recheck them on the pages
  before using them in marketing.

The sections below are the original plan.

---

## 1. Deal Room: "I don't have a term sheet yet"

### What's there now
The **Planning my raise** path works out how much to raise from monthly spend and
runway, then shows a terms form (instrument, cap, discount, pool…). That form
assumes the founder already knows what a cap or a discount is, and nothing helps
them decide **what to ask for**: which instrument, and at what valuation.

### What founders actually ask
1. "What do these words mean?"
2. "What should my valuation be?"
3. "SAFE, note, equity or a loan: which is right for me?"
4. "What do I say when an investor asks my valuation?"

### The plan (kept small: three screens and a helper that is always there)

**A. "Explain it to me" on every term.** Each field in the terms form gets a `?`.
Tapping it opens a short card:
- what it is, in one sentence;
- a worked example in the founder's own currency, e.g. "At a KSh 300M cap, a KSh
  30M SAFE buys about 10%";
- what's normal at their stage.

The text comes from the clause library we already have (`deal-clauses.ts`), so
there is one source of truth. No AI, no credits.

**B. "Price my round": a 5-question helper** that runs before the terms form on the
planning path.

| # | Question | Why |
|---|----------|-----|
| 1 | What stage are you at? (idea / first users / revenue / growing fast) | Sets what's normal |
| 2 | Monthly revenue now, and growth over the last 3 months | Drives the valuation range |
| 3 | How much do you need? (already worked out from runway) | The raise |
| 4 | Who are you raising from? (friends & angels / angel network / VC / DFI or grant) | Picks the instrument |
| 5 | Where is the company registered? (Kenya, Nigeria, SA, Delaware/Mauritius…) | SAFEs are awkward under some local company law |

The result is one card:
- **Recommended instrument and why.** For example: "Angels at pre-seed: a
  post-money SAFE, because it's quick, cheap and standard. If your company is only
  registered locally, use a convertible note instead. Here's why."
- **A valuation range**, built from the rule investors actually use: *you sell
  10–20% in a round*. So valuation = raise ÷ 15% (range raise ÷ 20% to raise ÷
  10%), then nudged by stage and traction.
  - Market benchmarks (African pre-seed and seed medians) are added **only from a
    sourced, dated table** that we curate (for example Briter Bridges, Partech and
    AVCA reports), with the source shown. No made-up market numbers.
- **"You keep X% after this round, Y% after the next"**, from the deal maths we
  already have.
- **Your draft terms**: a clean, founder-friendly standard offer. For example, a
  post-money SAFE, cap KSh 400M, 20% discount, MFN. It saves straight into the
  deal file, so the terms form is already filled in.
- **"What to say"**: a 3-sentence script for "What's your valuation?", e.g. "We're
  raising $300k on a post-money SAFE at a $2.5M cap. That's 12% for this round,
  which funds 18 months to [milestone]."

**C. "Tour a real term sheet" (optional, phase 2).** A sample standard term sheet
where each clause can be tapped to see the same plain-English card. This is the
best teaching tool for someone who has never seen one, and it needs no AI.

**What we'll avoid:** a valuation calculator that pretends to be precise (DCF,
"scorecard method" sliders). At this stage valuation is a negotiation anchored on
dilution, and saying so honestly is the most useful advice.

**Cost:** free. It's the hook that brings founders into the Deal Room before they
have a term sheet. They come back when they get one.

**Effort:** about 3–4 days, mostly copy plus a small pricing module with tests.

---

## 2. Deck Doctor: "this is wrong, replace it with this"

### What's there now (checked against production data)
- Runs on the Python backend (Render + Celery): 20 completed reviews; 4 decks stuck
  on "processing" since June, which need a timeout.
- Per slide it returns a verdict (pass / concern / fail), an investor "reaction", a
  list of fixes (one sentence each), a whole-slide `suggested_rewrite` and a
  "brutal check".
- Deck level: a narrative score, story-order issues, ask alignment and critical
  gaps.

**The gap:** fixes and rewrites are separate. A founder reads "include a tagline
that quantifies the value" but isn't shown which line to replace, or with what.
There are no investor pushback questions per slide. There's no clear map of which
standard slides are missing or out of order, and no check that the upload is a pitch
deck at all.

### What each slide should show (the "slide card")

```
Slide 4 · Traction                                  ⚠ Fix before sending
What this slide is doing: proving people want it
Investor pushback
  1. "Is the $12k MRR from 3 customers or 300?"           ← why it matters
     Replace:  "$12k MRR"
     With:     "$12k MRR from 41 paying clinics, +18% a month since June"
  2. "Is this one-off pilot money?"
     Prepare to answer: say which pilots converted to paid, and at what price.
Line by line
  "Massive traction across East Africa"  → unclear, unprovable
     With: "Live in Nairobi and Kampala; 41 clinics, 6,200 patients a month"
Missing here: a chart of month-by-month revenue (6 months)
```

Rules for the AI output, enforced in code:
- every problem comes with a replacement, or with an "answer to prepare" when it
  can't be fixed on the slide;
- every replacement **quotes the founder's exact words** it replaces, so the app can
  show "Replace → With" and let them copy it;
- at most 3 pushbacks per slide, worst first;
- numbers are never invented: if a number is missing, the replacement says
  "[your number]" and the card says what to measure.

### Deck-level checks
1. **Is this a pitch deck?**
   - A portrait page layout, more than 150 words a page or more than 40 pages
     means it looks like a business plan or report, not a deck.
   - The founder is told so before any credits are spent.
2. **Structure map against the standard order for their stage:**
   - Cover / one-liner → Problem → Solution → Why now → Market → Product →
     Traction → Business model & unit economics → Go-to-market → Competition →
     Team → Financials → The ask & use of funds.
   - Each slide is shown as ✔ present, ✖ missing, ↕ out of order, or ⧉ two jobs
     crammed into one slide.
   - The checks depend on stage: at pre-seed, unit economics can be "early
     signals"; at seed, CAC, payback and gross margin are expected.
   - **"Add this slide"** gives a ready draft of the missing slide, filled from the
     Vault where possible.
3. **Consistency:** the same number must match everywhere (MRR on slide 4 vs slide
   11), and the ask must match the Vault and the Deal Room.
4. **Top 5 changes**, ranked by how much each one moves an investor. This is the
   first thing the founder sees, above the slide-by-slide detail.
5. **Version 2:** re-upload and see what improved, slide by slide.

### Linking
- An investor's pushbacks feed the **Investor Simulation**: "practise the 5
  hardest questions on your deck".
- The ask check is shared with the **Deal Room**.

### Where it runs: two options
| | A. Keep the Python pipeline (recommended for now) | B. Move to a Supabase Edge Function |
|---|---|---|
| How | New prompt and JSON shape; new UI; add a timeout for stuck jobs | Read PDF pages in the browser (as the data room already does); AI reads text plus layout facts |
| Pros | Works today; can read slide images (vision) when the Claude key works | Same stack as the Deal Room and Simulation; no Render/Celery to keep alive; cheaper |
| Cons | Two backends to keep alive | Loses image reading unless we add a vision model |
| Effort | ~1 week | ~2 weeks |

**Recommendation:** do A now (new schema, the slide card, the structure map, the
format check and the stuck-job timeout). Move to B once the Deal Room and DNA
are settled.

**Cost:** unchanged (8 credits); 4 for a re-review of a new version.

---

## 3. Founder DNA: fun questions, answers that are checked, a report with receipts

### What's there now (checked in the code)
- About 12 questions per stage (`frontend/src/lib/agent0-data.ts`). They are
  relevant but read like an exam: "What would need to be true about the market for
  this to be a $10M business?"
- **Free-text answers are saved but never read.** The report is built in the
  browser from the multiple-choice picks only (`buildPersonalizedReport` in
  `cloud-routes.ts`), using six fixed templates such as "The Visionary
  Cartographer". That is why typing anything still produces a confident report.
- The "pushback" step is a hard-coded sentence, and "routing" always returns
  "balanced".
- 13 questions show broken characters ("â€”") from a bad text encoding.

### The plan

**A. Questions people want to answer.** Same insight, asked as scenarios and
tradeoffs, with a wink:
- "A customer loves you but hasn't paid in 60 days. You: (a) send the invoice
  again, politely (b) call them today (c) give them another month, they're nice
  (d) cut them off."
- "Your co-founder wants to pivot. You've built for 8 months. First reaction, no
  editing: ___."
- "Finish the sentence your mum uses to describe your startup: 'They're doing
  something with…'"
- "Investor asks your CAC. Honest face you make: 😎 / 😅 / 🫠 / 'what's CAC?'"

The structure:
- **10–12 questions in about 6 minutes**: two-thirds quick taps, one-third short
  free text, where the founder's own words matter.
- After each level, a **teaser**: "Early read: you're more Builder than Seller.
  Two more levels to find out what that costs you."
- **One adaptive follow-up per level**, written by the AI from what they just said:
  "You said customers 'love it'. How many paid last month?"
- **Tone setting** at the start: Gentle / Honest / Roast me. It changes how the
  report talks, not what it finds.
- **Guardrails:** humour about decisions and habits, never about people's culture,
  money troubles or hardship.

**B. Every answer is checked before the report.**
- A new `founder-dna` Edge Function (same pattern as the Deal Room) grades each
  free-text answer:
  - **real or junk**: gibberish, "asdf", one word, copy-paste;
  - **specific or vague**: numbers, a named customer, a date;
  - **consistent or contradicting** earlier answers.
- Junk gets a friendly nudge on the spot, with no credits used: "That reads like a
  keyboard test 🙂 Give me one real sentence about your first customer."
- A quick in-browser check (length, repeated characters, no real words) catches
  the obvious cases even when the AI is down.
- If too many answers are junk, there's no report. The founder gets "Come back
  when you're ready to be honest with me", not a fake profile.

**C. A report with receipts.** Every finding quotes the founder:

> **You said:** "We'll fix pricing after we get users."
> **What that means:** you're treating revenue as a later problem. Investors at seed
> read that as "no proof anyone will pay". *Risk.*
> **Do this week:** charge your next 5 users, even a token amount. → Deck Doctor:
> add the result to your traction slide.

The report includes:
- **Your Founder Type**:
  - a name, a one-line hype, a one-line roast and a shareable card;
  - for example: **"The Bootstrapped Hustler**: can sell sand in Turkana; may also
    be the reason nobody else on the team gets to sell."
- **3 superpowers and 3 blind spots**, each with the quote that proves it.
- **"What an investor will hear"**: how their style comes across in a pitch.
- **Contradictions**: "Q2 says you're obsessed with users; Q7 says you haven't spoken
  to one this month."
- **A 2-week plan** linking to Deck Doctor, the Simulation and the Deal Room.

**D. Founder Types: 8 types from 3 simple dials** (easy to explain, hard to fake):

| Dial | One end ↔ other end |
|------|---------------------|
| How you build | Builder (product first) ↔ Seller (customer first) |
| How you risk | Careful ↔ Bold |
| How you decide | Gut ↔ Data |

These make 2 × 2 × 2 = 8 types, each with a fun name, strengths, risks and the
investor type that suits them. The **choices set the dials in code** (the same
answers always give the same type). The AI only adds evidence from the free text
and can move a dial one notch, but only by quoting a reason. If the AI is down, the
type still works.

### Options
| Option | What | Pros | Cons |
|--------|------|------|------|
| **1. Refresh + receipts** (recommended) | New questions, the answer check, an AI report with quotes, 8 types, one follow-up per level | Fixes the real problems; works offline for the type | ~1.5–2 weeks |
| 2. Chat interview with Vee | A conversation instead of a form, with follow-ups throughout | Most engaging | More AI cost, more drop-off, harder to score consistently |
| 3. Quiz only, no AI | Funny questions and 8 types from choices | Cheapest, fastest | Can't quote their words, which is the main ask |

**Cost:** first run free (as now), then 5 credits for a re-take.

---

## Order and effort

| Order | Work | Effort |
|-------|------|--------|
| 1 | Founder DNA option 1, the front door that brings founders in | ~1.5–2 weeks |
| 2 | Deck Doctor: slide cards, structure map, format check, stuck-job timeout | ~1 week |
| 3 | Deal Room: "Explain it to me" plus "Price my round" | ~3–4 days |

## Decisions needed
1. Founder DNA: option 1, 2 or 3? And should the "Roast me" tone be on by default?
2. The 8 Founder Type names: we draft them, you approve them (they carry the brand).
3. Deck Doctor: keep it on the Python backend for now (A), or move it now (B)?
4. Valuation benchmarks: are we allowed to show sourced African medians, or only
   the dilution rule until a reviewer has checked the table?
