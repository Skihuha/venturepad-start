# Render service

Turns founders' documents into what investors read: PowerPoint/Word → PDF (LibreOffice),
PDF → page images (Poppler, WebP 1600/640 px) and text, scanned pages → text (Tesseract).
Called only by the `dataroom-intel` Edge Function. Holds no database or storage keys:
it reads through short-lived signed download URLs and writes to signed upload URLs.

## Deploy on Render
1. New → Web Service → this repo, root directory `services/render`, runtime **Docker**.
2. Plan: **Starter** or above (LibreOffice needs ~1 GB RAM; the free plan sleeps and runs out of memory).
3. Environment:
   - `RENDER_SERVICE_SECRET` — a long random string
   - `SUPABASE_URL` — `https://bujqxjqwhrisugtipdfn.supabase.co` (only this host is fetched from / uploaded to)
4. Health check path: `/health`.
5. In Supabase → Edge Functions → Secrets, set `RENDER_SERVICE_URL` (the Render URL) and the
   same `RENDER_SERVICE_SECRET`. The vault switches over by itself: PowerPoint/Word become
   readable page by page, phones stop rendering locally, and "Read scanned pages" appears.

## Run locally
```bash
docker build -t vp-render . && docker run -p 10000:10000 -e RENDER_SERVICE_SECRET=dev -e SUPABASE_URL=https://bujqxjqwhrisugtipdfn.supabase.co vp-render
```
