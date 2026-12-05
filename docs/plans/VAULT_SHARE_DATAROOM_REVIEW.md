# Vault Share & Data Room — Review and Next Plan

*Written 2026-12-05, after phases 1–4 (commits d436646 → ff4b509). Companion to `VAULT_SHARE_DATAROOM_PLAN.md`.*

This reviews what was built from three angles: the **founder** who shares, the **investor** who reads, and the **platform** that has to keep working at 100 users and beyond. Findings marked **(verified)** were checked in the code; the rest are product judgements.

---

## 1. Verdict in one paragraph

The investor side is strong. It opens fast with no account, works on a phone, has a light mode for slow connections, and gives cited answers. The founder AI tools (pre-flight, numbers audit, shadow investor, practice questions, "what changed" emails) are things Papermark and DocSend don't have, and they are the reason to use this over a free tool. The weak points are in the plumbing:
- **Document preparation:** it runs in the founder's browser and can get stuck.
- **Analytics:** they quietly undercount once a founder is actually successful.
- **Email:** it doesn't reach anyone until a sender domain is set.
- **Investor transparency:** investors aren't told they're being tracked.
- **Complexity:** the founder side asks a first-time founder to make too many choices.

None of these need a rebuild. All are fixable in two to three short phases.

---

## 2. As a founder

### What works
- **Share-first home.** "Send my deck" and "Open a data room" match the two real jobs. The wizard checks the deck before the link exists, which is the right order.
- **One link per investor.** This gives real identity and real analytics without forcing investors to sign up. All gates off by default keeps friction low, which matters when investors are cold.
- **The AI tools are differentiated:**
  - **Pre-flight:** "fix page 4 before you send".
  - **Numbers audit:** checks that deck, model and accounts agree.
  - **Shadow investor:** a simulated read by a specific investor type.
  - **Practice:** "they spent 90s on market sizing, expect this question". Each of these turns raw analytics into something a founder can act on.
- **The answer bank.** It compounds, because every question answered once makes every later room smarter.
- **African context:**
  - the stage checklist (CAC/CIPC/registry, tax clearance, sector licences);
  - FX into 13 African currencies;
  - the WhatsApp share;
  - the light reader.
- **Versions plus the "what changed" email** to earlier readers: a natural reason to follow up with an investor.

### What fails or frustrates
| # | Problem | Why it hurts | Evidence |
|---|---------|--------------|----------|
| F1 | **A document can get stuck on "Preparing" forever.** Pages are rendered in the founder's browser. If they close the tab or their phone locks mid-way, the status stays `processing`, and "Prepare again" only appears for `failed` or `none`. | The founder thinks the deck is ready, sends the link, and the investor sees "not ready yet". | (verified) `DocumentsPanel.tsx` `canRetry` excludes `processing` |
| F2 | **Rendering is heavy on phones.** A 40-page deck means pdf.js in memory, 40 WebP uploads (~4–10 MB extra on mobile data) and the tab kept in front. | Many of our founders work from Android on prepaid data. | design |
| F3 | **Scanned or image-only PDFs have no text.** There is no OCR, so search, AI answers, pre-flight, audit and practice all go blind with no warning. | A founder sees weak AI output and blames the product. | (verified) text comes only from `getTextContent()` |
| F4 | **PowerPoint, Word and Google Slides are download-only.** Most founders build in Slides or PowerPoint. | Extra step, and many will skip the PDF export. | known limit |
| F5 | **Alerts don't arrive yet.** Until `EMAIL_FROM` is on a verified Resend domain, the "Amina opened your deck" email only reaches the Resend account owner. | The feature founders care about most is silent. | go-live setting |
| F6 | **Too many decisions.** There are 6 tabs, about 10 toggles per link, and AI tools spread across 4 places. | First-time founders freeze. Experienced ones are fine. | UX review |
| F7 | **"Who read it" is trust-based by default.** With email off (the default), names come from the link, and forwarding detection relies on typed emails. | Founders over-read the analytics. | design, by choice |
| F8 | **No sense of "what should I do now?"** Heat scores exist, but nothing says "Amina came back 3 times this week, follow up today" with a draft message. | The data is there but the action isn't. | UX review |
| F9 | **AI rate limit is per founder: 30 calls per hour across all tools.** One serious pre-raise session (pre-flight, audit, shadow ×3, practice ×5) can hit it. | Frustration at the worst moment. | (verified) `rateLimit` in `dataroom-intel` |
| F10 | **AI quality is unproven.** Everything runs on Groq models and has only been tested with mocks. | One bad pre-flight on a real deck loses trust. | not yet run live |

---

## 3. As an investor

### What works
- **No sign-up**, one click, and the deck is readable in seconds. The light mode and 12-page chunks respect bad connections.
- **Search across the whole room** and **page-cited answers**. The second point is better than emailing the founder and waiting three days.
- **Spreadsheets render in the browser** and convert currency on click. This is genuinely useful for diligence on African startups.
- **Investor updates sit in the same link**, so the deck and the progress live together.
- **The founder's voice note on a page** feels personal without forcing a meeting.

### What fails or frustrates
| # | Problem | Why it hurts | Evidence |
|---|---------|--------------|----------|
| I1 | **No notice that reading is tracked.** Investors aren't told that the founder sees which pages they read and for how long. | Trust issue for sophisticated investors. It is also a legal requirement under Nigeria's NDPA, Kenya's DPA, South Africa's POPIA and GDPR for EU investors: personal data (email, IP on NDA, reading behaviour) is processed without a notice or a retention policy. | (verified) no notice in `DataRoomViewPage.tsx` |
| I2 | **Re-gated on every new tab or return.** The viewer token lives in `sessionStorage`, so opening a second tab or coming back tomorrow means entering the email (and code) again. | Investors return 2–4 times on deals they like, and each return costs friction. | (verified) `lib/dataroom.ts` L140 |
| I3 | **The email code fails until `EMAIL_FROM` is set.** If a founder turns on "verify with a code", investors are locked out. | Hard failure on the first impression. | go-live setting |
| I4 | **AI answers speak for the founder without review.** A wrong but confident answer is a misstatement in a fundraising context. The founder is notified, but there's no "draft only" mode and no correction notice. | Liability, and an investor who caught one error trusts nothing else. | (verified) `ask` writes `ai_answered` directly |
| I5 | **The round terms aren't structured.** An investor's first question is "how much, on what instrument, at what cap, how much is committed, when do you close". Today that only exists if the founder writes it in the description. | Every investor goes hunting. | product gap |
| I6 | **No legitimate way to share with a partner.** Forwarding the link triggers a "forwarded" alert, as if the investor did something wrong. In reality, passing to a partner or IC is the best signal a founder can get. | Good behaviour is punished, and partner reads go untracked. | design |
| I7 | **The watermark is a screen overlay.** Page images are plain signed URLs, so "save image" gets a clean copy. | Low priority, since screenshots beat any watermark anyway, but don't over-promise it in the UI. | (verified) `Watermark` is a CSS overlay |
| I8 | **Numbers are claims, not evidence.** Nothing is verified. | The single biggest trust gap for African deals. | deferred (Mono/Paystack/Flutterwave) |

---

## 4. As the platform (100 users and beyond)

| # | Problem | Impact | Evidence |
|---|---------|--------|----------|
| P1 | **Analytics silently truncate.** The founder screen fetches raw rows (`listEvents(…, 3000)`, `listPageViews` up to 5000), but Supabase's API caps each response at 1000 rows. One founder with 20 links × 10 visits × 30 pages is 6,000 page-view rows, so heat scores, coverage and charts go quietly wrong for exactly the founders who are doing well. | Wrong numbers, plus a slow page | (verified) `vault-api.ts` L298–308, no `max_rows` override |
| P2 | **Activity loads in a browser.** Every vault open pulls all events and pages for all links, then scores them in JavaScript. | Grows linearly; slow on phones | (verified) `useActivity` |
| P3 | **The `.in("share_id", [...])` filter puts every link id in the URL.** Around 150+ links hits URL length limits. | Breaks for heavy users | (verified) |
| P4 | **Groq is one provider.** All chains (`DATAROOM_QA_CHAIN`, intel chains) default to Groq models; a Groq outage or quota cap stops Q&A and every founder tool. `_shared/ai.ts` already supports other providers. | Single point of failure | (verified) chain defaults |
| P5 | **No cleanup jobs.** Email codes, access attempts, old page renders of replaced versions and expired insight rows accumulate. | Storage and table growth | design |
| P6 | **No monitoring of the funnel:** link created → opened → read deeply → question → meeting. We can't tell whether the feature works. | Flying blind | gap |
| P7 | **The PDF-viewer and edge function bundle size** were checked in build, but there is no load test of `track` batching under concurrent viewers. | Unknown limit (probably fine at 100 users) | untested |

---

## 5. What's very possible about the known limits

| Limit | What's realistic | Effort |
|-------|------------------|--------|
| **PPTX/DOCX download-only** | (a) **Google Slides/Docs links:** when a founder pastes a Slides/Docs URL shared as "anyone with the link", fetch `…/export/pdf` in the browser and run the normal PDF pipeline. This covers most Slides users at zero server cost. (b) **A converter service:** Gotenberg (LibreOffice in a container) as a Render service, called from an edge function. It converts PPTX/DOCX/ODP to PDF, which then goes through the same pipeline, and it also removes the browser-rendering problem below. | (a) S, (b) M |
| **Rendering in the founder's browser (F1, F2)** | **Short term:** mark `processing` older than 10 minutes as stale and offer "Prepare again"; warn before closing the tab; render on phones at lower resolution. **Medium term:** with the converter service from the row above, add a server render worker (pdf→WebP with `pdftoppm` in the same container). Use the browser when it's a laptop, the server when it's a phone or the tab closed. | S, then M |
| **150-page cap** | Fine for decks. For long legal docs, render the first 150 pages and offer download or "request the rest". With a server worker the cap goes. | S |
| **Videos 100 MB** | Keep it. Recommend Loom/YouTube unlisted for longer videos (already embedded). Add a compress-before-upload hint for phones. | S |
| **Screenshots / watermark** | Don't fight screenshots. Make the watermark honest (name, email, date, faint) and say "deters casual sharing" in the UI. Optionally burn the watermark into page images at render time per viewer, but that means per-viewer renders, so not worth it now. | — |
| **Scanned PDFs (F3)** | Detect pages with little or no text at render time, and warn the founder: "8 of 20 pages have no readable text; investors can't search them and AI can't read them". Then run OCR on those pages only with a vision model through the existing AI chain (one call per page, cached in `vault_file_pages`). | S, then M |
| **Verified metrics (I8)** | Start with **Paystack**, which is already integrated for credits. A founder connects their Paystack secret (read-only scope), and we show "Revenue verified via Paystack: last 6 months" as a badge in the room, with monthly totals only. Mono/Okra bank data comes later. | M |
| **Custom domains** | Low demand at 100 users. Defer, and offer the founder's logo and accent (already built) instead. | — |

---

## 6. The plan

Ordered by **risk removed per hour of work**. Each phase can ship on its own.

### Phase A — Make it trustworthy before go-live (about 1–2 days)
Fix what would embarrass us in the first week.

1. **Set `EMAIL_FROM`** on a verified Resend domain (config, not code). Until then, the share dialog should disable "verify with a code" with a reason, so investors can never be locked out (I3, F5).
2. **Stuck documents (F1):**
   - treat `processing` older than 10 minutes as stale;
   - show "Preparing stopped. Prepare again";
   - add a `beforeunload` warning while rendering;
   - have the viewer say "the founder is still preparing this file" instead of an empty state.
3. **Server-side analytics (P1–P3):**
   - one `dataroom_link_stats(user_id)` SQL function returning per-link aggregates: visits, seconds, pages seen of the current version, downloads, questions and last activity;
   - one `dataroom_page_stats(share_id)` for the link detail chart.
   - The founder UI calls these instead of pulling raw rows. Fixes truncation, speed and URL length in one go.
4. **Tracking notice and privacy (I1):**
   - a one-line note on the gate and in the reader footer: "The founder can see which pages you view and for how long";
   - a link to a short data-room privacy notice;
   - a retention rule: delete raw visits after 18 months and keep aggregates. Cheap, and needed legally.
5. **AI answer safety (I4):**
   - label every AI answer "Answered from the founder's documents by AI; the founder has been notified";
   - add a per-link option "AI drafts, I approve" (status `ai_draft`, visible only to the founder until approved);
   - when a founder edits an AI answer, the investor sees "Updated by the founder".
6. **Scanned-PDF warning (F3):** at render time, count pages with fewer than 20 characters of text; store the count; show a warning on the document.
7. **Run every AI tool once on 3 real decks** with live keys (F10), and tune prompts before founders see them.

### Phase B — Remove friction on both sides (about 3–4 days)
1. **Remember the investor (I2):** keep the viewer token in `localStorage` with its 12-hour expiry, plus a signed "returning visitor" cookie-equivalent for 30 days. This skips the email step but still re-checks password and NDA rules server-side. A return visit is counted as a return visit, not a new person.
2. **Round card (I5):** structured fields on the room (raise amount, instrument, valuation or cap, minimum ticket, committed so far, target close, lead), shown at the top of the investor view. Feeds pre-flight ("your deck says $1.5M, your room says $2M").
3. **"Share with my team" (I6):**
   - the investor enters a colleague's email;
   - the colleague gets their own child link, tracked and named;
   - the founder sees "Amina shared with 2 partners", shown as the strongest signal.
   - Forwarding alerts remain for unexplained new emails.
4. **Founder "next step" card (F8):**
   - turn heat changes into actions, e.g. "Amina read the financials twice since Monday. Follow up?";
   - include a drafted message using the pages they read and a WhatsApp/email button;
   - write the CRM stage when the founder confirms.
5. **Simplify sharing (F6):**
   - three presets in the share dialog: **Quick** (no gates), **Standard** (email, no download) and **Confidential** (verified email, NDA, watermark, no download), with "Customise" revealing the toggles;
   - fold Questions into Activity as a filter on phones.
6. **Google Slides/Docs import (F4a).**
7. **AI resilience (P4, F9):**
   - add a second provider (Claude Haiku/Sonnet via the existing `ANTHROPIC_API_KEY`) as the fallback in every chain;
   - split the rate limit so cheap calls (practice, changes) don't eat the budget of expensive ones (shadow, audit);
   - tie limits to credits once billing applies.

### Phase C — Go where nobody else goes (about 1–2 weeks, pick by demand)
1. **Converter and render service on Render:** Gotenberg plus pdftoppm. It ends download-only PPTX/DOCX, phone rendering and the 150-page cap (F2, F4b).
2. **OCR for scanned pages:** a vision model through the AI chain, run only on pages flagged in Phase A.
3. **Verified revenue badge via Paystack (I8)**, then Mono or Okra for bank-statement balances.
4. **Funnel metrics for us (P6):** an admin card showing links created, opened within 7 days, deep reads, questions and meetings recorded in the CRM. That tells us whether this feature raises money.
5. **Advisor review of a room:** a marketplace advisor gets time-boxed read access to a room and leaves page comments. It reuses advisor jobs and vault grants.
6. **Cleanup cron (P5):**
   - purge used or expired codes and access attempts after 30 days;
   - remove page renders of versions replaced more than 90 days ago (keeping analytics rows);
   - expire old insights.

### Explicitly not doing (yet)
- Custom domains.
- Per-viewer burned-in watermarks.
- DRM or screenshot blocking (it doesn't work and annoys investors).
- E-signature beyond the click-through NDA. A DocuSign-type flow is a separate product.

---

## 7. How we'll know it worked
- **Reliability:** no document stays in `processing` for more than 10 minutes without a visible retry, and no analytics query returns a truncated set.
- **Founders:** the share of links opened within 7 days, and the share with a deep read (at least 60% of pages). Founder follow-ups sent from the next-step card.
- **Investors:**
  - median time from opening the link to reading the first page under 3 seconds on 3G;
  - fewer than 5% of gate attempts abandoned;
  - AI answers corrected by founders under 10%.
- **AI:** pre-flight rated useful (thumbs up) by more than 70% of founders who run it.
