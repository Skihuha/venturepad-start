-- Thesis alerts: the thesis read as deal terms, rounds that fit (with why), companies that raised
-- 12–24 months ago, the alert switch, the daily email, and who may see them.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000020a1', 'ta-investor@test.local'),
  ('00000000-0000-0000-0000-0000000020a2', 'ta-founder@test.local'), ('00000000-0000-0000-0000-0000000020a3', 'ta-blank@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000020a1', 'investor'),
  ('00000000-0000-0000-0000-0000000020a2', 'founder'), ('00000000-0000-0000-0000-0000000020a3', 'investor') ON CONFLICT DO NOTHING;
INSERT INTO public.investor_profiles (user_id, full_name, target_sectors, target_stages, target_geographies, check_size_min_usd, check_size_max_usd) VALUES
  ('00000000-0000-0000-0000-0000000020a1', 'TA Investor', '["Thesistech", "Agtech", "Hardware / IoT"]', '["MVP", "Seed"]', '["East Africa", "Pan-Africa"]', 100000, 500000),
  ('00000000-0000-0000-0000-0000000020a3', 'TA Blank', '["Hardware / IoT"]', '["Seed"]', '["Pan-Africa"]', NULL, NULL);

-- Thesis words → deal words (the same lists as lib/investor-home.ts)
SELECT set_config('test.t', public.thesis_terms('["Thesistech", "Agtech", "Hardware / IoT", "Climate/Cleantech"]', '["MVP", "Seed"]', '["East Africa", "Nigeria", "Pan-Africa"]', 100000, 500000)::text, true);
SELECT pg_temp.check(current_setting('test.t')::jsonb->'sectors' = '["agritech", "climate", "thesistech"]', 'sectors: synonyms folded, Hardware / IoT left out');
SELECT pg_temp.check(current_setting('test.t')::jsonb->'stages' @> '["Pre-Seed", "Seed", "Pre-Series A"]' AND NOT current_setting('test.t')::jsonb->'stages' ? 'Series A', 'stages: MVP and Seed, not Series A');
SELECT pg_temp.check(current_setting('test.t')::jsonb->'places' = '["EAST_AFRICA", "NG"]', 'places: region key and country code, Pan-Africa left out');
SELECT pg_temp.check(public.thesis_sector_key('AgriTech') = 'agritech' AND public.thesis_sector_key('Climate & Energy') = 'climate' AND public.thesis_sector_key('Enterprise & SaaS') = 'saas'
  AND public.thesis_sector_key('SaaS / B2B') = 'saas' AND public.thesis_sector_key('Climate/Cleantech') = 'climate' AND public.thesis_sector_key('E-commerce') = 'ecommerce',
  'deal sector spellings meet the thesis words');

INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('ta-fit', 'TA Fit', 'KE', ARRAY['ThesisTech']), ('ta-far', 'TA Far', 'NG', ARRAY['Thesistech']), ('ta-other', 'TA Other', 'KE', ARRAY['Spacetech']),
  ('ta-late', 'TA Late', 'UG', ARRAY['Thesistech']), ('ta-old', 'TA Old', 'RW', ARRAY['Agritech']), ('ta-exit', 'TA Exit', 'KE', ARRAY['Thesistech']),
  ('ta-big', 'TA Big', 'TZ', ARRAY['Thesistech']);
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url, scope)
SELECT c.id, v.stage, v.amt, (now() AT TIME ZONE 'Africa/Nairobi')::date - v.ago, 'published', 'https://ta.test/' || v.k, v.scope
  FROM (VALUES ('ta-fit', 'f1', 'Seed', 2000000, 3, 'startup'),        -- fits, no lead named
               ('ta-fit', 'f0', 'Pre-Seed', 300000, 500, 'startup'),   -- the company's earlier round
               ('ta-far', 'n1', 'Seed', 2000000, 3, 'startup'),        -- outside the places
               ('ta-other', 'o1', 'Seed', 2000000, 3, 'startup'),      -- outside the sectors
               ('ta-late', 'l1', 'Series B', 20000000, 3, 'startup'),  -- past the stages
               ('ta-big', 'g1', NULL, 800000, 4, 'startup'),           -- no stage stated
               ('ta-old', 'r1', 'Pre-Seed', 400000, 450, 'startup'),   -- raised 15 months ago, at the stage before the thesis
               ('ta-exit', 'e1', 'Seed', 1000000, 450, 'startup'),
               ('ta-exit', 'e2', NULL, 30000000, 100, 'exit')) v(slug, k, stage, amt, ago, scope)
  JOIN public.companies c ON c.slug = v.slug;
INSERT INTO public.investors (slug, name) VALUES ('ta-lead', 'TA Lead');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'lead' FROM public.deals d, public.investors i WHERE d.source_url = 'https://ta.test/g1' AND i.slug = 'ta-lead';

-- Founders and signed-out visitors are refused
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000020a2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000020a2', true);
DO $$ BEGIN PERFORM public.investor_fits(0); RAISE EXCEPTION 'FAILED: founder saw thesis fits';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  founders cannot read thesis fits'; END $$;
DO $$ BEGIN PERFORM public.thesis_alert_set('daily'); RAISE EXCEPTION 'FAILED: founder set a thesis alert';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  founders cannot set thesis alerts'; END $$;

-- An investor with nothing we can match is asked to set a thesis
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000020a3","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000020a3', true);
SELECT pg_temp.check((public.investor_fits(0)->>'has_thesis')::boolean = false, 'a thesis with no sector or place we can match says so');
DO $$ BEGIN PERFORM public.thesis_alert_set('daily'); RAISE EXCEPTION 'FAILED: alert with no thesis';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'ok  no alert without a thesis'; END $$;

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000020a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000020a1', true);
SELECT set_config('test.f', public.investor_fits(0)::text, true);
SELECT pg_temp.check((SELECT array_agg(x->>'company' ORDER BY x->>'company') FROM jsonb_array_elements(current_setting('test.f')::jsonb->'rounds') x) = ARRAY['TA Big', 'TA Fit'],
  'only rounds in the thesis sectors, places and stages (a round with no stage is kept)');
SELECT pg_temp.check((SELECT x->'fit'->>'why' FROM jsonb_array_elements(current_setting('test.f')::jsonb->'rounds') x WHERE x->>'company' = 'TA Fit')
  = 'ThesisTech · Kenya · Seed · your cheque would be up to 25% of the round · the article names no lead', 'why: sector, place, stage, cheque share, no lead named');
SELECT pg_temp.check((SELECT (x->'fit'->>'no_lead')::boolean = false AND x->'fit'->>'why' LIKE '%stage not stated%' AND x->>'leads' = 'TA Lead'
  FROM jsonb_array_elements(current_setting('test.f')::jsonb->'rounds') x WHERE x->>'company' = 'TA Big'), 'a named lead is shown; a missing stage is said');
SELECT pg_temp.check((current_setting('test.f')::jsonb->'rounds'->0->>'company') = 'TA Fit', 'better fits first');
SELECT pg_temp.check((current_setting('test.f')::jsonb->>'no_lead')::int = 1 AND (current_setting('test.f')::jsonb->>'total')::int = 2, 'counts: fits and fits with no lead');
SELECT pg_temp.check((SELECT array_agg(x->>'company') FROM jsonb_array_elements(current_setting('test.f')::jsonb->'raised_before') x WHERE x->>'slug' LIKE 'ta-%') = ARRAY['TA Old'],
  'raised 12–24 months ago: in the thesis, the stage before it, no exit since');
SELECT pg_temp.check((SELECT (x->>'months')::int FROM jsonb_array_elements(current_setting('test.f')::jsonb->'raised_before') x WHERE x->>'slug' = 'ta-old') = 15, 'months since the last round');
SELECT pg_temp.check((current_setting('test.f')::jsonb->'gap'->>'pairs')::int >= 1, 'time between rounds comes from our records');
SELECT pg_temp.check(current_setting('test.f')::jsonb->'alert' = 'null'::jsonb, 'no alert until the investor asks');

-- The alert
SELECT pg_temp.check(public.thesis_alert_set('weekly') = 'weekly' AND public.thesis_alert_set('daily') = 'daily', 'alert set, then changed');
SELECT pg_temp.check((SELECT count(*) FROM public.data_alerts WHERE user_id = '00000000-0000-0000-0000-0000000020a1' AND kind = 'thesis') = 1, 'one thesis alert per investor');
SELECT pg_temp.check(public.investor_fits(0)->>'alert' = 'daily', 'Home shows the alert');
DO $$ BEGIN PERFORM public.thesis_alert_set('hourly'); RAISE EXCEPTION 'FAILED: hourly accepted';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'ok  only daily or weekly'; END $$;

-- The email: rounds added since the alert was made, each with why
RESET request.jwt.claims; RESET request.jwt.claim.sub;
UPDATE public.data_alerts SET created_at = now() - interval '1 day' WHERE user_id = '00000000-0000-0000-0000-0000000020a1';
UPDATE public.deals SET created_at = now() WHERE source_url LIKE 'https://ta.test/%';
SELECT set_config('test.d', (SELECT jsonb_agg(u) FROM jsonb_array_elements(public.data_alerts_due()) u WHERE u->>'user_id' = '00000000-0000-0000-0000-0000000020a1')::text, true);
SELECT pg_temp.check((SELECT count(*) FROM jsonb_array_elements(current_setting('test.d')::jsonb->0->'items') i WHERE i->>'kind' = 'thesis' AND i->>'source_url' LIKE 'https://ta.test/%') = 2,
  'the email lists the rounds that fit, announced in the last 30 days (old rounds found in archives are not news)');
SELECT pg_temp.check((SELECT i->>'why' FROM jsonb_array_elements(current_setting('test.d')::jsonb->0->'items') i WHERE i->>'company' = 'TA Fit') LIKE '%the article names no lead', 'each round says why');
SELECT pg_temp.check((SELECT count(*) FROM jsonb_array_elements(public.data_alerts_due()) u WHERE u->>'user_id' = '00000000-0000-0000-0000-0000000020a1') = 0, 'sent once');
SELECT pg_temp.check(NOT has_function_privilege('anon', 'public.investor_fits(integer)', 'execute')
  AND NOT has_function_privilege('authenticated', 'public.thesis_fit(jsonb, public.deals, public.companies, boolean)', 'execute'), 'grants');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000020a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000020a1', true);
SELECT pg_temp.check(public.thesis_alert_set('off') IS NULL, 'alert switched off');
RESET ROLE;
SELECT pg_temp.check((SELECT count(*) FROM public.data_alerts WHERE user_id = '00000000-0000-0000-0000-0000000020a1') = 0, 'nothing left after off');
ROLLBACK;
