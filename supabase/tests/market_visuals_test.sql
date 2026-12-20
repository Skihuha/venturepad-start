-- Market visuals: weeks, countries with recent rounds, the size swarm's dots, and who may call it.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000019d1', 'vz-investor@test.local'),
  ('00000000-0000-0000-0000-0000000019d2', 'vz-founder@test.local'), ('00000000-0000-0000-0000-0000000019d3', 'vz-norole@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000019d1', 'investor'), ('00000000-0000-0000-0000-0000000019d2', 'founder') ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000019d3';

INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('vz-a', 'VZ Alpha', 'SY', ARRAY['Fintech']), ('vz-b', 'VZ Beta', 'SY', ARRAY['Fintech']), ('vz-c', 'VZ Gamma', 'SY', ARRAY['Health']), ('vz-d', 'VZ Delta', 'SY', ARRAY['Health']);
INSERT INTO public.investors (slug, name, hq_country) VALUES ('vz-me', 'VZ Home Fund', 'KE'), ('vz-me-ii', 'VZ Home Fund II', 'KE'),
  ('vz-p1', 'VZ Partner One', 'US'), ('vz-p2', 'VZ Partner Two', 'NG'), ('vz-p3', 'VZ Partner Three', NULL);
INSERT INTO public.investor_vehicles (vehicle_id, investor_id, label)
SELECT v.id, p.id, 'Fund II' FROM public.investors v, public.investors p WHERE v.slug = 'vz-me-ii' AND p.slug = 'vz-me';
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url, scope)
SELECT c.id, v.stage, 1000000, current_date - v.ago, 'published', 'https://vz.test/' || v.k, v.scope
  FROM (VALUES ('vz-a', 'a', 'Seed', 30, 'startup'), ('vz-b', 'b', 'Series A', 90, 'startup'), ('vz-c', 'c', 'Seed', 400, 'startup'),
               ('vz-d', 'd', 'Seed', 10, 'startup'), ('vz-d', 'x', 'Acquisition', 5, 'exit')) v(slug, k, stage, ago, scope)
  JOIN public.companies c ON c.slug = v.slug;
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, v.role FROM (VALUES
    ('a', 'vz-me', 'lead'), ('a', 'vz-p1', 'participant'), ('a', 'vz-p2', 'participant'),
    ('b', 'vz-me-ii', 'lead'), ('b', 'vz-p1', 'participant'), ('b', 'vz-p2', 'participant'),
    ('c', 'vz-me', 'participant'), ('c', 'vz-p3', 'lead'),
    ('d', 'vz-p1', 'lead'), ('d', 'vz-p2', 'participant'),
    ('x', 'vz-me', 'participant'), ('x', 'vz-p3', 'participant')) v(k, slug, role)
  JOIN public.deals d ON d.source_url = 'https://vz.test/' || v.k JOIN public.investors i ON i.slug = v.slug;
UPDATE public.investors SET claimed_by = '00000000-0000-0000-0000-0000000019d1' WHERE slug = 'vz-me-ii';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000019d2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000019d2', true);
SELECT set_config('test.v', public.market_visuals('{"country":"SY"}'::jsonb)::text, true);
SELECT pg_temp.check(jsonb_array_length(current_setting('test.v')::jsonb->'weeks') = 52, '52 weeks');
SELECT pg_temp.check((SELECT sum((w->>'rounds')::int) FROM jsonb_array_elements(current_setting('test.v')::jsonb->'weeks') w) = 3,
  'weeks count startup rounds of the last 12 months (the exit and the 400-day-old round left out)');
SELECT pg_temp.check(current_setting('test.v')::jsonb->'countries'->0->>'country' = 'SY' AND current_setting('test.v')::jsonb->'countries'->0->>'rounds' = '3'
  AND current_setting('test.v')::jsonb->'countries'->0->>'recent' = '1', 'countries with rounds in the last 30 days');
SELECT pg_temp.check(jsonb_array_length(current_setting('test.v')::jsonb->'dots') = 3 AND current_setting('test.v')::jsonb->'count_12m' = '{"rounds": 3, "sized": 3}'::jsonb,
  'one dot per round with an amount');
SELECT pg_temp.check(current_setting('test.v')::jsonb->'dots'->0 ? 'stage', 'dots carry the stage group');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000019d3","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000019d3', true);
DO $$ BEGIN
  BEGIN PERFORM public.market_visuals('{}'::jsonb); RAISE EXCEPTION 'FAILED: no role allowed visuals';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the visuals need an account with a role'; END;
END $$;
ROLLBACK;
