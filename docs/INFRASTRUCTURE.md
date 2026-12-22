# Infrastructure and production deployment plan

*Measured 22 December 2026 from the live services (read-only) and the code. Procedures for
incidents are in `RUNBOOK.md`; this file says what runs where, how a change gets there, and what
the limits are.*

## What runs where

| Part | Service | Notes |
|---|---|---|
| Web app and CDN | Vercel | Static files from `frontend/`; Brotli; hashed files cached for a year, pages revalidated on every visit |
| DNS, mailboxes | Network Solutions | `A` record to Vercel; SPF set, DMARC `p=none`; no CAA, no DNSSEC |
| Database, sign-in, files, server code | Supabase, Ireland (`eu-west-1`), free plan | Postgres 17, 60 connections, 39 Edge Functions |
| Scheduled jobs and queue | `pg_cron` (45 jobs) → `pg_net` queue → Edge Functions | No separate worker or broker |
| Document rendering | Render, Frankfurt, free plan (512 MB) | `services/render`, the only container in production; sleeps after 15 idle minutes |
| CI/CD | GitHub Actions; Vercel and Render build from GitHub | No container registry: Render builds the image from the commit |
| AI | Groq | Optional second provider: `AI_BACKUP_CHAIN` |
| Email / payments | Resend / Paystack | |
| Monitoring | `health` function, `error_logs`, `email_log`, `ai_calls`, `infra_samples`; daily admin email; Google Analytics | An outside uptime monitor still has to be pointed at `/health` |

```mermaid
flowchart LR
  U[Founder, investor, advisor] -->|HTTPS| V[Vercel CDN<br/>static web app]
  X[Gee Chrome extension] --> G
  U -->|REST, sign-in, files| G[Supabase gateway<br/>Cloudflare, eu-west-1]
  U -->|checkout| PS[Paystack]
  G --> A[Auth]
  G --> R[REST API<br/>row rules per user]
  G --> F[39 Edge Functions]
  G --> S[(File storage)]
  A & R & F --> D[(Postgres 17)]
  D -->|pg_cron, pg_net queue| F
  F --> S
  F -->|AI calls| Q[Groq]
  F -->|email| E[Resend]
  PS -->|webhook| F
  F -->|signed file links| K[Render<br/>LibreOffice container]
  K -->|signed links only| S
  F -->|reads| N[News and funder sites]
  M[GitHub main] --> V & K
  M -->|migrations, functions| G
  M -->|encrypted dump| B[(Database backups)]
```

A page load is one request to Vercel for the app, then the browser talks to Supabase directly.
Vercel never sees personal data, so nothing private can end up in the CDN. The render container
holds no database or storage key: it gets short-lived signed links.

## From commit to production

| Step | Where | Blocks |
|---|---|---|
| Lint, types, unit tests, build, phone smoke test | `ci.yml` › frontend | merge |
| Edge Function tests, agent evals, type checks | `functions` | merge and database deploy |
| Every migration on an empty database, then the rule tests | `database` | merge and database deploy |
| Container tests, no-root / read-only / no-capability run, image scan | `render-service` | merge |
| Secret scan, dependency audits, config consistency | `secrets`, `frontend`, `extension`, `render-service`, `config` | merge |
| One result to require | `ci-ok` | merge, once `main` is protected |
| Backup, approval (`production` environment), migrations, functions, check of `/health` and all 39 functions | `supabase-deploy.yml` | turns red; roll back by hand |
| Headers and public pages on the live site | `production-smoke.yml`, after each Vercel production deploy | turns red; roll back by hand |

There is no code formatter: adding one would touch every file and break open branches. Do it in a
quiet week, as one commit, and add `prettier --check` to `frontend`.

### Settings the pipeline depends on (owner)

These can't be set from the repository. Until they are, the checks report but don't hold anything back.

1. **GitHub › Settings › Branches:** protect `main`: pull request required, status check `ci-ok` required,
   no force pushes. (Free for public repositories; private ones need GitHub Pro.)
2. **GitHub › Settings › Environments › production:** deploy from `main` only; add a reviewer. (Reviewers on a
   private repository need GitHub Enterprise; there, the pull request is the approval.)
3. **Vercel › project › Deployment Checks:** require the GitHub check `ci-ok`. Today a push is live about 30
   seconds later, before tests finish.
4. **Render › ventureprep-render › Settings › Auto-Deploy:** "After CI Checks Pass".

## Environments

| | Web app | Database |
|---|---|---|
| Local, tests | `npm run dev` | `supabase/tests/run.sh` or `gee-stack/up.sh`: throwaway, empty |
| Preview (every branch) | Vercel preview | **Production, until staging is set up** |
| Production | ventureprepservices.com | Supabase `VentureprepStart` |

**Setting up staging.** Create a second Supabase project (the free plan allows two active ones), then:

```bash
supabase link --project-ref <staging-ref>
```
```bash
supabase db push
```
```bash
supabase functions deploy --project-ref <staging-ref> --use-api
```

Give it its own secrets (Paystack test keys, a separate Groq key) and no production data. In Vercel ›
Environment Variables › **Preview** only: `VITE_BACKEND=staging`, `VITE_STAGING_SUPABASE_URL`,
`VITE_STAGING_SUPABASE_KEY`. The app refuses to start if they are half set or name a live project, so a
preview can't quietly fall back to production.

## Release plan

**Migrations and code go live minutes apart, in no fixed order.** On 21 December the site was live 2½
minutes before its migration. So each release must work with the database before *and* after it:

1. **Expand:** add the column, table or function. Release.
2. **Use:** ship the code that reads and writes it. Release.
3. **Contract:** drop the old thing at least a week later. Release.

For each release:

1. Pull request, `ci-ok` green, preview opened on a phone.
2. For a migration: its `-- Rollback:` note is there, and its number is higher than any on `main`.
3. Merge Tuesday to Thursday, 09:00–15:00 Nairobi. Watch *Deploy Supabase* and *Production smoke test* go green.
4. Open `/health`; look at Admin › Errors after 15 minutes.

| Something is wrong with | Do | Expected time |
|---|---|---|
| The site | Vercel › Deployments › last good one › Promote to Production | 1–2 min |
| An Edge Function | Revert the commit, push | about 5 min |
| A migration | New migration that undoes it; restore the backup only if data was damaged | 5 min; restore 1–2 h |
| The render container | Render › Deploys › Rollback | 2 min |

Expected times are estimates: do each once, on a quiet day, and write the real time here.

## When something fails

| Failure | What happens | Recovers by itself? |
|---|---|---|
| Edge Function crash | The request gets a JSON error with its request id; the next one starts fresh | Yes |
| A scheduled call fails | Next run picks up the work; `background_calls` fails above 25% | Yes, for all the frequent jobs |
| Groq busy or down | Chains try a second Groq model, then `AI_BACKUP_CHAIN` if set | Only with a second provider |
| Render asleep or down | First page render waits 20–60 s; PDFs still draw in the browser | Yes |
| Render container hangs | Converter killed on timeout with its children; Render restarts on a failed `/health` | Yes |
| Database down, or Ireland down | Everything but the static pages stops | Supabase restarts it; a lost project means a restore |
| Database full (500 MB, free plan) | It turns read-only | No. The daily email warns at 75%, `/health` fails at 90% |

**Targets.** Data loss: up to 24 h with nightly backups (GitHub has started them 5 to 19 hours late, so
in practice up to about 43 h); under 5 minutes with point-in-time recovery. Back in service after losing
the project: half a day.

## Observability

| Signal | Where |
|---|---|
| Is it up | `GET /functions/v1/health` → 200 or 503 (`database`, `scheduled_jobs`, `email`, `ai`, `capacity`, `background_calls`) |
| Database size, files, connections, slowest running query, queue depth, failed background calls, AI speed and failures | `GET /health?metrics=1` with the cron secret; hourly history in `infra_samples` (180 days) |
| CPU, memory, disk, API latency, status codes | Supabase › Observability; Render › Metrics |
| One request, end to end | The `x-request-id` header; search it in Supabase › Logs › Edge Functions, and in `error_logs.detail` |
| Failures and slow requests | One JSON line each: `level`, `event`, `fn`, `request_id`, `path`, `status`, `ms`. No bodies, tokens or query strings |
| Daily summary | Email to admins at 08:41 Nairobi, only when there is something to say |

After a plan change set the Edge Function secrets `DB_LIMIT_MB` and `STORAGE_LIMIT_MB` (Pro: 8192 and 102400).

Growth over the last month:

```sql
select date_trunc('day', at)::date as day,
       round(max((metrics->>'db_bytes')::numeric) / 1048576) as db_mb,
       round(max((metrics->>'storage_bytes')::numeric) / 1048576) as files_mb,
       max((metrics->>'connections')::int) as connections
  from infra_samples where at > now() - interval '30 days' group by 1 order by 1;
```

## Capacity

| | Now | Free plan limit | Used |
|---|---|---|---|
| Database | 128 MB | 500 MB | 26% |
| Files | 117 MB | 1 GB | 11% |
| Connections | 15 | 60 | 25% |
| Edge Function calls | 1,500 a day | 500,000 a month | about 9% |
| Outgoing traffic | not readable from here | 5 GB a month | check Supabase › Usage |
| Longest Edge Function run | 95 s (`deal-radar`, 95th percentile) | 150 s | 63% |

Background news reading makes 91% of all AI calls and most database traffic. It costs the same with
20 users or 2,000. The first limits founders would meet are Groq's tokens per minute and the
60 connections, not storage.
