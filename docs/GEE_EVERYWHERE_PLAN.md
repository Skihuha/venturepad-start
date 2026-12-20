# Gee everywhere: a goal for every user, and Gee on any funding page

*Product plan, 2026-12-20. Status: Release 1 built; Releases 2–5 in progress. Follows `docs/GEE_GUIDE_PLAN.md` (Phases 1–5 built).*

**Decisions (2026-12-20).** "Ex-director" means accelerators. Investors can fill in the thesis
themselves or have Gee draft it from their own words. The funding-page badge is on by default.
Founders are offered Pitch Simulator practice in their calendar (3 times a week by default, not
daily). Gee draws the plan on computers and phones (upright layout on phones). The extension is
for everyday browsing too, not only applications: on LinkedIn or any site, circle a person or a
fund and Gee adds them to the Investor tracker.

Sources: HeyClicky's launch email (talk and get unstuck anywhere, dictation that reads the screen,
graphics drawn on screen, an agent that does things) and a Gĩkũyũ learning app's first run
(the guide character asks a few questions, a short 1/3 tour per screen with Skip, "Need a hand?"
with the next step, "put it in your calendar").

---

## 1. What we heard

1. **Know the user before showing anything.** On first sign-in, every user (founder, investor,
   advisor, programme director, accelerator) answers a few questions in Gee's voice: how they found
   us, what they're here to do, where they are now. The goal can't be skipped. Once it's set, Gee
   draws the plan, and everything after that is shaped by it.
2. **Gee on the page, not in a menu.** In the extension, when a founder is on a funding call or an
   investor's page, Gee is there. One tap tells them what the page really says, whether it fits
   their startup, and what's easy to miss.
3. **Borrow what works from Clicky in the web app too.** Point at anything and ask. Speak instead of
   type. Gee draws the answer. Gee does the small job for you (add a deadline to the calendar, add
   an investor to the tracker).

## 2. What we already have (so we build on it, not beside it)

| Need | Built today | Gap |
|---|---|---|
| First-run questions | Founders only: `OnboardingFlow` (how you found us, goal, 30-day win, raise status, 3-tool plan), saved in `founder_goals`; voice on phones | Skippable (`onboard-skip`); other roles get only the walking tour; "done" is partly kept on the device (`welcomeDone`) |
| Plan shown after | Sketch cards (`GSketchCard`), `GoalCard` on Home | No "drawing" moment; no calendar step |
| Help on a screen | `GContextualHelp` (one stop on first visit), Ask Gee panel, `GeePointer` (right-click / `?` / point and tap) | One stop only, no 1/3 counter or Back; Ask Gee doesn't lead with "Your next step" |
| Extension on a funding page | `/v1/page/analyse` (is it a funding call or a form, no AI), `/v1/page/extract` (deadline, amounts, documents), `/v1/opportunities/analyse` (fit against the Vault, 1 Gee use) | Shown only after the founder opens the popup; no badge on the page; no "what's easy to miss" |
| Extension on an investor page | `/v1/investor/at-page` (in our records? focus, cheque, deal team, fit), outreach draft, add to tracker | Same: hidden behind the popup |
| Answer boxes | `inline.ts` shows Gee in the box you click into | No voice |

## 3. What we'll build

Five releases, in order. Each one ships on its own and is useful on its own.

### Release 1 — A goal for every user (web app)

**Story.** *As any new user, the first thing I see after signing in is Gee asking what I'm here to
do, so the app is set up for me from the first screen.*

What changes:

- **One onboarding for every role**, the same shell as today's `OnboardingFlow` (one question per
  screen, a progress bar, Back, a typed or spoken answer, Gee plays the answer back in one line).
  The questions change by role:

  | Role | Q1 (all) | Q2: goal (pick one) | Q3: where you are | Q4: the win |
  |---|---|---|---|---|
  | Founder | How did you find us? | Today's goal list (`lib/goals.ts`) | Raise status (not yet / preparing / raising now / closing) | 30-day win (today's) |
  | Investor | same | Find deals in my thesis · Follow the market · Find co-investors · Track my portfolio · Get founders to come to me | Investor type (VC, angel, DFI, …) feeds the thesis kind (thesis v2) | Deals I want to see in a month (number) |
  | Advisor | same | Find founders to help · Get paid sessions · Publish what I know · Review decks and pitches | Your focus: sector and stage | Sessions or reviews in a month |
  | Programme director / accelerator | same | Find startups for a cohort · Get my cohort investor-ready · Track cohort progress · Run demo day | Cohort stage: recruiting / running / demo day soon | Startups ready in a month |
  | Admin | none: admins skip onboarding | | | |

- **The goal can't be skipped.** There's no Skip and no ✕ on the goal question. Escape and
  clicking outside do nothing, and Sign out stays visible. "How did you find us?" can still be
  skipped (asking for it is a favour). Existing users without a goal see the flow once, on their
  next sign-in. Users invited into a team or cohort answer only the goal question.
- **Kept on the server, not the device.** A new `user_goals` table (`user_id`, `role`, `goal`,
  `stage`, `win`, `heard_from`, `updated_at`) with RLS so a user reads and writes their own row;
  founders keep `founder_goals` (or it becomes a view on `user_goals`). The gate checks the
  server, so a new phone or browser doesn't ask again.
- **The goal drives the first screen.** Each goal maps to a plan of three steps (as `planFor`
  does for founders), and Home's next step is the first unused one. Investors: "Find deals in my
  thesis" puts Rounds that fit first and opens the thesis editor if it's empty. Advisors: "Review
  decks" puts Shared with you first. Directors: "Track cohort progress" opens the portal on the
  cohort.
- **"Gee draws your plan"** (the moment after the last answer): an SVG scene where a path is drawn
  stroke by stroke, Gee walks along it, and three milestones appear: your three steps, then your
  win at the end. SVG and CSS only, about 2 seconds, static under reduced motion. Not real 3D:
  WebGL is heavy on the mid-range phones most users have, and our rule is that motion is SVG and
  CSS only. The scene gets the same depth with layered SVG and a tilted perspective.
- **"Put it in your calendar"** (one optional screen after the plan, like the Gĩkũyũ app): a
  weekly slot (founders: "Fundraising hour"; investors: "Deal review"; advisors: "Office hours";
  directors: "Cohort check-in"). It offers a time (default 19:00 Nairobi), **Add to Google
  Calendar** (template link) and **Download for other calendars** (`.ics` from `lib/ics.ts`).
  The event links back to the user's next step. Later: if the user turns it on, Gee's weekly
  email lands just before the slot.

Done when: every non-admin who signs in has a `user_goals` row, there's no way to reach the app
without one (tested in e2e), the goal question has no skip, and admins and test accounts are
unaffected. Measures: share of new users who reach the plan (target 85%), drop-off by step, and
first tool used within 24 hours.

### Release 2 — Help on every screen, Gĩkũyũ-style (web app)

- **Tours of up to 3 stops per tool**, with "1/3", Back, Next and Skip tour, highlighting the real
  control (extends `firstVisitStop` / `walkWithGee`; stops live in `lib/gee-walk.ts`, text in
  `content/g-copy.ts`). Shown once per tool, and again from Ask Gee → "Show me around".
- **"Need a hand?"** at the top of the Ask Gee panel: one line on this screen, then **Go to next
  step** (from the goal plan), **Show me around** (the tool's tour) and **Ask Gee** (chat).
- **Hold to talk** in Ask Gee and in Gee chat on phones (Whisper via `_shared/stt.ts`, as in
  onboarding), so the question can be spoken.

### Release 3 — Gee on funding pages (extension)

**Story.** *I'm on a funding call's page. Gee is in the corner. I tap it and see in plain words
whether it fits my startup, what I'd give up, and what most people miss.*

- **The Gee badge.** When the page is a funding call, an application form or an investor's page
  (`/v1/page/analyse` and `/v1/investor/at-page`: no AI, no cost), a small Gee appears in the
  bottom corner with one line: "Funding call · closes 12 Feb · tap to see if it fits",
  "Investor · 14 rounds in our records · tap for fit". Nothing pops up and Gee never speaks first
  (HeyClicky switched its proactive agents off for a reason). Drag it aside or hide it for the
  site.
- **Where it shows.** Chrome only lets the extension read pages it's been allowed on. Default:
  after one click on the toolbar icon (as today). Opt-in in settings: "Let Gee look at funding
  pages I visit", which asks Chrome for the optional permission. Pages are read for the
  classification only, and nothing is stored until the founder taps.
- **The fit card** (tap the badge; 1 Gee use; builds on `/v1/opportunities/analyse`):
  1. **What it is**: 3 lines: who gives it, how much, in what form (grant, equity, debt,
     prize, programme).
  2. **Is it for you**: every rule on the page (country, stage, sector, revenue, team, age of
     company, women-led, …) with ✓ / ✗ / ? against the founder's profile and Vault, and the line
     from the page each rule comes from.
  3. **What you'd give up**: equity, fees, exclusivity, IP, reporting, relocation; "none found"
     when the page says none.
  4. **Easy to miss**: deadline in Nairobi time, a second earlier deadline, documents asked for
     vs. what's in the Vault (missing ones listed), word limits, "only registered companies",
     references, past cohort size if we know it.
  5. **Verdict**: Strong fit / Worth a try / Not for you, with the two reasons that decide it.
  6. **Do it**: Save to Funding calls, Add the deadline to my calendar, Start the application
     (opens the form with Gee in the answer boxes), Practise the interview (Simulator brief).
- **Investor pages**, the same card for a fund: in our records or not; rounds in the last 24
  months and how many it led; cheque and stage from rounds (not the claim on its site); sectors
  and countries it really backs; last deal; companies like yours it backed; is it raising or
  deploying (new fund news); the deal team and who to email first; **Viable for you?** with
  reasons. Then: Add to tracker, Draft the first email, Before you pitch them (Simulator).
- Every fact carries its source (the page line, or our round with its article), as everywhere
  else.

Done when: the badge appears within 1.5 s on our test set of 30 funding pages and 20 fund pages,
with no false badge on 30 ordinary pages; the fit card's rules match a person's reading on 9 of
10 pages; and the cost is charged only on tap.

### Release 4 — Point, speak, done (extension)

- **Ask Gee about this.** Select text or right-click any part of a page → "Ask Gee about this".
  Gee explains the clause or term in plain words, says what it means for the founder's startup,
  and offers a follow-up. Keyboard: Alt+G on a selection. (The web app already has this as
  `GeePointer`; the extension gets the same answers.)
- **Speak your answer.** In an answer box, a mic button next to Gee: the founder says their rough
  answer, Gee writes it in the form's word limit from their words and the Vault facts, and flags
  sentences the files don't back (`knowledge.ts`). This is HeyClicky's screen-aware dictation:
  the question on the page is the context. Recording runs in an offscreen document (what Chrome
  allows for extensions); audio is sent only while the button is held and isn't stored.
- **Small jobs by voice or text** from the badge or panel: "remind me 3 days before the deadline",
  "add this fund to my tracker", "save this call", "email me this". Each one is a button first; the
  spoken version maps to the same buttons, and Gee says what it did.
- **PDFs and images.** When the call is a PDF in the browser, read its text; when it's an image,
  the founder taps "Read this page" and Gee reads a capture of the visible tab
  (`captureVisibleTab`) after asking. No capture without a tap.

### Release 5 — Gee draws the answer (web app and extension)

Clicky's "real-time graphics", built from our real data and no invented numbers. When the answer
is a shape, Gee draws it as a sketch card instead of a paragraph:

- the founder's funnel from the tracker (emails → replies → meetings → term sheets);
- a timeline from today to the deadline with the steps between;
- dilution before and after a round (Deal Room maths, `lib/deal-math.ts`);
- for investors: who this fund invests with, and the round sizes it leads (from the Market data).

Rendered by `GSketchCard` (SVG, CSS, hand-drawn style); in the extension, the same component in
the panel.

## 4. What we won't do, and why

- **See the whole computer or other apps.** The extension lives in the browser; that's where funding
  calls and investor pages are. A desktop app would be another product.
- **Gee talking unprompted or popping up on timers.** It's against our Gee rules and HeyClicky
  backed away from it. The badge is visible and quiet.
- **Read every site by default.** Chrome would warn "read and change all your data on all
  websites" at install, which costs installs and trust. It stays opt-in.
- **Real 3D.** See Release 1: SVG depth gives the effect without the weight.

## 5. Order, size and who it touches

| # | Release | Size | Main files |
|---|---|---|---|
| 1 | A goal for every user | 4–5 days | `OnboardingFlow.tsx` (role questions, no skip), new migration `user_goals`, `AppLayout.tsx` gate, `lib/goals.ts` (plans per role), new `GeePlanScene.tsx`, calendar step (`lib/ics.ts`), `content/g-copy.ts`, e2e |
| 2 | Help on every screen | 2 days | `lib/gee-walk.ts`, `GContextualHelp`, `GGuidePanel`, voice in `VentureChat.tsx` |
| 3 | Gee on funding pages | 5–6 days | `extension/src/content/` (badge), `gee` routes `page/analyse`, `opportunities/analyse` (rules, give-ups, easy to miss), `investor/at-page`; panel `views/Analysis.tsx`, `InvestorCard.tsx`; test pages |
| 4 | Point, speak, done | 4 days | content script selection menu, offscreen recording, `/v1/transcribe`, actions |
| 5 | Gee draws the answer | 3 days | `GSketchCard` shapes, Gee chat answer types |

Release 1 comes first: everything after it is better when we know the user's goal.

## 6. Questions for you

1. "Ex-director": we've read it as a programme or accelerator director (the `/portal` users).
   Are there other user types to cover?
2. Should investors' goal answers fill their thesis automatically (investor type → thesis kind),
   or only suggest it?
3. Funding-page badge: opt-in (recommended) or on by default for new installs?
