-- ── Market: check every round's scope faster, and keep unchecked money off the public page ──
-- After the explorer shipped, 793 published rounds were still waiting for the model's scope
-- check (15 every 30 minutes, about a day). Until it is done the last 12 months still hold
-- duplicates and non-startup money, so:
--   1. the scope run goes every 10 minutes, 20 rounds a run (about 7 hours for the backlog);
--   2. market_public_headline says how many rounds in the window are checked, and the public
--      page (AfricaFundingPage.tsx) shows the dollar totals only once 90% are.

CREATE OR REPLACE FUNCTION public.market_public_headline()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH b AS (SELECT (date_trunc('month', (now() AT TIME ZONE 'Africa/Nairobi')) - interval '12 months')::date AS f,
                    date_trunc('month', (now() AT TIME ZONE 'Africa/Nairobi'))::date AS t),
  d AS (SELECT d.* FROM public.deals d, b WHERE d.status = 'published' AND d.date_announced >= b.f AND d.date_announced < b.t)
  SELECT jsonb_build_object(
    'from', (SELECT f FROM b), 'to', (SELECT t FROM b),
    'rounds', (SELECT count(*) FROM d WHERE scope = 'startup'),
    'usd', (SELECT coalesce(sum(amount_usd), 0) FROM d WHERE scope = 'startup'),
    'sized', (SELECT count(amount_usd) FROM d WHERE scope = 'startup'),
    'median_seed', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd) FROM d WHERE scope = 'startup' AND public.deal_stage_norm(stage) = 'Seed' AND amount_usd IS NOT NULL),
    'median_series_a', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd) FROM d WHERE scope = 'startup' AND public.deal_stage_norm(stage) = 'Series A' AND amount_usd IS NOT NULL),
    'exits', (SELECT count(*) FROM d WHERE scope = 'exit'),
    'exits_usd', (SELECT coalesce(sum(amount_usd), 0) FROM d WHERE scope = 'exit'),
    'investors', (SELECT count(DISTINCT di.investor_id) FROM d JOIN public.deal_investors di ON di.deal_id = d.id WHERE d.scope = 'startup'),
    'in_window', (SELECT count(*) FROM d),
    'checked', (SELECT count(*) FROM d WHERE scope_checked_at IS NOT NULL),
    'duplicates_open', (SELECT count(*) FROM public.deal_review v JOIN d ON d.id = v.deal_id WHERE v.field = 'duplicate' AND v.status = 'open'),
    'recall', (SELECT jsonb_build_object('checks', count(*), 'found', count(*) FILTER (WHERE found))
                 FROM public.recall_checks WHERE announced_on >= (SELECT f FROM b) - interval '12 months'))
$$;
REVOKE ALL ON FUNCTION public.market_public_headline() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.market_public_headline() TO anon, authenticated;

DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'deal-radar-scope schedule skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-scope') THEN PERFORM cron.unschedule('deal-radar-scope'); END IF;
  PERFORM cron.schedule('deal-radar-scope', '3,13,23,33,43,53 * * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"scope","limit":20}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
END
$outer$;
