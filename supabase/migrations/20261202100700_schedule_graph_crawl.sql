-- ─────────────────────────────────────────────────────────────────────────────
-- Run the knowledge-graph crawler continuously, and keep derived edges fresh.
--   graph-crawl-every-3m : 6 nodes per run (~2,900 nodes/day), our own Edge
--                          Function, authenticated with the Vault cron secret
--   graph-edges-nightly  : refresh co-investor / shared-investor views
-- To pause the crawler: SELECT cron.unschedule('graph-crawl-every-3m');
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'graph-crawl schedule skipped: vault secrets cron_secret / project_url not set';
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'graph-crawl-every-3m') THEN
    PERFORM cron.unschedule('graph-crawl-every-3m');
  END IF;
  PERFORM cron.schedule(
    'graph-crawl-every-3m',
    '*/3 * * * *',
    $job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/graph-crawl',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-region', 'eu-west-1',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
        ),
        body := '{"batch": 6}'::jsonb,
        timeout_milliseconds := 150000
      );
    $job$
  );

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'graph-edges-nightly') THEN
    PERFORM cron.unschedule('graph-edges-nightly');
  END IF;
  PERFORM cron.schedule('graph-edges-nightly', '41 2 * * *', $job$ SELECT public.refresh_graph_edges(); $job$);
END $$;
