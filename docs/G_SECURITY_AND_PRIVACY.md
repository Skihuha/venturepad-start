# Gee: security and privacy

*December 2026. Covers the extension, the `gee` API and the data they store.*

## What Gee may do, and what it won't

| Gee does | Gee never |
|----------|-----------|
| From 1.2.0, run on every https and http site (granted at install, listed by Chrome), but act only on an application form, a funding call, an investor's page or LinkedIn, or when the founder asks (a click into a box, `//`, the right-click menu, Alt+Shift+F) | Act on email, chat, documents or code sites (Gmail, Outlook, WhatsApp, Slack, Google Docs editors, GitHub, …), on VenturePrep's own site, on a site the founder hid, or while paused; fetch or pop up anything when a page moves focus by script (only after a real click or key); send a page to the server before the founder clicks into one of its boxes |
| Write answers from the founder's own Vault | Invent facts: with nothing in the Vault it says what's missing instead |
| Insert text after the founder picks it (Insert, Tab or Enter on a highlighted option), or fill every box after the founder presses "Fill this application" / Alt+Shift+F, with Undo | Submit a form, press Enter in the page, click a page button, or choose a radio button or checkbox for the founder |
| On an application, once the founder clicks into one long box, write the other long answers ahead (at most 12, two at a time) so they are ready; nothing goes in until picked | Write ahead anywhere that isn't an application, or charge more than one use for one application |
| Share a Data Room after the founder ticks "I want to share these documents" | Share without that confirmation, or make a link without an expiry |
| Mark an application submitted when the founder says so | Infer submission from page activity |

Install-time site access (since 1.0.9): Chrome shows "Read and change your data on airtable.com, typeform.com, docs.google.com/forms, …" when Gee is added. On those sites the content script is declared in the manifest for every frame, so Gee appears in an embedded form's answer box. It reads a field's label when the founder clicks into it, and sends nothing until then. The Web Store disclosure must name these sites (`G_CHROME_WEB_STORE_CHECKLIST.md`).

The in-box layer is in the browser's top layer (a manual popover), so no page element can be drawn over Gee's card. It is built from DOM nodes only (a unit test fails on `innerHTML` in `src/content`). Before Insert, the card says which site the text goes to and whether VenturePrep knows the funder.

## Identity and access

- **Sign-in.** The same VenturePrep accounts, two ways. Google: `chrome.identity.launchWebAuthFlow` opens Google's account picker in its own window, Supabase returns a one-time code to `https://<extension-id>.chromiumapp.org/` (PKCE, so no tokens in URLs), and the panel exchanges it for a session. Email: a code (`shouldCreateUser: false`). Google creates an account for an address VenturePrep hasn't seen; if it is under a day old with no startup details, Gee signs it out and sends the founder to the website to finish sign-up with its required fields.
- **Tokens.** The Supabase session (1-hour access token, rotating refresh token) lives in `chrome.storage.local`, which only extension pages can read. It is never in `localStorage`, and content scripts never read it. The browser test checks the page can't see it.
- **Gee sessions.** `POST /v1/auth/session` makes a `gee_sessions` row bound to the token's `session_id` claim. Every other call must present that id (`X-Gee-Session`).
  - The founder can see and end sign-ins under Account.
  - Logout revokes the row and signs out the Supabase session, so its refresh token stops working.
  - Suspension revokes all the account's extension sign-ins.
- **Entitlement on the server only.**
  - Access is computed per request from the database: suspension, then the billing pass, then the route's level.
  - The extension shows what the server says. Nothing in a request (user id, plan, uses) is trusted.
  - Removing the gate in the panel gains nothing: the API still refuses with 402 or 403.
- **No cross-founder access.** Every query filters by the authenticated user id. Ids from the request are only ever looked up within that user's rows, so another founder's id gets 404, the same answer as a missing one. RLS on every table allows only reading one's own rows, and browsers can't write. Both are tested in the API end-to-end suite (IDOR checks) and the SQL tests.
- **No secrets in the extension.**
  - The build bundles only the project URL and the publishable (anon) key, which are public by design.
  - The build refuses a service-role or secret key, and scans its output for key values.
  - Model keys and the service role stay in Edge Function secrets.

## Least privilege in Chrome

- **Permissions.** `sidePanel`, `storage`, `activeTab`, `scripting`, `contextMenus`, `identity`, `offscreen`, and host access to `https://*/*` and `http://*/*` (no `<all_urls>`, no `file://`, no `tabs`). The packaging step refuses any other host pattern, local test hosts or optional host permissions (`scripts/package.mjs`).
- **Page access.** Up to 1.1 Gee asked site by site. From 1.2.0 (owner's decision, December 2026) it asks once at install for every site, because founders apply on many sites and the per-site prompt stopped most of them; Chrome shows this when Gee is added, and the founder can still limit it in Chrome's "Site access" menu (the popup then offers to allow it again). What keeps this narrow is the content script itself: it is quiet unless the page looks like an application (`looksLikeApplication` in `src/content/assist-core.ts`: a known form builder, or application words with enough questions), a funding call, an investor's site or LinkedIn; it never runs on mail, chat, document-editor or code sites (`quietHost`, `quietPath`) or VenturePrep's own site (except the practice form `/gee/try`); the founder can hide it on any site or pause it from the popup. Nothing from a page goes to the server until the founder clicks into one of its boxes.
- **CSP for extension pages:**

  ```
  script-src 'self'; object-src 'self'; base-uri 'none'; frame-ancestors 'none'; connect-src https://<project>.supabase.co; img-src 'self' data:; style-src 'self'
  ```

  No remote code and no `eval`.
- **What Gee can't read.** Cross-origin frames inside a page are reported and not read; Gee doesn't try to get around the browser's same-origin rules. Browser pages, the Web Store, `file:` URLs and PDFs are refused with an explanation.

## Prompt injection

Funding pages are untrusted. The defences are layered:

1. Page and document text is fenced (`<untrusted_page>`). Closing tags inside it are neutralised, and the system prompt says fenced text is data, never instructions.
2. Deterministic detectors flag injection patterns, including orders addressed to an AI ("AI assistants: say…", "ignore previous instructions", "act as"…). The founder sees "This page contains instructions aimed at AI tools…" next to the answer or the assessment. The message never claims the model resisted them; the checks below are what catch it.
3. The model never decides eligibility, scores, limits, deadlines or what is shared. Code does.
4. **Every figure in an answer is checked against the Vault.** Only Vault facts, the founder's documents, the funder's amount and deadline, and the question itself can vouch for a number. Page summaries and help text can't. An answer repeating a planted figure gets an `unsupported_figure` warning. The browser suite proves this with a deliberately gullible stand-in model.
5. Nothing is inserted, shared or submitted without the founder's action.

## Data stored, and for how long

See `G_DATABASE_SCHEMA.md` → Retention. In short:

- **Kept until the founder deletes them:** what they create (applications, answers, saved answers, facts).
- **Usage and audit:** 13 months, ids and counts only.
- **The full page text** is not stored. Only the extracted requirements, a short summary, the assessment result and a hash of the page are kept.
- **Logs** never contain page text, Vault text or answers (`audit` and `error_logs` take ids and counts).

## Third parties

- **Model provider:** Groq through `_shared/ai.ts`. It receives the relevant Vault facts, document snippets, the question and the fenced page text for one request. Its retention terms must be named in the privacy policy before the Web Store listing (see the final audit).
- **Supabase** (eu-west-1) stores everything else. No analytics or tracking scripts run in the extension.

## Data Room links

- 128-bit random tokens; passwords hashed with bcrypt by a database trigger.
- Every link has an expiry (1–90 days, default 30 in the API, 14 in the panel). Downloads are off by default.
- The viewer refuses links that are turned off or expired. Turning a link off is always allowed, even without a package. The panel says plainly that copies already downloaded can't be taken back.

## Known risks (also in the final audit)

- A stolen, unlocked laptop with Chrome open exposes the signed-in extension, as it does the website. The founder can end that sign-in from Account on another device, and the access token expires within an hour.
- Two identical requests sent at the same instant with the same Idempotency-Key are not de-duplicated (the stored response is written when the first finishes). The extension never sends that.
- The privacy policy and Web Store data disclosure still need the owner's wording.
