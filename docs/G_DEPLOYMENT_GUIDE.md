# Gee: deployment guide

*December 2026. Nothing in this guide has been run against production. Each production
step needs the owner's explicit go-ahead.*

## What deploying means here

**Merging to `main` is a production deploy.** `.github/workflows/supabase-deploy.yml` runs these steps in order:

1. the Deno tests and type checks
2. every migration plus the database rule tests on a throwaway Postgres
3. the secret scan
4. a fresh backup (`db-backup.yml`)
5. `supabase db push` (applies `20261223090000_gee_extension.sql`)
6. `supabase functions deploy` (deploys the new `gee` function)

Vercel rebuilds the website at the same time (unchanged by this work).

### It is safe to deploy dark

The migration is additive:

- 11 new tables
- 4 new service-role functions
- one replaced function (`billing_unit`, every earlier mapping kept and tested)
- one new nightly job

It touches no existing rows and **adds Gee to no package**. After deploying, every account gets `not_entitled` (402) from the API until the owner adds `gee` to a package. The website is unaffected.

## Steps

### 1. Before merging (owner decisions)
- ☐ Approve the production deploy of the migration and the `gee` function.
- ☐ Optional: set Edge Function secrets (Supabase → Edge Functions → Secrets):
  - `GEE_CHAIN` (default: the same Groq chain as other functions)
  - `GEE_OCR_CHAIN` (vision models that read scanned pages; default Groq Llama 4 Scout, then Maverick)
  - `RENDER_SERVICE_URL` and `RENDER_SERVICE_SECRET` (the Tesseract render service in `services/render`, also used by the Founder Vault; when set, scanned PDFs are read there instead of by a vision model)
  - `GEE_RATE_PER_MINUTE` (default 60)
  - `SITE_URL` (default `https://ventureprepservices.com`)

  `GROQ_API_KEY` and `AI_DAILY_CALLS` are already set. **Never set `GROQ_API_BASE` in production.**
- ☐ No change is needed to Supabase Auth: the extension uses email codes, which are already on.

### 2. Merge and watch
- Merge `claude/beautiful-ride-xqi0iu` into `main` (or a PR from it).
- Watch "Deploy Supabase" in GitHub Actions. It stops before touching production if any test or the backup fails.

### 3. Check production (read-only)
```bash
curl -s https://bujqxjqwhrisugtipdfn.supabase.co/functions/v1/gee/v1/health
```
Expect `{"ok":true}`. `…/v1/openapi.json` should list 47 routes. A call without a token gets 401.

### 4. Turn Gee on for a staff account first
Through an admin RPC or the SQL editor, as the owner decides. Give one staff account a pass whose `allowances` include `"gee": 20`. Then load `extension/dist` unpacked and do the manual checks in `G_TEST_REPORT.md`.

### 5. Put Gee in packages (owner decision)
Add `"gee": <uses>` to the chosen `billing_products.allowances`. Until this step, founders can't use Gee.

### 6. Chrome Web Store
- `cd extension && npm ci && npm run package` makes `extension/gee-extension-1.0.0.zip`.
- Follow `G_CHROME_WEB_STORE_CHECKLIST.md`: developer account, listing, privacy policy, data disclosure.
- Submit as **Unlisted** first. Install it on staff machines from the store, then make it Public.

## Rollback

| What | How |
|------|-----|
| Hide Gee from founders | Remove `gee` from package allowances. The API then answers 402 for AI and premium work; reads and deletions still work. |
| Stop the API | Delete the `gee` function in Supabase, or return 503 from it. The extension shows "Gee can't reach VenturePrep". |
| Remove the schema | Run the rollback block in the header of the migration (drops only Gee's tables and functions, unschedules the job, restores `billing_unit`). This deletes all Gee data, so take a backup first (`db-backup.yml`, or see `docs/RUNBOOK.md`). |
| Withdraw the extension | Unpublish in the Web Store developer dashboard. Installed copies stop working once the API is stopped. |

## Versions

- Extension: `extension/package.json` `version` → the manifest version. Raise it for each store upload.
- Prompts: `PROMPT_VERSIONS` in `ai-workflows.ts`. Recorded on every assessment, answer and usage row.
- API: `/v1`. Breaking changes need a `/v2` route set, because installed extensions update on Chrome's schedule, not ours.

## Monitoring

- **`health`** (existing) emails a daily error summary. Gee's failures land in `error_logs` with feature `gee`.
- **Usage and refunds:**
  ```sql
  select operation, status, count(*) from gee_usage where created_at > now() - interval '1 day' group by 1, 2;
  ```
- **Sign-ins:** `gee_sessions` (active rows by day), and `gee_audit_log` for shares and revocations.
