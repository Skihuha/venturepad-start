-- ── History: list blocked sites from the Internet Archive, and read faster ─────
-- itnewsafrica.com, kenyanwallstreet.com and menabytes.com refuse our reader (no posts
-- API, no sitemap), and techloy.com's sitemap has no years in its addresses, so none of
-- the four gave a single 2015–2025 headline. deal-radar can now list a site from the
-- Internet Archive's capture index, month by month (method 'archive'), and reads the
-- articles from their Archive copies.
ALTER TABLE public.history_sites DROP CONSTRAINT IF EXISTS history_sites_method_check;
ALTER TABLE public.history_sites
  ADD CONSTRAINT history_sites_method_check CHECK (method IN ('wp', 'sitemap', 'archive', 'none'));

UPDATE public.history_sites
   SET method = 'archive', cursor = '{"method":"archive","year":2015,"month":1}'::jsonb,
       finished_at = NULL, last_error = NULL
 WHERE active AND (method = 'none' OR (method = 'sitemap' AND finished_at IS NOT NULL AND found = 0));

-- Every 20 minutes instead of hourly. Each run reads at most 30 articles and only while
-- the day's AI calls are under HISTORY_AI_DAILY (default 1800 of the app's 3000).
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE NOTICE 'history schedule skipped: pg_cron/pg_net/vault not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-history') THEN PERFORM cron.unschedule('deal-radar-history'); END IF;
  PERFORM cron.schedule('deal-radar-history', '7,27,47 * * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"history","limit":30}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
END
$outer$;
