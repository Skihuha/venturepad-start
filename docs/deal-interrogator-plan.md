# Deal Interrogator: plan for the MVP

December 2026. Scope: the MVP shows four agents: **Founder DNA, Deck Doctor, Investor
Simulation, Deal Interrogator**. Pitch Master, DIY King and Deck Maker are parked (code
kept, hidden, links forward; see `frontend/src/lib/mvp.ts`). The Toolbox calculators now
live only inside the Deal Interrogator.

---

## 0. Status: Phases 1–3 built (December 2026)

| Plan item | Where it is now |
|-----------|-----------------|
| AI on an Edge Function, credits charged only on success | `supabase/functions/deal-room` (`review` 8 credits, a new version 4, `counter` 1, `practice_start` 4; refunded if the AI fails). The old Python `/specialized-agents` chat is no longer used by the page. |
| Deal maths with a liquidation waterfall | `frontend/src/lib/deal-math.ts` (SAFE/note conversion, priced rounds, pool shuffle, 1x/2x, participating, caps, loans, runway raise); tests in `src/test/deal-math.test.ts` |
| Upload PDF / Word / paste / from the Vault | `frontend/src/lib/doc-text.ts` (read in the browser; .docx without a library) and `components/deal/DocumentInput.tsx` |
| Saved deals, versions, "My deals" | Migration `20261209090000_deal_room.sql`: `deal_files`, `deal_file_versions`, `deal_practice` (owner-only row-level security) |
| "Not legal advice" notice; Venture Fund calculator hidden | `pages/DealRoomPage.tsx`; `ToolboxPage embedded` |
| Start screen and three paths | `pages/DealRoomPage.tsx`, `components/deal/DealWorkspace.tsx` |
| Clause library with ratings and African notes | `frontend/src/lib/deal-clauses.ts` (rating from the numbers, never the AI), shown with the document's own words in `components/deal/ClauseReview.tsx`. **Still needs a lawyer's review.** |
| Version compare | "What changed from v1 to v2" under the document |
| One-page terms summary | `lib/deal-summary.ts` → print / save as PDF |
| Negotiation practice from the top asks | `components/deal/PracticeCall.tsx` (inside the Deal Interrogator rather than the simulator; same "investor defends their terms" idea) |
| Simulation → "Model the deal" | `SimulationDebrief.tsx`, when the outcome is "Wants to talk terms" |
| Ask consistency | The planning path compares the planned raise with the Vault's fundraising ask, which the deck review and simulator read |
| CRM and lawyer hand-off | Investor field picks from the CRM (`crm_entry_id`); "Get a lawyer to check this" opens Advisors filtered by `?q=legal` |

Still open from section 7: the name, a lawyer to review the clause guide, and which
markets to tune first.

---

## 1. Where it stood before (audit)

What a founder sees at `/term-sheet`:

1. A choice screen: "Option A · AI Term Sheet Interrogator" (8 credits) or "Option B ·
   calculators" (free), plus a "Deal school" of four best practices.
2. Option A: a chat. The AI asks for valuation, raise, liquidation preference, option
   pool and anti-dilution, then produces a report: headline terms, red flags, payouts
   at $10M / $50M / $100M exits, and counter-proposal emails.
3. Option B: the eight calculators (runway, dilution, SAFE, convertible note, loan,
   venture fund, cap table, compare), each with its own inputs.

What is wrong, in order of impact:

| # | Problem | Why it matters |
|---|---------|----------------|
| 1 | **The AI runs on the old Python server** (`backend/app/routers/specialized_agents.py` on Render), not Supabase like Founder DNA, Deck Doctor and the Simulation. | It may not accept sign-ins from the current Supabase project; needs a real test with a founder account. Even if it works, it is the only agent on a second stack. |
| 2 | **The money maths is written by the AI**, as text ("Founder takes home $X.XXM"). No calculator computes an exit waterfall with liquidation preferences. | The single most important number for a founder can be wrong, and it won't match the calculators next to it. |
| 3 | **The founder must retype the term sheet into a chat.** No upload, though the data room already turns PDFs into text in the browser. | Founders have a PDF or a Word doc. Retyping loses the exact wording, which is where the traps are. |
| 4 | **"Real-time audit notes" never appear during the chat**: the server only sends notes with the final report. | The right-hand panel is always empty, so the screen looks broken. |
| 5 | **Two halves that don't talk.** The AI and the calculators share nothing; each calculator has its own inputs. | The founder enters the same raise five times and gets five slightly different pictures. |
| 6 | **Nothing is saved.** A report disappears on refresh, and there's no history and no link to the investor it came from. | A term sheet is negotiated over weeks; the founder needs to come back to it. |
| 7 | **8 credits are charged before anything happens.** | A founder who only wanted a quick question pays for a full audit. |
| 8 | **Tone is adversarial**: "predatory", "landmines", "Forensically Audited", "Active Deal Shield". | It reads as gimmicky to investors and frightens first-time founders off standard terms (see §3). |
| 9 | **Generic, US-centric knowledge.** Nothing on how deals are actually done in Kenya, Nigeria, South Africa or Egypt. | Our edge is African founders; this is where we should be better than a generic chatbot. |
| 10 | **Names**: "Agent 3 · Specialised Agent", "Deal Room & Term Sheet Interrogator", "Equity Guardian", "Deal & Equity Shield", nav "A3 · Deal Interrogator". The Venture Fund calculator is for fund managers, not founders. | Founders can't tell what this is or that it's one thing. |

---

## 2. Critique as a founder

*"I'm a seed-stage founder in Nairobi. I've just had a second meeting and the angel says
he'll send terms. I've never seen a term sheet."*

- **I don't know which door to use.** "AI stress-test" or "manual modeler"? I don't
  know what a SAFE cap is yet. I want to be asked where I am, not which tool I want.
- **Most days I don't have a term sheet.** I come here months earlier: *how much should
  I raise, at what valuation, and how much of my company is left?* Today that question
  is buried under "Option B" and eight tabs.
- **When the term sheet does arrive, it's urgent and scary.** I want to upload the PDF
  and get, in plain English: what each clause means, whether it's normal, what I'd get
  at a realistic exit, and the two or three things worth pushing back on. Not six
  emails.
- **I need to trust the numbers.** If the AI says I get $3.1M and the cap-table tab says
  something else, I trust neither.
- **I need to know what's normal here.** Is a 2x preference normal for a Kenyan angel?
  Are SAFEs even used in Nigeria? Does my Delaware flip change things?
- **I need a next step**: practise the negotiation call, send a polite counter, or get a
  lawyer to check it, without leaving the app.
- **I want to come back.** Terms change over three rounds of emails. Save the deal and
  show me what changed between versions.

## 3. Critique as an investor

*"I'm an angel / seed VC who invests in East Africa."*

- **Founders who fight standard terms waste everyone's time.** A 1x non-participating
  preference, a 10% pool and pro-rata rights are normal. A tool that labels them
  "predatory" makes founders combative over nothing and can kill a fair deal.
- **What I respect** is a founder who knows their numbers, understands why I ask for
  each term, picks the two things that matter, and proposes a fair trade ("smaller
  pool, backed by a hiring plan").
- **Each flag needs the investor's reason** ("why they ask for this") and a realistic
  counter, so the founder negotiates like a partner.
- **Counter emails must be short and warm.** Long, legalistic AI emails are obvious and
  damage the relationship.
- **Remind founders this isn't legal advice** and that a local lawyer must review the
  final documents. It protects us, and investors expect it.
- **Opportunity:** a clean one-page "terms summary" the founder shares back with me
  ("here's how we understand the deal") speeds closing. Investors would like this.

---

## 4. The founder journey (what it should be)

One product, **Deal Room**, that starts with *"Where are you in your raise?"* and keeps
one saved **deal file** (instrument, raise, valuation or cap, discount, pool, preference,
investors) that every screen reads and writes.

```
 Where are you?
 ├─ 1. Planning my raise ............ (most founders, most of the time; free)
 │     guided: raise amount ← runway (months of cash), valuation, instrument
 │     → "you keep X% after this round, Y% after the next" (dilution + cap table)
 │     → save as my deal file; check my deck's Ask slide matches (Deck Doctor)
 │
 ├─ 2. I have a term sheet or SAFE .. (rare, urgent, high-stakes; credits)
 │     upload PDF / Word / paste, or pick it from the Vault
 │     → terms pulled into the deal file; the founder confirms them
 │     → every clause: plain English · Standard / Negotiable / Walk-away ·
 │       why investors ask · what's normal in Kenya/Nigeria/SA
 │     → exit payouts computed by the calculator (not the AI)
 │     → the 3 asks worth making, with a fair trade for each
 │     → practise the call (Investor Simulation, negotiation mode)
 │     → short counter email · one-page terms summary · "get a lawyer" (Advisors)
 │
 └─ 3. Comparing offers ............. (two term sheets, SAFE vs equity vs loan)
       → side-by-side on the same deal file: ownership, payouts, cost of debt
```

Every path ends with a saved deal and one clear next step. The calculators stay one
click away (the "Calculators" tab), but founders reach them through a question, not a
tab bar.

### What a finished term-sheet review looks like

1. **The deal in one line**: "$250k SAFE, $2.5M post-money cap, 20% discount, MFN."
2. **What you keep**: ownership now and after the next round, from the cap table maths.
3. **What you'd take home**: payouts at three realistic exits (the founder can change
   them), from the waterfall calculator, showing how the preference changes the result.
4. **Clause by clause**: traffic light, plain English, why the investor asks, what's
   normal, and the founder-friendly alternative.
5. **Your top 3 asks**, each with a fair trade.
6. **Next steps**: practise the negotiation, send a counter, share the terms summary,
   book a lawyer.

---

## 5. How the four MVP agents link up

| From | To Deal Interrogator | Back out |
|------|----------------------|----------|
| **Founder DNA** | Risk appetite and negotiation style set the tone of the advice (a conflict-avoidant founder gets scripts that are firm but gentle). | "Negotiation" becomes a readiness dimension. |
| **Deck Doctor** | The deck's Ask slide (amount, use of funds) pre-fills "Planning my raise". | A mismatch between the deck's ask and the modelled raise is flagged in both places. |
| **Investor Simulation** | When a simulation ends with "term sheet interest", offer "Model the deal". | **Negotiation mode**: the same investor persona pushes back on the founder's top 3 asks. This is the strongest link and the most memorable feature. |
| **Vault / Data room / CRM** (background) | Raise, stage and cap table from the Vault; the term sheet file from the Vault. | The deal is attached to the investor's CRM entry; the terms summary can go in the data room. |

---

## 6. What needs building

**Phase 1: make it trustworthy (about 1 week)**
1. Move the AI to a Supabase Edge Function (same pattern as `sim-room`), using the
   shared AI helper and the credit system, and retire the Python route. Charge credits
   when the report is produced, not at the start.
2. A shared **deal maths** module (TypeScript, unit-tested) for SAFE and note
   conversion, priced rounds, option pool, and a **liquidation waterfall** (1x/2x,
   participating or not, caps). The calculators and the AI report both use it; the AI
   only extracts terms and explains them.
3. **Upload a term sheet** (PDF / Word / paste / from the Vault) using the data room's
   in-browser text extraction; the AI extracts terms into a form the founder confirms.
4. Save each deal and report (table `deal_files`, with versions); a "My deals" list.
5. Fix audit notes so they appear during the chat; plain-language copy; one name
   throughout; a "not legal advice" notice. Hide the Venture Fund calculator.

**Phase 2: make it the founder's deal room (about 1–2 weeks)**
6. The "Where are you?" start screen and the three guided paths.
7. Clause library with Standard / Negotiable / Walk-away, the investor's reason and the
   market norm, plus African specifics: SAFE and convertible-note use by market,
   Delaware / Mauritius holding structures, pre-emption rights under local company
   law, stamp duty and exchange-control notes. Reviewed by a lawyer before launch
   (could be an Advisor on the platform).
8. Version compare: upload v2 of the term sheet and see what changed.
9. A one-page terms summary (PDF / link) to share with the investor or co-founders.

**Phase 3: connect it (about 1 week)**
10. Negotiation mode in Investor Simulation, started from the report's top 3 asks.
11. Deck Doctor Ask-slide ↔ Planning-my-raise consistency check.
12. Deals attached to CRM investors; "Get a lawyer to check this" through Advisors (a
    natural paid hand-off).

**How we'll know it works**
- Share of founders who finish a path and save a deal (target > 60%).
- A founder can explain their top 3 asks after one session (ask in a one-question
  survey).
- Numbers match: the same deal gives identical ownership on every screen (automated
  tests).
- Negotiation practice started from a report; lawyer hand-offs booked.

---

## 7. Decisions needed

1. **Name:** keep "Deal Interrogator", or rename it "Deal Room"? A friendlier name
   fits the new tone. (Not to be confused with the investor-facing *data room*.)
2. **Pricing:** planning free, and the term-sheet review charged per report (8
   credits), with re-reviews of a new version cheaper?
3. **Legal review:** is there a lawyer (perhaps an Advisor) who can check the clause
   library and African notes before launch?
4. **Markets first:** Kenya and Nigeria first, then South Africa and Egypt?
