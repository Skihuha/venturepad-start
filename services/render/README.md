# Render service

Turns founders' documents into what investors read: PowerPoint/Word → PDF (LibreOffice),
PDF → page images (Poppler, WebP 1600/640 px) and text, scanned pages → text (Tesseract).
Called by the `dataroom-intel` and `deck-rewrite` Edge Functions. Holds no database or storage keys:
it reads through short-lived signed download URLs and writes to signed upload URLs.

## Deploy on Render
1. New → Web Service → this repo, root directory `services/render`, runtime **Docker**.
2. Plan: **Starter** or above (LibreOffice needs ~1 GB RAM; the free plan sleeps and runs out of memory).
3. Environment:
   - `RENDER_SERVICE_SECRET` — a long random string
   - `SUPABASE_URL` — `https://bujqxjqwhrisugtipdfn.supabase.co` (only this host is fetched from / uploaded to)
4. Health check path: `/health`. Auto-Deploy: **After CI Checks Pass** (not On Commit).
5. In Supabase → Edge Functions → Secrets, set `RENDER_SERVICE_URL` (the Render URL) and the
   same `RENDER_SERVICE_SECRET`. The vault switches over by itself: PowerPoint/Word become
   readable page by page, phones stop rendering locally, and "Read scanned pages" appears.

## Deck Rewrite check (`POST /deck-compare`)
`deck-rewrite` sends the founder's original .pptx and the rewritten one (signed URLs), plus
the rectangles of the text boxes it changed. Both are converted with LibreOffice and drawn at
1200 px; pixels that changed outside those boxes mean text spilled (`deck_compare.py`
names the box above or beside the spill, and that change is withdrawn). Before/after previews
are uploaded as WebP for the founder's review screen. The image carries the metric twins
of the Office fonts (Carlito for Calibri, Caladea for Cambria) so line breaks match
PowerPoint. Tests: `python3 -m pytest` in this folder.

## Run locally
```bash
docker build -t vp-render . && docker run -p 10000:10000 -e RENDER_SERVICE_SECRET=dev -e SUPABASE_URL=https://bujqxjqwhrisugtipdfn.supabase.co vp-render
```

## Safety
The image runs as user 10001, never root, and works with a read-only disk (only `/tmp` and
`/home/render` need to be writable) and no Linux capabilities; CI checks all three. Packages are
pinned with hashes in `requirements.txt`, generated from `requirements.in`. A converter that hangs
is killed with everything it started.
