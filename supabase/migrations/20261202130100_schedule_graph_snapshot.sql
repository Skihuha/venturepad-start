-- Rebuild the network-background snapshot nightly, after the 02:41 dedupe +
-- edge refresh (graph-edges-nightly).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'graph-snapshot schedule skipped: vault secrets missing';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'graph-snapshot-nightly') THEN
    PERFORM cron.unschedule('graph-snapshot-nightly');
  END IF;
  PERFORM cron.schedule('graph-snapshot-nightly', '7 3 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/graph-snapshot',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{}'::jsonb, timeout_milliseconds := 120000);
  $job$);
END $$;
