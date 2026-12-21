-- Programme cohorts: startups picked by accelerators and competitions, kept apart from rounds;
-- read for profiles; shown to angels and accelerators in their places and sectors.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
-- Looks a row up as the database owner: the tables behind the Market are closed to
-- signed-in users (20261231500000_data_access.sql), and tests still need ids.
CREATE FUNCTION pg_temp.lookup(_t text, _col text, _where text, _val text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $lk$
DECLARE r text; BEGIN EXECUTE format('SELECT %I::text FROM public.%I WHERE %I = $1 LIMIT 1', _col, _t, _where) INTO r USING _val; RETURN r; END $lk$;
GRANT EXECUTE ON FUNCTION pg_temp.lookup(text, text, text, text) TO anon, authenticated;

CREATE FUNCTION pg_temp.as_user(_u text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', _u, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', _u, true) $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000023d1', 'pc-angel@test.local'), ('00000000-0000-0000-0000-0000000023d2', 'pc-founder@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000023d1', 'investor'), ('00000000-0000-0000-0000-0000000023d2', 'founder') ON CONFLICT DO NOTHING;

-- Ingest (service role)
SELECT set_config('test.i', public.cohort_ingest('https://pc.test/cohort', 'pc.test', jsonb_build_object(
  'programme', 'PC Seed Lab', 'organiser', 'PC Studio Org', 'kind', 'accelerator', 'date', ((now() AT TIME ZONE 'Africa/Nairobi')::date - 10)::text,
  'per_company_usd', 20000, 'evidence', 'Each startup receives $20,000',
  'companies', jsonb_build_array(
    jsonb_build_object('name', 'PC Farmtrack', 'country', 'ke', 'sector', 'Pctech', 'one_liner', 'Helps farmers sell produce', 'result', 'selected', 'quote', 'PC Farmtrack, a Kenyan agritech'),
    jsonb_build_object('name', 'PC Paylite', 'country', 'NG', 'sector', 'Pctech', 'result', 'winner'),
    jsonb_build_object('name', 'PC Other', 'country', 'KE', 'sector', 'Othertech', 'result', 'odd'),
    jsonb_build_object('name', 'investors', 'country', 'KE'))))::text, true);
SELECT pg_temp.check((current_setting('test.i')::jsonb->>'companies')::int = 3, 'named startups stored, junk names dropped');
SELECT pg_temp.check((SELECT hq_country || '|' || one_liner || '|' || sectors[1] FROM public.companies WHERE name = 'PC Farmtrack') = 'KE|Helps farmers sell produce|Pctech', 'company facts filled');
SELECT pg_temp.check((SELECT result FROM public.cohort_companies cc JOIN public.companies c ON c.id = cc.company_id WHERE c.name = 'PC Other') = 'selected', 'unknown result reads selected');
SELECT pg_temp.check((SELECT investor_type FROM public.investors WHERE name = 'PC Studio Org') = 'accelerator', 'organiser is an accelerator');
SELECT pg_temp.check((SELECT count(*) FROM public.investor_portfolio p JOIN public.investors i ON i.id = p.investor_id WHERE i.name = 'PC Studio Org') = 3, 'organiser portfolio');
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.deals d JOIN public.companies c ON c.id = d.company_id WHERE c.name LIKE 'PC %'), 'no rounds made');
SELECT public.cohort_ingest('https://pc.test/cohort', 'pc.test', jsonb_build_object('programme', 'PC Seed Lab', 'kind', 'accelerator',
  'companies', jsonb_build_array(jsonb_build_object('name', 'PC Farmtrack'))));
SELECT pg_temp.check((SELECT count(*) FROM public.cohort_companies cc JOIN public.programme_cohorts p ON p.id = cc.cohort_id WHERE p.url = 'https://pc.test/cohort') = 3, 'reading again adds no duplicates');
SELECT pg_temp.check((SELECT count(*) FROM public.company_enrich_next(25) x WHERE x.name LIKE 'PC %') = 3
  AND (SELECT x.urls[1] FROM public.company_enrich_next(25) x WHERE x.name = 'PC Farmtrack') = 'https://pc.test/cohort', 'cohort companies are read for profiles');

-- Who may write and read
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000023d2');
DO $$ BEGIN PERFORM public.cohort_ingest('https://pc.test/x', 'x', '{}'::jsonb); RAISE EXCEPTION 'FAILED: a founder wrote a cohort';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only the server writes cohorts'; END $$;
SELECT pg_temp.check(jsonb_array_length(public.company_programmes(pg_temp.lookup('companies', 'slug', 'name', 'PC Farmtrack'))) = 1
  AND public.company_programmes(pg_temp.lookup('companies', 'slug', 'name', 'PC Farmtrack'))->0->>'programme' = 'PC Seed Lab', 'profile lists the programme');
DO $$ BEGIN PERFORM public.programme_picks(0); RAISE EXCEPTION 'FAILED: a founder read programme picks';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  picks are for investors'; END $$;

-- An angel in Kenya, Pctech: Farmtrack fits; Paylite is in Nigeria; Other is another sector
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000023d1');
SELECT public.update_my_investor_profile(jsonb_build_object('investor_type', 'Angel', 'target_sectors', '["Pctech"]'::jsonb, 'target_geographies', '["Kenya"]'::jsonb));
SELECT set_config('test.p', public.programme_picks(0)::text, true);
SELECT pg_temp.check((SELECT string_agg(x->>'name', ',' ORDER BY x->>'name') FROM jsonb_array_elements(current_setting('test.p')::jsonb->'rows') x WHERE x->>'name' LIKE 'PC %') = 'PC Farmtrack',
  'picks in the thesis places and sectors');
SELECT pg_temp.check((SELECT (x->>'programme') || '|' || (x->>'per_company_usd')::numeric || '|' || (x->>'sector') FROM jsonb_array_elements(current_setting('test.p')::jsonb->'rows') x WHERE x->>'name' = 'PC Farmtrack')
  = 'PC Seed Lab|20000|Pctech', 'pick carries the programme and money per company');
RESET ROLE;
ROLLBACK;
