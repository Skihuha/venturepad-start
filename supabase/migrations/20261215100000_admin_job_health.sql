-- Admin health check for the scheduled jobs (pg_cron). The cron schema isn't
-- exposed to the browser, so admins read it through this function.
CREATE OR REPLACE FUNCTION public.admin_job_health()
RETURNS TABLE (
  jobname text, schedule text, active boolean,
  last_start timestamptz, last_status text, last_message text,
  runs_24h bigint, failures_24h bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, cron
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'admins only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT j.jobname::text, j.schedule::text, j.active,
         l.start_time, l.status::text, left(l.return_message, 300),
         (SELECT count(*) FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.start_time > now() - interval '24 hours'),
         (SELECT count(*) FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.start_time > now() - interval '24 hours' AND d.status = 'failed')
  FROM cron.job j
  LEFT JOIN LATERAL (
    SELECT d.start_time, d.status, d.return_message FROM cron.job_run_details d
    WHERE d.jobid = j.jobid ORDER BY d.start_time DESC LIMIT 1
  ) l ON true
  ORDER BY j.jobname;
END $$;

REVOKE ALL ON FUNCTION public.admin_job_health() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_job_health() TO authenticated;
