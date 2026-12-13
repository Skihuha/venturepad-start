# Gee Chrome extension

*`extension/` (Manifest V3: toolbar popup, in-box helper, optional side panel; TypeScript + React). December 2026.*

![Analysis of a funding page](images/gee/2-analysis.png) ![An answer written from the Vault and inserted](images/gee/3-answer-inserted.png)

*Screenshots from the browser test suite (`GEE_SCREENSHOTS=<dir>`), local fixtures and a test account.*

## What the founder sees

| Screen | What happens |
|--------|--------------|
| Toolbar popup (the default) | The Gee icon (or Alt+G) opens a small popup, not the panel. It shows the package and uses left; one switch for Gee in the answer boxes of the site the founder is on (Chrome asks once; "all websites" is offered too), which also puts Gee into the open page straight away; **Your files**; "Open the full Gee panel"; and sign out. Signed out, it signs in by email code (the code survives the popup closing while the founder checks their email) or Google (run by the service worker, because Chrome's sign-in window closes popups). |
| Your files (add from Gee) | Three slots: **pitch deck** (needed: Gee's base), **financial model** and **cap table** (optional). Add or Replace uploads the file to the server (`POST /v1/vault/upload`), which needs a package with Gee. The server keeps it in the founder's Founder Vault (same bucket and table as the website, so it shows there too), extracts its text page by page (PDF, PowerPoint, Word, Excel, CSV, text; up to 20 MB) and reads it into facts at once, free. Replace makes a new version, and what Gee read from the old one is retired. On Mac, Linux and ChromeOS a file dialog can close a popup, so there Add opens Gee in its own small window first. The same card is in the panel's Account tab. |
| Side panel (optional) | Opens only from "Open the full Gee panel" or the right-click menu, and closes with ✕. It holds the full tools below. |
| Sign in | Email → 6-digit code (Supabase Auth, the same VenturePrep account). "Create a VenturePrep account" opens the website's sign-up. Gee can't create accounts. |
| Access banner | From the server's account state: no package, package ended, package without Gee, uses spent (with a link to VenturePrep packages), or a low-uses warning. Reads and deletions still work. |
| This page | Reads the tab when the founder opens Gee there. It says whether the page is an opportunity, an application form, both or neither; shows a passed deadline; and flags forms embedded from another site. |
| Check this opportunity (1 use) | Eligibility (matched, not matched, couldn't check), the fit score with its breakdown and meaning, what would help, Vault conflicts, documents (in Vault, outdated, expired, unreadable, missing), whether links are accepted, and planted instructions ignored. |
| Questions | Each question shows its limits, whether the Vault covers it, conflicts, and a free reuse of a saved answer. The founder can:<br>• write from the Vault (1 use)<br>• edit, with live character and word counts<br>• see warnings and Vault sources<br>• copy, check again, rewrite with an instruction<br>• insert after confirming<br>• save to their answers<br>"Choose a box on the page" lets them click the field they want; a changed form offers to read the questions again. |
| In the answer box | Click into an application question on the page and Gee's badge sits in the box's corner (like a writing assistant). Short questions (company name, website, country, sector, stage, amount, customers, team size) get the value from the Vault, profile or deck straight away; if two sources disagree, both are offered with where each came from. Long questions get a saved answer that still fits, or "Draft it (1 use)"; the draft shows what it used and what's missing, and goes in only on Insert. A live counter shows characters or words against the limit. Free unless the founder presses Draft or Redo. Alt+Shift+G opens it from the keyboard; Esc closes it. |
| Your files | Gee reads the founder's pitch deck, business plan or financial model in full (once per file version, free) and uses what they state as facts, each marked "file, page N". With only a deck, the deck is the baseline, and Gee says plainly what's missing (e.g. no financial model, so money questions use only the deck's figures). |
| Data Room | Tick Vault documents, then make the room. The share dialog has the expiry (7–90 days), an optional password and recipient, downloads off by default, and a required "I want to share these documents". Links can be turned off and views counted. |
| Applications | Paged list (20 at a time); status, notes and delete. "I submitted this application" asks for confirmation. |
| Account | Package and uses, Vault facts (conflicts, out of date, not verified), saved answers (delete), sign-ins on other devices (sign out), and sign out of Gee. |

The right-click menu entry "Write this answer with Gee" appears on any editable field. It opens the panel straight on that question.

## Files

| Path | Role |
|------|------|
| `src/panel/popup.tsx` | The toolbar popup (default way in): this site's switch, Your files (`views/Files.tsx`), open the panel, sign out. `boot.ts` is the shared start-up (sign-in → Gee session → server's account state). |
| `src/background/sw.ts` | Keeps the panel from opening on the toolbar click (the popup opens instead); Google sign-in for the popup; right-click menu; remembers the chosen field in `chrome.storage.session` for 5 minutes. |
| `src/content/fields.ts` | Finds questions: labels (for, wrapping, aria, legend, nearby text), help text and counters, required flags, `maxlength`, select and radio options, file inputs, contenteditable editors. Skips search, password, hidden, disabled, captcha and login fields. Stable ids in an in-memory registry (the page isn't modified). |
| `src/content/reader.ts` | Visible text with heading and list markers, sections, same-origin frames read, cross-origin frames reported, and the limits the API accepts. |
| `src/content/insert.ts` | Native value setter plus `input` and `change` (React, Vue, Angular and plain pages); `execCommand('insertText')` for rich editors. Refuses text over `maxlength`, then reads the value back and reports reverted or mismatched values. Never submits. |
| `src/content/index.ts` | Messages: snapshot, insert, highlight, active field, pick (overlay, Esc), watch (MutationObserver, debounced, stops after 30 minutes). |
| `src/lib/auth.ts` | Supabase client with `chrome.storage.local` as its storage; code sign-in; local sign-out. |
| `src/lib/api.ts` | Typed client: timeouts (15 s, 60 s for AI), cancel, request ids, `Idempotency-Key` on AI calls and sharing, one retry for reads, and sign-out on session errors. |
| `src/lib/tabs.ts` | Active tab, unsupported pages, per-site permission request, on-demand injection. |
| `src/panel/` | React UI (`App.tsx` shell, `views/*`), VenturePrep colours (navy `#0F1419`, green `#7ED957`), 12 px minimum text, 40 px tap targets, focus rings, `prefers-reduced-motion`. |
| `scripts/build.mjs` | Vite (panel) + esbuild (content, worker) → `dist/`; writes the manifest; refuses secret keys; scans the output. `--test` → `dist-test/` for the browser tests. |
| `scripts/package.mjs` | Zips `dist/` for the Web Store; refuses a test build. |

## Manifest (production)

- `permissions`: `sidePanel`, `storage`, `activeTab`, `scripting`, `contextMenus`, `identity` (Google sign-in window)
- `key`: a public key that fixes the unpacked ID to `algiceeelbknbelopohdhihoeaijhnda`, so Google sign-in returns to `https://algiceeelbknbelopohdhihoeaijhnda.chromiumapp.org/` (in Supabase Auth's redirect allow list). The Web Store assigns its own ID: put the store's public key in `scripts/build.mjs` and allow that ID's address too
- `host_permissions` and a declared content script (all frames) for the common form builders only: `airtable.com`, `*.typeform.com`, `docs.google.com/forms`, `forms.office.com`, `forms.cloud.microsoft`, `form.jotform.com`, `tally.so`, `*.fillout.com`, `forms.zohopublic.com`, `*.paperform.co`. Chrome lists these when Gee is added, so forms embedded from them work without a further prompt (1.0.9)
- `optional_host_permissions`: `https://*/*`, `http://*/*` (requested per site, only when the founder presses "Allow Gee on …" in the popup or panel)
- No `tabs`
- `action.default_popup`: `popup.html`
- `commands._execute_action`: Alt+G (opens the popup)
- CSP: `script-src 'self'; object-src 'self'; base-uri 'none'; frame-ancestors 'none'; connect-src https://bujqxjqwhrisugtipdfn.supabase.co; img-src 'self' data:; style-src 'self'`
- `minimum_chrome_version`: 116 (side panel `open()`)

The test build differs in only four places:

- its name says "test build"
- it grants `http://127.0.0.1/*` and `http://localhost/*`, so tests run without permission prompts
- it points at the local stack
- it accepts `?tab=<id>` so a test can open the panel as a tab for a given page

## Build and run

```bash
cd extension && npm ci
```

```bash
cd extension && npm run build        # type check + dist/
```

```bash
cd extension && npm run package      # dist/ + gee-extension-<version>.zip
```

To try it in Chrome: chrome://extensions → Developer mode → Load unpacked → `extension/dist`.

## Gee in the answer box: how it works

Modelled on how writing assistants such as Grammarly behave (their user guide: the logo appears in the lower-right corner of the field you click into, a card opens beside it, one click accepts; their engineers describe drawing UI over the page rather than changing the field). Grammarly's extension package couldn't be downloaded from this sandbox, so this follows their public description, not their code.

| Part | How |
|------|-----|
| When it runs | On a tab where the founder opened Gee (activeTab), and on sites they allowed with "Keep Gee in the answer boxes on <site>" (an optional host permission; the service worker registers `content.js` for those origins with `chrome.scripting.registerContentScripts`, all frames). Never on all sites unless the founder allows all sites. Off switch in Account. |
| Which boxes | Text inputs, textareas, contenteditable and ARIA textboxes with a readable label; not search, password, captcha, one-time-code, read-only or tiny boxes. |
| Drawing | One `<gee-inline>` element with a closed shadow root on a fixed layer: the page can't read or restyle Gee's suggestions, and the page's own elements are never changed except by Insert. Styles are a constructed stylesheet and the badge is inline SVG, so strict Content-Security-Policy pages (no inline styles, no data: images) still show Gee. Position follows scroll, resize and typing (requestAnimationFrame). Respects reduced motion. |
| Calls | The content script holds no token. It asks the service worker (`gee:inline:*` messages, own extension only), which calls `POST /v1/applications/suggest` (free, no AI) and `POST /v1/applications/generate-answer` (1 use, only on Draft/Redo) with the founder's sign-in. |
| Inserting | The same `insertText` as the panel (native setter + input/change events, rich-editor aware), then an insert log. Never submits. |

## What Gee writes from (its knowledge of the founder, 1.0.9)

Like a writing assistant that works from your own documents, Gee keeps a searchable copy of the text of every file in the founder's Founder Vault, and answers from it:

- **Every file with text is read**, not only the deck, plan and model: a CR12, a data sheet, contracts. A file the website couldn't preview (a spreadsheet whose preview failed, Word or PowerPoint) is read from storage on the server (`fileText`) and its pages kept in `vault_file_pages`. Facts are taken once per file version (`gee_document_reads`), each with "file, page N: quote".
- **Each question searches the pages** (`_shared/gee/knowledge.ts`, `rankPages`): words from the question and the help text under it, with synonyms by topic; broad questions ("Description") lean on the deck's first pages. The best pages go to the writer as DOCUMENT EXCERPTS, beside the checked facts, and the answer lists them (`pages_used`). The card in the box says which pages it would use before the founder spends a use.
- **Nothing beyond the files.** The writer is told to use only the facts and excerpts. After writing, each sentence is checked against them (`unsupportedSentences`); one they don't back is shown as "Gee couldn't find this in your files" (`not_in_vault`), never inserted silently.
- **Files win over a stale profile.** When the deck names another company than the sign-up profile (for example a placeholder typed at sign-up), Gee leaves the profile's name, sector and stage out and says so in the answer's gaps.
- **Scans are read (1.1.0).** A PDF with pages but no text (a scanned, signed letter) or a photo of a document is read with OCR once per version, in the background (`_shared/gee/ocr.ts`): with the Tesseract render service when `RENDER_SERVICE_URL` is set, otherwise with a vision model (`GEE_OCR_CHAIN`) on the page images the website made, the JPEGs inside the PDF, or the photo. Meanwhile the gaps say "Gee is reading the scanned file … now". The text goes into `vault_file_pages`, so it is read into quote-checked facts like any file. Limits: 20 pages a file, 12 files and 150 pages a day per founder. If OCR finds nothing, the scan is named as unreadable and tried again after a day.
- **Every part of a file is read (1.1.0).** Long files are read in parts (about 10,000 characters each, up to 8), not cut after the first 24,000 characters; long spreadsheet sheets become several pages instead of being cut. Decks whose headings are letter-spaced ("T R A C T I O N") are joined back into words, so searches and quote checks find them. Gaps such as "nothing describes your team" are only shown when the pages don't cover it either.
- **File types.** PDF, PowerPoint, Word, Excel (also .xlsm), CSV/TSV, OpenDocument (.odt, .ods, .odp), RTF, HTML, text and Markdown, and photos (PNG, JPG, WEBP). Old binary .doc, .xls and .ppt get a message to save them in the current format.

## How answers are shaped (1.1.0)

- **The box's own instructions are requirements.** "Two to three lines", "in one sentence", "3-5 bullet points" or "briefly" under a question are read (`shapeFromText` in `_shared/gee/text.ts`) and given to the writer as the FORMAT, with a word cap when no limit is stated. After writing, the answer is checked; one that breaks the format is rewritten once, and if it still doesn't fit it is cut to the shape (never padded), with a note to the founder.
- **Natural wording.** The writer is told to write as the founder would to a person: full, grammatical sentences that connect, at most two figures in a sentence, no labels, headings or strings of specs. A draft that reads like a list (four or more figures or five commas in one sentence, semicolon chains, "Label: a, b, c") is rewritten once; the rewrite is kept only if it adds or changes no figure.

## Forms Gee reads

Application forms rarely are a page of plain text boxes. What Gee handles, each with a browser test page modelled on the platform's page structure (`tests/browser/fixtures/`):

| Form | How it's built | What Gee does |
|------|----------------|---------------|
| Plain pages, WordPress plugins (Gravity, WPForms, Contact Form 7), Jotform, HubSpot, Microsoft Forms | native inputs, `<label>` or `aria-labelledby` | reads and fills text; selects dropdowns, radios and checkboxes |
| Google Forms (usually embedded in a frame) | headings linked by `aria-labelledby`; choices drawn as `role=radio`, `role=checkbox`, `role=listbox` | reads every question; the founder taps an option in the panel and Gee selects it; Next sections are read by themselves |
| Airtable, Fillout, Tally | labels as plain text, word counters, dropdowns that list options only when opened | labels from the question box; "0/300 words" becomes a 300-word limit; "Show the options" opens the list, reads it, closes it |
| Typeform and other one-question-at-a-time forms | one step visible; steps shown and hidden | each step is read when it appears (the watcher compares the questions, not their number, and notices steps being shown and hidden) |
| Forms in a frame from another site | cross-origin `<iframe>` | named by platform ("a Google Forms form"); "Read the form" asks Chrome for that one site, then the frame's questions are joined to the page's text and answers go into the frame. Video, maps, captchas, social posts, chat and tiny frames are ignored |
| Signed-in grant portals (Salesforce Experience Cloud, Submittable, SurveyMonkey Apply, Good Grants, Fluxx) | web components (open shadow DOM), rich text editors, the founder already signed in | finds fields inside shadow roots; TinyMCE (editor in a frame) and CKEditor/Quill get the question from the textarea they replaced and their counters from around the editor |

Gee never presses Next, OK or Submit. When a form moves on, the panel says so and lists the new step's questions. Re-reading costs nothing (no Gee use).

## Known limits

- **A tab Gee wasn't given.** Chrome hides the tab's address. The panel then asks the founder to click Gee's icon (or press Alt+G) on that page.
- **Forms inside a frame from another site** are read only after the founder allows that site (Chrome asks once per site), except the form builders granted at install. The popup shows the embedded form first, by name, whatever the state of the page around it: "The application form on this page is an Airtable form. I'm ready in its answer boxes" when Gee may already enter it (and Gee is put into that frame at once), or "… comes from <site>" with "Allow Gee in the form from <site>" when it may not. The panel says "Gee can read it now" for forms it may already enter. Chrome can't grant every site silently: that needs the founder's click. Closed shadow roots (rare) can't be read.
- **Not tried on the live platforms from here.** The test pages copy each platform's structure; platforms change their markup, so a form that reads badly should be reported with a screenshot.
- **Rich editors** that ignore `insertText` and rebuild their content may reject insertion. Gee then reports it and offers Copy.
- **File uploads stay with the founder.** Browsers don't let extensions fill file inputs, and Gee doesn't try. It recommends the right Vault document instead.
- **Files added from Gee** are text-read on the server, but their investor page images (for data rooms) are made on the website: the Vault there offers "Prepare again" for them. Scanned PDFs (no text layer) give Gee nothing to read; Gee says so. Old `.ppt`, `.doc` and `.xls` files aren't read: save them as `.pptx`, `.docx`, `.xlsx` or PDF.
- **Updates and open pages.** After Gee updates, the new version is put into open tabs of allowed sites; a page open on another site needs a reload before Gee appears there.
