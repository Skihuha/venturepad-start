-- Daily: funding calls from the SME Support Centre list (opportunities-feeds with
-- {"source":"sme"}), before the 04:17 verifier runs. Safe to run twice.
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'opportunities-sme schedule skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'opportunities-sme-daily') THEN
    PERFORM cron.unschedule('opportunities-sme-daily');
  END IF;
  PERFORM cron.schedule('opportunities-sme-daily', '29 3 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/opportunities-feeds',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
      ),
      body := '{"source":"sme"}'::jsonb,
      timeout_milliseconds := 150000
    );
  $job$);
END
$outer$;
