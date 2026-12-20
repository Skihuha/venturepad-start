-- Company profiles: what to read next, filling only empty fields with every fact kept with its
-- words, founders linked once, and the page's data (who may see it).
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000021b1', 'cp-founder@test.local'), ('00000000-0000-0000-0000-0000000021b2', 'cp-norole@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000021b1', 'founder') ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000021b2';

INSERT INTO public.companies (slug, name, hq_country, sectors, description) VALUES
  ('cp-a', 'CP Alpha', 'KE', ARRAY['Cptech'], NULL), ('cp-b', 'CP Beta', 'UG', ARRAY['CPTech'], 'Set by a person'),
  ('cp-c', 'CP Gamma', 'NG', ARRAY['Cptech'], NULL), ('cp-none', 'CP No Rounds', 'KE', ARRAY['Cptech'], NULL);
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url, scope)
SELECT c.id, v.stage, v.amt, current_date - v.ago, 'published', 'https://cp.test/' || v.k, 'startup'
  FROM (VALUES ('cp-a', 'a1', 'Seed', 2000000, 400), ('cp-a', 'a2', 'Series A', 8000000, 20), ('cp-b', 'b1', 'Seed', 1500000, 100), ('cp-c', 'c1', 'Seed', 1000000, 50)) v(slug, k, stage, amt, ago)
  JOIN public.companies c ON c.slug = v.slug;
INSERT INTO public.deal_sources (deal_id, url, site, published_on) SELECT d.id, 'https://news.test/cp-a2', 'news.test', current_date - 20 FROM public.deals d WHERE d.source_url = 'https://cp.test/a2';
INSERT INTO public.investors (slug, name, investor_type) VALUES ('cp-lead', 'CP Lead Fund', 'vc'), ('cp-angel', 'CP Angel', 'angel');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, v.role FROM (VALUES ('https://cp.test/a1', 'cp-lead', 'lead'), ('https://cp.test/a2', 'cp-lead', 'participant'), ('https://cp.test/a2', 'cp-angel', 'participant'), ('https://cp.test/b1', 'cp-lead', 'lead')) v(src, inv, role)
  JOIN public.deals d ON d.source_url = v.src JOIN public.investors i ON i.slug = v.inv;

-- What to read next
SELECT set_config('test.n', (SELECT jsonb_agg(to_jsonb(x)) FROM public.company_enrich_next(25) x WHERE x.slug LIKE 'cp-%')::text, true);
SELECT pg_temp.check((SELECT count(*) FROM jsonb_array_elements(current_setting('test.n')::jsonb) x WHERE x->>'slug' = 'cp-none') = 0, 'companies with no round are not read');
SELECT pg_temp.check((SELECT x->'urls' FROM jsonb_array_elements(current_setting('test.n')::jsonb) x WHERE x->>'slug' = 'cp-a') = '["https://cp.test/a2", "https://news.test/cp-a2", "https://cp.test/a1"]'::jsonb
  OR (SELECT x->'urls'->0 FROM jsonb_array_elements(current_setting('test.n')::jsonb) x WHERE x->>'slug' = 'cp-a') IN ('"https://cp.test/a2"'::jsonb, '"https://news.test/cp-a2"'::jsonb),
  'newest articles first');

-- Applying what was read
SELECT set_config('test.a', public.company_enrich_apply(jsonb_build_array(
  jsonb_build_object('id', (SELECT id FROM public.companies WHERE slug = 'cp-a'), 'website', 'https://www.cpalpha.com/home', 'one_liner', 'Pays farmers on time',
    'description', 'CP Alpha pays farmers.', 'founded_year', 2019, 'city', 'Nairobi', 'hq_country', 'TZ', 'business_model', 'b2b', 'customers', '["farmers","merchants"]'::jsonb,
    'revenue_models', '["commission"]'::jsonb, 'women_led', true, 'impact', '["financial_inclusion"]'::jsonb, 'employee_count', 40, 'countries', '["KE","UG","xx"]'::jsonb,
    'founders', '[{"name":"Amina Otieno","role":"CEO"}]'::jsonb,
    'facts', jsonb_build_array(jsonb_build_object('field', 'what_it_does', 'value', 'Pays farmers on time', 'quote', 'pays smallholder farmers on time', 'source_url', 'https://news.test/cp-a2'),
                               jsonb_build_object('field', 'founder', 'value', 'Amina Otieno (CEO)', 'quote', 'founded by Amina Otieno', 'source_url', 'https://news.test/cp-a2'))),
  jsonb_build_object('id', (SELECT id FROM public.companies WHERE slug = 'cp-b'), 'description', 'From the model', 'business_model', 'b2c', 'facts', '[]'::jsonb),
  jsonb_build_object('id', (SELECT id FROM public.companies WHERE slug = 'cp-none'), 'one_liner', 'Not asked', 'facts', '[]'::jsonb)),
  ARRAY(SELECT id FROM public.companies WHERE slug IN ('cp-a', 'cp-b')))::text, true);
SELECT pg_temp.check((SELECT website || '|' || domain || '|' || one_liner || '|' || founded_year || '|' || city || '|' || business_model || '|' || employee_count FROM public.companies WHERE slug = 'cp-a')
  = 'https://www.cpalpha.com/home|cpalpha.com|Pays farmers on time|2019|Nairobi|b2b|40', 'facts fill the empty fields');
SELECT pg_temp.check((SELECT hq_country FROM public.companies WHERE slug = 'cp-a') = 'KE', 'a country on file is never replaced');
SELECT pg_temp.check((SELECT countries FROM public.companies WHERE slug = 'cp-a') = ARRAY['KE', 'UG'] AND (SELECT women_led FROM public.companies WHERE slug = 'cp-a'), 'countries are codes; women-led kept');
SELECT pg_temp.check((SELECT description FROM public.companies WHERE slug = 'cp-b') = 'Set by a person', 'a person''s description is never replaced');
SELECT pg_temp.check((SELECT one_liner FROM public.companies WHERE slug = 'cp-none') IS NULL, 'only companies asked are written');
SELECT pg_temp.check((SELECT count(*) FROM public.company_facts f JOIN public.companies c ON c.id = f.company_id WHERE c.slug = 'cp-a') = 2, 'facts kept with their words');
SELECT pg_temp.check((SELECT count(*) FROM public.company_founders cf JOIN public.companies c ON c.id = cf.company_id WHERE c.slug = 'cp-a') = 1, 'founder linked');
SELECT public.company_enrich_apply(jsonb_build_array(jsonb_build_object('id', (SELECT id FROM public.companies WHERE slug = 'cp-a'),
  'founders', '[{"name":"amina otieno","role":"CEO"}]'::jsonb, 'facts', jsonb_build_array(jsonb_build_object('field', 'what_it_does', 'value', 'Pays farmers on time', 'quote', 'pays smallholder farmers on time', 'source_url', 'https://news.test/cp-a2')))),
  ARRAY(SELECT id FROM public.companies WHERE slug = 'cp-a'));
SELECT pg_temp.check((SELECT count(*) FROM public.company_founders cf JOIN public.companies c ON c.id = cf.company_id WHERE c.slug = 'cp-a') = 1
  AND (SELECT count(*) FROM public.company_facts f JOIN public.companies c ON c.id = f.company_id WHERE c.slug = 'cp-a') = 2, 'reading again adds no duplicates');
SELECT pg_temp.check((SELECT enrich_tries FROM public.companies WHERE slug = 'cp-a') = 2 AND (SELECT count(*) FROM public.company_enrich_next(25) x WHERE x.slug IN ('cp-a', 'cp-b')) = 0,
  'read companies wait 60 days');
DO $$ BEGIN INSERT INTO public.companies (slug, name, business_model) VALUES ('cp-bad', 'CP Bad', 'saas'); RAISE EXCEPTION 'FAILED: odd business model accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  business model is one of a few words'; END $$;

-- The page
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000021b1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000021b1', true);
SELECT set_config('test.p', public.company_profile('cp-a')::text, true);
SELECT pg_temp.check(current_setting('test.p')::jsonb->'company'->>'one_liner' = 'Pays farmers on time' AND current_setting('test.p')::jsonb->'company'->>'hq_country_name' IS NOT NULL, 'page: what it does and where');
SELECT pg_temp.check((current_setting('test.p')::jsonb->'summary'->>'rounds')::int = 2 AND (current_setting('test.p')::jsonb->'summary'->>'total_usd')::numeric = 10000000
  AND current_setting('test.p')::jsonb->'summary'->>'last_stage' = 'Series A', 'page: rounds, total, last stage');
SELECT pg_temp.check((SELECT x->>'name' || ':' || (x->>'led') || '/' || (x->>'rounds') FROM jsonb_array_elements(current_setting('test.p')::jsonb->'investors') x WHERE x->>'slug' = 'cp-lead') = 'CP Lead Fund:1/2'
  AND current_setting('test.p')::jsonb->'investors'->0->>'slug' = 'cp-lead', 'page: investors across rounds, leads first');
SELECT pg_temp.check((SELECT array_agg(x->>'slug' ORDER BY x->>'slug') FROM jsonb_array_elements(current_setting('test.p')::jsonb->'similar') x WHERE x->>'slug' LIKE 'cp-%') = ARRAY['cp-b'],
  'page: similar = same sector, same region, raised in 3 years (not Nigeria, not without rounds)');
SELECT pg_temp.check(current_setting('test.p')::jsonb->'founders'->0->>'name' = 'Amina Otieno' AND jsonb_array_length(current_setting('test.p')::jsonb->'facts') = 2, 'page: founders and facts with words');
SELECT pg_temp.check(jsonb_array_length(current_setting('test.p')::jsonb->'articles') >= 2, 'page: every article');
SELECT pg_temp.check(public.company_profile('cp-c')->'missing' ? 'website' AND public.company_profile('cp-c')->'missing' ? 'founders', 'page: says what we don''t know');
SELECT pg_temp.check(public.company_profile((SELECT id::text FROM public.companies WHERE slug = 'cp-a'))->'company'->>'slug' = 'cp-a', 'page by id too');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000021b2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000021b2', true);
DO $$ BEGIN PERFORM public.company_profile('cp-a'); RAISE EXCEPTION 'FAILED: no-role user saw a profile';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only graph viewers see profiles'; END $$;
DO $$ BEGIN PERFORM public.admin_company_fill(); RAISE EXCEPTION 'FAILED: non-admin saw fill';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  fill is for admins'; END $$;
RESET request.jwt.claims; RESET request.jwt.claim.sub;
SELECT pg_temp.check(NOT has_function_privilege('authenticated', 'public.company_enrich_apply(jsonb, uuid[])', 'execute')
  AND NOT has_function_privilege('authenticated', 'public.company_enrich_next(integer)', 'execute')
  AND NOT has_table_privilege('authenticated', 'public.company_facts', 'insert'), 'only the server writes profiles');
ROLLBACK;
