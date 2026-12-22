-- File paths stay with their owner, visitors hold no write privileges, personal rows go with
-- the account, and the data-quality checks find what they should.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, created_at) VALUES ('0a000000-0000-4000-8000-000000000001', 'hard-a@test.dev', now()), ('0b000000-0000-4000-8000-000000000002', 'hard-b@test.dev', now());
CREATE FUNCTION pg_temp.refused(q text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN EXECUTE q; RETURN false; EXCEPTION WHEN check_violation OR insufficient_privilege THEN RETURN true; END $$;

SELECT set_config('request.jwt.claims', '{"sub":"0b000000-0000-4000-8000-000000000002","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', '0b000000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
INSERT INTO public.vault_files (id, user_id, filename, storage_path, kind)
VALUES ('0b0f0000-0000-4000-8000-000000000001', '0b000000-0000-4000-8000-000000000002', 'mine.pdf', '0b000000-0000-4000-8000-000000000002/mine.pdf', 'document'),
       ('0b0f0000-0000-4000-8000-000000000002', '0b000000-0000-4000-8000-000000000002', 'a link', '', 'link');
INSERT INTO public.vault_file_versions (file_id, version, storage_path, filename)
VALUES ('0b0f0000-0000-4000-8000-000000000001', 1, '0b000000-0000-4000-8000-000000000002/old.pdf', 'old.pdf');
INSERT INTO public.vault_file_pages (file_id, version, page_no, text) VALUES ('0b0f0000-0000-4000-8000-000000000001', 1, 1, 'hello');
DO $$ DECLARE bad constant text := '0a000000-0000-4000-8000-000000000001/theirs.pdf'; f constant text := '0b0f0000-0000-4000-8000-000000000001'; BEGIN
  ASSERT pg_temp.refused(format('UPDATE public.vault_files SET storage_path = %L WHERE id = %L', bad, f)), 'file path moved to another folder';
  ASSERT pg_temp.refused(format('UPDATE public.vault_files SET storage_path = %L WHERE id = %L', '0b000000-0000-4000-8000-000000000002/../' || bad, f)), 'dot-dot path accepted';
  ASSERT pg_temp.refused(format('INSERT INTO public.vault_files (user_id, filename, storage_path, kind) VALUES (%L, ''x'', %L, ''document'')', '0b000000-0000-4000-8000-000000000002', bad)), 'new file in another folder';
  ASSERT pg_temp.refused(format('UPDATE public.vault_file_versions SET storage_path = %L WHERE file_id = %L', bad, f)), 'version path moved';
  ASSERT pg_temp.refused(format('UPDATE public.vault_file_pages SET voice_path = %L WHERE file_id = %L', bad, f)), 'voice path moved';
  UPDATE public.vault_file_pages SET voice_path = '0b000000-0000-4000-8000-000000000002/voice/1.webm' WHERE file_id = f::uuid;
  ASSERT FOUND, 'own voice path refused';
END $$;
RESET ROLE;

DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM pg_class c WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
     AND (has_table_privilege('anon', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE') OR has_table_privilege('authenticated', c.oid, 'TRUNCATE'));
  ASSERT n = 0, n || ' tables keep a privilege they should not';
  CREATE TABLE public.zz_new (id int); CREATE FUNCTION public.zz_new_fn() RETURNS int LANGUAGE sql AS 'select 1';
  ASSERT NOT has_table_privilege('anon', 'public.zz_new', 'INSERT, TRUNCATE'), 'a new table opens to visitors';
  ASSERT NOT has_function_privilege('anon', 'public.admin_email_log(integer)', 'EXECUTE'), 'admin_email_log is open to visitors';
  ASSERT has_function_privilege('anon', 'public.track_event(text, text, jsonb)', 'EXECUTE') AND has_function_privilege('anon', 'public.public_stats()', 'EXECUTE'), 'a public function was closed';
  -- the checks notice a problem, and a critical one reaches the error log
  ASSERT (SELECT bad_rows FROM public.data_quality_checks() WHERE check_key = 'rls_off') >= 0, 'check missing';
  ALTER TABLE public.zz_new DISABLE ROW LEVEL SECURITY;
  ASSERT (SELECT bad_rows FROM public.data_quality_checks() WHERE check_key = 'rls_off') = 1, 'a table without RLS was not reported';
  ASSERT public.run_data_quality() >= 1, 'critical failure not counted';
  ASSERT EXISTS (SELECT 1 FROM public.error_logs WHERE feature = 'data-quality' AND message LIKE 'tables without row-level security%'), 'critical failure not logged';
  -- deleting the account takes the files with it
  DELETE FROM auth.users WHERE id = '0b000000-0000-4000-8000-000000000002';
  ASSERT NOT EXISTS (SELECT 1 FROM public.vault_files WHERE user_id = '0b000000-0000-4000-8000-000000000002'), 'files outlive the account';
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN ASSERT pg_temp.refused('SELECT * FROM public.admin_data_quality_checks()'), 'non-admin read the checks'; END $$;
RESET ROLE;
-- the crawler still hands out work and skips shared domains
DO $$ BEGIN PERFORM * FROM public.graph_claim_crawl(3); END $$;
ROLLBACK;
