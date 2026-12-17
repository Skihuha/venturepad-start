# Gee as a guide that follows you: goal-first onboarding and "Ask Gee about this"

*Plan, 2026-12-17. Status: Phases 1–5 built (goal interview; plan sketch cards and goal-led next step; "Ask Gee about this"; cursor follower and walking tour, Joyride removed; extras: AI play-backs of typed answers, Gee colour pick, spoken answers on phones). Still open: the welcome video (none recorded, so no translations either) and voice replies from Gee (text first on mobile data).*

Inspired by HeyClicky's first-run experience (desktop app, Mac/Windows). This plan says what to
take from it, what doesn't carry over to a web app used mostly on phones, and how to build it in
VenturePrep with the parts we already have.

---

## 1. What HeyClicky does (review)

From the founder's screenshots of the Windows install, HeyClicky's open-source predecessor
(github.com/farzaa/clicky), its changelog and press coverage:

| Moment | What happens | Why it works |
|---|---|---|
| Hatch | The logo mark "shape-shifts into your cursor": the companion is born on screen and stays next to the pointer | The guide is a character that lives where you look, not a panel you open |
| Welcome video | A small rounded video of the founder talking glides beside the cursor (Windows: "the video card glides beside your cursor, also when it switches sides") | A real person says hello. It is short and never blocks the screen |
| "How'd you find this?" | One tap on a source chip, honest reason given ("we're a tiny team") | Attribution data for free, with a reason the user accepts |
| Pick a colour | The user chooses the companion's colour, "click one to bring me to life" | First act of ownership: it is *my* buddy now |
| "Hi, Sam" | Greets by name, "Give me a home" (pin it) | Personal from the first minute |
| Interview | "I'm curious about you. Four quick questions." Voice or "Or type here". After each answer the companion plays it back in one line ("You want your first few founders to help shape what you build") and asks a follow-up | The user feels heard; the product learns the goal and the 3-month win. HeyClicky "remembers everything you said in the onboarding interview" afterwards |
| Sketch cards | Hand-drawn whiteboard cards built from the answers: "Who do I start with?" (Raising soon / Raising now → First interviews), "Where are their replies?", "Where do investors drop off?" (20 emails → 5 replies → 1 meeting) | The product shows it understood *your* problem before showing any feature |
| Tour | Short; shows the companion pointing and acting, "ends by drawing where you're headed" | Ends on the user's next step, not on a feature list |
| Everyday use | Press a hotkey: it takes a screenshot, the model answers by voice and the cursor flies to the element it means (`[POINT:x,y:label]` tags in the model's answer) | Help arrives where your attention already is |

Two warnings from the same research:

- HeyClicky turned its *proactive* agents off weeks after launch and removed local activity
  tracking. Watching people without being asked is where it went wrong. Our rule already says Gee
  speaks only at the start of a task, after a real result, or when asked. Keep it.
- HeyClicky needs screenshots and a vision model because it lives outside the apps it explains.
  We own every screen, so we can do better and cheaper: Gee knows *exactly* which element you
  mean, with no screenshot and no AI call for the common case.

---

## 2. What's in VenturePrep today

| Today | File | Problem |
|---|---|---|
| Six "what do you need?" buttons on first sign-in | `components/onboarding/WelcomeSheet.tsx` | Asks for a *tool*, not a *goal*. Saved only in localStorage (`vp-first-need`), so Home and Gee forget it |
| Fixed path: DNA → Deck → Simulator → Investors → Data room → Tracker | `lib/founder-path.ts` (`buildPath`) | Someone who came for a term sheet is told to do Founder DNA first |
| Joyride spotlight tour of the nav | `components/layout/GlobalTour.tsx` | A tutorial that blocks the screen: exactly what the founder wants gone |
| Tips strip at the top of each tool | `components/tools/ToolIntro.tsx`, `GContextualHelp.tsx` | Text at the top of the page, far from the thing it explains |
| Old cursor animation | `components/onboarding/GhostCursorTour.tsx`, `LayoutOnboarding.tsx` | Already replaced by WelcomeSheet; dead code, uses framer-motion (our rule is SVG + CSS) |
| Gee character, avatar, speech bubble, Ask Gee panel | `components/g/*`, copy in `content/g-copy.ts` | Good building blocks. Gee just never *moves to* anything |
| Gee chat | `vee-chat` | Already knows the founder (`_shared/founder-context.ts`), but not their goal |

---

## 3. What we build

Four pieces, in the order a founder meets them.

### A. Hello (first sign-in, about 20 seconds)

Replaces the top of `WelcomeSheet`.

1. **Gee arrives.** The logo giraffe walks in and shrinks into the small Gee that will follow
   them (SVG + CSS, reduced-motion shows it already settled).
2. **Welcome video**, optional and muted until tapped: a 30–45 second clip of *a real person
   from the team* saying hello. Small rounded card next to Gee; on phones a card above the tab
   bar. Always has captions and a × . If we have no video yet, this step is skipped, not faked.
3. **"How did you find us?"** chips (WhatsApp group, LinkedIn, X, Instagram, TikTok, YouTube,
   Google, ChatGPT/Claude, a friend, an accelerator or event, Other). One tap, skippable, saved
   to `founder_goals.heard_from` and a funnel event. (We don't collect this anywhere today.)
4. *(Optional, later)* **Pick Gee's scarf colour** (four swatches from our palette). Saved per
   account. Cheap, fun, makes Gee theirs. Not needed for launch.

### B. The goal interview (about 60 seconds, three questions, never more than four)

The heart of the change. Gee asks in speech bubbles; the founder taps a chip or types.

1. **"What brings you here? What's the main thing you want to get done?"**
   Chips (each maps to a goal key):
   - Raise my first round (`raise_first`)
   - Raise my next round (`raise_next`)
   - Win a grant or competition (`grant`)
   - Get my deck investor-ready (`deck`)
   - Understand a term sheet I've got (`termsheet`)
   - Get ready for an investor meeting (`meeting`)
   - Just exploring (`explore`)
   - or type their own
2. **"What would get you over the line in the next 30 days?"**
   Chips depend on goal 1 (e.g. for `raise_first`: "A shortlist of investors who fit",
   "A deck I'm proud of", "First investor meetings", "Knowing how much to raise"). Free text allowed.
3. **"Where are you right now?"**, only if we don't already know stage/raising status: "Not
   raising yet / Raising in the next 3 months / Raising now / Have a term sheet".
   Skipped when `founder_profiles` already has it (sign-up collects sector, stage, country).

After each answer Gee plays it back in one line ("So in 30 days you want first meetings with
investors who back fintech in Kenya.") and moves on. Never a promise of a raise.

Where the play-back line comes from:
- **First version: templates**, no AI. Goal key + 30-day key + profile fields fill a sentence
  from `content/g-copy.ts`. Free, instant, can't say anything untrue.
- **Later, if wanted:** a typed free-text answer goes to a small `gee-onboard` Edge Function
  (`aiChain` via `_shared/ai.ts`, `rate-limit.ts`, logged to `ai_calls`) that returns one
  play-back sentence and the nearest goal key. Templates remain the fallback.

### C. "Your plan" sketch cards (the payoff)

Right after the interview Gee draws two or three hand-drawn cards built from the answers, in the
HeyClicky whiteboard style but in our colours:

- `raise_first` + "first meetings" → **"Who do I start with?"** (Investor Match: funds that back
  your sector in your country) → **"Will they say yes?"** (Pitch Simulator on the questions they'll
  ask) → **"Where do investors drop off?"** (tracker funnel: emails → replies → meetings, empty
  until the founder has real numbers; drawn with *their* numbers later, never invented ones).
- `termsheet` → **"What am I signing?"** (Deal Room) → **"Is this a fair valuation?"** (Deal Room
  calculator) → **"Who can check it with me?"** (Advisors).
- `grant` → **"Which calls fit me?"** (Funding) → **"What do they ask for?"** → **"Is my
  application ready?"** (Gee extension / Vault).

Each card has one button: "Start here". The first card is the founder's first task. Founder DNA
becomes a card *only* when it helps that goal (e.g. "Know if you're ready to raise").

Drawing: SVG with a hand-drawn stroke (rough edges via a fixed set of path jitters, no runtime
library), our normal font (no extra font download, to save data), text ≥12px. One component, `GSketchCard`, with a few diagram types (fork, funnel, search box, steps).

### D. Gee that follows you and "Ask Gee about this"

This replaces the Joyride tour and the tips strip.

**The follower.** After onboarding, a small Gee (the `GAvatar` head, about 28px) sits next to the
pointer on desktop, trailing it with a short CSS ease, a little to the bottom-right so it never
covers what you point at. It says nothing on its own. It hides while typing, over inputs and
over video; one click on it parks it in the corner; a setting turns it off. Reduced motion: it
stays parked. On phones there is no pointer, so Gee stays where it is today (the Ask Gee button)
and gains the "tap to ask" mode below.

**Ask Gee about this.**
- Desktop: **right-click** on anything that has a Gee anchor shows our small menu with
  "Ask Gee about this" at the top (the browser's own menu still opens on text, links and images,
  and with Shift+right-click, so copy/paste is never lost). Also a keyboard way: focus the element
  and press `?`.
- Phones: tap the Gee button, choose "Point at something", then tap any part of the screen.
  (Long-press is the phone's text-selection gesture, so we don't take it over.)
- Gee then **glides to the element**, highlights it with a soft outline and answers in a speech
  bubble anchored to it: what it is, what it uses from your package, what to do with it *for your
  goal*, and "Ask a follow-up" which opens Gee chat with that element and goal already filled in.

**How Gee knows what you pointed at.** Elements get a `data-gee="deck.upload"` anchor. A registry
`content/gee-anchors.ts` holds, per anchor: a title, one-line "what it is", one line per goal
("For your raise: upload the deck you're sending investors this month"), and an optional link.
This is static copy: free, instant, checked in review, no screenshot, no model. Only "Ask a
follow-up" spends an AI call (through `vee-chat`, which already has limits). Elements without an
anchor fall back to the nearest anchored parent, then to the page's anchor.

**The tour, redone.** The first time a founder opens a tool, Gee walks to the *one* control that
matters for their goal and says one line there (this is Gee "speaking at the start of a task",
allowed by our rules). Then it stops. No multi-step spotlight. The nav tour becomes "Show me
around" in the Gee menu: Gee walks across the 4–5 nav items for the founder's goal, one bubble
each, any tap ends it. "Tutorials" in the header replays it.

---

## 4. Data and server

New migration `founder_goals` (one row per founder, history kept by `updated_at` + a small
`founder_goal_history` if we want "since last time"):

| column | type | notes |
|---|---|---|
| `user_id` | uuid, PK, FK auth.users | RLS: owner read/write |
| `goal` | text | one of the goal keys or `custom` |
| `goal_text` | text | what they typed, ≤ 300 chars |
| `win_30d` | text | key or `custom` |
| `win_30d_text` | text | ≤ 300 chars |
| `raising_status` | text | not_yet / soon / now / term_sheet |
| `heard_from` | text | chip key |
| `gee_colour` | text | optional, later |
| `created_at`, `updated_at` | timestamptz | |

Nothing here is a score or something another person sees, so the browser may write it
(no guard trigger needed). Add it to `export_my_data` and to the account-delete cascade.

Used by:
- `_shared/founder-context.ts`: every agent (Gee chat, Deck Doctor, Simulator, Investor Match)
  now knows the goal and the 30-day win.
- `lib/founder-path.ts`: `buildPath(counts, goal)` orders the checklist by goal; Home's "next
  step" becomes the first sketch card the founder hasn't done.
- `gee-checks`: weight checks toward the goal (a `termsheet` founder doesn't need weekly
  investor re-runs).
- Admin › Funnel: goal mix and "heard from" breakdown.
- Home gets a small "Your goal" line with "Change" (re-opens the interview).

---

## 5. Rules this must keep (from CLAUDE.md)

- **Gee speaks only** at the start of a task, after a real result, or when asked. The follower is
  silent. No timed pop-ups.
- **Motion is SVG + CSS** and respects `prefers-reduced-motion`. The new follower and hello do not
  use framer-motion; `GhostCursorTour` and `LayoutOnboarding` get deleted.
- **Truth only.** The welcome video is a real person from the team. Sketch-card funnels show the
  founder's own numbers or are empty; never sample numbers presented as theirs.
- **Phones first.** Every step works by tap, targets ≥40px, nothing behind the tab bar; the
  follower is a desktop extra, not the core.
- **Spelling and copy.** "Gee" everywhere; every line Gee says lives in `content/g-copy.ts`
  (new section `G_ONBOARD`) and `content/gee-anchors.ts`.
- **Icons** from `@/components/icons`; source logos for "how did you find us" are brand marks, so
  use plain text chips unless we add licensed marks to `scripts/icons/map.py`.
- **Data** is light: video ≤ 2 MB (480p, H.264), loads only on tap; no voice in v1.

---

## 6. Phases

| Phase | Scope | Size | Ships when |
|---|---|---|---|
| **0. Decide** | Answers to the open questions below; record the welcome video; write copy for goals, 30-day wins, play-backs, sketch cards | 2–3 days (product + founder) | Copy reviewed |
| **1. Goal interview** | `founder_goals` migration + tests; new `OnboardingFlow` (hello, heard-from, 3 questions, template play-backs) replacing WelcomeSheet's buttons; goal in `founder-context.ts`; Home "Your goal" line; funnel events | ~1 week | Founders who sign up get the interview; old WelcomeSheet removed |
| **2. Plan cards** | `GSketchCard` (fork, funnel, search, steps); goal → cards mapping; `buildPath(counts, goal)`; Home next step from the cards | ~1 week | Home order follows the goal |
| **3. Ask Gee about this** | `data-gee` anchors on Home + the 6 main tools (~60 anchors); `gee-anchors.ts`; right-click menu, `?` key, phone "point at something"; bubble anchored to the element; follow-up into Gee chat with context | ~1.5 weeks | Joyride tour and ToolIntro tips strip removed |
| **4. Follower + walking tour** | Desktop cursor follower (park/hide/off); Gee walks to the key control on first tool visit; "Show me around" per goal; delete `GlobalTour`, `GhostCursorTour`, `LayoutOnboarding` | ~1 week | Desktop only, behind a setting that defaults on |
| **5. Extras (optional)** | Free-text play-backs via `gee-onboard` function; Gee colour pick; welcome video translations; voice answers on phones (reuse Simulator talk mode) | as wanted | After phase 1–4 numbers |

Each phase passes the checks in CLAUDE.md (tsc, vite build, Deno tests, DB tests, smoke test)
and adds: a Vitest for goal → plan mapping and anchor fallback, a DB test for `founder_goals`
RLS, and a smoke step that completes onboarding on a phone viewport.

---

## 7. How we'll know it worked

Measured in `funnel_events`, compared with the four weeks before launch:

- **Onboarding completion**: share of new founders who answer the goal question (target ≥ 80%).
- **Time to first real result** (first DNA report, deck review, simulator debrief, investor list
  or term-sheet read) from sign-up: target median under 15 minutes.
- **First tool matches goal**: share whose first tool used is the one their first card pointed to.
- **Day-7 return rate** of new founders.
- **Ask Gee about this**: uses per active founder per week, and how often a follow-up is asked
  (tells us which anchors' copy is weak).
- **Follower switched off**: if more than 20% of desktop users turn it off, it's annoying; revisit.

---

## 8. Open questions for the founder

1. **Welcome video:** who records it (you?), and in English only at first?
2. **Gee colour pick:** worth it for launch, or later?
3. **Voice:** HeyClicky talks. On mobile data in Africa, text first seems right. Agree?
4. **Free-text play-backs with AI:** worth the AI cost per sign-up, or templates only for now?
5. **Right-click:** OK to show our menu on anchored elements (browser menu still on Shift+right-click,
   text, links and images)?
6. **Advisors and investors:** same goal interview with their own goals, or founders only first?

---

## Sources

- HeyClicky open-source predecessor: https://github.com/farzaa/clicky
- HeyClicky changelog: https://www.heyclicky.com/changelog and https://www.heyclicky.com/changelog?p=windows
- YC profile: https://www.ycombinator.com/companies/heyclicky
- Review: https://macfolio.com/blog/heyclicky-yc-backed-mac-ai-assistant-that-lives-on-your-screen
- On proactive agents being turned off: https://www.neatprompts.com/p/heyclicky-15m-views-arguing-against-itself
- YouTube channel https://www.youtube.com/@heyclicky (not readable from this session's network)
- The founder's screenshots of the Windows onboarding (shared in chat)
