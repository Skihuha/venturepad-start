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
   (Site URL `https://ventureprepservices.com`, Redirect URLs for the domain and `www`
   only: never a `*.vercel.app` or other shared address), then set the `SITE_URL` secret.

---

## Rotating keys

### Sign-in and API keys

When: the secret may be known to someone else, or as routine hygiene.

People's sessions are signed with the project's ES256 key, and the website and extension use a
publishable key (`sb_publishable_…`). The older shared secret (HS256) still matters: whoever has it can
make tokens the project accepts, including admin ones, until it is revoked. Revoking it also ends the
old `anon` and `service_role` keys. Edge Functions read the new keys through `_shared/keys.ts`.

1. Check that the deployed functions use `_shared/keys.ts`, and that **Project Settings → API Keys**
   has a publishable and a secret key.
2. Replace the old `service_role` key anywhere outside Supabase, such as
   `scripts/linkedin_opportunities/.env`.
3. **Project Settings → API Keys**: disable the legacy `anon` and `service_role` keys. Check sign-in, a
   deck review, a data room link, a payment page and Admin › Health. If something breaks, switch
   the legacy keys back on.
4. After a day without problems, **Project Settings → JWT Keys**: revoke the previously used HS256
   key. Leave ES256 alone.

If functions fail right after a deploy with the new keys while the legacy ones are still on, set the
function secret `USE_LEGACY_KEYS=1` (no deploy needed), then find the cause. Data room visitors reopen
their link once whenever the key changes, unless `DATAROOM_VIEWER_SECRET` is set.

### Other keys

- **Edge Function secrets** (`GROQ_API_KEY`, `RESEND_API_KEY`, Paystack, `CRON_SECRET`…): Supabase →
  Edge Functions → Secrets. Read on the next start, no redeploy. `CRON_SECRET` must change in the
  database Vault (`cron_secret`) at the same moment, or every scheduled job gets a 401.
- **`RENDER_SERVICE_SECRET`:** Render → ventureprep-render → Environment, and the same value in the
  Edge Function secrets.
- **Deploy keys** (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`): GitHub → Settings → Secrets.

---

## Backups and restoring the database

**What exists (checked 2026-12-21):** the Supabase project makes **no backups** of its own
and point-in-time recovery is off (free plan). So the app keeps its own:

- `.github/workflows/db-backup.yml` runs every night (GitHub often starts it hours after 04:17
  Nairobi) and right before every migration deploy. It dumps roles, schema and data, plus
  `extras.sql` (file access rules and scheduled jobs, which the dump leaves out), encrypts them with
  `BACKUP_PASSPHRASE` (AES-256, gpg) and keeps them 30 days as workflow artifacts.
- A run that can't make a backup now **fails**. Until 2026-12-21 it skipped and still showed green.
- `.github/workflows/db-restore-test.yml` restores the newest backup into a throwaway project every
  Sunday (`scripts/db/restore-test.sh`) and fails if it is older than 36 hours or incomplete.
  First restore of a real backup: 2026-12-21, every table, account and policy back in under a minute.
- Keep the passphrase in a password manager: without it the backups cannot be opened.
- **Most you can lose:** everything since the last nightly run, about a day (up to 36 hours when
  GitHub is late). Supabase Pro adds its own daily backups; its point-in-time add-on cuts this to minutes.
- **Not in any backup:** the files themselves (Founder Vault, advisor files, photos), Edge Function
  secrets and Vault secrets.

### Restore

1. Actions → **Database backup** → pick a run → download the `db-<time>` artifact.
2. Decrypt and unpack:
   ```bash
   gpg --decrypt db-<time>.tar.gz.gpg > db.tar.gz && tar -xzf db.tar.gz
   ```
3. Create a new Supabase project (or a branch), then load the files in order with its
   connection string from Settings → Database:
   ```bash
   psql "$NEW_DB_URL" -f backup/roles.sql
   psql "$NEW_DB_URL" -f backup/schema.sql
   psql "$NEW_DB_URL" -c "SET session_replication_role = replica" -f backup/data.sql
   psql "$NEW_DB_URL" -f backup/extras.sql
   ```
   Turn on the `pg_cron` and `pg_net` extensions first. A few "permission denied" lines for Supabase's
   own tables are normal. The scheduled jobs do nothing until step 5 sets the Vault entries.
4. Storage files (Founder Vault, advisor files, photos) are **not** in the dump. They
   live in Supabase Storage; copy buckets with the Supabase CLI or keep them in place if
   only the database was lost.
5. Point the app at the new project only if the old one is gone: update
   `frontend/src/lib/supabase.ts` (URL and anon key), the GitHub secrets
   (`SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`), every Edge Function secret
   (`supabase secrets set ...`) and the Vault entries `project_url` and `cron_secret`
   used by the scheduled jobs, then push to `main`.

Each migration that changes data carries a `-- Rollback:` note at the top.

---

## Rolling back a bad deploy

- **Web app (Vercel):** Vercel → Deployments → the last good one → **Promote to
  Production**. Then revert the bad commit on `main` so the next push doesn't bring it back.
- **Edge Functions:** revert the commit and push; `supabase-deploy.yml` redeploys every
  function after the tests pass.
- **A migration:** migrations only go forward. Write a new migration that undoes it
  (use the `-- Rollback:` note at its top). If data was damaged, restore from the backup
  taken just before the deploy (above).

---

## Handling a security incident

An incident is any sign that someone reached data, money or an account they shouldn't have: a
leaked key, a founder seeing another founder's file, an admin sign-in nobody recognises, payments
that don't match Paystack.

1. **Name one person in charge** and start a dated note (what was seen, by whom, when, in Nairobi
   time). Don't put keys or personal data in it.
2. **Contain.**
   - One account: Admin › Users › Suspend. It blocks sign-in and ends open sessions; a token already
     issued can work for up to an hour.
   - One data room link: turn it off in Founder Vault. Colleagues' links stop with it.
   - A leaked key: make a new one at the provider, put it in the Supabase function secrets (or
     Vercel/Render), redeploy, then revoke the old one. Order for the main ones: Supabase
     service-role key, JWT secret, database password, `CRON_SECRET`, `PAYSTACK_SECRET_KEY`,
     `RESEND_API_KEY`, `GROQ_API_KEY`, `DATAROOM_VIEWER_SECRET`, `RENDER_SERVICE_SECRET`,
     `BACKUP_PASSPHRASE`. Removing a key from git isn't enough: treat it as known.
   - The AI bill: lower `AI_DAILY_CALLS`.
   - The whole site: pause the Supabase project. This stops everything, so it's the last resort.
3. **Keep the evidence** before cleaning up. Export Supabase logs (API, Auth, Edge Functions; they
   are kept for days, not months), `admin_audit_log`, `error_logs`, `dataroom_events`,
   `dataroom_access_attempts`, `billing_payments`, `ai_calls`, and the Vercel, Render and GitHub logs.
4. **Work out who was affected**: which people, which kinds of data, over which dates.
5. **Tell people.** Kenya's Data Protection Act gives 72 hours from becoming aware to notify the
   Office of the Data Protection Commissioner where there is a real risk of harm, and the people
   affected must be told too. Other countries' rules can apply to founders there. Get legal advice early.
6. **Fix and check**: a test that fails without the fix, then deploy. If data was changed, see
   "Backups and restoring the database".
7. **Within a week**, write what happened, why, and what changed in `docs/INCIDENTS.md` (no personal
   data or keys).

Practise once every six months: pick a key, rotate it, and time how long it takes.

## Health check and alerts

`GET https://bujqxjqwhrisugtipdfn.supabase.co/functions/v1/health` returns
`200 {"ok": true, "checks": {...}}` or `503` when something fails:

| Check | Fails when |
|-------|-----------|
| `database` | the database can't be read |
| `scheduled_jobs` | a scheduled job's latest run failed |
| `email` | more than 3 sends, and over 20%, failed in 24 hours |
| `ai` | no AI key is set, or today's AI allowance (`AI_DAILY_CALLS`, default 3500) is used up |
| `capacity` | the database, files or connections are at 90% of the plan (`DB_LIMIT_MB`, `STORAGE_LIMIT_MB`) |
| `background_calls` | over a quarter of recent scheduled calls failed, or 500 are waiting |

- Point an uptime monitor (UptimeRobot or Better Stack, free) at that URL, checking every
  5 minutes and alerting on anything but 200.
- Every morning at 08:41 Nairobi the same function emails every admin a summary when
  anything went wrong in the last 24 hours: failed jobs, errors by feature (from
  `error_logs`, which AI, email and payment failures now write to), failed emails.
  No email means nothing went wrong.

---

### AI models and Groq's limits (`health?models=1`)

`GET /functions/v1/health?models=1` sends one tiny request to every Groq model the
agents use, with the real key, and returns per agent whether a model in its chain
answers, plus Groq's remaining requests and tokens per model. At most 6 runs an hour.

Checked 2026-12-09, all agents OK. Groq's limits on the current key, **per model**:
1,000 requests a day and 8,000 tokens a minute (gpt-oss-120b, gpt-oss-20b, qwen3.8-27b).
Three models give about 3,000 calls a day, the same as `AI_DAILY_CALLS`. Tokens per
minute run out first: a Founder DNA report or a Deck Doctor batch uses several thousand
tokens, so a few founders at once push the chain onto the next model, and a busy spell
gives "busy, try again" messages. Moving the key to Groq's paid Developer tier raises
these limits. `llama-3.3-70b-versatile` was retired by Groq and removed from every chain.

## Admin safety

- **Two-step sign-in:** Settings → Account → Two-step sign-in (any authenticator app).
  Once every admin has it, an admin turns on **Require two-step sign-in for every admin**
  there. From then on the database refuses admin powers to a session without the code.
- **Suspend a user:** Admin → All users → Suspend. They can't sign in; a session already
  open ends within the hour. Unsuspend undoes it.
- **Sign out everywhere:** Settings → Account → Sign out on all devices.
- **Change log:** Admin → Audit lists every admin change and every change to roles,
  payments, packages and settings. Nobody can edit or delete it.
- **Exchange rate** for advisor prices: Settings → Account (admins) → Advisor prices.

---

## Limits and spam protection

- One limiter for everything (`rl_hit`, table `rate_limit_hits`). Daily caps per person:
  CRM writing help 150, Deck Doctor 40, Founder DNA follow-ups 60, Vee 150. Guest Founder
  DNA by email: 4 per address per day. Analytics: 300 events an hour per visitor.
- `AI_DAILY_CALLS` (Edge Function secret) caps the whole app's AI calls per day.
- Cloudflare Turnstile on the guest email form switches on when both
  `TURNSTILE_SECRET_KEY` (Edge Function secret) and `VITE_TURNSTILE_SITE_KEY` (Vercel env)
  are set.

---

## Security headers

`vercel.json` sends HSTS, nosniff, frame and referrer rules, and an enforced Content Security
Policy. A new script, font or API host must be added there, in both `vercel.json` files (CI
compares them).

---

## Data quality

`run_data_quality()` runs every night at 06:31 Nairobi and stores the result of each check in
`data_quality_results`. A critical failure is written to `error_logs`, so it is in the morning admin email.
Run the checks at any time (they only read): `SELECT * FROM data_quality_checks() WHERE bad_rows > 0;`
Admins can call `admin_data_quality_checks()` for the last run next to the one before.
To add a check, add one `RETURN QUERY SELECT` to `data_quality_checks()` in a new migration.

---

## Data retention and privacy

A nightly job (`data-retention-nightly`, 00:23 UTC) deletes guest Founder DNA runs after
30 days, analytics, sign-in history and the email log after 12 months, and error records
after 90 days once resolved. People can download everything stored about them in Settings
and delete their account; payment records stay without the link to the person.
