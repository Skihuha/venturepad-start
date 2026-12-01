-- ─────────────────────────────────────────────────────────────────────────────
-- Daily run of the opportunities-verify Edge Function (link checks, auto-close
-- past deadlines, open "upcoming" items). Runs at 04:17 UTC (07:17 Nairobi).
--
-- Uses pg_cron + pg_net, and two Vault secrets set once per project:
--   cron_secret  → same value as the Edge Function secret CRON_SECRET
--   project_url  → https://<ref>.supabase.co
-- Without them (e.g. on Lovable Cloud, which schedules jobs its own way) this
-- migration does nothing. Re-running replaces the job instead of duplicating it.
-- The x-region header keeps the function next to the database (eu-west-1).
-- ─────────────────────────────────────────────────────────────────────────────
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE NOTICE 'opportunities-verify schedule skipped: pg_cron/pg_net/vault not available';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'opportunities-verify schedule skipped: vault secrets cron_secret / project_url not set';
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'opportunities-verify-daily') THEN
    PERFORM cron.unschedule('opportunities-verify-daily');
  END IF;

  PERFORM cron.schedule(
    'opportunities-verify-daily',
    '17 4 * * *',
    $job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/opportunities-verify',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-region', 'eu-west-1',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
      );
    $job$
  );
END
$outer$;
