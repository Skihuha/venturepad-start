-- MyGee: what founders think of the answers. Written by the gee function only; a founder
-- reads their own rows and nobody else's; reasons are a fixed list; the admin summary
-- is for admins.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-00000000fb01', 'gee-fb1@test.local'), ('00000000-0000-0000-0000-00000000fb02', 'gee-fb2@test.local');
INSERT INTO public.gee_answer_feedback (user_id, verdict, reasons, note) VALUES
  ('00000000-0000-0000-0000-00000000fb01', 'mixed', ARRAY['generic','too_long'], 'Always mention our pilot'),
  ('00000000-0000-0000-0000-00000000fb02', 'good', '{}', NULL);
INSERT INTO public.gee_answer_wishes (user_id, reasons, wishes) VALUES ('00000000-0000-0000-0000-00000000fb01', ARRAY['generic'], 'Always mention our pilot');

DO $$ BEGIN
  BEGIN INSERT INTO public.gee_answer_feedback (user_id, verdict, reasons) VALUES ('00000000-0000-0000-0000-00000000fb01', 'good', ARRAY['made_up']); RAISE EXCEPTION 'FAILED: unknown reason kept';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  unknown reason refused'; END;
  BEGIN INSERT INTO public.gee_answer_feedback (user_id, verdict) VALUES ('00000000-0000-0000-0000-00000000fb01', 'great'); RAISE EXCEPTION 'FAILED: unknown verdict kept';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  unknown verdict refused'; END;
  BEGIN INSERT INTO public.gee_answer_wishes (user_id, wishes) VALUES ('00000000-0000-0000-0000-00000000fb02', repeat('x', 601)); RAISE EXCEPTION 'FAILED: long wishes kept';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  wishes capped at 600 characters'; END;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000fb01', true), set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000fb01', 'role', 'authenticated')::text, true);
SELECT pg_temp.check((SELECT count(*) FROM public.gee_answer_feedback) = 1, 'founder sees only own feedback');
SELECT pg_temp.check((SELECT wishes FROM public.gee_answer_wishes) = 'Always mention our pilot', 'founder reads own wishes');
DO $$ BEGIN
  BEGIN INSERT INTO public.gee_answer_feedback (user_id, verdict) VALUES ('00000000-0000-0000-0000-00000000fb01', 'good'); RAISE EXCEPTION 'FAILED: browser wrote feedback';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  browser cannot write feedback'; END;
  BEGIN UPDATE public.gee_answer_wishes SET wishes = 'x'; RAISE EXCEPTION 'FAILED: browser wrote wishes';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  browser cannot write wishes'; END;
  BEGIN PERFORM public.admin_gee_answer_feedback(); RAISE EXCEPTION 'FAILED: founder read the admin summary';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'FAILED%' THEN RAISE; END IF; RAISE NOTICE 'ok  admin summary is admins only'; END;
END $$;
RESET ROLE;

-- an admin sees the counts and the notes (admins' own replies left out)
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-00000000fb0a', 'gee-fb-admin@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-00000000fb0a', 'admin');
INSERT INTO public.gee_answer_feedback (user_id, verdict, note) VALUES ('00000000-0000-0000-0000-00000000fb0a', 'poor', 'admin test');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000fb0a', true), set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000fb0a', 'role', 'authenticated')::text, true);
CREATE TEMP TABLE s AS SELECT public.admin_gee_answer_feedback() j;
SELECT pg_temp.check((SELECT (j ->> 'replies')::int >= 2 FROM s), 'replies counted');
SELECT pg_temp.check((SELECT (j -> 'reasons' ->> 'generic')::int >= 1 FROM s), 'reasons counted');
SELECT pg_temp.check((SELECT NOT (j::text LIKE '%admin test%') FROM s), 'admins left out');
SELECT pg_temp.check((SELECT j::text LIKE '%Always mention our pilot%' FROM s), 'notes listed');
RESET ROLE;
ROLLBACK;
\echo 'MyGee feedback tests passed'
