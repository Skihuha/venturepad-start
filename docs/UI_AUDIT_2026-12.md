# UI and UX review, December 2026

- **242 → 0** capital-letter labels, all 73 screens
- **266 → 84** filled buttons, all 73 screens
- **4 → 1** title sizes on signed-in screens, on a computer
- **0** accessibility errors found, 73 screens at 1440 and 390px

Layout A was chosen on 26 December and built, with the rest of the open list below.

## Second round: layout A and the open list

| What | What was wrong | What changed |
| --- | --- | --- |
| Menu on computers | A floating bar and two round buttons covered the page. Most tools sat behind "Agents" or on Home. | Menu on the left, every tool listed by job, MyGee chat at its foot. It folds to icons, and starts folded below 1280px. The bottom bar is still a choice in Account settings. Phones keep their tab bar. |
| Home | Up to 13 blocks, with the next step in four of them. 2,523px tall. | One card "Do this next", one dated list "This week", four closed rows (Readiness, What to fix, Your goal, Reports and news). 1,208px with the same account. |
| WhatsApp | A round button beside MyGee's on every page. | In the account menu. |
| Deck Doctor result | Slides that already work took as much room as the ones to fix. | Those slides are one line each until opened. In the test deck (4 of 9 slides) that takes the page from about 5,200px to 4,760px. |
| Investor Home | 3,556px, repeating the Market's charts. | 1,883px. Four tiles and links into the Market with the thesis already set as filters. Your fund and Your thesis are closed rows. |
| Market filters | Up to five rows at 1024px. | Place, sector, time and amount stay. Stage, instrument, investor and lead sit under "More filters", which counts the ones in use. |
| Search boxes | Cleared on refresh. | Events, articles and advisors keep the words in the address. The investor tracker keeps them in that browser tab only, because addresses reach the site's analytics; signing out clears them. |
| Walkthrough video | Showed the old bar and the old Home. | Both site versions redrawn. |

## Page by page

| Page | What was wrong | What changed |
| --- | --- | --- |
| Home | Next step sat under the goal card. The closed section held a "Live" monitor with fixed text, a "verified dossier" nobody verified, and a second copy of the menu and score. | Those panels removed; scores, reports, cohort, advisor work and news stay. Rebuilt in the second round. |
| Deck Doctor | Result had 24 filled buttons, and export came before the advice. | 2 filled buttons. Advice first, sharing last. Deleting a review now asks first. |
| Deck Rewrite, Investor Match, Application helper | Help rows pushed the title down; cost shown twice. | One header with cost, sample and Ask MyGee. |
| Pitch Simulator | Long introduction shown on every visit. | Introduction only for a first practice. |
| Investor tracker | Invented events, an unsourced "85%" and invented claims in email drafts. Technical labels. | Removed. Drafts leave a [blank] when your Vault has no fact. Plain labels, and one main action. |
| Funding, Market, Events | Tab icons, repeated headings, filter boxes; Funding filters lost on refresh. | Plain tabs, one heading, filters kept in the address. |
| Deal Room, Founder Vault, Packages, Settings, Insights | Each had its own title size, width and tab style. | Same header, width and tabs. |
| Advisors | The founder's old request page duplicated this one. | Old address opens "Your requests" here. |
| Advisor panel | Totals shown twice, requests below the fold. | Requests first, one set of totals. |
| Investor Home | Larger title with an icon, and a duplicate link to the graph. | Same header. Shortened in the second round. |
| Public pages | Events had a glowing banner, and a spinner beside "No events". | Events rebuilt. Homepage, guides and data pages keep their layout. |
| Sign-in and applications | Glowing buttons, "Start your journey". | Standard buttons, "Sign up", "Send application". |
| Admin | Mixed titles, empty strips on cards. | Same header; empty strips removed. |

## Issues by priority

| Priority | Issue | Effect | Status |
| --- | --- | --- | --- |
| 1 | Invented events and claims in the investor tracker | A founder could go to an event that doesn't exist, or send an investor a false claim | Fixed |
| 1 | Home panels showing fixed text as live data | Said "Awaiting upload" to founders who had uploaded | Fixed |
| 1 | Deletes used the browser's own box, or didn't ask | Some in-app browsers block that box, so nothing happens | Fixed |
| 2 | Titles at 4 sizes on a computer, starting 88 to 362px down | Content began at a different place on each page | Fixed |
| 2 | Many filled buttons in one view | The main action was hard to find | Fixed on most pages |
| 2 | Tabs and filters lost on refresh | People had to set them again | Fixed for main pages |
| 2 | Floating bar and round buttons cover content | Rows are hidden until you scroll | Needs your choice |
| 2 | Home repeats the next step in four cards | Hard to know which one to follow | Needs your choice |
| 3 | Capital labels, gradients, tinted icon boxes | Slower reading, no meaning | Fixed |
| 3 | Three tab styles, two event cards | Same thing looked different | Fixed |

## Copy

| Where | Before | After |
| --- | --- | --- |
| Tracker | Alternative Outreach Pathways | Ways in |
| Tracker | RAG Thesis Alignment Rationale | How well they fit |
| Tracker | Warm Path Mapper | Introductions |
| Tracker | Enrich Profile | Look up this fund |
| Tracker | No paths resolved. Grow your advisor network or cohort connections to unlock warm introduction mapping. | No introductions found yet. |
| Email draft | We have strong initial user traction | So far: [your best number]. |
| Advisor panel | Your advisor command centre · Live data | Your panel |
| Advisor sign-up | Join the Expert Advisor Network | Apply to be an advisor |
| Calculators | Financial Workbench, 8 Calculators | Calculators |
| Two-step sign-in | After your email code, also ask for… | After your password, also ask for… |
| Public events | Start Preparing Free | Sign up free |
| Practice | Generate Reframes | Show me better answers |

## Shared parts, and code removed

| Part | Replaces |
| --- | --- |
| PageHeader | A separate title block on each signed-in page, and the tool introduction rows |
| Tabs | Three tab styles, two of them hand-built |
| Account menu | The red Sign Out button, and the sidebar box where pressing your name signed you out |
| askConfirm | 12 browser pop-ups across the Vault, tracker, Deal Room and admin |
| useUrlState | Tab and filter choices that were lost on refresh |
| EventCard | Two separate event cards |
| WhatsNext | The bottom half of the old tool introduction |
| Removed files | ToolIntro, HowToButton, AdvisorDashboardPage |
| Removed code | About 1,600 fewer lines in the app overall, plus unused icons, styles and three data requests on Home |

## Checks

| Check | Result |
| --- | --- |
| Screen sizes | 73 screens (62 addresses, some opened with two accounts) at 1440, 1280, 1024, 768 and 390px: no sideways scroll, no page errors. I looked at the main pages myself, not all 365 pictures. |
| Light and dark | All 73 screens at 1440 and 390px in both. |
| Accessibility | axe (WCAG A and AA): 0 errors in light and dark at 1440 and 390px. Before: 5 on 3 pages in light. |
| Use | 65 checks by keyboard, mouse and touch: both menus, Home's rows, chat, tabs, Back, refresh, searches, filters, delete and cancel, saving, sign-out, loading and error. All passed on the final build. |
| Unit tests | 360 of 360 passed. |
| Type check, lint, secrets | Clean. |
| Production build | Built with its 71 public pages; 22 of 22 smoke checks passed. |
| Not checked | Real payments, Google sign-in, sent emails, real MyGee answers, a real phone, a screen reader, voice, a live practice meeting, and the investor graph (the test copy has no graph data). The test copy has no keys for these. |

## Still open

- Parked screens (Deck Maker, the old calculators and the Solutions page) only got the shared style changes.

References: [Linear on aligning its menu and cutting icons](https://linear.app/now/how-we-redesigned-the-linear-ui), [Nielsen Norman Group on left-side menus](https://www.nngroup.com/articles/vertical-nav/), [Shopify on what an app's home page should show](https://shopify.dev/docs/apps/design/user-experience/app-home-page).
