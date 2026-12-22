# Audit 03: frontend, responsive design and mobile compatibility

*22 December 2026. Covers `frontend/` and, where a page depended on it, the Edge Function behind it.
Tests ran on a local copy of the database with made-up accounts; nothing was written to production.*

## 1. Result

The frontend works on every screen size tested, and in the three browser engines available here. The
serious problems were not layout: people could lose typed text, be told a failed save had worked, had no
way to reset a password, and could see an empty list when the server had failed. Those are fixed.

**Not proven: real devices.** No Windows, macOS, iPhone or Android device was available. Section 3 says
exactly what stood in for each. Test on a real iPhone before relying on this for iOS.

| Requirement | Verdict |
|---|---|
| No sideways overflow at supported sizes | Met |
| No broken primary workflow on mobile | Met for the flows in section 5; paying and live AI answers were not run |
| No critical accessibility failures | Met in automated checks and keyboard tests; no screen-reader user has tested it |
| No broken interactive controls | Met in the click-through (section 5) |
| No critical browser failures | Met on Chromium, Firefox and WebKit on Linux; **not proven** on Safari, iOS, Windows or Android |
| All important routes tested | Met: 82 page checks across public, founder, investor, advisor and admin |
| Performance documented | Met, lab only (section 6). No field data exists |
| No secrets in bundles | Met: only the public Supabase key ships; no source maps |
| No unauthorised data through frontend state | Met: section 7 |

## 2. What was wrong before, and what changed

### People lost work or were misled
| Before | Now |
|---|---|
| About once an hour, when the sign-in token refreshed, investor, advisor and admin pages rebuilt and lost typed text | The page and the text stay |
| No way to reset a forgotten password | "Forgot your password?" → emailed link → new password. Doesn't reveal whether an account exists |
| "Add investor" said it was added when the save had failed; a double click saved twice | Says it failed and keeps the form; saves once |
| Signed out after 5 idle minutes with no warning | "Still there?" about a minute before |
| With the server down, the tracker, packages, advisors and Vault looked empty ("No active package") | "We couldn't load…" with Try again |
| A page file that didn't download, or a crash, gave a blank screen | A message, and one automatic reload |
| Investor profiles returned a server error: `deals` and `companies` are linked twice and the query didn't say which link. The same query is in the data API, the weekly email, Investor Match and the admin review queue | The link is named in every query; a test stops it returning |
| On a shared computer, an M-Pesa number, runway figures and drafts stayed after sign-out | Cleared on sign-out or when another account signs in |
| Unknown addresses sent people to the homepage | A real "Page not found" |

### Layout and visual
- Every founder page was 23px too wide at 768×1024. Templates scrolled sideways by 89px on phones. Dialogs and onboarding were cut off at 320×568 and in landscape.
- 321 controls were under 40px tall at 390px wide; chart labels were 10px; form fields under 16px made iPhones zoom in.
- `/products`: cards faded to 10% opacity away from the middle of the screen, and their details showed only on mouse hover.

### Accessibility
- Fields, icon buttons and toggles without names (177 labels, 36 buttons, about 48 toggles fixed); low-contrast text; every dialog lost keyboard focus on closing; no skip link; nearly all pages shared one tab title; heading levels skipped on 17 pages.

### Code
- 37 files nothing used and 19 unused packages removed. Fonts now come from our own site instead of Google. The icon file is split so visitors download only what the first pages need. The 3D background no longer loads on phones.

## 3. Device-by-device compatibility

"Emulated" means desktop Chromium with that screen size, touch and pixel density. It shows layout faithfully; it does not show a phone's own keyboard, browser bars or speed.

| Target | Tested with | Result | Not verified |
|---|---|---|---|
| 320×568, 360×800, 375×812, 390×844, 393×852, 414×896, 430×932 | Emulated; WebKit at 320 and 390 | Pass | On-screen keyboard |
| Landscape phones: 568×320, 844×390, 932×430 | Emulated | Pass | Real rotation, notch |
| 768×1024, 820×1180, 1024×1366 and landscape | Emulated; WebKit at 820; Firefox at 768 | Pass (768 failed before) | iPad Safari |
| 1280×720 to 2560×1440 (six sizes) | Chromium; WebKit at 1440; Firefox at 1366 and 1920 | Pass | |
| Chrome on Windows | Chromium on Linux, same engine | Pass, by engine | Windows font rendering, file dialogs |
| Edge on Windows | Chromium on Linux, same engine | Pass, by engine | Edge itself |
| Firefox on Windows | Firefox 162 on Linux: 82 pages at 4 sizes; sign-in, dialogs, menus, history, upload | Pass | Windows font rendering, date picker |
| Safari on macOS | WebKitGTK 2.52.6: 156 page loads | Pass, by engine only | Safari itself |
| **Safari on iOS** | WebKitGTK and code review | **Not proven** | Keyboard over fixed bars, viewport height, file picker, safe areas, install to home screen |
| Chrome on Android | Emulated Chromium | Pass, emulated | Keyboard, file picker, slow phones |

For iOS the code already uses `viewport-fit=cover`, safe-area padding, `dvh` heights in dialogs and 16px fields, which are the usual causes of trouble.

**Fifteen-minute iPhone check:** sign in; open Investor tracker → Add investor and type in the last field (is the button reachable above the keyboard?); upload a PDF to Deck Doctor from Files; rotate during onboarding; open Agents and More; switch app and come back; add to home screen.

## 4. Screenshots (before on the left, after on the right)

**Investor tracker when the server fails**
![Tracker with server down](images/audit-03/down.jpg)

**Templates on a phone**
![Templates](images/audit-03/templates.jpg)

**Home on a 768px tablet**
![Tablet](images/audit-03/tablet.jpg)

**Add investor, phone in landscape**
![Dialog in landscape](images/audit-03/dialog.jpg)

**Sign in**
![Sign in](images/audit-03/login.jpg)

**/products**
![Products](images/audit-03/products.jpg)

**After, at 320, 393, 820 and 1440px**
![Homepage](images/audit-03/sizes-home.jpg)
![Home](images/audit-03/sizes-dash.jpg)

**After, in Firefox**
![Firefox](images/audit-03/firefox-dashboard.jpg)

## 5. Interaction and accessibility tests

- Click-through of 75 page visits: 610 buttons pressed, at least 205 dialogs and menus opened. No script errors; no dialog cut off or unnamed.
- Sign-up keeps answers on Back; founder and investor onboarding finish at 320×568; wrong password keeps the email; the reset works end to end and a used link says it has expired.
- Keyboard: menus, search, dialogs and Escape work, and focus returns to the button that opened them. With reduced motion on, no homepage animation runs.
- axe (WCAG 2.2 AA) in light and dark: no violations left on the pages re-checked after the last fixes. The full Chromium run had 246 page-and-device groups with no failed loads or overflow; pages changed after it (`/products`, tracker, packages, advisors) were re-checked on their own.
- Upload of a wrong file type is refused with a message; calendar download works. Vault upload, date pickers, M-Pesa and live AI answers were not exercised.

## 6. Performance (lab only)

390px phone, processor slowed 4×, 1.6 Mbps / 150 ms, nothing cached, median of 2–3 runs. These are not real-user numbers. LCP here is the loading text in `index.html`, so "content" (the first real heading) is the number to watch. TTFB was measured against a local server and means nothing.

| Page | Content | FCP / LCP | CLS | TBT | INP | Downloaded | Requests to the API |
|---|---|---|---|---|---|---|---|
| Homepage | 3.17 → 3.09 s | 0.98 → 0.92 s | 0.011 → 0.011 | 214 → 114 ms | | 770 → 734 KB | |
| Sign in | 3.05 → 2.92 s | 0.99 → 0.93 s | | 35 → 96 ms | | 546 → 520 KB | |
| Home (founder) | 4.95 → 4.99 s | 0.96 → 0.94 s | 0.015 → 0.015 | 407 → 171 ms | 320 → 176 ms | 975 → 791 KB | 88 → 80 |
| Funding trends | 6.61 → 5.74 s | 0.99 → 0.93 s | 0.011 → 0.011 | 1053 → 772 ms | 256 → 184 ms | 1112 → 928 KB | 24 → 16 |

First load is **still slow on a cheap phone**: 3 seconds for the homepage, 5 for Home. Home makes 80 requests; combining them into one or two is the biggest gain available. These figures predate the final small fixes (`/products` and error handling).

Images are not the problem: page images are small PNG logos (41 KB at most) and SVG.

## 7. Architecture and security

- **Separation is sound.** Scores, payments, roles and reports are decided by the server. The browser's route table (`lib/cloud-routes.ts`) only translates page requests, though it adds about 100 KB (uncompressed) to the main file.
- **Changing your role in the browser doesn't open data.** With the role forged to admin, the admin screen opens but the server refuses the statistics; the lists return only that person's own rows. Reading 12 private tables directly as a founder and as an investor returned nobody else's rows, though most of those tables were empty in the test data, so the database's own access tests (`supabase/tests/`) remain the real proof.
- After sign-out, Back shows no private data.
- Links people type are now limited to web addresses.
- **Still untidy:** two notification systems, about 1,450 colours written directly instead of design tokens, eight corner sizes, several page-header and button styles, browser `confirm()` boxes in about nine places, 591 lint problems (609 before). `/products` and `/solutions` look like a different product.

## 8. Progressive web app

Useful, in a small form. The site can already be installed and shows an offline banner, but reloading offline fails. Recommended later: a service worker that keeps only the fingerprinted static files plus a "you're offline" page. **Never** API answers, documents or account data. Push notifications aren't worth asking for yet; email reminders exist.

## 9. Still open

1. Test on a real iPhone, an Android phone and a Windows computer.
2. Cut the number of requests on Home.
3. Collect real-user speed figures (LCP, INP, CLS), for example through the existing funnel events. Today there are none, so field performance is unknown.
4. Header overflows by up to 91px (Chromium) at 1280px if only the text size is doubled. Ordinary browser zoom is fine.
5. Copy to review: "Six specialized AI-driven modules" on `/products`, "Velvet-Rope Access Protocol" on `/advisors`.
6. An advisor or investor who signs up by email has no session until they confirm, so their application can't be sent at sign-up.
7. The offline page (section 8), one notification system, and restyling `/products` and `/solutions`.
