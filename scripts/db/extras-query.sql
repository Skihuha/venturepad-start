-- One row, one column: SQL that puts back what `supabase db dump` leaves out,
-- the storage access policies and the scheduled jobs. No secrets: jobs read theirs from Vault.
SELECT coalesce(string_agg(line, E'\n' ORDER BY part, line), '') AS sql FROM (
  SELECT 1 AS part, format('DROP POLICY IF EXISTS %I ON storage.%I; CREATE POLICY %I ON storage.%I AS %s FOR %s TO %s%s%s;',
           policyname, tablename, policyname, tablename, permissive, cmd,
           (SELECT string_agg(CASE WHEN r = 'public' THEN 'public' ELSE quote_ident(r) END, ', ') FROM unnest(roles) r),
           CASE WHEN qual IS NOT NULL THEN ' USING (' || qual || ')' ELSE '' END,
           CASE WHEN with_check IS NOT NULL THEN ' WITH CHECK (' || with_check || ')' ELSE '' END) AS line
    FROM pg_policies WHERE schemaname = 'storage'
  UNION ALL
  SELECT 2, format('SELECT cron.schedule(%L, %L, %L);', jobname, schedule, command) FROM cron.job WHERE active AND jobname IS NOT NULL
) x
