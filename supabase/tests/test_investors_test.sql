-- Test investor accounts: each type gets a usable thesis of its kind and a Home that loads;
-- they can't contact founders or claim funds; real accounts can't be turned into one.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
CREATE FUNCTION pg_temp.as_user(_u text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', _u, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', _u, true) $$;

INSERT INTO auth.users (id, email) SELECT ('00000000-0000-0000-0000-00000000250' || n)::uuid, 'ti-' || n || '@test.local' FROM generate_series(1, 7) n;
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000025a1', 'ti-admin@test.local'), ('00000000-0000-0000-0000-0000000025a2', 'ti-real@test.local'),
  ('00000000-0000-0000-0000-0000000025a3', 'ti-founder@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000025a1', 'admin'), ('00000000-0000-0000-0000-0000000025a3', 'founder') ON CONFLICT DO NOTHING;
INSERT INTO public.investor_profiles (user_id, full_name, verified) VALUES ('00000000-0000-0000-0000-0000000025a2', 'Real Investor', true);

SELECT public.admin_test_investor_setup(('00000000-0000-0000-0000-00000000250' || n)::uuid, t, '00000000-0000-0000-0000-0000000025a1')
  FROM unnest(ARRAY['VC', 'Angel', 'DFI', 'Family Office', 'Accelerator', 'Corporate', 'Impact fund']) WITH ORDINALITY x(t, n);
SELECT pg_temp.check((SELECT string_agg(public.thesis_terms_of(t.user_id)->>'kind', ',' ORDER BY t.user_id) FROM public.test_accounts t WHERE t.user_id::text LIKE '00000000-0000-0000-0000-00000000250%')
  = 'vc,angel,dfi,family_office,accelerator,cvc,impact_fund', 'each type reads as its kind');
SELECT pg_temp.check((SELECT bool_and(public.thesis_usable(public.thesis_terms_of(user_id))) FROM public.test_accounts WHERE user_id::text LIKE '00000000-0000-0000-0000-00000000250%'), 'every preset is a usable thesis');
SELECT pg_temp.check((SELECT count(*) FROM public.investor_profiles WHERE user_id::text LIKE '00000000-0000-0000-0000-00000000250%' AND verified) = 7
  AND (SELECT count(*) FROM public.user_roles WHERE user_id::text LIKE '00000000-0000-0000-0000-00000000250%' AND role = 'investor') = 7
  AND (SELECT count(*) FROM public.analytics_excluded WHERE user_id::text LIKE '00000000-0000-0000-0000-00000000250%') = 7, 'verified investors, left out of analytics');
SELECT pg_temp.check(public.thesis_terms_of('00000000-0000-0000-0000-000000002501')->'stage_labels' = '["Seed", "Series A"]'::jsonb, 'VC preset uses precise stages');
SELECT pg_temp.check(public.thesis_terms_of('00000000-0000-0000-0000-000000002506')->'keywords' ? 'payments', 'corporate preset has strategic words');
DO $$ BEGIN PERFORM public.admin_test_investor_setup('00000000-0000-0000-0000-0000000025a2', 'VC', NULL); RAISE EXCEPTION 'FAILED: a real investor became a test account';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'ok  real accounts are never turned into test accounts'; END $$;
DO $$ BEGIN PERFORM public.admin_test_investor_setup('00000000-0000-0000-0000-000000002501', 'Pirate', NULL); RAISE EXCEPTION 'FAILED: odd type';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'ok  only known types'; END $$;

-- Never reach founders or funds
DO $$ BEGIN INSERT INTO public.intro_requests (investor_user_id, founder_user_id, note) VALUES ('00000000-0000-0000-0000-000000002501', '00000000-0000-0000-0000-0000000025a3', 'Hello, a test note here');
  RAISE EXCEPTION 'FAILED: test account reached a founder';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  test accounts can''t contact founders'; END $$;
INSERT INTO public.investors (slug, name) VALUES ('ti-fund', 'TI Fund');
DO $$ BEGIN UPDATE public.investors SET claimed_by = '00000000-0000-0000-0000-000000002501' WHERE slug = 'ti-fund'; RAISE EXCEPTION 'FAILED: test account claimed a fund';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  test accounts can''t claim a fund'; END $$;

-- Each Home loads
SET LOCAL ROLE authenticated;
DO $$ DECLARE n int; f jsonb; BEGIN
  FOR n IN 1..7 LOOP
    PERFORM pg_temp.as_user('00000000-0000-0000-0000-00000000250' || n);
    f := public.investor_fits(0);
    IF NOT (f->>'has_thesis')::boolean THEN RAISE EXCEPTION 'FAILED: home %', n; END IF;
  END LOOP;
  RAISE NOTICE 'ok  every type''s Home loads with its thesis';
END $$;
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000002502');
SELECT pg_temp.check(public.investor_fits(0) ? 'early', 'angel Home has small and early rounds');
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000002503');
SELECT pg_temp.check(public.investor_fits(0) ?& ARRAY['dfi_rounds', 'fund_closes'], 'DFI Home has DFI rounds and new funds');
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000002506');
SELECT pg_temp.check(public.investor_fits(0) ? 'strategic', 'corporate Home has companies matching its words');

-- Who sees the list
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000002501');
DO $$ BEGIN PERFORM public.admin_test_accounts(); RAISE EXCEPTION 'FAILED: non-admin listed test accounts';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only admins list test accounts'; END $$;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000025a1');
SELECT pg_temp.check(jsonb_array_length(public.admin_test_accounts()) >= 7, 'admins list test accounts');
RESET ROLE;
ROLLBACK;
