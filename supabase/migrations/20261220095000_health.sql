-- Health and the daily error digest (audit: "no monitoring, failures are silent").
-- 1. health_snapshot(): one read of everything the health function reports —
--    scheduled jobs whose latest run failed, email failures, unresolved errors,
--    AI calls today. Service role only.
-- 2. Cron 'error-digest-daily' calls health?digest=1, which emails admins when
--    anything went wrong in the last 24 hours.
-- Rollback: SELECT cron.unschedule('error-digest-daily'); DROP FUNCTION public.health_snapshot();

ALTER TABLE public.error_logs ALTER COLUMN resolved SET DEFAULT false;
UPDATE public.error_logs SET resolved = false WHERE resolved IS NULL;

CREATE OR REPLACE FUNCTION public.health_snapshot()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  jobs jsonb := '[]'::jsonb;
  active_jobs int := 0;
BEGIN
  BEGIN
    SELECT count(*) INTO active_jobs FROM cron.job WHERE active;
    SELECT coalesce(jsonb_agg(jsonb_build_object('job', j.jobname, 'at', r.start_time, 'message', left(r.return_message, 200))), '[]'::jsonb)
      INTO jobs
      FROM cron.job j
      JOIN LATERAL (
        SELECT d.status, d.start_time, d.return_message FROM cron.job_run_details d
         WHERE d.jobid = j.jobid ORDER BY d.start_time DESC LIMIT 1
      ) r ON true
     WHERE j.active AND r.status = 'failed';
  EXCEPTION WHEN OTHERS THEN
    jobs := jsonb_build_array(jsonb_build_object('job', 'cron', 'message', SQLERRM));
  END;

  RETURN jsonb_build_object(
    'at', now(),
    'active_jobs', active_jobs,
    'failed_jobs', jobs,
    'emails_sent_24h', (SELECT count(*) FROM public.email_log WHERE status = 'sent' AND created_at > now() - interval '1 day'),
    'emails_failed_24h', (SELECT count(*) FROM public.email_log WHERE status = 'failed' AND created_at > now() - interval '1 day'),
    'errors_24h', (SELECT count(*) FROM public.error_logs WHERE created_at > now() - interval '1 day' AND NOT coalesce(resolved, false)),
    'errors_by_feature', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('feature', feature, 'count', n, 'last', last_msg) ORDER BY n DESC), '[]'::jsonb)
        FROM (SELECT feature, count(*) n, (array_agg(left(message, 200) ORDER BY created_at DESC))[1] last_msg
                FROM public.error_logs
               WHERE created_at > now() - interval '1 day' AND NOT coalesce(resolved, false)
               GROUP BY feature ORDER BY count(*) DESC LIMIT 15) t),
    'ai_calls_24h', (SELECT count(*) FROM public.rate_limit_hits WHERE key = 'ai:day' AND at > now() - interval '1 day')
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.health_snapshot() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.health_snapshot() TO service_role;

DO $$
BEGIN
  PERFORM cron.unschedule('error-digest-daily') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'error-digest-daily');
  PERFORM cron.schedule('error-digest-daily', '41 5 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/health?digest=1',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$);
END $$;
