-- Founder DNA v3: blind-spot to-dos (dna_fixes) and the readiness weights.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
CREATE FUNCTION pg_temp.refused(stmt text, name text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE passed boolean := false;
BEGIN
  BEGIN EXECUTE stmt; passed := true; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'ok  % (refused: %)', name, SQLERRM; END;
  IF passed THEN RAISE EXCEPTION 'FAILED: % (was allowed)', name; END IF;
END $$;
CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text), pg_temp.refused(text, text), pg_temp.act_as(uuid) TO authenticated;

-- ── Fixtures, as the server would write them ─────────────────────────────────
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000e1', 'e1@test.local'), ('00000000-0000-0000-0000-0000000000e2', 'e2@test.local');
INSERT INTO public.founder_profiles (user_id) VALUES ('00000000-0000-0000-0000-0000000000e1');
INSERT INTO public.agent0_sessions (id, user_id, email, status) VALUES ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000000e1', 'e1@test.local', 'completed');
INSERT INTO public.dna_fixes (user_id, session_id, idx, text) VALUES
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000aa01', 0, 'Talk to 10 shop owners this week'),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000aa01', 1, 'Write down who builds the app');

-- ── The founder ticks their own to-dos, and can do nothing else ──────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.dna_fixes), 'founder sees their own fixes');
UPDATE public.dna_fixes SET done_at = now() WHERE idx = 0;
SELECT pg_temp.check((SELECT done_at IS NOT NULL FROM public.dna_fixes WHERE idx = 0), 'founder can tick a fix');
SELECT pg_temp.refused($$UPDATE public.dna_fixes SET text = 'Done everything' WHERE idx = 1$$, 'founder cannot rewrite a fix');
SELECT pg_temp.refused($$INSERT INTO public.dna_fixes (user_id, session_id, idx, text) VALUES ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000aa01', 5, 'mine')$$, 'founder cannot add fixes');
SELECT pg_temp.refused($$DELETE FROM public.dna_fixes$$, 'founder cannot delete fixes');

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.dna_fixes), 'another founder sees none of them');
UPDATE public.dna_fixes SET done_at = now() WHERE idx = 1;
RESET ROLE;
SELECT pg_temp.check((SELECT done_at IS NULL FROM public.dna_fixes WHERE idx = 1), 'another founder cannot tick them');

-- ── Readiness: Founder DNA counts 20 of 100 ──────────────────────────────────
INSERT INTO public.agent0_reports (session_id, archetype, score, report_data)
  VALUES ('00000000-0000-0000-0000-00000000aa01', 'The Hustler', 50, '{"version": 3, "readiness_score": 50}');
SELECT pg_temp.check((SELECT readiness_score = 10 FROM public.founder_profiles WHERE user_id = '00000000-0000-0000-0000-0000000000e1'),
  'a Founder DNA score of 50 adds 10 (50% of 20)');
SELECT pg_temp.check((SELECT tgenabled = 'O' FROM pg_trigger WHERE tgname = 'founder_profiles_readiness_history'),
  'the score history trigger is back on after the quiet recompute');

-- Deleting the account removes the to-dos.
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000000e1';
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.dna_fixes), 'deleting the account removes its fixes');

ROLLBACK;
