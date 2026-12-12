# Gee, the fundraising scout: audit and implementation notes

> **Update 2026-12-12 (later):** the character is spelled **Gee** and replaces Vee
> everywhere: the chat, emails, Founder DNA and the in-tool guide are one character.
> Product names are now Founder DNA, Deck Doctor, Pitch Simulator, Investor Match and
> Data Room. The trust section shows four businesses the team confirmed (logos in
> `frontend/public/brand/trusted/`). Below, "G" in the original notes means Gee.

*2026-12-12. Implements the "G persona and experience system" brief.*

G (said "Gee") is the giraffe from the VenturePrep logo, given a job: the
fundraising scout. **G is the guide. VenturePrep is the intelligence.** G speaks
when asked, or once at the start of a task, and only about results that exist.

## 1. Audit (before any change)

| Question | Finding |
|---|---|
| Framework, routing | React 18 + TypeScript + Vite, React Router 7 (`frontend/src/App.tsx`). Not Next.js; deployed on Vercel from `main`. Kept as is. |
| Components, styling | shadcn/ui on Radix, Tailwind with HSL tokens in `src/index.css`, icons from `@/components/icons` (Flaticon UIcons). |
| Landing page | `src/pages/Index.tsx`: live counts, six problem cards, three steps, This week, pricing, accelerators, FAQ. A three.js network canvas behind the hero on desktop. |
| Dashboard | `src/pages/DashboardPage.tsx` + `components/dashboard/HomeTop.tsx`; "Your next step" already comes from the founder's real progress (`lib/founder-path.ts`). |
| Auth, APIs | Supabase OTP / Google; pages call `apiClient` → `lib/cloud-routes.ts` → Edge Functions. **Untouched.** |
| Brand colours | Accent green `#7ED957` (`--accent: 96 66% 58%`, the logo's V), near-black navy `#0F1419` (`--foreground`/`--primary`), logo giraffe grey `#D2D2D2`. Fonts: DM Sans, Bricolage Grotesque. |
| Loading / error / empty | `Loader2` spinners with rotating lines (Founder DNA, Deck Doctor), toasts for errors, `vault/common.tsx` `EmptyState`, `lib/human-error.ts`. |
| Assets | `frontend/public` (logo PNGs, icons, OG images), `src/assets` (illustrations, not product screenshots). |
| Animation library | `framer-motion` is installed (used by a few pages). G does not use it: plain SVG + CSS keyframes was enough. |
| Breakpoints | Tailwind defaults (`sm` 640, `md` 768, `lg` 1024); `useIsMobile` at 768. |
| Tool intro | `components/tools/ToolIntro.tsx` wraps every founder tool from `AppLayout` — the natural place for G's opening line and "Ask G". |
| foundable.com | Could not be reviewed: this environment's network does not allow the site. The narrative follows the brief directly. |

## 2. What was built

**Artwork** — `src/components/g/g-art.ts`. Traced from the giraffe in the logo, then
redrawn as clean curves on the traced outline so proportions stay the logo's. Split
into head, neck, torso, four legs and tail so poses rotate parts and never stretch
the neck. Charcoal body in light mode, the logo's own grey in dark mode, white eye,
brand green for G's few accents. The logo PNGs are unchanged.
Standalone files (silhouette, standing, thinking, reviewing, acknowledging, running
frame, avatar, loading, reduced-motion) are in `frontend/public/brand/g/`, about
2.5 KB each, regenerated with `node scripts/g/export-svgs.mjs`.

**Config and copy** — `src/config/g-persona.ts` (name, role, personality, tagline,
voice rules), `src/config/g-motion.ts` (every duration, loading thresholds),
`src/content/g-copy.ts` (every line G says, landing story, Ask G guides).

**Components** (`src/components/g/`)

| Component | Does |
|---|---|
| `GCharacter` | Full-body G: `pose` (standing, thinking, reviewing, acknowledging, running), `size`, `animation` (enter, idle, run), `interactive` (cursor-aware head, desktop mouse only), `reducedMotion`, `ground`, `reaction`. Pauses loops off screen. |
| `GAvatar` | G's head in a circle. |
| `GSpeechBubble` | One line from G; `placement`, `dismissible`, `visible`, `announce` (role=status). |
| `GGuidePanel` / `AskGButton` | "Ask G": a Radix sheet (bottom sheet on phones) with guidance for the current screen. Focus in, Esc out, page state kept. |
| `GLoading` | Nothing under 400 ms, compact line to 2 s, G running after, real progress after 5 s when the task reports it. Still G under reduced motion. |
| `GReaction` | Short head movement + text for `signup_success`, `assessment_complete`, `deck_analysis_complete`, `simulation_complete`, `investor_results_ready`, `validation_error`. |
| `GContextualHelp` | G's opening line in each tool (once, dismissable) + Ask G. |
| `GEmptyState`, `GErrorState`, `GSuccessState` | Presentational states in G's voice; pages keep their own recovery. |

Hooks: `use-reduced-motion.ts`, `use-g-visibility.ts` (IntersectionObserver).
Styles: `src/styles/g.css`. Tailwind gained semantic names (`brand-primary`,
`brand-accent`, `brand-dark`, `brand-surface`, … `brand-error`) that point at the
existing colours.

**Landing page** (`src/components/landing/`, reworked Dec 2026 after a product review):
Hero → "Trusted by" logo band (`TrustedStrip`: page background, logos as one-colour silhouettes in the text colour; drifts sideways, pauses on hover/touch,
still under reduced motion) and live numbers (`LiveBand`) → the gap (words only) →
Meet Gee → How it works (3 steps, `HowItWorks`) → the five tools with their samples
(`ToolsShowcase`: tabs on desktop, accordion on phones, then "Also in VenturePrep") →
pricing → This week → accelerators → FAQ (now also answers "How are the checks built?";
it replaced the old trust blocks) → final call. Gee appears only in the hero, Meet Gee
and the final call. Sections alternate plain and tinted (`SECTION`, `TINTED` in
`landing-ui.tsx`). Quotes from trusted businesses (`TRUSTED_QUOTES`) show only once a
real one is added. G changes pose as sections come into view (IntersectionObserver), never follows the
scroll. The original moving network (three.js) stays behind the hero on larger screens (faded
on the left so it never sits behind the headline),
loaded after the page is up and skipped on phones, reduced motion and data saver.
The homepage chunk grew ~6 KB gzipped.

**In the product**

| Screen | G |
|---|---|
| Every founder tool | Opening line once + Ask G (`ToolIntro`). |
| Home | First-visit greeting (once per device), Ask G; next step was already progress-based. |
| Founder DNA | Guest intro line; G runs while the report builds; completion line chosen by whether the report has blind spots; tilt on the "be more specific" nudge. |
| Deck Doctor | Findings grouped into Critical gaps / Important improvements / Minor refinements / Existing strengths (`lib/deck-findings.ts`, tested), G points at the first finding and its slide; G loader with real slide-reading progress; G's message for unreadable files. |
| Investor Simulator | Debrief line chosen from the scored parts of the meeting. G never speaks as the investor. |
| Investor Agent | "A match is not interest" note on results, G empty state, G loader while matching. |
| Data rooms | G line on how many expected items are missing; G empty state. |
| Welcome sheet | `signup_success` reaction. |

## 3. Decisions and open points

- **Product names.** Founder DNA, Deck Doctor, Pitch Simulator, Investor Match, Data
  Room (in Founder Vault), Deal Room.
- **Samples, not screenshots.** There are no real product screenshots in the repo, so
  "product demonstration" uses the labelled samples from `lib/tools.ts` (two were
  added: Investor Agent and data room). Real screenshots can replace them later.
- **Trusted by.** Shows the businesses in `TRUSTED_BY` (`g-copy.ts`), confirmed by
  the team. No invented testimonials or numbers; `TRUSTED_QUOTES` stays empty until a
  business gives a real quote and permission.
- **Investor "last verified" date.** The investor data has no verification date
  field, so G doesn't show one. Showing it needs a column filled by `data_drive`.
- **Vee became Gee.** One character: the chat (AI), the Ask Gee panel (static guidance
  per screen) and the lines inside each tool. If production sets `EMAIL_FROM_NAME`
  to "Vee from VenturePrep", change it to "Gee from VenturePrep".
- **Not built:** idle tree-nibbling scenes, a separate `GProvider`/`GPose` file (pose
  types live in `GCharacter`; each Ask G button owns its panel), and Core Web Vitals
  measurement on production (budgets are targets).
