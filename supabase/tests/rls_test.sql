-- Database rule tests (audit: "tests give false confidence").
-- Run against a fresh database with every migration applied:
--   supabase/tests/run.sh
-- Each check raises an error with its name when a rule is broken, so the run
-- stops at the first failure. Everything happens in one transaction that is
-- rolled back at the end.
\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF;
  RAISE NOTICE 'ok  %', name;
END $$;

-- Runs a statement that the rules must refuse.
CREATE FUNCTION pg_temp.refused(stmt text, name text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE passed boolean := false;
BEGIN
  BEGIN
    EXECUTE stmt;
    passed := true;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'ok  % (refused: %)', name, SQLERRM;
  END;
  IF passed THEN RAISE EXCEPTION 'FAILED: % (was allowed)', name; END IF;
END $$;

-- Who is calling: a signed-in user (uuid), or anon (NULL).
CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  PERFORM set_config('request.jwt.claims', CASE WHEN uid IS NULL THEN '{"role":"anon"}' ELSE json_build_object('sub', uid, 'role', 'authenticated')::text END, true);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text), pg_temp.refused(text, text), pg_temp.act_as(uuid) TO anon, authenticated;

-- ── Fixtures (as the database owner) ─────────────────────────────────────────
INSERT INTO auth.users (id, email, created_at) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'founder-a@test.local', now()),
  ('00000000-0000-0000-0000-0000000000b2', 'founder-b@test.local', now()),
  ('00000000-0000-0000-0000-0000000000c3', 'advisor@test.local', now()),
  ('00000000-0000-0000-0000-0000000000d4', 'admin@test.local', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'founder'),
  ('00000000-0000-0000-0000-0000000000b2', 'founder'),
  ('00000000-0000-0000-0000-0000000000c3', 'advisor'),
  ('00000000-0000-0000-0000-0000000000d4', 'admin')
ON CONFLICT DO NOTHING;
INSERT INTO public.founder_profiles (id, user_id, readiness_score) VALUES
  ('00000000-0000-0000-0000-00000000f0a1', '00000000-0000-0000-0000-0000000000a1', 10),
  ('00000000-0000-0000-0000-00000000f0b2', '00000000-0000-0000-0000-0000000000b2', 20);
INSERT INTO public.advisor_profiles (id, user_id, full_name, verified, avg_rating, jobs_completed) VALUES
  ('00000000-0000-0000-0000-00000000adc3', '00000000-0000-0000-0000-0000000000c3', 'Test Advisor', false, 3, 1);
INSERT INTO public.advisor_requests (id, user_id, founder_id, advisor_id, service_type, status, payment_status) VALUES
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000f0a1',
   '00000000-0000-0000-0000-00000000adc3', 'Deck review', 'accepted', 'pending');
INSERT INTO public.agent0_sessions (id, user_id, email, status, created_at) VALUES
  ('00000000-0000-0000-0000-0000000000f1', NULL, 'guest@test.local', 'completed', now()),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'founder-a@test.local', 'completed', now());

SET LOCAL ROLE authenticated;

-- ── #1 / #36: nobody writes their own score, badge, rating or counts ─────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
UPDATE public.founder_profiles SET readiness_score = 99 WHERE user_id = auth.uid();
SELECT pg_temp.check((SELECT readiness_score = 10 FROM public.founder_profiles WHERE user_id = auth.uid()), 'founder cannot raise own readiness score');
UPDATE public.founder_profiles SET visible_to_investors = true WHERE user_id = auth.uid();
SELECT pg_temp.check((SELECT visible_to_investors FROM public.founder_profiles WHERE user_id = auth.uid()), 'founder can still change own visibility');

SELECT pg_temp.check((SELECT count(*) = 0 FROM public.founder_profiles WHERE user_id = '00000000-0000-0000-0000-0000000000b2'), 'founder cannot read another founder profile');
UPDATE public.founder_profiles SET visible_to_investors = true WHERE user_id = '00000000-0000-0000-0000-0000000000b2';
RESET ROLE;
SELECT pg_temp.check((SELECT coalesce(visible_to_investors, false) = false FROM public.founder_profiles WHERE user_id = '00000000-0000-0000-0000-0000000000b2'), 'founder cannot change another founder profile');
SET LOCAL ROLE authenticated;

-- money fields on an advisor job
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.refused($$UPDATE public.advisor_requests SET payment_status = 'held' WHERE id = '00000000-0000-0000-0000-0000000000e1'$$,
  'founder cannot mark an advisor job paid');
UPDATE public.advisor_requests SET status = 'completed', price_usd = 1, max_revisions = 99,
  vault_file_ids = '["00000000-0000-0000-0000-000000000123"]'::jsonb
  WHERE id = '00000000-0000-0000-0000-0000000000e1';
SELECT pg_temp.check((SELECT payment_status = 'pending' AND status = 'accepted' AND coalesce(max_revisions, 2) = 2
  FROM public.advisor_requests WHERE id = '00000000-0000-0000-0000-0000000000e1'), 'founder cannot mark an advisor job finished');
SELECT pg_temp.check((SELECT jsonb_array_length(vault_file_ids) = 1 FROM public.advisor_requests WHERE id = '00000000-0000-0000-0000-0000000000e1'), 'founder can still share files with the advisor');

INSERT INTO public.advisor_requests (id, user_id, advisor_id, service_type, status, payment_status)
  VALUES ('00000000-0000-0000-0000-0000000000e2', auth.uid(), '00000000-0000-0000-0000-00000000adc3', 'Review', 'completed', 'held');
SELECT pg_temp.check((SELECT status = 'pending' AND payment_status = 'unpaid' FROM public.advisor_requests WHERE id = '00000000-0000-0000-0000-0000000000e2'),
  'a new advisor request always starts unpaid and pending');

SELECT pg_temp.refused($$INSERT INTO public.advisor_reviews (request_id, founder_id, rating) VALUES
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000f0a1', 1)$$, 'no review before the job is finished');

-- advisor's own badge, rating and job count
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
UPDATE public.advisor_profiles SET verified = true, avg_rating = 5, jobs_completed = 500, bio = 'Updated' WHERE user_id = auth.uid();
SELECT pg_temp.check((SELECT verified = false AND avg_rating = 3 AND jobs_completed = 1 AND bio = 'Updated'
  FROM public.advisor_profiles WHERE user_id = auth.uid()), 'advisor cannot verify self or set own rating');

INSERT INTO public.articles (id, title, posted_by_user_id, is_featured, views_count, likes_count)
  VALUES ('00000000-0000-0000-0000-0000000000aa', 'Raising in Nairobi', auth.uid(), true, 5000, 900);
SELECT pg_temp.check((SELECT NOT is_featured AND views_count = 0 AND likes_count = 0 FROM public.articles WHERE id = '00000000-0000-0000-0000-0000000000aa'),
  'advisor cannot feature own article or set its counts');

-- admin still can
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
UPDATE public.advisor_profiles SET verified = true WHERE id = '00000000-0000-0000-0000-00000000adc3';
SELECT pg_temp.check((SELECT verified FROM public.advisor_profiles WHERE id = '00000000-0000-0000-0000-00000000adc3'), 'admin can verify an advisor');

-- ── Simulator: browser cannot write sessions or reports ─────────────────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.refused($$INSERT INTO public.simulation_sessions (user_id, status, overall_score) VALUES (auth.uid(), 'completed', 100)$$,
  'founder cannot create a finished simulation');
SELECT pg_temp.refused($$INSERT INTO public.simulation_reports (session_id, user_id, score) VALUES (gen_random_uuid(), auth.uid(), 100)$$,
  'founder cannot write a simulation report');

-- ── #18: guest Founder DNA sessions are private ─────────────────────────────
RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.act_as(NULL);
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.agent0_sessions), 'anon cannot list Founder DNA sessions (a guest row exists)');
SELECT pg_temp.refused($$INSERT INTO public.agent0_sessions (email, status) VALUES ('x@test.local', 'completed')$$, 'anon cannot create Founder DNA sessions');
SELECT pg_temp.refused($$SELECT public.my_readiness()$$, 'anon cannot call my_readiness');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.agent0_sessions), 'founder sees only own Founder DNA session (not guests)');
UPDATE public.agent0_sessions SET user_id = auth.uid() WHERE id = '00000000-0000-0000-0000-0000000000f1';
RESET ROLE;
SELECT pg_temp.check((SELECT user_id IS NULL FROM public.agent0_sessions WHERE id = '00000000-0000-0000-0000-0000000000f1'), 'founder cannot claim a guest session');
SET LOCAL ROLE authenticated;
SELECT pg_temp.refused($$SELECT public.compute_readiness(auth.uid())$$, 'compute_readiness is not callable from the browser');

-- ── Readiness is worked out by the database ──────────────────────────────────
RESET ROLE;
INSERT INTO public.deck_reviews (user_id, status, health) VALUES ('00000000-0000-0000-0000-0000000000a1', 'done', 80);
SELECT pg_temp.check((SELECT readiness_score = 32 FROM public.founder_profiles WHERE user_id = '00000000-0000-0000-0000-0000000000a1'),
  'a finished deck review sets readiness (80% of 40 = 32)');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.check((SELECT (public.my_readiness() ->> 'overall')::numeric = 32), 'my_readiness returns the same score');

-- ── Money: users cannot touch passes, payments or balances ──────────────────
SELECT pg_temp.refused($$INSERT INTO public.billing_passes (user_id, product_id, ends_at) SELECT auth.uid(), id, now() + interval '30 days' FROM public.billing_products LIMIT 1$$,
  'founder cannot grant self a package');
SELECT pg_temp.refused($$SELECT public.sim_spend_credits(auth.uid(), 'simulation', -100)$$, 'founder cannot call the credit functions');
SELECT pg_temp.refused($$SELECT public.billing_take(auth.uid(), 'investor')$$, 'founder cannot take allowance directly');
SELECT pg_temp.refused($$INSERT INTO public.user_roles (user_id, role) VALUES (auth.uid(), 'admin')$$, 'founder cannot make self admin');
SELECT pg_temp.refused($$SELECT public.admin_set_user_role(auth.uid(), 'admin')$$, 'founder cannot call admin_set_user_role');

-- ── Investor contacts in listings are not readable from the browser ─────────
RESET ROLE;
INSERT INTO public.investor_listings (name, organization, contact_name, contact_email, status, ai_verified)
VALUES ('Test Partner', 'Test Fund', 'Test Person', 'partner@fund.test', 'open', true);
SET LOCAL ROLE anon;
SELECT pg_temp.act_as(NULL);
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.investor_listings), 'visitors cannot read investor listings');
SELECT pg_temp.refused($$SELECT * FROM public.simulation_personas(5)$$, 'visitors cannot call simulation_personas');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.investor_listings), 'founders cannot read investor listings (contact emails)');
SELECT pg_temp.check((SELECT count(*) >= 1 FROM public.simulation_personas(5) WHERE organization = 'Test Fund'), 'founders get simulator personas');
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.simulation_personas(5) p
  WHERE to_jsonb(p) ?| array['contact_email', 'linkedin_url', 'phone']), 'simulation_personas returns no contact details');

RESET ROLE;
ROLLBACK;
\echo 'All database rule tests passed'
