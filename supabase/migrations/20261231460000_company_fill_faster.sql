-- ── Company profiles: fill faster, and re-read the ones whose website was lost ──
-- deal-radar found and checked company websites but never saved them (the found site was
-- passed on as if it were already on file); fixed in deal-radar (withSiteFacts). Companies
-- read before the fix with no website go back to the front of the queue, without using up
-- a try. The companies run now goes 5 times an hour with 10 companies (deal-radar allows
-- each action 6 runs an hour, one left for the admin button): 50 an hour instead of 24.

UPDATE public.companies SET enrich_checked_at = NULL, enrich_tries = greatest(enrich_tries - 1, 0)
 WHERE enrich_checked_at IS NOT NULL AND website IS NULL;

DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     AND to_regclass('vault.decrypted_secrets') IS NOT NULL
     AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-companies') THEN PERFORM cron.unschedule('deal-radar-companies'); END IF;
    PERFORM cron.schedule('deal-radar-companies', '3,15,27,39,51 * * * *', $job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
        body := '{"action":"companies","limit":10}'::jsonb,
        timeout_milliseconds := 150000);
    $job$);
  END IF;
END $do$;
