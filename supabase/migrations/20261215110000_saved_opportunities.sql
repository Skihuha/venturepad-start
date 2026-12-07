-- Founders save funding calls; opportunity-reminders emails them 7 days and
-- 1 day before each one closes.
CREATE TABLE IF NOT EXISTS public.saved_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  reminded_7d_at timestamptz,
  reminded_1d_at timestamptz,
  UNIQUE (user_id, opportunity_id)
);
CREATE INDEX IF NOT EXISTS saved_opportunities_opportunity_idx ON public.saved_opportunities (opportunity_id);

ALTER TABLE public.saved_opportunities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own saved calls: read" ON public.saved_opportunities;
CREATE POLICY "Own saved calls: read" ON public.saved_opportunities
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Own saved calls: add" ON public.saved_opportunities;
CREATE POLICY "Own saved calls: add" ON public.saved_opportunities
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Own saved calls: remove" ON public.saved_opportunities;
CREATE POLICY "Own saved calls: remove" ON public.saved_opportunities
  FOR DELETE TO authenticated USING (user_id = auth.uid());
GRANT SELECT, INSERT, DELETE ON public.saved_opportunities TO authenticated;

-- Daily at 06:11 UTC (09:11 in Nairobi).
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'opportunity-reminders schedule skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'opportunity-reminders-daily') THEN
    PERFORM cron.unschedule('opportunity-reminders-daily');
  END IF;
  PERFORM cron.schedule('opportunity-reminders-daily', '11 6 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/opportunity-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $job$);
END
$outer$;
