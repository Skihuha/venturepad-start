-- Every user's goal: own row only, keys and practice slots checked, server dates.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text) TO authenticated;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-00000000b001', 'ug-a@test.local'),
  ('00000000-0000-0000-0000-00000000b002', 'ug-b@test.local');
INSERT INTO public.user_goals (user_id, audience, goal) VALUES ('00000000-0000-0000-0000-00000000b002', 'advisor', 'review_work');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000b001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000b001', true);

INSERT INTO public.user_goals (user_id, audience, goal, stage, practice_days, practice_time, created_at)
  VALUES ('00000000-0000-0000-0000-00000000b001', 'investor', 'find_deals', 'vc', '{1,3,5}', '08:30', '2000-01-01');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.user_goals), 'a user sees only their own goal');
SELECT pg_temp.check((SELECT created_at > '2001-01-01' FROM public.user_goals), 'dates come from the server');
UPDATE public.user_goals SET audience = 'accelerator', goal = 'find_startups' WHERE true;
SELECT pg_temp.check((SELECT audience = 'accelerator' FROM public.user_goals), 'a user can change their goal');

DO $$ BEGIN
  BEGIN
    INSERT INTO public.user_goals (user_id, audience, goal) VALUES ('00000000-0000-0000-0000-00000000b002', 'investor', 'x_y');
    RAISE EXCEPTION 'FAILED: wrote another user''s goal';
  EXCEPTION WHEN unique_violation OR insufficient_privilege THEN RAISE NOTICE 'ok  cannot write another user''s goal'; END;
  BEGIN
    UPDATE public.user_goals SET audience = 'admin' WHERE true;
    RAISE EXCEPTION 'FAILED: unknown audience accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  audiences are checked'; END;
  BEGIN
    UPDATE public.user_goals SET practice_days = '{1,9}' WHERE true;
    RAISE EXCEPTION 'FAILED: day 9 accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  practice days are checked'; END;
  BEGIN
    UPDATE public.user_goals SET practice_time = '25:00' WHERE true;
    RAISE EXCEPTION 'FAILED: 25:00 accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  practice time is checked'; END;
  BEGIN
    PERFORM * FROM public.admin_goal_mix();
    RAISE EXCEPTION 'FAILED: a user read the goal mix';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the goal mix is for admins only'; END;
END $$;

INSERT INTO public.founder_goals (user_id, goal, practice_days, practice_time) VALUES ('00000000-0000-0000-0000-00000000b001', 'meeting', '{1,3,5}', '19:00');
SELECT pg_temp.check((SELECT practice_days = '{1,3,5}'::smallint[] FROM public.founder_goals), 'founders save a Pitch Simulator practice slot');
DO $$ BEGIN
  UPDATE public.founder_goals SET practice_time = '7pm' WHERE true;
  RAISE EXCEPTION 'FAILED: 7pm accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  founder practice time is checked'; END $$;
RESET ROLE;
SELECT pg_temp.check((SELECT goal = 'review_work' FROM public.user_goals WHERE user_id = '00000000-0000-0000-0000-00000000b002'), 'another user''s goal is untouched');

SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM 1 FROM public.user_goals;
  RAISE EXCEPTION 'FAILED: visitors read goals';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  visitors cannot read goals'; END $$;
RESET ROLE;
ROLLBACK;
\echo 'User goal tests passed'
