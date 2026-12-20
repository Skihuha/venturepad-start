-- Market for investors: months by stage for Funding trends, and the market-wide co-investor
-- view (pairs, most connected funds, lead → follower grid), and who may call them.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000018d1', 'iv-investor@test.local'),
  ('00000000-0000-0000-0000-0000000018d2', 'iv-founder@test.local'), ('00000000-0000-0000-0000-0000000018d3', 'iv-norole@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000018d1', 'investor'), ('00000000-0000-0000-0000-0000000018d2', 'founder') ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000018d3';

INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('iv-a', 'IV Alpha', 'SY', ARRAY['Fintech']), ('iv-b', 'IV Beta', 'SY', ARRAY['Fintech']), ('iv-c', 'IV Gamma', 'SY', ARRAY['Health']), ('iv-d', 'IV Delta', 'SY', ARRAY['Health']);
INSERT INTO public.investors (slug, name, hq_country) VALUES ('iv-me', 'IV Home Fund', 'KE'), ('iv-me-ii', 'IV Home Fund II', 'KE'),
  ('iv-p1', 'IV Partner One', 'US'), ('iv-p2', 'IV Partner Two', 'NG'), ('iv-p3', 'IV Partner Three', NULL);
INSERT INTO public.investor_vehicles (vehicle_id, investor_id, label)
SELECT v.id, p.id, 'Fund II' FROM public.investors v, public.investors p WHERE v.slug = 'iv-me-ii' AND p.slug = 'iv-me';
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url, scope)
SELECT c.id, v.stage, 1000000, current_date - v.ago, 'published', 'https://iv.test/' || v.k, v.scope
  FROM (VALUES ('iv-a', 'a', 'Seed', 30, 'startup'), ('iv-b', 'b', 'Series A', 90, 'startup'), ('iv-c', 'c', 'Seed', 400, 'startup'),
               ('iv-d', 'd', 'Seed', 10, 'startup'), ('iv-d', 'x', 'Acquisition', 5, 'exit')) v(slug, k, stage, ago, scope)
  JOIN public.companies c ON c.slug = v.slug;
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, v.role FROM (VALUES
    ('a', 'iv-me', 'lead'), ('a', 'iv-p1', 'participant'), ('a', 'iv-p2', 'participant'),
    ('b', 'iv-me-ii', 'lead'), ('b', 'iv-p1', 'participant'), ('b', 'iv-p2', 'participant'),
    ('c', 'iv-me', 'participant'), ('c', 'iv-p3', 'lead'),
    ('d', 'iv-p1', 'lead'), ('d', 'iv-p2', 'participant'),
    ('x', 'iv-me', 'participant'), ('x', 'iv-p3', 'participant')) v(k, slug, role)
  JOIN public.deals d ON d.source_url = 'https://iv.test/' || v.k JOIN public.investors i ON i.slug = v.slug;
UPDATE public.investors SET claimed_by = '00000000-0000-0000-0000-0000000018d1' WHERE slug = 'iv-me-ii';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000018d2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000018d2', true);

SELECT set_config('test.o', public.market_coinvest_overview('{"country":"SY","investor":"iv-p1"}'::jsonb)::text, true);
SELECT pg_temp.check((current_setting('test.o')::jsonb->'tiles'->>'rounds')::int = 4, 'overview counts startup rounds of the last 24 months, exits left out');
SELECT pg_temp.check((current_setting('test.o')::jsonb->'tiles'->>'syndicated')::int = 4 AND (current_setting('test.o')::jsonb->'tiles'->>'funds')::int = 4,
  'every round had 2+ investors; 4 funds, the vehicle folded into its fund');
SELECT pg_temp.check((current_setting('test.o')::jsonb->'tiles'->>'repeat_pairs')::int = 3, 'three pairs invested together twice or more');
SELECT pg_temp.check(current_setting('test.o')::jsonb->'pairs'->0->>'rounds' = '3'
  AND (current_setting('test.o')::jsonb->'pairs'->0->>'a_slug') IN ('iv-p1', 'iv-p2') AND (current_setting('test.o')::jsonb->'pairs'->0->>'b_slug') IN ('iv-p1', 'iv-p2'),
  'the pair that invests together most comes first');
SELECT pg_temp.check(current_setting('test.o')::jsonb->'syndicate_size' = '{"2": 2, "3": 2}'::jsonb, 'investors per round');
SELECT pg_temp.check(current_setting('test.o')::jsonb->'connected'->0->>'slug' = 'iv-me' AND current_setting('test.o')::jsonb->'connected'->0->>'partners' = '3',
  'most connected fund: three different partners');
SELECT pg_temp.check(current_setting('test.o')::jsonb->'grid'->'rows'->0->>'slug' = 'iv-me'
  AND current_setting('test.o')::jsonb->'grid'->'rows'->0->'cells'->0 = '2'::jsonb, 'lead → follower grid: the fund led and partners joined twice');

SELECT set_config('test.s', public.market_pulse_stages('{"country":"SY"}'::jsonb)::text, true);
SELECT pg_temp.check(jsonb_array_length(current_setting('test.s')::jsonb->'months') = 24, '24 months');
SELECT pg_temp.check((SELECT sum((m->'rounds'->>'Seed')::int) FROM jsonb_array_elements(current_setting('test.s')::jsonb->'months') m) = 3
  AND (SELECT sum((m->'rounds'->>'Series A')::int) FROM jsonb_array_elements(current_setting('test.s')::jsonb->'months') m) = 1,
  'months split by stage group, exits left out');
SELECT pg_temp.check((SELECT sum((m->'usd'->>'Seed')::numeric) FROM jsonb_array_elements(current_setting('test.s')::jsonb->'months') m) = 3000000, 'dollars by stage');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000018d3","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000018d3', true);
DO $$ BEGIN
  BEGIN PERFORM public.market_coinvest_overview('{}'::jsonb); RAISE EXCEPTION 'FAILED: no role allowed overview';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the overview needs an account with a role'; END;
  BEGIN PERFORM public.market_pulse_stages('{}'::jsonb); RAISE EXCEPTION 'FAILED: no role allowed stages';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  months by stage need an account with a role'; END;
END $$;
ROLLBACK;
