-- ── Founder nudges: follow-up reminders, day-2 first step, quiet-for-a-while ──
-- The founder-nudges Edge Function runs daily (pg_cron) and reads
-- nudge_candidates(); every email has a link to turn nudges off in settings.

-- 1. Email preferences (one row per person; missing row = nudges on).
CREATE TABLE IF NOT EXISTS public.email_prefs (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nudges     boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.email_prefs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own email_prefs: read" ON public.email_prefs;
CREATE POLICY "Own email_prefs: read" ON public.email_prefs FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Own email_prefs: add" ON public.email_prefs;
CREATE POLICY "Own email_prefs: add" ON public.email_prefs FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Own email_prefs: change" ON public.email_prefs;
CREATE POLICY "Own email_prefs: change" ON public.email_prefs FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE ON public.email_prefs TO authenticated;

-- 2. What was sent (so each nudge goes once).
CREATE TABLE IF NOT EXISTS public.nudge_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('day2', 'dormant', 'followup')),
  sent_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nudge_log_user_kind_idx ON public.nudge_log (user_id, kind, sent_at DESC);
ALTER TABLE public.nudge_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read nudge_log" ON public.nudge_log;
CREATE POLICY "Admins read nudge_log" ON public.nudge_log FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- 3. Follow-ups: remember which date we reminded for.
ALTER TABLE public.crm_investor_entries ADD COLUMN IF NOT EXISTS follow_up_reminded_on date;

-- 4. Who might get a lifecycle nudge, with what they've done (service role only).
CREATE OR REPLACE FUNCTION public.nudge_candidates()
RETURNS TABLE (user_id uuid, full_name text, created_at timestamptz, last_seen timestamptz,
               dna_done boolean, deck_done boolean, sim_done boolean, investors_done boolean,
               dataroom_done boolean, outreach_done boolean, last_day2 timestamptz, last_dormant timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT fp.user_id, fp.full_name::text, coalesce(fp.created_at, u.created_at),
         (SELECT max(us.last_activity) FROM public.user_sessions us WHERE us.user_id = fp.user_id),
         EXISTS (SELECT 1 FROM public.agent0_sessions s JOIN public.agent0_reports r ON r.session_id = s.id
                  WHERE s.user_id = fp.user_id AND r.archetype !~ '^(Generating|Processing)'),
         EXISTS (SELECT 1 FROM public.deck_reviews d WHERE d.user_id = fp.user_id AND d.status = 'done'),
         EXISTS (SELECT 1 FROM public.simulation_sessions ss WHERE ss.user_id = fp.user_id),
         EXISTS (SELECT 1 FROM public.investor_agent_runs ia WHERE ia.user_id = fp.user_id),
         EXISTS (SELECT 1 FROM public.dataroom_shares ds WHERE ds.user_id = fp.user_id),
         EXISTS (SELECT 1 FROM public.crm_investor_entries ce WHERE ce.founder_id = fp.id),
         (SELECT max(n.sent_at) FROM public.nudge_log n WHERE n.user_id = fp.user_id AND n.kind = 'day2'),
         (SELECT max(n.sent_at) FROM public.nudge_log n WHERE n.user_id = fp.user_id AND n.kind = 'dormant')
    FROM public.founder_profiles fp
    JOIN auth.users u ON u.id = fp.user_id
   WHERE fp.user_id IS NOT NULL
     AND u.email IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.email_prefs ep WHERE ep.user_id = fp.user_id AND NOT ep.nudges)
     AND coalesce(fp.created_at, u.created_at) > now() - interval '180 days';
$$;
REVOKE ALL ON FUNCTION public.nudge_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nudge_candidates() TO service_role;

-- 5. Daily at 06:23 UTC (09:23 in Nairobi).
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'founder-nudges schedule skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'founder-nudges-daily') THEN
    PERFORM cron.unschedule('founder-nudges-daily');
  END IF;
  PERFORM cron.schedule('founder-nudges-daily', '23 6 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/founder-nudges',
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
