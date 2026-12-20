-- Market › Leads: rankings, vehicles folded into their fund, new leads, gone quiet,
-- concentration, grids, and who may call it.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

SELECT pg_temp.check(public.market_stage_group('Pre-Series A') = 'Seed' AND public.market_stage_group('Growth') = 'Series B+'
  AND public.market_stage_group(NULL) = 'Not stated' AND public.market_stage_group('Bridge') = 'Other', 'stage groups');

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000016c1', 'ld-investor@test.local'), ('00000000-0000-0000-0000-0000000016c2', 'ld-norole@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000016c1', 'investor') ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000016c2';

INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('ld-a', 'LD Alpha', 'SC', ARRAY['Fintech']), ('ld-b', 'LD Beta', 'SC', ARRAY['Agritech']), ('ld-c', 'LD Gamma', 'SC', ARRAY['Fintech']),
  ('ld-d', 'LD Delta', 'SC', ARRAY['Health']);
INSERT INTO public.investors (slug, name, hq_country) VALUES ('ld-big', 'LD Big Fund', 'KE'), ('ld-big-ii', 'LD Big Fund II', 'KE'),
  ('ld-small', 'LD Small VC', 'US'), ('ld-old', 'LD Old Capital', NULL), ('ld-new', 'LD New Ventures', NULL), ('ld-join', 'LD Joiner', NULL);
INSERT INTO public.investor_vehicles (vehicle_id, investor_id, label)
SELECT v.id, p.id, 'Fund II' FROM public.investors v, public.investors p WHERE v.slug = 'ld-big-ii' AND p.slug = 'ld-big';
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url, scope)
SELECT c.id, v.stage, v.amt, current_date - v.ago, 'published', 'https://ld.test/' || v.k, v.scope
  FROM (VALUES ('ld-a', 'a1', 'Seed', 1000000, 30, 'startup'), ('ld-b', 'b1', 'Series A', 6000000, 60, 'startup'),
               ('ld-c', 'c1', NULL, 3000000, 100, 'startup'), ('ld-d', 'd1', 'Seed', NULL, 200, 'startup'),
               ('ld-a', 'a0', 'Pre-Seed', 200000, 800, 'startup'), ('ld-b', 'b0', 'Pre-Seed', 150000, 900, 'startup'),
               ('ld-d', 'x1', 'Acquisition', 9000000, 20, 'exit')) v(slug, k, stage, amt, ago, scope)
  JOIN public.companies c ON c.slug = v.slug;
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, v.role FROM (VALUES ('a1', 'ld-big', 'lead'), ('a1', 'ld-big-ii', 'lead'), ('b1', 'ld-big-ii', 'lead'), ('c1', 'ld-small', 'lead'),
    ('d1', 'ld-new', 'lead'), ('d1', 'ld-join', 'participant'), ('a0', 'ld-old', 'lead'), ('b0', 'ld-old', 'lead'), ('x1', 'ld-big', 'lead')) v(k, slug, role)
  JOIN public.deals d ON d.source_url = 'https://ld.test/' || v.k JOIN public.investors i ON i.slug = v.slug;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000016c1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000016c1', true);
SELECT set_config('test.l', public.market_leads('{"country":"SC","exits":"only","from":"2000-01-01"}'::jsonb)::text, true);
SELECT pg_temp.check(NOT ((current_setting('test.l')::jsonb->'filters') ?| ARRAY['exits', 'from']), 'Leads ignores dates and exits');
SELECT pg_temp.check(current_setting('test.l')::jsonb->'ranking'->0->>'name' = 'LD Big Fund' AND (current_setting('test.l')::jsonb->'ranking'->0->>'rounds')::int = 2,
  'a fund''s vehicle counts as the fund, once per round; the exit it led is not a round');
SELECT pg_temp.check(NOT (current_setting('test.l')::jsonb->'ranking') @> '[{"name":"LD Joiner"}]' AND NOT (current_setting('test.l')::jsonb->'ranking') @> '[{"name":"LD Old Capital"}]',
  'only leads, only the last 12 months, in the ranking');
SELECT pg_temp.check((current_setting('test.l')::jsonb#>>'{tiles,leads}')::int = 3 AND (current_setting('test.l')::jsonb#>>'{tiles,rounds}')::int = 4
  AND (current_setting('test.l')::jsonb#>>'{tiles,with_lead}')::int = 4 AND (current_setting('test.l')::jsonb#>>'{tiles,top5_slots}')::int = 4,
  'tiles: funds that led, rounds with a lead, top 5 share');
SELECT pg_temp.check(current_setting('test.l')::jsonb->'gone_quiet'->0->>'name' = 'LD Old Capital' AND (current_setting('test.l')::jsonb->'gone_quiet'->0->>'rounds')::int = 2,
  'gone quiet: led before, nothing in 12 months');
SELECT pg_temp.check((current_setting('test.l')::jsonb->'new_leads') @> '[{"name":"LD New Ventures","company":"LD Delta"}]', 'new leads with their first round');
SELECT pg_temp.check(current_setting('test.l')::jsonb->'per_stage'->'Seed'->0->>'name' IS NOT NULL AND current_setting('test.l')::jsonb->'per_stage'->'Series A'->0->>'name' = 'LD Big Fund',
  'top leads per stage');
SELECT pg_temp.check(current_setting('test.l')::jsonb->'by_country'->'columns'->0->>'key' = 'SC' AND current_setting('test.l')::jsonb->'by_country'->'rows'->0->'cells'->>0 = '2',
  'funds × countries grid');
SELECT pg_temp.check((SELECT sum(coalesce((q->'lead'->>'African lead')::int, 0)) = 2 AND sum(coalesce((q->'lead'->>'Foreign lead')::int, 0)) = 1
  FROM jsonb_array_elements(current_setting('test.l')::jsonb->'quarters') q), 'lead base per quarter');
SELECT pg_temp.check(jsonb_array_length(current_setting('test.l')::jsonb->'sizes'->0->'amounts') = 2 AND (current_setting('test.l')::jsonb#>>'{fill,base_known}')::int = 3,
  'round sizes per fund and how complete the lead data is');
SELECT pg_temp.check((public.market_leads('{"country":"SC","stage":"Series A"}'::jsonb)#>>'{tiles,rounds}')::int = 1, 'a stage filter narrows the tab');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000016c2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000016c2', true);
DO $$ BEGIN
  BEGIN PERFORM public.market_leads('{}'::jsonb); RAISE EXCEPTION 'FAILED: leads without a role';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  Leads needs an account with a role'; END;
END $$;
RESET ROLE;
ROLLBACK;
