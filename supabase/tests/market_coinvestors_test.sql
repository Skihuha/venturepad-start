-- Market › Co-investors: a fund's partners, who follows whom, repeat syndicates, the claimed
-- fund as the default, the space's lead → follower grid, and who may call it.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000017d1', 'ci-investor@test.local'),
  ('00000000-0000-0000-0000-0000000017d2', 'ci-founder@test.local'), ('00000000-0000-0000-0000-0000000017d3', 'ci-norole@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000017d1', 'investor'), ('00000000-0000-0000-0000-0000000017d2', 'founder') ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000017d3';

INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('ci-a', 'CI Alpha', 'SC', ARRAY['Fintech']), ('ci-b', 'CI Beta', 'SC', ARRAY['Fintech']), ('ci-c', 'CI Gamma', 'SC', ARRAY['Health']), ('ci-d', 'CI Delta', 'SC', ARRAY['Health']);
INSERT INTO public.investors (slug, name, hq_country) VALUES ('ci-me', 'CI Home Fund', 'KE'), ('ci-me-ii', 'CI Home Fund II', 'KE'),
  ('ci-p1', 'CI Partner One', 'US'), ('ci-p2', 'CI Partner Two', 'NG'), ('ci-p3', 'CI Partner Three', NULL);
INSERT INTO public.investor_vehicles (vehicle_id, investor_id, label)
SELECT v.id, p.id, 'Fund II' FROM public.investors v, public.investors p WHERE v.slug = 'ci-me-ii' AND p.slug = 'ci-me';
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url, scope)
SELECT c.id, v.stage, 1000000, current_date - v.ago, 'published', 'https://ci.test/' || v.k, v.scope
  FROM (VALUES ('ci-a', 'a', 'Seed', 30, 'startup'), ('ci-b', 'b', 'Series A', 90, 'startup'), ('ci-c', 'c', 'Seed', 400, 'startup'),
               ('ci-d', 'd', 'Seed', 10, 'startup'), ('ci-d', 'x', 'Acquisition', 5, 'exit')) v(slug, k, stage, ago, scope)
  JOIN public.companies c ON c.slug = v.slug;
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, v.role FROM (VALUES
    ('a', 'ci-me', 'lead'), ('a', 'ci-p1', 'participant'), ('a', 'ci-p2', 'participant'),
    ('b', 'ci-me-ii', 'lead'), ('b', 'ci-p1', 'participant'), ('b', 'ci-p2', 'participant'),
    ('c', 'ci-me', 'participant'), ('c', 'ci-p3', 'lead'),
    ('d', 'ci-p1', 'lead'), ('d', 'ci-p2', 'participant'),
    ('x', 'ci-me', 'participant'), ('x', 'ci-p3', 'participant')) v(k, slug, role)
  JOIN public.deals d ON d.source_url = 'https://ci.test/' || v.k JOIN public.investors i ON i.slug = v.slug;
UPDATE public.investors SET claimed_by = '00000000-0000-0000-0000-0000000017d1' WHERE slug = 'ci-me-ii';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000017d1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000017d1', true);
SELECT set_config('test.c', public.market_coinvestors(NULL, '{"country":"SC","investor":"ci-p1"}'::jsonb)::text, true);
SELECT pg_temp.check(current_setting('test.c')::jsonb->'fund'->>'slug' = 'ci-me' AND current_setting('test.c')::jsonb->'own'->>'slug' = 'ci-me',
  'an investor starts on the fund they claimed (its vehicle counts as the fund)');
SELECT pg_temp.check(NOT (current_setting('test.c')::jsonb->'filters') ? 'investor', 'the investor filter is ignored: the fund is the picker');
SELECT pg_temp.check((current_setting('test.c')::jsonb#>>'{tiles,rounds}')::int = 3 AND (current_setting('test.c')::jsonb#>>'{tiles,led}')::int = 2
  AND (current_setting('test.c')::jsonb#>>'{tiles,partners}')::int = 3 AND current_setting('test.c')::jsonb#>>'{tiles,top,name}' IN ('CI Partner One', 'CI Partner Two')
  AND (current_setting('test.c')::jsonb#>>'{tiles,with_repeat}')::int = 2, 'tiles: rounds, partners, top partner, rounds with a repeat partner; the exit is not a round');
SELECT pg_temp.check((SELECT (x->>'rounds')::int = 2 AND (x->>'it_led')::int = 2 FROM jsonb_array_elements(current_setting('test.c')::jsonb->'network') x WHERE x->>'slug' = 'ci-p1'),
  'network: rounds together and who led');
SELECT pg_temp.check((current_setting('test.c')::jsonb->'follows_its_leads') @> '[{"slug":"ci-p1","rounds":2}]'
  AND (current_setting('test.c')::jsonb->'leads_it_follows') @> '[{"slug":"ci-p3","rounds":1}]', 'who follows its leads, whose leads it follows');
SELECT pg_temp.check((current_setting('test.c')::jsonb->'syndicates') @> '[{"a_slug":"ci-p1","b_slug":"ci-p2","rounds":2}]'
  OR (current_setting('test.c')::jsonb->'syndicates') @> '[{"a_slug":"ci-p2","b_slug":"ci-p1","rounds":2}]', 'repeat syndicates of three');
SELECT pg_temp.check((current_setting('test.c')::jsonb->'syndicate_size'->>'3')::int = 2 AND (current_setting('test.c')::jsonb->'syndicate_size'->>'2')::int = 1, 'investors per round');
SELECT pg_temp.check((SELECT count(*) > 0 FROM jsonb_array_elements(current_setting('test.c')::jsonb->'grid'->'rows') r WHERE r->>'slug' = 'ci-me'), 'the space''s lead → follower grid');
SELECT pg_temp.check((current_setting('test.c')::jsonb#>>'{fill,base_known}')::int = 2, 'how many partners have a known base');
SELECT pg_temp.check(public.market_coinvestors('ci-p3', '{"country":"SC"}'::jsonb)->'fund'->>'slug' = 'ci-p3', 'any fund can be picked');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000017d2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000017d2', true);
SELECT pg_temp.check(public.market_coinvestors(NULL, '{"country":"SC"}'::jsonb)->'fund' = 'null'::jsonb
  AND public.market_coinvestors(NULL, '{"country":"SC"}'::jsonb)->'suggestions'->0->>'slug' IN ('ci-me', 'ci-p1', 'ci-p2'), 'without a claimed fund: the busiest funds to pick from');
DO $$ BEGIN
  BEGIN PERFORM public.market_coinvestors('no-such-fund', '{}'::jsonb); RAISE EXCEPTION 'FAILED: unknown fund';
  EXCEPTION WHEN no_data_found THEN RAISE NOTICE 'ok  an unknown fund is refused'; END;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000017d3","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000017d3', true);
DO $$ BEGIN
  BEGIN PERFORM public.market_coinvestors(NULL, '{}'::jsonb); RAISE EXCEPTION 'FAILED: co-investors without a role';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  Co-investors needs an account with a role'; END;
END $$;
RESET ROLE;
ROLLBACK;
