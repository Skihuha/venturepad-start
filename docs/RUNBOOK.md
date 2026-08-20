# VenturePrep Runbook

Operational procedures for the situations that don't come up often enough to
remember by heart. Keep this short and current — a runbook nobody trusts
because it's stale is worse than no runbook.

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
