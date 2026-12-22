-- Infrastructure monitoring (docs/INFRASTRUCTURE.md).
-- Apply after 20261231520000 (database hardening): `db push` refuses an older number later.
--   infra_snapshot()  what the database can see about itself right now: size, connections,
--                     file storage, background queue, scheduled calls that failed, AI speed.
--   infra_samples     one snapshot an hour, 180 days, so growth can be read as a trend.
-- The health function reads infra_snapshot() for its `capacity` and `background_calls` checks.
-- Also stops the 'render-keepalive' job: the server it called no longer exists.
-- Rollback: SELECT cron.unschedule('infra-sample'); DROP FUNCTION public.infra_sample(),
--           public.infra_snapshot(); DROP TABLE public.infra_samples;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'render-keepalive') THEN
    PERFORM cron.unschedule('render-keepalive');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.infra_samples (
  at timestamptz PRIMARY KEY DEFAULT now(),
  metrics jsonb NOT NULL
);
ALTER TABLE public.infra_samples ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.infra_samples FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.infra_samples TO service_role;

CREATE OR REPLACE FUNCTION public.infra_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  files bigint; queued bigint;
  calls bigint; failed bigint; since timestamptz;
BEGIN
  -- Each block stands alone: one missing extension must not hide the other numbers.
  BEGIN
    SELECT coalesce(sum((metadata->>'size')::bigint), 0) INTO files FROM storage.objects;
  EXCEPTION WHEN OTHERS THEN files := NULL; END;
  BEGIN
    SELECT count(*) INTO queued FROM net.http_request_queue;
  EXCEPTION WHEN OTHERS THEN queued := NULL; END;
  -- pg_cron marks a job done once its web call is queued, so a function that answered 503 looks
  -- fine there. The answers are here (pg_net keeps about 6 hours). 429 is our own limiter.
  BEGIN
    SELECT count(*),
           count(*) FILTER (WHERE timed_out OR error_msg IS NOT NULL OR status_code >= 500 OR status_code IN (401, 403, 404)),
           min(created)
      INTO calls, failed, since
      FROM net._http_response;
  EXCEPTION WHEN OTHERS THEN calls := NULL; failed := NULL; END;

  RETURN jsonb_build_object(
    'at', now(),
    'db_bytes', pg_database_size(current_database()),
    'storage_bytes', files,
    'connections', (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()),
    'max_connections', current_setting('max_connections')::int,
    'longest_query_s', (SELECT coalesce(round(max(extract(epoch FROM now() - query_start)))::int, 0)
                          FROM pg_stat_activity
                         WHERE state = 'active' AND backend_type = 'client backend' AND pid <> pg_backend_pid()),
    'queue_depth', queued,
    'background_calls', calls,
    'background_failed', failed,
    'background_since', since,
    'ai_calls_24h', (SELECT count(*) FROM public.ai_calls WHERE created_at > now() - interval '1 day'),
    'ai_failed_24h', (SELECT count(*) FROM public.ai_calls WHERE created_at > now() - interval '1 day' AND NOT ok),
    'ai_p95_ms', (SELECT percentile_disc(0.95) WITHIN GROUP (ORDER BY ms) FROM public.ai_calls WHERE created_at > now() - interval '1 day')
  );
END $$;

CREATE OR REPLACE FUNCTION public.infra_sample()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  INSERT INTO public.infra_samples (metrics) VALUES (public.infra_snapshot()) ON CONFLICT DO NOTHING;
  DELETE FROM public.infra_samples WHERE at < now() - interval '180 days';
$$;

REVOKE ALL ON FUNCTION public.infra_snapshot(), public.infra_sample() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.infra_snapshot(), public.infra_sample() TO service_role;

SELECT cron.schedule('infra-sample', '57 * * * *', 'SELECT public.infra_sample()');
