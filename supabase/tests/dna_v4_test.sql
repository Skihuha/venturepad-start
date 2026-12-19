-- Founder DNA v4: trait scores and ratings are server-written; founders read their own.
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

-- ── Fixtures, as the founder-dna function writes them ────────────────────────
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000f1', 'f1@test.local'), ('00000000-0000-0000-0000-0000000000f2', 'f2@test.local');
INSERT INTO public.founder_profiles (user_id) VALUES ('00000000-0000-0000-0000-0000000000f1');
INSERT INTO public.agent0_sessions (id, user_id, email, status, bank_version, context)
  VALUES ('00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-0000000000f1', 'f1@test.local', 'completed', 4, '{"stage": "building", "proof": "feedback", "raise": "soon"}');
INSERT INTO public.agent0_answers (session_id, question_id, question_key, choice_id, shown_order)
  VALUES ('00000000-0000-0000-0000-00000000bb01', 101, 'wedding', 'b', 2);
INSERT INTO public.dna_traits (user_id, session_id, trait, score, confidence) VALUES
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000bb01', 'energy', 62, 'high'),
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000bb01', 'conviction', -40, 'medium');
INSERT INTO public.dna_ratings (session_id, user_id, rating) VALUES ('00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-0000000000f1', 5);
INSERT INTO public.dna_fixes (user_id, session_id, idx, text, trait, tool)
  VALUES ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000bb01', 0, 'Add a product slide', 'energy', 'deck');

SELECT pg_temp.refused($$INSERT INTO public.dna_traits (user_id, session_id, trait, score, confidence) VALUES ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000bb01', 'luck', 10, 'low')$$, 'only the six traits');
SELECT pg_temp.refused($$INSERT INTO public.dna_traits (user_id, session_id, trait, score, confidence) VALUES ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000bb01', 'risk', 150, 'low')$$, 'scores stay within -100..100');
SELECT pg_temp.refused($$INSERT INTO public.dna_ratings (session_id, user_id, rating) VALUES ('00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-0000000000f1', 9)$$, 'ratings are 1..5');

-- ── The founder reads, and can write nothing ──────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.dna_traits), 'founder reads their own traits');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.dna_ratings), 'founder reads their own rating');
SELECT pg_temp.check((SELECT trait = 'energy' AND tool = 'deck' FROM public.dna_fixes), 'founder reads where a to-do came from');
SELECT pg_temp.refused($$INSERT INTO public.dna_traits (user_id, session_id, trait, score, confidence) VALUES ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000bb01', 'risk', 90, 'high')$$, 'founder cannot add a trait score');
SELECT pg_temp.refused($$UPDATE public.dna_traits SET score = 100$$, 'founder cannot change a trait score');
SELECT pg_temp.refused($$DELETE FROM public.dna_traits$$, 'founder cannot delete trait scores');
SELECT pg_temp.refused($$UPDATE public.dna_ratings SET rating = 1$$, 'founder cannot change a rating directly');
SELECT pg_temp.refused($$UPDATE public.dna_fixes SET trait = 'risk'$$, 'founder cannot change a to-do''s trait');
SELECT pg_temp.refused($$SELECT public.admin_dna_quality(28)$$, 'only admins see DNA quality');
SELECT pg_temp.refused($$SELECT public.admin_set_setting('dna_v4_share', '100')$$, 'only admins change the v4 share');

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.dna_traits), 'another founder sees no traits');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.dna_ratings), 'another founder sees no ratings');
RESET ROLE;

-- ── The setting, and its bounds ──────────────────────────────────────────────
SELECT pg_temp.check((SELECT value = '50'::jsonb FROM public.app_settings WHERE key = 'dna_v4_share'), 'v4 starts with half of new visitors');

-- Deleting the account removes traits and ratings.
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000000f1';
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.dna_traits), 'deleting the account removes traits');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.dna_ratings), 'deleting the account removes ratings');

ROLLBACK;
