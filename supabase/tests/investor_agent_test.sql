-- Investor Agent v2 and the investor side: notes and intro requests are written only by
-- the server, founders see only their own rows, the Market Signals count has no
-- readiness bar, and candidates count each company once.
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
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text), pg_temp.refused(text, text), pg_temp.act_as(uuid) TO authenticated;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000001a1', 'f1@test.local'),
  ('00000000-0000-0000-0000-0000000001a2', 'f2@test.local'),
  ('00000000-0000-0000-0000-0000000001b1', 'inv@test.local');
INSERT INTO public.investors (id, slug, name, investor_type, countries_focus, sectors_focus) VALUES
  ('00000000-0000-0000-0000-00000000aa01', 'test-fund', 'Test Fund', 'vc', '{KE}', '{fintech}');
INSERT INTO public.companies (id, slug, name, hq_country, sectors) VALUES
  ('00000000-0000-0000-0000-00000000cc01', 'pay-ke', 'PayKe', 'KE', '{fintech}'),
  ('00000000-0000-0000-0000-00000000cc02', 'pay-ke-ltd', 'PayKe Ltd', 'KE', '{fintech}'),
  ('00000000-0000-0000-0000-00000000cc03', 'farm-ke', 'FarmKe', 'KE', '{agritech}');
INSERT INTO public.investor_portfolio (investor_id, company_id) VALUES
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000cc01'),
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000cc02'),
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-00000000cc03');
INSERT INTO public.investor_agent_notes (user_id, investor_id, status) VALUES
  ('00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-00000000aa01', 'contacted'),
  ('00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-00000000aa01', 'meeting');
INSERT INTO public.intro_requests (investor_user_id, founder_user_id, note) VALUES
  ('00000000-0000-0000-0000-0000000001b1', '00000000-0000-0000-0000-0000000001a1', 'We back fintech in Kenya at seed.');

-- Candidates: "PayKe" and "PayKe Ltd" are one company
SELECT pg_temp.check((SELECT port_total = 2 AND port_sector = 1 FROM public.investor_agent_candidates(
  '{%fintech%}', '{}', '{%seed%}', 'KE', '{KE}', '{KE,NG}', '{vc}', '{}', '\y(?:fintech|payment)', '', '\y(?:kenya)', '\y(?:africa|kenya)', '2023-01-01')
  WHERE id = '00000000-0000-0000-0000-00000000aa01'), 'candidates count a company listed twice once');
UPDATE public.investors SET open_to_pitches = false WHERE id = '00000000-0000-0000-0000-00000000aa01';
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.investor_agent_candidates(
  '{%fintech%}', '{}', '{%seed%}', 'KE', '{KE}', '{KE,NG}', '{vc}', '{}', '\y(?:fintech|payment)', '', '\y(?:kenya)', '\y(?:africa|kenya)', '2023-01-01') WHERE id = '00000000-0000-0000-0000-00000000aa01'), 'a fund closed to pitches is never suggested');

-- Market Signals counts every opted-in founder, whatever their readiness
INSERT INTO public.founder_profiles (user_id, full_name, sector, stage, visible_to_investors) VALUES
  ('00000000-0000-0000-0000-0000000001a2', 'Founder Two', 'Fintech', 'mvp', true)
  ON CONFLICT (user_id) DO UPDATE SET sector = 'Fintech', stage = 'mvp', visible_to_investors = true;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000001a1');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.investor_agent_notes), 'a founder reads only their own investor notes');
SELECT pg_temp.refused($$INSERT INTO public.investor_agent_notes (user_id, investor_id, status) VALUES (auth.uid(), '00000000-0000-0000-0000-00000000aa01', 'meeting')$$, 'the browser cannot write investor notes');
SELECT pg_temp.refused($$UPDATE public.investor_agent_notes SET status = 'meeting' RETURNING id$$, 'the browser cannot change an outcome');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.intro_requests), 'a founder sees intro requests sent to them');
SELECT pg_temp.refused($$UPDATE public.intro_requests SET status = 'accepted' RETURNING id$$, 'the browser cannot accept a request directly');
SELECT pg_temp.refused($$SELECT * FROM public.investor_agent_candidates('{}', '{}', '{}', '', '{}', '{}', '{vc}', '{}', '', '', '', '', NULL)$$, 'the browser cannot call the candidate search');
SELECT pg_temp.refused($$SELECT * FROM public.investor_sector_map('x', '', '', '', '{}', '{}', '', '2020-01-01')$$, 'the browser cannot call the sector map');
SELECT pg_temp.refused($$SELECT * FROM public.investor_company_pairs()$$, 'the browser cannot list investor-company pairs');
SELECT pg_temp.refused($$SELECT * FROM public.investor_data_queue(5)$$, 'the browser cannot read the data-drive queue');
SELECT pg_temp.check((SELECT founders >= 1 FROM public.investor_ready_founders() WHERE sector = 'Fintech' AND stage = 'mvp'), 'opted-in founders are counted without a readiness bar');

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000001b1');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.intro_requests), 'an investor cannot read requests directly (no early reveal)');
SELECT pg_temp.refused($$INSERT INTO public.intro_requests (investor_user_id, founder_user_id, note) VALUES (auth.uid(), '00000000-0000-0000-0000-0000000001a2', 'Hello there, let us talk.')$$, 'an investor cannot write a request around the weekly limit');
ROLLBACK;
