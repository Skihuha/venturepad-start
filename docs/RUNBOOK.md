# VenturePrep Runbook

Operational procedures for the situations that don't come up often enough to
remember by heart. Keep this short and current — a runbook nobody trusts
because it's stale is worse than no runbook.

---

## Setting up the email sender (`EMAIL_FROM`)

Every app email goes through Resend via `_shared/mailer.ts` (`sendLogged`), which
checks the person's email switches, adds the "Stop these" footer and writes one row to
`email_log` (sent / failed / skipped, with the error). **Admin → Email** (`/admin/email`)
shows the set-up checks, a "Send me a test email" button, the log with errors, and a
button to send the welcome email to accounts that never got one (40 at a time).
Until `EMAIL_FROM` is an address on a domain **verified in Resend**, emails go out
from Resend's test sender (`onboarding@resend.dev`), which only delivers to the
Resend account owner: every other send shows as failed in Admin → Email.
Already set: `RESEND_API_KEY`, `EMAIL_FROM_NAME`, `EMAIL_REPLY_TO`, `SITE_URL`.

1. **Pick the address.** Use a domain you control, ideally a subdomain such as
   `mail.yourdomain.com`, so the main domain's mail is untouched. Example sender:
   `vee@mail.yourdomain.com`.
2. **Add the domain in Resend.** resend.com → sign in with the account that owns
   `RESEND_API_KEY` → **Domains → Add Domain** → enter the domain → region
   (EU/Ireland is closest to East Africa) → **Add**.
3. **Copy the DNS records Resend shows** to your domain's DNS (registrar or
   Cloudflare → DNS): one **TXT** record for DKIM (`resend._domainkey…`), and an
   **MX** plus a **TXT** (SPF, `v=spf1 include:amazonses.com ~all`) on the `send`
   subdomain. Copy names and values exactly. On Cloudflare set them to
   **DNS only** (grey cloud). A DMARC TXT (`_dmarc`, `v=DMARC1; p=none;`) is
   optional but helps delivery.
4. **Verify.** Back in Resend → the domain → **Verify DNS records**. It usually
   turns **Verified** within minutes (DNS can take up to a few hours). Don't go on
   until it says Verified: sending from an unverified domain is refused.
5. **Set the secret.** Supabase dashboard → project `bujqxjqwhrisugtipdfn` →
   **Edge Functions → Secrets** (Project Settings → Edge Functions) →
   **Add new secret**: name `EMAIL_FROM`, value the address from step 1 (just the
   address, no name or angle brackets) → **Save**. Functions read it on their next
   start; no redeploy needed.
6. **Check `SITE_URL`** is the address founders use (the live app URL), because
   every email link uses it. Update the secret if the site moved.
7. **Test.** Admin → Email → **Send me a test email**. All four checks should be
   green and the test should arrive from the new sender. Then press **Send the
   welcome email to them** for accounts that never got one (Resend's free plan allows
   100 emails a day, so it sends 40 at a time; press again the next day for more).
8. **Everything else starts by itself** (`email-sweep`, pg_cron): every 10 minutes
   welcome emails for new sign-ups, advisor / application / score notices, and
   reports for people with "Email me my reports" on; daily at 06:47 Nairobi package
   ending or used up and new funding calls that fit; Mondays 07:13 Nairobi the weekly
   market email (opt-in only). `opportunity-reminders` (06:11 UTC) and
   `founder-nudges` (06:23 UTC) run daily as before.

If an email doesn't arrive: Resend → **Emails** shows each attempt and why it
failed (unverified domain, bounced address); Supabase → Edge Functions →
`send-email` / `dataroom` / `opportunity-reminders` → **Logs** shows the
function's side.

---

## Moving the site to the custom domain (`ventureprepservices.com`)

*Lovable needs a paid plan for custom domains, so the site is hosted on Vercel
instead (see "Hosting on Vercel" below). The Lovable steps here are kept for reference.*

DNS is at Network Solutions. Only the website records change; leave the MX,
`mail`/`imap`/`pop`/`smtp`/`autodiscover` records, the SPF TXT and the Resend
records on `updates.` alone, or email stops.

1. **Lovable → project → Settings → Domains → Connect domain**: add
   `ventureprepservices.com`, then `www.ventureprepservices.com`. Lovable lists the
   records it wants (A records for `@` and `www`, and a `_lovable` TXT to prove
   ownership). Custom domains need a paid Lovable plan.
2. **Network Solutions → Domains → Manage → DNS (Advanced DNS)**: change the
   existing `@` and `www` A records (they point at 208.91.197.27, the parking page)
   to the address Lovable shows; don't leave the old ones next to them. Add the
   `_lovable` TXT exactly as shown.
3. Back in Lovable, wait until both show **Active** (minutes to a few hours; the
   HTTPS certificate is issued by itself). Make `ventureprepservices.com` the
   **primary** domain so `www` and the `lovable.app` address forward to it.
4. **Supabase → Authentication → URL Configuration**: Site URL
   `https://ventureprepservices.com`; add Redirect URLs
   `https://ventureprepservices.com/**` and `https://www.ventureprepservices.com/**`.
   Keep the `lovable.app` entries so the Lovable preview still signs in.
5. **Supabase → Edge Functions → Secrets**: set `SITE_URL` to
   `https://ventureprepservices.com` (links in emails and data-room shares use it).
6. **Paystack → Settings → API keys & webhooks**: the webhook points at the
   Supabase function, so it doesn't change. If a callback URL was set there,
   change it to the new domain.
7. Test on a phone: open the site, sign in with an email code and with Google,
   open a data-room link from an email.

---

## Hosting on Vercel

1. vercel.com → **Add New → Project → Import** the GitHub repo. Leave **Root
   Directory** as the repository root; the root `vercel.json` sets the install,
   build and output. No environment variables are needed (the Supabase URL and
   publishable key are in `frontend/src/lib/backend-config.ts`).
2. Every push to `main` deploys by itself; other branches get preview URLs.
3. **Domains** (project → Settings → Domains): add `ventureprepservices.com` and
   `www.ventureprepservices.com`. At Network Solutions, change the existing `@` A
   record and `www` record to exactly what Vercel shows (replace, don't add
   alongside 208.91.197.27). Leave the mail records and `updates.` alone.
4. Once Vercel shows both as valid: Supabase → Authentication → URL Configuration
   (Site URL `https://ventureprepservices.com`, Redirect URLs for the domain, `www`
   and `https://*.vercel.app/**`), then set the `SITE_URL` secret.

---

## Rotating `SUPABASE_JWT_SECRET`

When: the secret is suspected compromised, or as routine hygiene.

Every session issued before rotation becomes invalid the moment the new
secret takes effect — every logged-in user gets signed out. There is no way
to rotate without this; plan for a moment of "everyone logs back in," not a
seamless swap.

1. In the Supabase dashboard: **Project Settings → API → JWT Settings →
   Generate new secret** (or rotate via the Supabase CLI/Management API if
   scripting this). Supabase re-signs new tokens with the new secret
   immediately — this step alone does not touch VenturePrep's backend yet.
2. Update `SUPABASE_JWT_SECRET` in Render's environment variables for the
   `ventureprep-v` service (Render dashboard → Environment, or via the
   Render API — see the CI/CD deploy job in `.github/workflows/ci.yml` for
   the API-key pattern used elsewhere in this repo).
3. Trigger a redeploy so the running process picks up the new env var
   (Render does not hot-reload env vars into an already-running process).
   Pushing any commit to `main` does this automatically via the gated
   `deploy-backend` CI job; a manual redeploy from the Render dashboard also
   works if there's nothing to push.
4. Confirm: hit `/health` (see below) to confirm the new process is live,
   then log in as a test account to confirm the new secret is being used to
   verify tokens (an old-secret-signed token should now be rejected with
   401, not silently accepted).
5. Post in wherever the team/founder tracks this that a forced logout just
   happened, so it isn't mistaken for a bug report.

---

## Disaster recovery — if the Supabase project is lost

Supabase's free/starter tier takes automatic daily backups (see
`docs/RUNBOOK.md`'s companion note in the production-readiness audit — this
is a platform default, not something VenturePrep configures). If the
project itself is deleted, suspended for non-payment, or otherwise
unreachable:

1. **Data**: Restore from the most recent Supabase backup via the Supabase
   dashboard's Backups tab (or contact Supabase support if the project
   itself, not just the data, needs recovery). Point-in-time recovery
   depends on the plan tier — confirm what's actually available before
   assuming it.
2. **Schema**: If restoring into a fresh Supabase project instead of
   recovering the original, run every Alembic migration in
   `backend/alembic/versions/` in order (`alembic upgrade head`) against the
   new database — this reproduces the schema from scratch without needing
   the backup to include it.
3. **Storage**: Deck PDFs, thumbnails, exports, and vault files live in
   Supabase Storage (bucket `ventureprep-uploads`, see
   `backend/app/services/storage_service.py`). Storage has its own backup
   scope separate from the Postgres database — confirm it's covered by
   whatever backup/recovery path is used, since a DB-only restore will
   leave `storage_path` references pointing at files that no longer exist.
4. **Config**: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `SUPABASE_JWT_SECRET` all need updating in Render's environment to point
   at the new project, followed by a redeploy (see rotation steps above).
5. **Redis**: Render's Key Value (Redis) instance is separate from Supabase
   and unaffected by a Supabase-side incident — the circuit breaker, cache,
   and rate-limit state it holds are all safely disposable (nothing there
   is a system of record; worst case is a cold cache and rate limits
   resetting).

---

## Rolling back a bad deploy

The `deploy-backend` CI job only deploys after `backend` tests pass, but a
change that's logically wrong (passes tests, breaks a real user flow) can
still reach production. Render keeps prior deploys:

1. Render dashboard → the `ventureprep-v` service → **Deploys** tab.
2. Find the last known-good deploy (the one before the bad commit).
3. **Rollback to this deploy** — Render redeploys that exact build.
4. Confirm via `/health` and a manual smoke test of the affected flow.
5. Fix forward: revert or fix the bad commit in git so the next push
   doesn't just redeploy the same bug over the rollback.

This has not yet been exercised for real — worth doing once deliberately so
it's not the first time during an actual incident.

---

## Health check semantics

`GET /health` (see `backend/app/main.py`) returns:

- `200 {"status": "ok", "checks": {"database": true, "redis": true|false}}`
  — normal operation. `redis: false` here means caching/rate-limiting are
  degraded but the app is still serving requests correctly.
- `503 {"status": "degraded", "checks": {"database": false, ...}}` — the
  database is unreachable. This is the case that should page someone; almost
  nothing in the app works without it.

This endpoint is also what the CI/CD pipeline's post-deploy smoke test
polls — a 503 here after a deploy means the deploy did not actually
succeed, even if the process started.
