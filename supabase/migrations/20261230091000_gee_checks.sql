-- ── Gee's background checks (A-E6, A-P2) ────────────────────────────────────
-- gee-checks (Edge Function, scheduled) writes what it found for each founder:
-- new strong-fit investors since last week, new funding calls that fit their
-- Founder DNA, and a deck older than the numbers in their Founder Vault.
-- Home shows them as "Gee checked for you". Founders read their own and may only
-- mark them seen or dismissed; everything else is written by the server.

CREATE TABLE IF NOT EXISTS public.gee_checks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('investors', 'call', 'deck_stale')),
  title         text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body          text NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  link          text NOT NULL CHECK (link ~ '^/[A-Za-z0-9/_?=&%.-]*$'),
  action_label  text NOT NULL CHECK (length(action_label) BETWEEN 1 AND 40),
  dedupe_key    text NOT NULL UNIQUE CHECK (length(dedupe_key) <= 200),
  created_at    timestamptz NOT NULL DEFAULT now(),
  seen_at       timestamptz,
  dismissed_at  timestamptz
);
CREATE INDEX IF NOT EXISTS gee_checks_user_time_idx ON public.gee_checks (user_id, created_at DESC);
ALTER TABLE public.gee_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gee_checks FROM anon, authenticated;
GRANT SELECT ON public.gee_checks TO authenticated;
GRANT UPDATE (seen_at, dismissed_at) ON public.gee_checks TO authenticated;
GRANT ALL ON public.gee_checks TO service_role;
DROP POLICY IF EXISTS "Founders read own gee_checks" ON public.gee_checks;
CREATE POLICY "Founders read own gee_checks" ON public.gee_checks FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Founders mark own gee_checks" ON public.gee_checks;
CREATE POLICY "Founders mark own gee_checks" ON public.gee_checks FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- What the weekly Investor Match check saw last time (server only).
CREATE TABLE IF NOT EXISTS public.investor_watch (
  user_id     uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  criteria    jsonb NOT NULL,
  seen_ids    uuid[] NOT NULL DEFAULT '{}',
  checked_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.investor_watch ENABLE ROW LEVEL SECURITY;  -- no policies: service role only
REVOKE ALL ON public.investor_watch FROM anon, authenticated;
GRANT ALL ON public.investor_watch TO service_role;

-- Keep six months of checks.
CREATE OR REPLACE FUNCTION public.prune_gee_checks() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  DELETE FROM public.gee_checks WHERE created_at < now() - interval '6 months';
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.prune_gee_checks() FROM public, anon, authenticated;

DO $$
DECLARE
  jobs text[][] := ARRAY[
    ARRAY['gee-checks-daily',  '9 4 * * *',  'daily'],
    ARRAY['gee-checks-weekly', '29 4 * * 1', 'weekly']];
  j text[];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('gee-checks-prune') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'gee-checks-prune');
    PERFORM cron.schedule('gee-checks-prune', '51 0 * * *', 'SELECT public.prune_gee_checks()');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'gee-checks schedules skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  FOREACH j SLICE 1 IN ARRAY jobs LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = j[1]) THEN PERFORM cron.unschedule(j[1]); END IF;
    PERFORM cron.schedule(j[1], j[2], format($job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/gee-checks',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
        body := jsonb_build_object('job', %L),
        timeout_milliseconds := 150000);
    $job$, j[3]));
  END LOOP;
END $$;
