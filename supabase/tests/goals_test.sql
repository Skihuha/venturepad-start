-- Founder goals: each founder reads and writes only their own row; keys are
-- checked; dates come from the server; only admins see the goal mix.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text) TO authenticated;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-00000000a001', 'goal-a@test.local'),
  ('00000000-0000-0000-0000-00000000a002', 'goal-b@test.local');
INSERT INTO public.founder_goals (user_id, goal, win_30d, heard_from)
  VALUES ('00000000-0000-0000-0000-00000000a002', 'grant', 'shortlist_calls', 'linkedin');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000a001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000a001', true);

INSERT INTO public.founder_goals (user_id, goal, goal_text, win_30d, raising_status, heard_from, created_at, updated_at)
  VALUES ('00000000-0000-0000-0000-00000000a001', 'termsheet', 'Got a SAFE from an angel', 'understand_terms', 'term_sheet', 'friend', '2000-01-01', '2000-01-01');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.founder_goals), 'a founder sees only their own goal');
SELECT pg_temp.check((SELECT created_at > '2001-01-01' AND updated_at > '2001-01-01' FROM public.founder_goals), 'dates come from the server');
UPDATE public.founder_goals SET goal = 'raise_first', win_30d = 'first_meetings' WHERE true;
SELECT pg_temp.check((SELECT goal = 'raise_first' FROM public.founder_goals), 'a founder can change their goal');

DO $$ BEGIN
  BEGIN
    INSERT INTO public.founder_goals (user_id, goal) VALUES ('00000000-0000-0000-0000-00000000a002', 'deck');
    RAISE EXCEPTION 'FAILED: wrote another founder''s goal';
  EXCEPTION WHEN unique_violation OR insufficient_privilege THEN RAISE NOTICE 'ok  cannot write another founder''s goal'; END;
  BEGIN
    UPDATE public.founder_goals SET goal = 'get_rich' WHERE true;
    RAISE EXCEPTION 'FAILED: unknown goal accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  unknown goals are refused'; END;
  BEGIN
    UPDATE public.founder_goals SET heard_from = 'Robert''); DROP' WHERE true;
    RAISE EXCEPTION 'FAILED: odd source key accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  source keys are checked'; END;
  BEGIN
    PERFORM * FROM public.admin_goal_mix();
    RAISE EXCEPTION 'FAILED: a founder read the goal mix';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the goal mix is for admins only'; END;
END $$;
UPDATE public.founder_goals SET goal = 'deck' WHERE user_id = '00000000-0000-0000-0000-00000000a002';
RESET ROLE;
SELECT pg_temp.check((SELECT goal = 'grant' FROM public.founder_goals WHERE user_id = '00000000-0000-0000-0000-00000000a002'), 'another founder''s goal is untouched');

SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM 1 FROM public.founder_goals;
  RAISE EXCEPTION 'FAILED: visitors read goals';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  visitors cannot read goals'; END $$;
RESET ROLE;
ROLLBACK;
\echo 'Goal tests passed'
