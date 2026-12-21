-- Data access (review 2026-12, D1): the Market's tables are closed to browsers, the
-- Market RPCs are metered per person, the network snapshot has no names without a
-- data plan, and every metered RPC is still a wrapper around its _core.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text) TO authenticated;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-00000000da01', 'da-founder@test.local'),
  ('00000000-0000-0000-0000-00000000da02', 'da-admin@test.local'), ('00000000-0000-0000-0000-00000000da03', 'da-claim@test.local');
DELETE FROM public.user_roles WHERE user_id::text LIKE '00000000-0000-0000-0000-00000000da0_';
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-00000000da01', 'founder'),
  ('00000000-0000-0000-0000-00000000da02', 'admin'), ('00000000-0000-0000-0000-00000000da03', 'investor') ON CONFLICT DO NOTHING;
INSERT INTO public.companies (slug, name, hq_country) VALUES ('da-co', 'DA Startup', 'KE');
INSERT INTO public.investors (slug, name, is_active) VALUES ('da-fund', 'DA Fund', true);
INSERT INTO public.investors (slug, name, is_active, claimed_by) VALUES ('da-claimed', 'DA Claimed Fund', true, '00000000-0000-0000-0000-00000000da03');
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url)
SELECT id, 'Seed', 1000000, '2016-02-01', 'published', 'https://da.test/1' FROM public.companies WHERE slug = 'da-co';
INSERT INTO public.graph_snapshots (node_count, edge_count, data)
SELECT 3, 0, jsonb_build_object('v', 1, 'n', 3, 'id', jsonb_build_array('vp', c.id, i.id), 'nm', jsonb_build_array('VenturePrep', c.name, i.name),
  'sl', jsonb_build_array('', c.slug, i.slug), 'k', '[0,3,1]'::jsonb)
FROM public.companies c, public.investors i WHERE c.slug = 'da-co' AND i.slug = 'da-fund';

-- Every metered RPC is a wrapper that calls read_meter.
SELECT pg_temp.check((SELECT bool_and(p.prosrc ~ 'read_meter' AND p.prosrc ~ (p.proname || '_core'))
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
   AND p.proname IN ('market_explore', 'market_round', 'market_investor_search', 'investor_insights', 'company_profile',
                     'company_round_history', 'investor_shared_rounds', 'company_programmes', 'graph_search', 'get_graph_neighborhood',
                     'get_investor_network', 'get_company_network')), 'metered RPCs wrap their _core and call read_meter');
SELECT pg_temp.check(NOT has_function_privilege('authenticated', 'public.market_explore_core(jsonb, integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.search_investors(text, text[], text, text, boolean, boolean, numeric, text, integer, integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.read_meter(text)', 'EXECUTE'),
  'browsers cannot skip the meter (cores, search_investors and the meter itself are server only)');

-- A founder: no direct table reads.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000da01","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000da01', true);
SELECT pg_temp.check((SELECT count(*) FROM public.investors) = 0 AND (SELECT count(*) FROM public.companies) = 0
  AND (SELECT count(*) FROM public.deals) = 0 AND (SELECT count(*) FROM public.deal_investors) = 0
  AND (SELECT count(*) FROM public.deal_sources) = 0, 'a founder reads no investors, companies or deals directly');
-- …but the Market RPCs still answer, metered.
SELECT pg_temp.check(public.market_investor_search('DA Fund') IS NOT NULL, 'a founder can still search the Market');
SELECT pg_temp.check(NOT has_table_privilege('authenticated', 'public.read_quota', 'SELECT'), 'the meter table is not readable');
-- The snapshot has no names; names come a few at a time.
SELECT pg_temp.check((SELECT (s->>'named')::boolean = false AND s->'nm'->>1 = '' AND s->'sl'->>2 = '' FROM public.get_graph_snapshot(NULL) s),
  'the network snapshot comes without names for a founder');
SELECT pg_temp.check((SELECT public.graph_node_names(ARRAY[(SELECT s->'id'->>2 FROM public.get_graph_snapshot(NULL) s)]) ->
  (SELECT s->'id'->>2 FROM public.get_graph_snapshot(NULL) s) ->> 0) = 'DA Fund', 'graph_node_names gives one name back');
SELECT pg_temp.check((SELECT n BETWEEN 1 AND 8 FROM jsonb_array_length(public.graph_name_search('DA ')) n), 'graph_name_search finds by name, 8 at most');
RESET ROLE;
SELECT pg_temp.check((SELECT n FROM public.read_quota WHERE key = 'names:00000000-0000-0000-0000-00000000da01' AND day = (now() AT TIME ZONE 'Africa/Nairobi')::date) = 9,
  'names looked up are counted (1 + 8)');
SELECT pg_temp.check((SELECT n FROM public.read_quota WHERE key = 'read:market:00000000-0000-0000-0000-00000000da01') = 1, 'a Market search counts one read');

-- The meter stops a person at the daily allowance.
UPDATE public.read_quota SET n = 1500 WHERE key = 'read:market:00000000-0000-0000-0000-00000000da01';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000da01","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000da01', true);
DO $$ BEGIN
  BEGIN PERFORM public.market_investor_search('DA'); RAISE EXCEPTION 'FAILED: over the allowance still answered';
  EXCEPTION WHEN program_limit_exceeded THEN RAISE NOTICE 'ok  over the daily allowance the Market says try tomorrow'; END;
END $$;

-- A fund's claimant reads its own row; an admin reads everything and is not metered.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000da03","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000da03', true);
SELECT pg_temp.check((SELECT array_agg(slug) FROM public.investors) = ARRAY['da-claimed'], 'a claimant reads only its own fund');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000da02","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000da02', true);
SELECT pg_temp.check((SELECT count(*) FROM public.investors WHERE slug LIKE 'da-%') = 2 AND (SELECT count(*) FROM public.deals WHERE source_url = 'https://da.test/1') = 1,
  'an admin still reads the tables');
SELECT pg_temp.check((SELECT (s->>'named')::boolean AND s->'nm'->>2 = 'DA Fund' FROM public.get_graph_snapshot(NULL) s), 'an admin gets the named snapshot');
RESET ROLE;
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.read_quota WHERE key LIKE '%00000000-0000-0000-0000-00000000da02'), 'admins are not metered');
ROLLBACK;
\echo 'Data access tests passed'
