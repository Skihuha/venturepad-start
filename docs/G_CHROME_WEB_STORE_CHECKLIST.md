# Gee: Chrome Web Store checklist (version 1.2.0)

Status as of 15 December 2026. ☐ = still to do, ☑ = done in the code. Items marked
**Owner** need a decision or an account only the owner has.

## Package

- ☑ Manifest V3, version 1.2.0, name "Gee by VenturePrep", description ≤132 characters
- ☑ Icons 16, 32, 48 and 128 (from the Gee app icon)
- ☑ No remote code: every script is bundled, and the CSP is `script-src 'self'`
- ☑ Permissions: `sidePanel`, `storage`, `activeTab`, `scripting`, `contextMenus`, `identity`, `offscreen`; host access to every https and http site at install (1.2.0: founders apply on many sites; Gee acts only on applications, funding calls and investor pages, or when asked). Expect the store's in-depth review for broad host access: allow extra review time
- ☑ Content scripts build no HTML from strings (a unit test blocks `innerHTML` and friends in `src/content`); the card lives in a closed shadow root in the browser's top layer
- ☑ Three packages from one build (`scripts/build.mjs`):
  - `npm run package` → `gee-extension-<v>.zip` with the fixed `key` (unpacked testing; stable extension ID)
  - `npm run package:store` → `gee-chrome-<v>.zip` without `key` (the Web Store assigns the ID; the package step refuses a key here)
  - `npm run package:edge` → `gee-edge-<v>.zip` for Microsoft Edge Add-ons
- ☑ `.github/workflows/extension-release.yml`: manual release that uploads the store packages with the Chrome Web Store and Edge Add-ons APIs (secrets `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`, `CWS_EXTENSION_ID`, `EDGE_CLIENT_ID`, `EDGE_API_KEY`, `EDGE_PRODUCT_ID`) and tags `gee-v<version>`
- ☑ No secret keys in the bundle (the build refuses them and scans the output)
- ☑ Version check: the server answers 426 `update_required` below `GEE_MIN_EXTENSION`; the popup and panel show "Update Gee" with `GEE_STORE_URL`
- ☑ Uninstall page: Chrome opens `/gee/uninstalled` (one optional reason, a funnel event)

## After the first store upload (Owner)

- ☐ The store gives the extension a new ID. Add `https://<new-id>.chromiumapp.org/` to Supabase Auth → Redirect URLs (Google sign-in through `chrome.identity`), and keep the test ID's entry for unpacked builds
- ☐ Set `VITE_GEE_STORE_URL` on Vercel (the `/gee` page then shows "Add Gee to Chrome"), and `GEE_STORE_URL`, `GEE_LATEST_EXTENSION=1.2.0` on the `gee` function
- ☐ CORS needs nothing: any `chrome-extension://` origin is allowed by the API (`_shared/cors.ts`)

## Listing (Owner)

- ☐ Chrome Web Store developer account (one-off registration fee) in VenturePrep's name; Edge Partner Center account for Edge
- ☐ Store description, category (Productivity), language English (French later: Gee already answers French, Portuguese, Swahili and Arabic forms in their language)
- ☐ Screenshots 1280×800 or 640×400 (`docs/images/gee/` has captures from test fixtures)
- ☐ Small promo tile 440×280
- ☐ Support email and website (ventureprepservices.com, `/gee`)

## Privacy

- ☑ The privacy policy covers Gee (`/privacy#gee`): what is read and when, what is sent and where, retention, deletion, team seats; it names Groq as the provider that handles Gee's requests today
- ☐ **Owner:** confirm Groq's API data terms (retention and no training) match the policy's sentence in section 3; change the sentence if they don't
- ☐ Store "Privacy practices" tab. Single purpose: helping founders prepare funding applications from their own VenturePrep data. Permission reasons:
  - `activeTab`, `scripting`: read the page and insert approved text when the founder asks
  - host access to all sites: funding applications live on thousands of different sites (funders' own sites and every form builder), so Gee must be able to help in the answer box the founder clicks into wherever the application is. Gee acts only on pages that look like an application, a funding call or an investor's page, or when the founder asks (a click into a box, `//`, the right-click menu, Alt+Shift+F); it stays quiet on email, chat, documents and code sites; nothing from a page is sent until the founder clicks into one of its boxes; the founder can hide Gee on any site or pause it
  - `sidePanel`: the interface
  - `storage`: the sign-in and settings
  - `contextMenus`: "Write this answer with Gee", "Circle with Gee" and "Ask Gee about this" on the right-click menu
  - `offscreen`: record the founder's voice for "Say it" in a long answer box, only while they press record (the microphone is allowed once for Gee, never per site; audio is turned into words and not stored)
  - `identity`: "Continue with Google" sign-in
- ☐ Data disclosure: authentication information, personally identifiable information (name, email), website content (pages the founder opens Gee on, and words they circle or select), audio (voice recordings for "Say it", turned into text and not stored). Not sold, not used for credit decisions, not used for unrelated purposes

## Product decisions

- ☑ Every signed-in founder gets free Gee: non-AI features always, and 10 free AI uses (admin setting `gee_free_uses`, 0–100, via `admin_set_setting`)
- ☐ **Owner:** which packages include more Gee uses (`billing_products.allowances` gets `"gee": <uses>`)

## Before submitting

- ☐ Merge to `main` deploys the migrations and the `gee` function
- ☐ Load the store package unpacked against production with a staff test account and do the manual pass in `G_TEST_REPORT.md` → "Manual checks before release"
- ☐ Real-model quality review: add 10–20 real funding pages to `supabase/tests/gee-eval/cases.json`, set the repository secret `GROQ_API_KEY_EVAL`; the nightly `gee-eval` workflow then reports length, unsupported figures and injection flags
