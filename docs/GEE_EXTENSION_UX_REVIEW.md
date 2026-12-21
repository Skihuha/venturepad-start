# Gee extension: product review, install to everyday use

*December 2026. Written after the first install on a real machine. Covers what a founder goes
through today, how it compares with the tools founders already use, and what to change, in order.*

## The verdict

Gee is careful, but it makes the founder do the work of finding it. Most of what makes it feel
"poor" isn't missing features. It's that Gee waits to be asked, at every step:

- It isn't in most pages until the founder allows it.
- It isn't in a box until they click its face.
- It doesn't write until they press Draft.
- When they press Draft, they wait up to a minute.

The tools founders compare it with do the opposite. Grammarly is in every box from the first
minute. Simplify fills a whole job application with one press. Gmail and Copilot show the
answer in grey and Tab accepts it.

The safety rules stay as they are: nothing goes into the page without the founder, and nothing
is ever submitted. What changes is **when Gee starts working**. Today it starts on a click. It
should start as soon as the founder lands on an application, so the answers are ready by the
time they click into a box.

## The journey today, step by step

| Step | What happens now | What it feels like |
|---|---|---|
| 1. Get it | A .zip, loaded through Developer mode. Not on the Chrome Web Store yet | Only a technical person can install it |
| 2. After install | Nothing opens. No welcome, no "pin me", no sign-in prompt. (A `gee.welcome` flag is set on install but nothing reads it) | "Did it work? Where is it?" |
| 3. Find it | Hidden under Chrome's puzzle-piece menu until pinned | Most people never find it again |
| 4. Sign in | Popup → Continue with Google. This failed on the first install (the new extension ID wasn't allowed; fixed) and landed on the website instead | Broken first impression |
| 5. Pages | Gee runs only on 10 form builders (Airtable, Typeform, Google Forms…) and on sites the founder allows one by one. "Gee on every page" is an opt-in card inside the popup | On most funder sites Gee isn't there. The founder has to go back to the tab, open the popup, and allow the site |
| 6. In a box | A small face appears in the corner. Short facts (company name, website) can show by themselves, but only on funders VenturePrep knows. Everything else needs a click on the face | "I clicked the box: why do I also have to click the face?" |
| 7. Long questions | The card says "Gee can draft this" and shows **Draft it (1 use)**. Drafting starts only after that press and can take up to a minute the first time | The question is already "do you want help?" when the click on the box already said yes |
| 8. One answer | One draft. Redo costs another use | No choice of angle or length |
| 9. Next box | Same again, box by box | A 20-question form means 20 rounds of click, click, wait |
| 10. Keyboard | Alt+G (popup), Alt+Shift+G (card in a box), Alt+Shift+C (circle). Nowhere on screen says so | Nobody finds them |

Underneath it are three causes:

1. **Permission model.** Gee asks for sites one at a time instead of all sites at install.
2. **Pricing shape.** Each draft is one use, and the free allowance is 10. So the product was
   built to avoid spending uses, which means it never drafts by itself.
3. **Box by box.** Gee works on the field in front of the founder instead of the application
   as a whole.

## How others do it

| Tool | What they do that we don't |
|---|---|
| **Grammarly** | Asks for every site at install ("read and change all your data"), opens a welcome tab, and is in every text box from then on. Underlines appear without any click |
| **Simplify Copilot** (job applications) | Recognises an application page, shows one **Autofill** button, fills every question it can from the profile, and lists what it couldn't. A whole application in one press. This is the closest match to what Gee should be |
| **1Password / Chrome autofill** | Focus a box and a dropdown appears right under it. ↓ and Enter fill it. No badge to click |
| **Gmail Smart Compose / GitHub Copilot** | The suggestion appears as grey text inside the box. **Tab** accepts, typing on ignores it |
| **Compose AI / Notion AI** | Type a trigger in the box (`//`, or space on an empty line) and the AI opens right there |
| **Text Blaze** | Short codes expand into saved text: `/co` → company name, `/pitch` → the one-liner |
| **Merlin / Monica** | One shortcut works on every page; the shortcut is shown on screen the first time |

Founders will judge Gee against these, not against what we planned.

## Built in 1.2.0 (21 December 2026)

Everything below is built except publishing on the Web Store (item 3, in progress). Where the
build differs from the plan, it says so.

| # | Item | Status |
|---|------|--------|
| 1 | All sites at install | ☑ `host_permissions` `https://*/*`, `http://*/*`; content script on every site, quiet unless the page looks like an application (`looksLikeApplication`), never on mail, chat, docs or code sites; popup: Hide Gee on this site, Pause Gee everywhere |
| 2 | Welcome tab | ☑ `welcome.html` opens on install: sign in, pin (checks Chrome's pin state), practice form at `/gee/try`, the keys |
| 3 | Web Store | ☐ in progress (owner) |
| 4 | Google sign-in that can't come back | ☑ the sign-in card says to use the email code if Google opens the website instead |
| 5 | Read the whole application ahead | ☑ *changed:* starts at the first click into a long box (not on page open), so nothing from a page reaches the server before the founder engages; then the other long boxes are written two at a time (12 at most) |
| 6 | Answers on click | ☑ short boxes: the Vault's value with ↓ ↑, Enter/Tab; long boxes: three options (Short, With proof, Story) from one AI call, each limit-checked and fact-checked, count against the limit, Tab inserts the highlighted one |
| 7 | Ghost text | ☑ one-line boxes show the Vault's value in grey; Tab takes it |
| 8 | `//` shortcuts | ☑ `//co`, `//web`, `//name`, `//country`, `//sector`, `//stage`, `//ask`, `//raised`, `//team`, `//customers`, `//write`, `//fill`; off in code editors and search boxes; switch in the popup |
| 9 | Fill this application | ☑ popup button and Alt+Shift+F (and `//fill`): short facts, drafts in long boxes, select boxes from the Vault, radio buttons and checkboxes left for the founder, a list of what's left, Undo; never submits |
| 10 | Speed | ☑ the Vault's files are read when the founder signs in to the extension |
| 11 | Shortcuts on the card | ☑ the first three times |
| 12 | Side panel off the main path | ☑ the popup leads with "Fill this application"; the panel is "Open the full Gee panel" |
| 13 | Learn the founder's style | ☑ picks are counted per style and the most-picked style comes first |
| 14 | Funnel with timing | ☑ Admin › Funnel › "Gee extension: first steps after install" with median minutes from install (`admin_gee_timing`) |
| D2 | One use per application | ☑ `gee_application_passes`: the first draft on an application (host + path) takes one use for 30 days; later drafts there are free up to 80; refunded if the model fails. Free accounts' 10 uses are 10 applications |

## What to change, in order

### P0: make Gee simply be there (about a week)

1. **Ask for all sites at install.** Put `https://*/*` in the manifest's host permissions, like
   Grammarly. Chrome shows the warning once at install, and Gee is then on every page with
   nothing more to allow. Keep the per-site "Hide Gee here" switch and the "Pause Gee" switch.
   The cost: the Web Store review takes longer and the listing must explain why. The privacy
   rule stays the same: Gee reads a page only when it looks like an application, a funding call
   or an investor, or when the founder asks.
2. **A welcome tab on install.** It opens by itself after install and takes the founder through:
   - sign in (Google or email);
   - "Pin Gee", with a picture of the puzzle-piece menu;
   - try it on a sample application form hosted on VenturePrep;
   - the three shortcuts.

   This fixes steps 2 to 4.
3. **Publish on the Chrome Web Store**, and add its ID to Supabase sign-in, so installing is one
   click.
4. **A clear message when Google sign-in can't come back** ("this copy of Gee isn't set up for
   Google sign-in; use the email code"), instead of leaving a website tab open.

### P1: Gee works the moment you click (about 2 weeks)

5. **Read the whole application when the page opens.** When a page looks like an application,
   Gee reads every question at once in the background. Short facts come from the Vault for
   free, as today. Long answers are drafted ahead, so they're ready by the time the founder
   clicks.
6. **Click into a box and the answers are there.** No face to press:
   - **Short boxes:** a dropdown right under the box, like a password manager. ↓ and Enter
     fill it.
   - **Long boxes:** three ready options, each one line long, which open in full on hover:
     - **Short:** answers the question in the fewest words;
     - **With proof:** leads with the numbers and traction in the Vault;
     - **Story:** why the founder, why now.

     Each shows its word count against the limit. **Tab** inserts the first option, or ↓ and
     Enter pick another.
7. **Ghost text for one-line answers.** The best option appears in grey inside the empty box,
   and Tab accepts it, as in Gmail.
8. **A trigger you can type: `//`** in any box opens Gee there, so the founder doesn't need the
   mouse. Typing `//co`, `//web` or `//ask` fills that fact straight away (company, website,
   the amount being raised), Text Blaze style.
9. **"Fill this application"**, one button, like Simplify.
   - It fills every short fact.
   - It puts drafts in the long boxes.
   - It lists what's missing from the Vault.
   - Nothing is submitted. The founder reads it and presses submit themselves.
   - Shortcut **Alt+Shift+F**.
10. **Speed.** The first draft waits on Gee reading the deck, which is why it can take up to a
    minute. Read the Vault files once, when the founder signs in to the extension, not on the
    first draft.

### P2: polish and reach (ongoing)

11. **Show the shortcuts where they're used.** "Tab to insert · ↓ for more · // anywhere" on the
    card itself, the first three times.
12. **Hide the side panel from the main path.** The popup and the in-box card should cover
    everyday use. The panel stays for "check this whole opportunity".
13. **Learn from what the founder keeps.** Track which of the three options they pick and edit,
    and move that style up next time.
14. **Measure the funnel in Admin › Funnel:**
    - installed;
    - signed in;
    - on every site;
    - first box helped;
    - first answer inserted;
    - first application filled.

    Each step gets the time it took.

## What needs your decision

1. **All sites at install (recommended).** This is the single biggest fix. It makes the Chrome
   warning bigger, makes the Web Store review longer, and means the store listing has to
   explain why.
2. **Drafting without a press costs AI and uses.** Today it's one use per draft and 10 free
   uses. Drafting ahead on every application would spend those in one form. Recommended:
   - charge **one use per application** (all its answers, three options each, redos included up
     to a fair limit) instead of one per answer;
   - give free accounts their first application free.

   The AI cost per application goes up about threefold, but it's still well within the daily
   AI limits.
3. **Typed triggers (`//`).** They can clash with a few sites that use `//` themselves, such as
   code editors. Recommended: on in answer boxes and off in code editors, with a switch in the
   popup.

## How we'll know it worked

- Out of everyone who installs, the share whose first answer is inserted that same day.
  Today we can't measure it; aim for 50%.
- The time from landing on an application to the first answer inserted: under 10 seconds.
- Applications where the founder used "Fill this application", and how many of its answers
  they kept.
- Uninstalls in the first week, read from the uninstall page.
