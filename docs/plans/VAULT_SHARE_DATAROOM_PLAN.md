# Vault → Share & Data Room — Architecture Plan

Status: **Approved 2026-12-05. Phase 0 (hardening) built — see §2.1**
Date: 2026-12-05
Scope: frontend, backend, data model, file pipeline, scale & security, and features that go beyond Papermark.

---

## 0. TL;DR

- **Build it ourselves, borrow Papermark's ideas, not its code.** Papermark is **AGPLv3** (its `ee/` folder is under a commercial licence). Putting its code inside VenturePrep, a closed SaaS, would oblige us to publish VenturePrep's source. Self-hosting it as a separate app would split auth, billing and data from our stack. Its feature set is easy to rebuild on what we already run: FastAPI, Supabase Storage, Celery, PyMuPDF and Resend.
- **The vault stops being "upload everything".** It opens on two jobs: **"Share your deck"** (one document, one link, done in about 60 seconds) and **"Build your data room"** (a structured room with a checklist for the founder's stage). Any other upload is a side effect of those two jobs.
- **Fix Phase 0 before adding features.** Today's data room has security and correctness bugs (section 2) that would hurt us at 100 users.
- **Our edge over Papermark is what happens around the link.** We already know the founder (DNA), the deck (Deck Master), the investors (investor DB + CRM) and how they pitch (Simulation). The data room should **feed those systems and be fed by them**. Papermark can't do that because it only sees files.

---

## 0.1 Decisions (2026-12-05)

| # | Question | Decision |
|---|---|---|
| 1 | Build vs embed Papermark | **Build our own, completely.** No Papermark code (AGPL). |
| 2 | Video hosting | **Keep it light.** MP4/WebM/MOV up to 100 MB, played as uploaded through a signed URL in the browser's own player. No transcoding, no paid video service. Long videos: share a YouTube/Loom link. Revisit only if usage demands it. |
| 3 | Email from investors | **The founder chooses per link, off by default** (like Papermark's "collect email" switch). Many investors don't want to leave an email to be tracked or chased. Email *verification* (OTP) becomes a second, optional switch in Phase 1. |
| 4 | Virus scanning | **No heavy scanner now** (ClamAV needs ~1 GB RAM). Light defences instead: strict type allowlist on the storage bucket, no HTML/SVG/executables, files served from the storage domain (not ours) through 5-minute signed URLs, downloads off by default. Phase 1 adds cheap content checks (real file signature, macro-enabled Office files, PDFs with embedded JavaScript/launch actions) inside the processing job, behind a `scan_file()` hook so a hosted scanning API can be plugged in later if needed. |
| 5 | Phase 0 | **Ship now.** |

## 0.2 Correction: where the vault actually runs

The first draft of this plan assumed the vault ran on the Python API (FastAPI + Celery). Checking the live system showed otherwise:

- The app reads and writes the vault **directly in Supabase** (`frontend/src/lib/cloud-routes.ts`): tables `vault_files`, `dataroom_shares`, `dataroom_views`, protected by row-level security, files in the **private** `vault` bucket. Uploads already go **straight from the browser to storage**, so the "uploads pass through API memory" risk does not apply to the vault.
- The investor page (`/dataroom/:token`) still called the **Python API**, which reads a *different* table (`data_room_shares`). **Every link a founder created would have shown "not found" to the investor.** No founder had used it yet (0 files, 0 links across 56 users on 2026-12-05).
- The Python API's own bucket `ventureprep-uploads` was **public** and held 2 founders' deck PDFs and 16 slide thumbnails.

**So the target architecture is Supabase-first:** Postgres tables + row-level security for the founder side, Supabase Edge Functions for investor-facing and privileged logic, Supabase Storage for files. The Python API/Celery is used only where Python is genuinely needed: document conversion and page rendering (LibreOffice, PyMuPDF, OCR) in Phase 1, triggered from a processing queue. Sections 4–8 below describe *what* to build; read "FastAPI router" as "Edge Function" and "Celery job" as "processing worker" wherever they appear, and keep the existing table names (`vault_files`, `dataroom_shares`, `dataroom_views`) rather than the renamed ones.

---

## 1. What exists today (audited)

| Piece | Where | State |
|---|---|---|
| `VaultFile` model | `backend/app/models/vault.py` | Flat file list with `section`, `category`, `version` int, `is_featured` |
| `DataRoomShare` / `DataRoomView` | same file | Token links, NDA flag, password column, expiry, per-section/file filter, coarse view log |
| `VaultAccessGrant` | same file | Advisor access to one file, with expiry |
| Vault router | `backend/app/routers/vault.py` (780 lines) | Upload, AI extract, share CRUD, public view, NDA, event log |
| Storage | `backend/app/services/storage_service.py` | Supabase bucket `ventureprep-uploads`, **created `public: True`**, plus a local-disk cache |
| Upload validation | `backend/app/utils/security.py` | Magic-byte allowlist (PDF, JPEG, PNG, ZIP/OOXML, OLE), 30 MB cap |
| Founder UI | `frontend/src/pages/ProjectKnowledgePage.tsx` | Tabs: Vault / Data Room Links / Analytics |
| Investor UI | `frontend/src/pages/DataRoomViewPage.tsx` at `/dataroom/:token` | Lists files. **Clicking a file only logs an event; the investor can't open the document.** |
| Migrations | `backend/app/main.py` startup `ALTER TABLE … IF NOT EXISTS` list | Alembic is installed but these columns were added outside it |

Reusable pieces we already own: `completeness_checker.py`, `grounded_extractor.py`, `rag_service.py` / `pinecone_service.py`, `deck_tasks.py` (PDF→slide extraction), `resend_service.py`, `notification_service.py`, the CRM, the investor listings, the simulation personas, `ObjectionPracticeDesk`, Paystack, credits and subscriptions.

---

## 2. Phase 0: bugs and risks to fix first

These are real defects in the current code, ordered by severity.

1. **The storage bucket is public.** `_ensure_bucket()` creates it with `"public": True`. Anyone who learns an object path can download a confidential financial model with no expiry and no audit trail. That breaks the promise a data room makes.
   → Create a **private** bucket `vault-private`, serve only **short-lived signed URLs** (60–300 s), and migrate existing objects.
2. **NDA acceptance is stored per link, not per person.** `share.nda_accepted_at` is one column. Once the first person accepts, everyone who has the link (including anyone it was forwarded to) gets in without signing.
   → Move acceptance to a per-viewer table.
3. **Password protection is never enforced.** `password_hash` exists but nothing in the router checks it.
4. **Investors can't open documents.** `FileCard` only logs `file_view`, so the core action is missing.
5. **View counts are inflated.** `total_views` goes up on every logged event, including NDA accepts and file clicks. Link-preview bots from WhatsApp, LinkedIn, Slack and iMessage also hit the URL as soon as it is pasted, so founders see "opened" when nobody has. This is a trust killer.
   → Count a view only after client-side JS runs, filter bot user agents, and keep raw events separate from rollups.
6. **Uploads go through API memory and local disk.** The handler reads up to 30 MB into RAM, writes it with a blocking `open()` inside an `async` route, then re-uploads it. Five founders uploading on a small Render instance would cause memory spikes and a stalled event loop. On a 3G connection a failed upload restarts from zero.
7. **Schema changes happen through startup ALTERs.** We are about to add ~10 tables. Move to **Alembic** first, or this becomes unmanageable and risky to deploy.
8. **Each DB round trip costs 1.7–1.8 s** (noted in `list_vault_files`). Per-page analytics written one row per request would overwhelm the DB. Section 6 covers the fix.

### 2.1 Phase 0: what was built (2026-12-05)

| Fix | Where |
|---|---|
| `ventureprep-uploads` bucket made private (nothing used its public URLs); Python creates it private in new environments | `supabase/migrations/20261205090000_dataroom_hardening.sql`, `backend/app/services/storage_service.py` |
| `vault` bucket: 100 MB limit and a file-type allowlist (PDF, Office/OpenDocument, CSV/TXT/MD, images, MP4/WebM/MOV); the app checks the same list before uploading and gives a clear message | migration, `cloud-routes.ts` |
| New `dataroom` Edge Function: the only way investors reach anything. Checks link active/expiry, **email (if the founder asked)**, **password (bcrypt, 8 wrong tries per 15 min per IP)**, **NDA signed per viewer** (name, email if given, IP, user agent, exact text, time), then issues a 12-hour signed viewer token. Turning a link off, letting it expire, changing its password or switching on the NDA cuts existing viewers off immediately | `supabase/functions/dataroom/index.ts` |
| Investors can now **open documents**: PDF, images, video and text inline, behind 5-minute signed URLs (1 hour for video so seeking works); a light watermark with the viewer's email/name; download only when the founder allowed it | `frontend/src/pages/DataRoomViewPage.tsx`, `frontend/src/lib/dataroom.ts` |
| **Real view counts**: one visit = one view (no more counting NDA accepts and file clicks); link-preview bots (WhatsApp, LinkedIn, Slack, Telegram, Google…) never count; time spent recorded when the tab closes | Edge Function + migration (`dataroom_count_visit`) |
| Founder's link settings: **Ask for their email (off by default)**, Require an NDA, Allow downloads (off by default), Password, Expiry. The password is hashed by the database on write and never read back | `ProjectKnowledgePage.tsx`, `cloud-routes.ts`, migration trigger |
| Broken Python public endpoints removed (they read the wrong table) | `backend/app/routers/vault.py` |

Known limits until Phase 1: Office files (PPTX/DOCX/XLSX) can't be previewed in the browser, so investors see "ask for a PDF" unless downloads are on; the browser's PDF viewer can still save a PDF even when downloads are off (Phase 1 page images fix this); time spent is per visit, not per page.

### 2.2 Phases 1–4: what was built (2026-12-05)

The build follows the Supabase-first architecture in §0.2, not the Celery/Python pipeline in §5 and §8. There is no conversion server: **pages are rendered in the founder's browser** at upload time (pdf.js → WebP, 1600 px and 640 px, plus each page's text), and spreadsheets are parsed in the browser into JSON. This keeps hosting light (decision §0.1) and costs nothing per upload.

| Area | What it does | Where |
|---|---|---|
| Database | Documents get `kind`, versions, rendered pages (with full-text search), sheets, links; data rooms with items, folders and checklist slots; per-page reading time (`dataroom_track`, batched); email codes; questions + answer bank; AI insights; investor updates; FX cache. Owner-only RLS everywhere; a trigger stops a link pointing at someone else's file, room or CRM entry | `supabase/migrations/20261205100000_dataroom_platform.sql` |
| In-browser processing | PDF → page images + text; XLSX/CSV → sheet JSON; SHA-256 duplicate check; PPTX/DOCX marked "download only — upload as PDF" | `frontend/src/lib/vault-processing.ts` |
| Investor viewer | Page-by-page reader (signed batches of 12, fetched just ahead; **Lite mode** for slow data), founder voice notes under pages, sheets with a **currency converter** (USD, EUR, GBP + 13 African currencies), Loom/YouTube/Vimeo embeds, search across every page, **Ask** with cited answers, updates tab, room branding, optional emailed 6-digit code. Runs outside the founder app shell | `frontend/src/pages/DataRoomViewPage.tsx`, `frontend/src/components/dataroom/*`, `frontend/src/lib/dataroom.ts` |
| Investor backend | `dataroom` Edge Function: gates, page/sheet/file URLs, tracking, search, AI Q&A (cites only pages it was given; answer bank first), founder notifications (opened, forwarded, downloaded, question), forward detection, CRM autopilot (`lead` → `outreach`) | `supabase/functions/dataroom/index.ts`, `_shared/dataroom-core.ts` (+ tests) |
| Founder vault | Share-first home ("Send my deck" / "Open a data room"), deck wizard with optional pre-flight, uploads with progress, links, Deck Master import, versions, per-page voice notes, data room builder with stage checklists (incl. CAC/BRS/CIPC registry, tax clearance, licences, data protection), branding, investor updates, links with heat score + page chart + drop-off, questions inbox + answer bank, Startup Identity | `frontend/src/pages/ProjectKnowledgePage.tsx`, `frontend/src/components/vault/*`, `frontend/src/lib/vault-api.ts` |
| Founder AI | `dataroom-intel` Edge Function: pre-flight (reuses the Deck Master review when the deck came from there), **consistency audit** across documents, **shadow investor** read (CRM investor or archetype), **practice questions from real reading**, version change summary + email to earlier readers (12 h limit), publish/email updates, identity extraction. 30 AI runs per founder per hour; Groq chain set by `DATAROOM_INTEL_CHAIN` | `supabase/functions/dataroom-intel/index.ts` |

**Settings to set before go-live**

- `EMAIL_FROM` on the Edge Functions must be an address on a domain verified in Resend. Until then the sandbox sender only delivers to the Resend account owner, so **email codes, founder alerts, change pushes and update emails won't reach anyone else**. Leave "Verify it with a code" off until this is set.
- `DATAROOM_VIEWER_SECRET` (optional): signs viewer tokens. Without it the function derives a key from the service-role key.
- `DATAROOM_QA_CHAIN` / `DATAROOM_INTEL_CHAIN` (optional): override the AI model chains.

**Known limits**

- PPTX/DOCX/ODP are download-only (no conversion server). The app asks founders to upload a PDF instead.
- Rendering happens in the founder's browser: a 150-page cap per document, and the tab must stay open while pages are prepared ("Prepare again" retries).
- Videos up to 100 MB play from storage; longer ones should be Loom/YouTube links. No transcoding.
- Watermarks and no-download deter casual copying; nothing stops a screenshot.
- Deferred: verified metrics (Paystack/Mono, §7.11), custom domains, advisor review of the room (§7.12), plan gating by credits (§10).

---

## 3. Product design: intent-first, not storage-first

### 3.1 Founder entry point (replaces the "Vault" tab landing)

```
┌───────────────────────────────────────────────────────────────┐
│  What do you want to share today?                             │
│                                                               │
│  [▶ Share your deck]          [▶ Build your data room]        │
│   One file → tracked link      Stage checklist → one room     │
│   ~60 seconds                  Pre-seed · Seed · Series A     │
│                                                               │
│  Recent links ─ who opened what ─ hot investors (live)        │
└───────────────────────────────────────────────────────────────┘
```

**"Share your deck" flow (3 steps):**
1. **Pick the source:** use the last deck from Deck Master (already analysed), upload a new one, or "use the deck I built in Deck Build".
2. **Run the pre-flight check** (unique to us, section 7.1): the deck's score, its top 3 weaknesses, and "fix now or share anyway".
3. **Choose the recipient:** pick from the CRM, the investor DB, or type an email. Set protections (ask for email — founder's choice, off by default; verify email — optional; download off by default; expiry) and get the link, a WhatsApp share button and an email-draft button.

**"Build your data room" flow:**
- Generate a **stage-aware checklist** with African-market items: CAC / company registry certificate, tax clearance, regulatory licences (CBN, CMA, CBK, FSCA), NDPR / Kenya DPA / POPIA posture, cap table, SHA, financial model, management accounts, customer contracts, IP assignments.
- Each checklist slot is a **drop zone**, so founders upload against a named need ("Upload your cap table") instead of into an undifferentiated bucket.
- Show a **completeness score** for the room (reuse `completeness_checker.py`) and say what is missing for the stage.
- Offer folder templates the founder can edit afterwards.

### 3.2 Investor viewer

- Public route `/v/:slug` (keep `/dataroom/:token` as a redirect). Ship it as a **separate, lightweight bundle** without AppLayout, the stores or the tour. Target under 120 KB JS so it loads fast on mobile data.
- **Document viewer:** server-rendered page images with an optional text layer. Swipe on mobile, keys on desktop, thumbnail rail, per-page timing.
- **Data room view:** folder tree, search across all text in the room, "recently updated" badges, Q&A side panel.
- **Gates, each one the founder's choice, applied in this order:** email (optional; verification by OTP is a further optional switch) → password → NDA (per viewer, timestamped, IP and typed name captured, PDF certificate stored). With no gates on, the investor goes straight in.
- **Dynamic watermark:** a CSS/canvas overlay with viewer email, time and IP on every page. Downloads get a **baked-in** watermark from a worker job.
- **Download control:** per link, per folder and per document. When downloads are off the original file is never sent; only renders are.

### 3.3 Founder analytics

- **Per link:** unique viewers, total time, completion %, last seen, device and country.
- **Per document:** a page-by-page **attention heatmap** and a **drop-off funnel** ("62% stop at slide 9 — Financials").
- **Per investor:** a timeline across every link we sent them, which ties into the CRM record.
- **Live feed:** "Grace M. (Savannah Fund) is viewing slide 7 now", using SSE or the existing notification channel.

---

## 4. Data model

Design rules: **keep `vault_files` as the logical Document** so advisor grants, AI extraction and vault context keep working. Add versioning and pages beneath it. Replace `data_room_shares` with a general `links` table, migrated by backfill. All new tables are managed by Alembic.

```
founder_profiles
   │
   ├── vault_files  (Document — logical, stable id)               [EXTEND]
   │      + current_version_id, kind(enum), status, page_count,
   │        deleted_at (soft delete), checksum_sha256
   │      │
   │      └── document_versions                                    [NEW]
   │             id, document_id, version_no, storage_key (private),
   │             mime, size, sha256, status(uploaded|scanning|converting|
   │             ready|failed), error, page_count, duration_s,
   │             source(upload|deck_master|deck_build|link),
   │             change_note, created_by, created_at
   │             │
   │             └── document_pages                                 [NEW]
   │                    version_id, page_no, img_key_sm, img_key_lg,
   │                    width, height, text (searchable), has_text,
   │                    PRIMARY KEY(version_id, page_no)
   │
   ├── data_rooms                                                   [NEW]
   │      id, founder_id, name, stage_template, branding(jsonb),
   │      completeness(jsonb cached), archived_at
   │      │
   │      └── data_room_items  (folder tree)                        [NEW]
   │             id, room_id, parent_id NULL, kind(folder|document),
   │             document_id NULL, name, position, checklist_key NULL
   │             INDEX(room_id, parent_id, position)
   │
   ├── links  (replaces data_room_shares)                           [NEW]
   │      id, founder_id, slug (unique, 22+ chars random), target_type
   │      (document|data_room), target_id, name, crm_entry_id NULL,
   │      investor_listing_id NULL,
   │      require_email bool, require_email_verify bool,
   │      allow_list text[] (emails / @domains), deny_list text[],
   │      password_hash NULL, agreement_id NULL,
   │      allow_download bool, watermark bool, enable_qa bool,
   │      enable_ai_qa bool, expires_at, max_views NULL, is_active,
   │      pinned_version bool (false = always latest), created_at
   │
   ├── link_permission_groups / link_item_permissions               [NEW]
   │      per-folder/per-document view/download overrides for a link
   │
   ├── agreements (NDA templates)                                   [NEW]
   │      id, founder_id NULL (NULL = platform template), title, body_md,
   │      version
   │
   ├── viewers  (identity per founder, deduped by email)             [NEW]
   │      id, founder_id, email (citext), name, firm, verified_at,
   │      crm_entry_id NULL, first_seen, last_seen
   │      UNIQUE(founder_id, email)
   │
   ├── agreement_acceptances                                        [NEW]
   │      viewer_id, link_id, agreement_id, agreement_version,
   │      typed_name, ip, user_agent, accepted_at, certificate_key
   │
   ├── visits  (one session of one viewer on one link)               [NEW]
   │      id, link_id, viewer_id NULL, started_at, last_heartbeat_at,
   │      total_ms, device, os, browser, country, city, ip_hash,
   │      is_bot bool, referrer
   │      INDEX(link_id, started_at DESC)
   │
   ├── page_views  (aggregated per visit, NOT per tick)              [NEW]
   │      visit_id, document_version_id, page_no, total_ms, views,
   │      first_at, last_at
   │      PRIMARY KEY(visit_id, document_version_id, page_no)
   │      → upserted in bulk by worker
   │
   ├── doc_page_stats  (rollup for dashboards)                       [NEW]
   │      document_version_id, page_no, unique_viewers, total_ms,
   │      median_ms, dropoff_count — refreshed by worker
   │
   ├── room_questions / room_answers                                 [NEW]
   │      link_id, viewer_id, document_id NULL, page_no NULL, body,
   │      status(open|answered|ai_answered|private), answer_source
   │      (founder|ai|answer_bank), citations jsonb
   │
   └── document_updates  (push "what changed" to viewers)            [NEW]
          document_id, from_version, to_version, summary_md, notified_at
```

**Document kinds (enum):** `pdf`, `slides` (pptx/ppt/key → pdf), `doc` (docx/doc/odt/rtf → pdf), `sheet` (xlsx/xls/csv/ods), `image`, `video`, `audio`, `link` (Notion, Google Drive, Loom, YouTube, website), `markdown`/`text`.

**Migration from today's tables:**
1. Alembic baseline that matches the current DB, including the startup ALTERs. Remove those ALTERs afterwards.
2. For each `vault_files` row, create `document_versions` v1 with `storage_key = vault/<basename>`, then enqueue a render job (backfill queue, throttled).
3. For each `data_room_shares` row, create a `links` row with the **same token as slug**, so links already sent keep working. Convert `visible_sections`/`allowed_file_ids` into an auto-generated data room or into item permissions.
4. Copy `data_room_views` into `visits` with best effort, flagged `legacy=true`.
5. Keep the old tables read-only for one release, then drop them.

---

## 5. File pipeline: handling many data types

### 5.1 Upload (direct-to-storage, resumable)

```
Browser ──(1) POST /documents/uploads {name,size,mime,sha256}──▶ API
        ◀─(2) {document_id, version_id, signed_upload_url / TUS endpoint}
Browser ──(3) PUT chunks directly to Supabase Storage (TUS resumable, 6 MB chunks)
Browser ──(4) POST /documents/versions/{id}/complete ─▶ API ─▶ Celery: process_version
Browser ◀─(5) SSE /documents/versions/{id}/events  (scanning → converting → ready)
```

- The API never holds file bytes, so RAM stays flat no matter how many people upload at once.
- **TUS resumable uploads** (Supabase supports them) survive network drops, which matters on African mobile networks.
- The client computes SHA-256 first, which lets us skip duplicate uploads ("you already uploaded this deck on 12 Nov").
- Limits by plan: Free 50 MB/file, 500 MB total; paid 250 MB/file (video 1 GB), with storage quotas enforced at step (1).

### 5.2 Processing (Celery queue `documents`, separate workers)

| Stage | Tool | Notes |
|---|---|---|
| Sniff and validate | magic bytes + `python-magic` | Extend today's allowlist. Reject executables, macros (`vbaProject.bin` in OOXML), encrypted PDFs (ask for the password or reject) |
| Safety checks | **Light (decided):** real file signature must match the extension; reject macro-enabled Office files and PDFs with JavaScript/launch actions; behind a `scan_file()` hook | A hosted scanning API can be plugged into the hook later; no ClamAV container |
| Normalise to PDF | LibreOffice headless (`soffice --convert-to pdf`) for pptx/docx/odt/rtf/key* | One soffice per worker process, 120 s timeout, memory cap. *Keynote: ask the founder to export, or use CloudConvert as a paid fallback* |
| Render pages | PyMuPDF (already installed) → **WebP** at 2 widths (640 px mobile, 1600 px desktop) + 200 px thumbnail | About 60–150 KB per page on mobile, roughly 10× smaller than shipping the PDF |
| Text and OCR | PyMuPDF text; Tesseract OCR when a page has no text layer | Feeds search, AI Q&A and claim extraction |
| Sheets | `openpyxl`/`pandas` → JSON per sheet (cell values, formats, merged cells), capped at 5k rows/sheet for viewing; render a PDF snapshot too | Viewer shows a read-only grid. **The raw xlsx with formulas is only downloadable if allowed** |
| Video | **Light (decided):** keep the uploaded MP4/WebM/MOV (≤ 100 MB) and play it through a signed URL; optionally grab one poster frame. No transcoding | Track play/watch time from the player. Longer videos → YouTube/Loom link |
| Audio | ffmpeg → AAC + waveform JSON; Deepgram transcript (already a dependency) | Used for founder voice notes on slides (section 7.6) |
| Links (Notion/Drive/Loom/YouTube) | Store the URL, fetch an OG preview, optionally snapshot to PDF with Playwright | Mark as "external, tracking limited" |
| Images | Pillow → WebP sizes, strip EXIF (GPS!) | |
| Index | Chunk text → Pinecone namespace `vault:{founder_id}` with `document_version_id` metadata | AI Q&A is scoped to the docs on a given link |
| AI enrich | Existing `_extract_intelligence_with_claude` + claim extraction | Runs async on the cheap tier (Haiku) |

Each stage is **idempotent** and writes `status` and `error` on `document_versions`. Retries use backoff, and failures show the founder a clear message ("This PPTX uses an embedded font we couldn't render. Export as PDF and re-upload").

### 5.3 Serving

- All originals and renders sit in the **private bucket**.
- The viewer calls `GET /v/:slug/pages?doc=&from=&to=`. The API checks gates and permissions, then returns **signed URLs valid for 120 s** for a window of pages. The client prefetches the next 3 pages.
- Signed URLs go through Supabase CDN with `Cache-Control: private`. Never put a public URL on a protected document.
- Downloads: `POST /v/:slug/download/:doc` → worker stamps the watermark → returns a single signed URL valid for 60 s and logs a `download` event.

---

## 6. Scale and failure modes: what breaks first

Assume **100 active founders**, each with about 15 documents and 10 links, and each link opened by about 3 investors reading 15 pages. That is ~45k page events per round of sharing. At 1,000 founders it is 10×.

| # | Problem | When it hits | Fix (built in from day one) |
|---|---|---|---|
| 1 | Upload RAM spikes and event-loop blocking | ~5 concurrent uploads | Direct-to-storage signed / TUS uploads (5.1) |
| 2 | Analytics writes flood the DB (1.7 s round trips) | First busy day | Client buffers page timings, sends a `navigator.sendBeacon` batch every 10 s and on `visibilitychange`. API pushes to a **Redis Stream** and returns 204 in under 5 ms. A Celery beat job drains every 15 s and **bulk-upserts** `page_views`. Rollups go to `doc_page_stats` every 5 min |
| 3 | LibreOffice / OCR starve other Celery work | 10 simultaneous office uploads | A dedicated `documents` queue on its own worker with concurrency 2, `max_memory_per_child`, hard time limits. Deck and simulation report queues stay untouched |
| 4 | Fake opens from link-preview bots | Day 1 (WhatsApp) | Server-side UA denylist (`WhatsApp`, `facebookexternalhit`, `LinkedInBot`, `Slackbot`, `Twitterbot`, `TelegramBot`, `Googlebot`…). A visit only counts after the JS heartbeat. Serve OG tags from a minimal HTML route that records nothing |
| 5 | Notification storms ("viewed page 1, 2, 3…") | First active investor | One notification per visit start and one digest per visit end (time spent, top pages), debounced through Redis keys. Daily digest email optional |
| 6 | Storage cost and egress | ~50 GB | WebP renders, dedupe by sha256, quotas per plan, lifecycle rule to delete renders of superseded versions after 90 days (originals kept), video offloaded to Stream/Mux |
| 7 | Brute force on passwords / OTPs / slugs | Any public exposure | slowapi limits per IP and per slug (OTP: 5/15 min). Slugs ≥ 128 bits random. Password via argon2/bcrypt. Lock the link and notify the founder after N failures |
| 8 | Leaked or forwarded links | Day 1 | Email verification on by default. Allow/deny lists (`@fund.com`). **Forward detection** (section 7.8). One-click revoke. Max-views limit |
| 9 | Version swap while an investor is reading | When founders iterate | Visits pin to `document_version_id`. The viewer gets "A newer version is available", and analytics stay correct per version |
| 10 | Large data rooms (300+ files) | Series A founders | Paginated folder API, lazy tree, search with Postgres `tsvector` on `document_pages.text` and a GIN index |
| 11 | Deleted docs still reachable | Always | Soft delete, then all signed URLs die (short TTL), then a hard purge job deletes storage objects after 30 days |
| 12 | Data protection (NDPR, Kenya DPA, POPIA, GDPR for EU investors) | Before launch | Store `ip_hash` (salted) not raw IP after 30 days, retention policy for visits (24 months), viewer data export/delete, privacy-page update, DPA with Supabase |
| 13 | Webhook / Celery outage | Inevitable | Processing status is visible in the UI with a retry button. Analytics events stay in the Redis Stream until drained (`MAXLEN` ~1M). Sentry alerts on queue lag |
| 14 | Supabase storage request rate | Hot viewer pages | Page renders served via CDN with signed URLs. Batch-sign pages (one API call → N URLs) |

---

## 7. Beyond Papermark: features only VenturePrep can build

Papermark sees files. We see **the founder, the deck quality, the investor's thesis, the pipeline and the pitch practice**. Each feature below plugs into a system we already have.

### 7.1 Pre-flight: "Would you send this?"
Before a link is created, run the deck through the existing **Deck Reviewer** and the room through the **completeness checker**. Show: score, the 3 slides most likely to lose an investor, and missing room items for the stage ("Seed investors in Lagos will ask for your CAC docs and tax clearance — not in your room"). Founders can fix the issues or share anyway. No other data room tells you your deck is weak before the investor finds out.

### 7.2 Shadow Investor: a simulated read before the real one
Pick an investor from the investor DB, or one of the 8 simulation personas. An LLM "reads" the room through that investor's thesis and predicts **where they'll stop, what they'll ask, and the likely red flag**. It reuses `simulation_vc.txt` persona logic. The output is a predicted heatmap that the founder compares with the **real heatmap** once the investor actually reads.

### 7.3 Real behaviour → pitch practice
When Grace spends 4 minutes on the unit-economics slide and skips the team slide, we generate a **targeted Objection Practice set** in `ObjectionPracticeDesk` ("She dwelled on CAC payback — rehearse these 5 questions before Thursday's call"). Every investor question in the room's Q&A is added to the founder's simulation question bank. The data room becomes a training signal.

### 7.4 Consistency auditor (claims ledger)
`grounded_extractor` pulls quantitative claims from every document (MRR, users, burn, runway, valuation, headcount). We cross-check them across the deck, the model, management accounts and the one-pager, then flag mismatches: *"Deck says MRR ₦48M, management accounts (Oct) say ₦39M"*. Investors find these inconsistencies within minutes and they destroy trust; we surface them before sharing.

### 7.5 Ask-the-Room AI with a founder-controlled answer bank
Investors ask questions in a side panel. The AI answers **only from documents on that link**, cites the page, and says "I don't know — forwarded to the founder" when the documents don't cover it. The founder can approve, edit or block AI answers, and approved answers go into an **answer bank** reused for the next investor and the next DDQ. The founder also sees every question asked, which tells them a lot about each investor's thinking.

### 7.6 The deck that pitches itself (async voice-over)
The founder records a 20–40 s voice note per slide (the Voice module already does recording and STT). Investors can press play and get the pitch in the founder's voice, at their own pace. Low bandwidth: AAC at 32 kbps, with transcript fallback. We track whether they listened. Voice analytics come free.

### 7.7 Living links and "what changed" pushes
Links point to the **latest version** by default. When a founder uploads October numbers, we generate a diff summary (text diff of the extracted pages plus an LLM summary) and the founder can **push an update** to everyone who viewed the old version ("Updated: MRR +18% MoM, new LOI from Shoprite"). This gives founders a legitimate reason to follow up and re-engage cold investors.

### 7.8 Forward detection as a signal
If a link sent to `amara@fund.com` gets verified by `partner@fund.com`, that is usually **good news**: the deck is being passed up the chain. We tell the founder: *"Your deck was forwarded internally at Savannah Fund (2 new viewers)"*. If it reaches an unexpected domain, we flag it and offer one-click revoke. Papermark treats forwarding only as a leak; for fundraising it is often a buying signal.

### 7.9 CRM autopilot and an investor heat score
Every link is tied to a CRM entry. Events move the pipeline automatically (`opened` → "Reviewing", `>70% read + Q&A` → "Engaged", `downloaded the model` → "Diligence") and produce a **heat score** (recency × depth × breadth × return visits). The CRM board sorts by heat, and "who to follow up today" becomes a daily list.

### 7.10 Africa-first delivery
- A **Lite viewer** is chosen automatically on slow connections (`navigator.connection.effectiveType`): 640 px WebP, no text layer, prefetch 1.
- A **data-cost indicator** for the founder: "This room is 4.2 MB to view on mobile".
- **WhatsApp-native sharing:** rich OG card with the deck cover, and a per-recipient link created from the WhatsApp share sheet.
- **Multi-currency normalisation** in the sheet viewer: toggle NGN / KES / ZAR / GHS ↔ USD at today's rate or the document's date, with the rate source noted. International investors reading naira numbers stop doing mental FX.

### 7.11 Verified metrics badges (Phase 4)
Connect revenue sources: Paystack (already integrated), Flutterwave, Stripe, and bank data through Mono (NG) or Okra / Stitch (ZA). Claims in the room then carry a **"Verified by VenturePrep · Paystack · as of 01 Dec"** badge. This addresses one of the biggest trust gaps in African early-stage diligence.

### 7.12 Advisor review of the room
Using the existing marketplace and `VaultAccessGrant`: "Have a vetted advisor review your data room before sending — ₦X". The advisor gets a time-boxed internal link with comment mode, paid via existing Paystack job flows.

### 7.13 After the raise: investor relations portal
The room for a closed round becomes the **investor updates hub**: monthly update template, KPI tiles, cap-table view, board-pack folder, and the same tracking ("3 of 7 investors read October's update"). Papermark's job ends at the share; this keeps founders on the platform after they raise.

---

## 8. Backend API surface (new router `routers/documents.py` + `routers/rooms.py` + `routers/viewer.py`)

```
# Founder (auth)
POST   /documents/uploads                 → create doc+version, return signed/TUS upload target
POST   /documents/versions/{id}/complete  → enqueue processing
GET    /documents/versions/{id}/events    → SSE processing status
GET    /documents?kind=&q=&cursor=        → list
GET    /documents/{id}                    → detail + versions
POST   /documents/{id}/versions           → new version (same flow as uploads)
POST   /documents/import                  → from deck_master | deck_build | url
DELETE /documents/{id}

POST   /rooms                 {name, stage_template}
GET    /rooms/{id}            → tree (paginated) + completeness
POST   /rooms/{id}/items      folder | document | checklist slot
PATCH  /rooms/{id}/items/{iid} move/rename/reorder
GET    /rooms/{id}/preflight  → 7.1 + 7.4 results
POST   /rooms/{id}/shadow-read {investor_id|persona} → 7.2 (async job)

POST   /links                 {target, recipient(crm/listing/email), settings}
PATCH  /links/{id} · DELETE /links/{id}
GET    /links/{id}/analytics  → visits, viewers, page heatmap, funnel
GET    /analytics/live        → SSE live viewer feed
POST   /documents/{id}/updates/push   → 7.7

GET/POST /qa/{link_id}/…      → founder answers, answer bank

# Public viewer (no auth, rate-limited, token-scoped)
GET    /v/{slug}              → gate requirements + branding (no content)
POST   /v/{slug}/verify       → send OTP / magic link
POST   /v/{slug}/verify/confirm → returns short-lived viewer JWT (scoped to link)
POST   /v/{slug}/password
POST   /v/{slug}/agreement
GET    /v/{slug}/content      → tree / document metadata (viewer JWT)
GET    /v/{slug}/pages?doc&from&to → batch signed page URLs
GET    /v/{slug}/sheet/{doc}/{sheet} → JSON grid window
POST   /v/{slug}/events       → sendBeacon batch → Redis Stream (204)
POST   /v/{slug}/download/{doc}
POST   /v/{slug}/questions
GET    /og/{slug}             → HTML with OG tags only (bots), no tracking
```

The **viewer JWT** is separate from the Supabase user JWT: signed with a dedicated secret, `aud=viewer`, claims `{link_id, viewer_id, gates_passed}`, TTL 12 h. Every viewer endpoint checks that the link is active and unexpired, so revoking a link takes effect immediately.

---

## 9. Frontend plan

| Area | Files (new / changed) | Notes |
|---|---|---|
| Vault landing | `pages/ProjectKnowledgePage.tsx` → split into `pages/vault/VaultHome.tsx`, `ShareDeckWizard.tsx`, `DataRoomBuilder.tsx`, `LinkAnalytics.tsx`, `DocumentLibrary.tsx` | The page is already 778 lines, so split it before extending |
| Upload | `components/vault/ResumableUploader.tsx` (tus-js-client + sha256 in a Web Worker) | Progress, pause/resume, per-file processing status via SSE |
| Room builder | `components/vault/RoomTree.tsx` (dnd-kit), `ChecklistPanel.tsx`, `PreflightCard.tsx` | |
| Link settings | `components/vault/LinkSettingsSheet.tsx` | Sensible defaults, "Advanced" collapsed |
| Analytics | `components/vault/PageHeatmap.tsx`, `DropoffFunnel.tsx`, `ViewerTimeline.tsx`, `LiveViewers.tsx` | TanStack Query + SSE |
| Viewer | new Vite entry `viewer.html` → `src/viewer/*` (separate bundle) | `DocViewer`, `SheetViewer`, `VideoViewer` (hls.js lazy), `RoomViewer`, `GateFlow`, `WatermarkOverlay`, `QAPanel`, `useBeaconTracker` |
| CRM | `InvestorCRMPage.tsx` | Heat score column, "Send deck" action, link activity in the drawer |
| Types / services | `types/api.ts`, `services/index.ts` | New `Document`, `DocumentVersion`, `DataRoom`, `Link`, `Visit` types |

Viewer tracking details: use `IntersectionObserver` for the visible page, pause timing when the tab is hidden or idle for more than 30 s, cap single-page dwell at 10 min, and flush with `sendBeacon` on `pagehide`.

---

## 10. Phased delivery

| Phase | Scope | Rough size |
|---|---|---|
| **0 — Harden** | Alembic baseline; private bucket + signed URLs + object migration; per-viewer NDA; enforce password; bot filtering; real view counts; make documents openable (basic PDF render) | ~1 week |
| **1 — Share your deck** | Direct/TUS upload; document + version + pages; PDF/PPTX/DOCX/image pipeline; `links` with email verify, expiry, download toggle, watermark; new lightweight viewer; page analytics via Redis Stream; notifications + digest; WhatsApp share; Deck Master import; pre-flight (7.1); migrate old shares | ~3 weeks |
| **2 — Data room** | Rooms + folder tree + stage checklists; sheets & video & link types; per-item permissions; agreements templates + certificates; Q&A (human); search; versioning + "what changed" push (7.7); forward detection (7.8); CRM autopilot + heat score (7.9) | ~3–4 weeks |
| **3 — Intelligence** | Ask-the-Room AI + answer bank (7.5); consistency auditor (7.4); Shadow Investor (7.2); behaviour → objection practice (7.3); voice-over slides (7.6); Lite mode + FX toggle (7.10); advisor review (7.12) | ~4 weeks |
| **4 — Beyond the raise** | Verified metrics (7.11); investor-relations portal (7.13); custom domains / branded rooms for paid tier | ongoing |

Gate by plan using the existing subscriptions/credits: Free gets 1 deck link at a time, 3 active links and basic analytics. Paid gets data rooms, AI features, watermark downloads and custom branding. Shadow Investor and the consistency audit consume credits.

---

## 11. Testing and observability

- **Unit:** each pipeline stage with fixture files (good PDF, scanned PDF, encrypted PDF, pptx with odd fonts, macro-enabled docx, 50k-row xlsx, EICAR test virus).
- **Integration:** gate matrix (email × password × NDA × expiry × revoked) against the viewer endpoints.
- **Load:** k6 script with 300 concurrent viewers sending beacons and 20 concurrent uploads. Targets: event ingest p95 < 50 ms, page-URL batch p95 < 300 ms, end-to-end deck processing p95 < 60 s for a 30-slide deck.
- **E2E:** Playwright for the founder wizard and the investor viewer on a throttled "Slow 3G" profile.
- **Metrics:** queue depth and lag per Celery queue, conversion failure rate by kind, signed-URL 403 rate, bot-filtered share, stream backlog. Sentry alerts on each.

---

## 12. Decisions needed from you

1. ~~Build vs. embed~~ → decided: build our own.
2. ~~Video hosting~~ → decided: light, no transcoding.
3. ~~Malware scanning~~ → decided: light checks now, pluggable hook.
4. ~~Viewer email default~~ → decided: founder's choice, off by default (§0.1).
5. ~~Phase 0 timing~~ → decided: ship now; built (§2.1). Phases 1–4 built too (§2.2).

All five decisions are recorded in §0.1.
