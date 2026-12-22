-- Infrastructure monitoring: the snapshot works, and only the server can read it.
DO $$
DECLARE s jsonb;
BEGIN
  s := public.infra_snapshot();
  ASSERT (s->>'db_bytes')::bigint > 0, 'database size missing';
  ASSERT (s->>'connections')::int BETWEEN 1 AND (s->>'max_connections')::int, 'connections out of range';
  ASSERT s ? 'queue_depth' AND s ? 'background_failed' AND s ? 'storage_bytes', 'a metric is missing';

  PERFORM public.infra_sample();
  ASSERT (SELECT count(*) FROM public.infra_samples) = 1, 'no sample saved';

  ASSERT NOT has_function_privilege('anon', 'public.infra_snapshot()', 'EXECUTE'), 'anon can read the snapshot';
  ASSERT NOT has_function_privilege('authenticated', 'public.infra_snapshot()', 'EXECUTE'), 'users can read the snapshot';
  ASSERT NOT has_function_privilege('authenticated', 'public.infra_sample()', 'EXECUTE'), 'users can write samples';
  ASSERT NOT has_table_privilege('authenticated', 'public.infra_samples', 'SELECT'), 'users can read samples';
  ASSERT has_function_privilege('service_role', 'public.infra_snapshot()', 'EXECUTE'), 'the health function cannot read it';

  ASSERT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'infra-sample'), 'hourly sample not scheduled';
  ASSERT NOT EXISTS (SELECT 1 FROM cron.job WHERE command LIKE '%onrender.com%'), 'a job still calls the retired server';
  DELETE FROM public.infra_samples;
  RAISE NOTICE 'infra monitoring ok';
END $$;
