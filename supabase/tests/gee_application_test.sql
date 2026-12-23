-- MyGee: one use per application. The first draft charges, the rest are free for 30
-- days up to the cap; a failed draft gives back what it took; browsers can't write.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-00000000ea01', 'gee-app@test.local');
DELETE FROM public.billing_passes WHERE user_id = '00000000-0000-0000-0000-00000000ea01';
CREATE FUNCTION pg_temp.left_free() RETURNS int LANGUAGE sql AS $$
  SELECT (public.gee_account_state('00000000-0000-0000-0000-00000000ea01') -> 'free' ->> 'remaining')::int $$;

SELECT pg_temp.check(pg_temp.left_free() = 10, 'starts with 10 free uses');
SELECT pg_temp.check((public.gee_application_use('00000000-0000-0000-0000-00000000ea01', 'fund.example/apply') ->> 'charged')::boolean, 'first draft on an application charges');
SELECT pg_temp.check(pg_temp.left_free() = 9, 'one use taken');
SELECT pg_temp.check(NOT (public.gee_application_use('00000000-0000-0000-0000-00000000ea01', 'fund.example/apply') ->> 'charged')::boolean, 'second draft on it is free');
SELECT public.gee_application_use('00000000-0000-0000-0000-00000000ea01', 'fund.example/apply') FROM generate_series(1, 5);
SELECT pg_temp.check(pg_temp.left_free() = 9, 'seven drafts, still one use');
SELECT pg_temp.check((SELECT drafts = 7 FROM public.gee_application_passes WHERE app_key = 'fund.example/apply'), 'drafts counted');

-- a failed free draft gives the draft back, not a use
SELECT public.gee_application_release('00000000-0000-0000-0000-00000000ea01', 'fund.example/apply', false);
SELECT pg_temp.check((SELECT drafts = 6 FROM public.gee_application_passes WHERE app_key = 'fund.example/apply'), 'failed draft not counted');
SELECT pg_temp.check(pg_temp.left_free() = 9, 'and no use given back');

-- another application is a new use
SELECT pg_temp.check((public.gee_application_use('00000000-0000-0000-0000-00000000ea01', 'other.example/form') ->> 'charged')::boolean, 'another application charges');
SELECT pg_temp.check(pg_temp.left_free() = 8, 'second use taken');
-- the first draft of it failed: the use comes back and the application starts again
SELECT public.gee_application_release('00000000-0000-0000-0000-00000000ea01', 'other.example/form', true);
SELECT pg_temp.check(pg_temp.left_free() = 9, 'failed first draft gives the use back');
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.gee_application_passes WHERE app_key = 'other.example/form'), 'and forgets the application');

-- after 30 days it charges again
UPDATE public.gee_application_passes SET created_at = now() - interval '31 days' WHERE app_key = 'fund.example/apply';
SELECT pg_temp.check((public.gee_application_use('00000000-0000-0000-0000-00000000ea01', 'fund.example/apply') ->> 'charged')::boolean, 'a month later it is a new use');

-- the cap
UPDATE public.gee_application_passes SET drafts = 80 WHERE app_key = 'fund.example/apply';
SELECT pg_temp.check(public.gee_application_use('00000000-0000-0000-0000-00000000ea01', 'fund.example/apply') ->> 'reason' = 'application_cap', 'capped at 80 drafts');

-- no uses left: refused, nothing recorded
UPDATE public.gee_free_uses SET used = 10 WHERE user_id = '00000000-0000-0000-0000-00000000ea01';
SELECT pg_temp.check(NOT (public.gee_application_use('00000000-0000-0000-0000-00000000ea01', 'third.example/x') ->> 'ok')::boolean, 'no uses left: refused');
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.gee_application_passes WHERE app_key = 'third.example/x'), 'refused leaves no row');

-- browsers read their own rows and can't write or call these
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ea01', true), set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000ea01', 'role', 'authenticated')::text, true);
SELECT pg_temp.check((SELECT count(*) FROM public.gee_application_passes) = 1, 'founder sees own application');
DO $$ BEGIN
  BEGIN UPDATE public.gee_application_passes SET drafts = 0; RAISE EXCEPTION 'FAILED: browser wrote drafts';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  browser cannot write'; END;
  BEGIN PERFORM public.gee_application_use('00000000-0000-0000-0000-00000000ea01', 'x.example/y'); RAISE EXCEPTION 'FAILED: browser charged';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  browser cannot call it'; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo 'MyGee application tests passed'
