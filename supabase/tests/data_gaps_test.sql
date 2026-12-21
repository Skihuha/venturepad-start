-- Data gaps: stage estimates (labelled, never over a stated stage), combined investor names
-- split into the funds they name, investor base answers kept only when sure, and who may run them.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
-- Looks a row up as the database owner: the tables behind the Market are closed to
-- signed-in users (20261231500000_data_access.sql), and tests still need ids.
CREATE FUNCTION pg_temp.lookup(_t text, _col text, _where text, _val text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $lk$
DECLARE r text; BEGIN EXECUTE format('SELECT %I::text FROM public.%I WHERE %I = $1 LIMIT 1', _col, _t, _where) INTO r USING _val; RETURN r; END $lk$;
GRANT EXECUTE ON FUNCTION pg_temp.lookup(text, text, text, text) TO anon, authenticated;


INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000019e1', 'dg-founder@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000019e1', 'founder') ON CONFLICT DO NOTHING;

INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('dg-a', 'DG Alpha', 'SY', ARRAY['Fintech']), ('dg-b', 'DG Beta', 'SY', ARRAY['Fintech']);
INSERT INTO public.deals (company_id, stage, instrument, amount_usd, date_announced, status, source_url, scope)
SELECT c.id, v.stage, v.instr, v.amt, current_date - v.ago, 'published', 'https://dg.test/' || v.k, 'startup'
  FROM (VALUES ('dg-a', 'a1', 'Series A', NULL, 12000000, 400),  -- stated
               ('dg-a', 'a2', NULL, NULL, 800000, 30),            -- small, but the company was at Series A: never earlier
               ('dg-b', 'b1', NULL, NULL, 800000, 30),            -- small: Pre-Seed
               ('dg-b', 'b2', NULL, 'Equity', 3000000, 20),       -- Seed
               ('dg-b', 'b3', NULL, 'Venture debt', 3000000, 10), -- debt: no estimate
               ('dg-b', 'b4', NULL, NULL, NULL, 5),               -- no amount: no estimate
               ('dg-b', 'b5', 'Seed', NULL, 50000000, 3)) v(slug, k, stage, instr, amt, ago)  -- stated wins
  JOIN public.companies c ON c.slug = v.slug;
SELECT public.deal_stage_est_refresh();
SELECT pg_temp.check((SELECT stage_est FROM public.deals WHERE source_url = 'https://dg.test/a2') = 'Series A', 'estimate is never earlier than the last stated stage');
SELECT pg_temp.check((SELECT stage_est FROM public.deals WHERE source_url = 'https://dg.test/b1') = 'Pre-Seed', 'under $1.5M reads as Pre-Seed');
SELECT pg_temp.check((SELECT stage_est FROM public.deals WHERE source_url = 'https://dg.test/b2') = 'Seed', '$3M equity reads as Seed');
SELECT pg_temp.check((SELECT count(*) FROM public.deals WHERE source_url IN ('https://dg.test/b3', 'https://dg.test/b4', 'https://dg.test/b5', 'https://dg.test/a1') AND stage_est IS NOT NULL) = 0,
  'no estimate for debt, rounds with no amount, or a stated stage');
SELECT pg_temp.check((SELECT stage FROM public.deals WHERE source_url = 'https://dg.test/b1') IS NULL, 'the stated stage is left as it was');
SELECT pg_temp.check(public.deal_stage_est_refresh() = 0, 'a second refresh changes nothing');
UPDATE public.deals SET stage = 'Seed' WHERE source_url = 'https://dg.test/b1';
SELECT public.deal_stage_est_refresh();
SELECT pg_temp.check((SELECT stage_est FROM public.deals WHERE source_url = 'https://dg.test/b1') IS NULL, 'a stage stated later clears the estimate');

-- Combined names
INSERT INTO public.investors (slug, name) VALUES ('dg-x', 'DG X'), ('dg-y', 'DG Y'), ('dg-xy', 'DG X & DG Y');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'lead' FROM public.deals d, public.investors i WHERE d.source_url = 'https://dg.test/b2' AND i.slug = 'dg-xy';
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'participant' FROM public.deals d, public.investors i WHERE d.source_url = 'https://dg.test/b2' AND i.slug = 'dg-y';
INSERT INTO public.investor_splits (combined_id, part_ids)
SELECT c.id, ARRAY[x.id, y.id] FROM public.investors c, public.investors x, public.investors y WHERE c.slug = 'dg-xy' AND x.slug = 'dg-x' AND y.slug = 'dg-y';
SELECT public.investor_split_apply();
SELECT pg_temp.check((SELECT count(*) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE i.slug = 'dg-xy') = 0
  AND (SELECT is_active FROM public.investors WHERE slug = 'dg-xy') = false, 'the combined name loses its rounds and is hidden');
SELECT pg_temp.check((SELECT role FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE i.slug = 'dg-x') = 'lead'
  AND (SELECT shared_lead FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE i.slug = 'dg-x'),
  'each fund named takes the role, as a co-lead');
SELECT pg_temp.check((SELECT role FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE i.slug = 'dg-y') = 'participant',
  'a fund already in the round keeps its own row');

-- Investor base from the model: sure answers and real country codes only
SELECT public.investor_type_apply(jsonb_build_array(
  jsonb_build_object('id', pg_temp.lookup('investors', 'id', 'slug', 'dg-x')::uuid, 'type', 'vc', 'sure', true, 'country', 'ke', 'country_sure', true),
  jsonb_build_object('id', pg_temp.lookup('investors', 'id', 'slug', 'dg-y')::uuid, 'type', 'vc', 'sure', false, 'country', 'NG', 'country_sure', false)),
  ARRAY[pg_temp.lookup('investors', 'id', 'slug', 'dg-x')::uuid, pg_temp.lookup('investors', 'id', 'slug', 'dg-y')::uuid]);
SELECT pg_temp.check((SELECT hq_country || '/' || hq_source FROM public.investors WHERE slug = 'dg-x') = 'KE/ai', 'a sure base is stored, marked ai');
SELECT pg_temp.check((SELECT hq_country FROM public.investors WHERE slug = 'dg-y') IS NULL AND (SELECT hq_checked_at FROM public.investors WHERE slug = 'dg-y') IS NOT NULL,
  'an unsure base is not stored, but marked as asked');

-- Charts count estimates and say how many
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000019e1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000019e1', true);
SELECT set_config('test.p', public.market_pulse('{"country":"SY"}'::jsonb)::text, true);
SELECT pg_temp.check((current_setting('test.p')::jsonb->'fill'->>'stage_est')::int = 2, 'Funding trends says how many stages are estimated');
SELECT pg_temp.check((public.market_round(pg_temp.lookup('deals', 'id', 'source_url', 'https://dg.test/b2')::uuid)->>'stage_estimated')::boolean,
  'a round says its stage is estimated');
DO $$ BEGIN
  BEGIN PERFORM public.deal_stage_est_refresh(); RAISE EXCEPTION 'FAILED: a founder ran the refresh';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only the server refreshes estimates'; END;
END $$;
ROLLBACK;
