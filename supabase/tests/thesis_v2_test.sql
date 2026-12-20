-- Thesis v2: precise stages, business model, instrument, impact, strategic words and investor
-- kind; what each kind of investor gets on Home.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
CREATE FUNCTION pg_temp.as_user(_u text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', _u, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', _u, true) $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000022c1', 'tv-vc@test.local'), ('00000000-0000-0000-0000-0000000022c2', 'tv-dfi@test.local'),
  ('00000000-0000-0000-0000-0000000022c3', 'tv-angel@test.local'), ('00000000-0000-0000-0000-0000000022c4', 'tv-cvc@test.local');
INSERT INTO public.user_roles (user_id, role) SELECT u, 'investor' FROM unnest(ARRAY['00000000-0000-0000-0000-0000000022c1', '00000000-0000-0000-0000-0000000022c2',
  '00000000-0000-0000-0000-0000000022c3', '00000000-0000-0000-0000-0000000022c4']::uuid[]) u ON CONFLICT DO NOTHING;

INSERT INTO public.companies (slug, name, hq_country, sectors, business_model, women_led, impact, one_liner, founded_year) VALUES
  ('tv-b2b', 'TV B2B', 'KE', ARRAY['Tvtech'], 'b2b', true, ARRAY['climate'], 'Cold chain storage for farmers', 2025),
  ('tv-b2c', 'TV B2C', 'KE', ARRAY['Tvtech'], 'b2c', NULL, NULL, 'Phones on credit', 2020),
  ('tv-unk', 'TV Unknown', 'UG', ARRAY['Tvtech'], NULL, NULL, NULL, NULL, NULL),
  ('tv-debt', 'TV Debt', 'TZ', ARRAY['Tvtech'], 'b2b', NULL, NULL, 'Solar loans', 2019),
  ('tv-b', 'TV SeriesB', 'KE', ARRAY['Tvtech'], 'b2b', NULL, NULL, NULL, 2015);
INSERT INTO public.deals (company_id, stage, instrument, amount_usd, date_announced, status, source_url, scope)
SELECT c.id, v.stage, v.ins, v.amt, (now() AT TIME ZONE 'Africa/Nairobi')::date - v.ago, 'published', 'https://tv.test/' || v.k, 'startup'
  FROM (VALUES ('tv-b2b', 'b2b', 'Series A', 'Equity', 8000000, 3), ('tv-b2c', 'b2c', 'Series A', NULL, 6000000, 4), ('tv-unk', 'unk', 'Pre-Series B', NULL, 9000000, 5),
               ('tv-debt', 'debt', 'Debt', 'Venture debt', 20000000, 6), ('tv-b', 'b', 'Series B', NULL, 30000000, 7), ('tv-b2b', 'small', 'Pre-Seed', NULL, 300000, 40))
       v(slug, k, stage, ins, amt, ago)
  JOIN public.companies c ON c.slug = v.slug;
INSERT INTO public.investors (slug, name, investor_type) VALUES ('tv-dfi', 'TV DFI', 'dfi'), ('tv-vcf', 'TV VC Fund', 'vc'), ('tv-ang', 'TV Angel', 'angel');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, v.role FROM (VALUES ('https://tv.test/debt', 'tv-dfi', 'lead'), ('https://tv.test/debt', 'tv-vcf', 'participant'), ('https://tv.test/small', 'tv-ang', 'participant')) v(src, inv, role)
  JOIN public.deals d ON d.source_url = v.src JOIN public.investors i ON i.slug = v.inv;
INSERT INTO public.fund_news (investor_id, title, amount_usd, url, announced_on)
SELECT id, 'TV VC Fund closes Fund II', 50000000, 'https://tv.test/fund', (now() AT TIME ZONE 'Africa/Nairobi')::date - 10 FROM public.investors WHERE slug = 'tv-vcf';

-- Saving: only known words; keywords capped at 10
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000022c1');
SELECT public.update_my_investor_profile(jsonb_build_object('investor_type', 'VC', 'target_sectors', '["Tvtech"]'::jsonb, 'target_geographies', '["East Africa"]'::jsonb,
  'thesis_stages', '["series_a", "series_z"]'::jsonb, 'target_business_models', '["B2B", "b2x"]'::jsonb, 'thesis_instruments', '["equity", "shares"]'::jsonb,
  'thesis_impact', '["climate", "women_led", "space"]'::jsonb, 'check_size_min_usd', 500000, 'check_size_max_usd', 2000000));
SELECT pg_temp.check((SELECT thesis_stages = '["series_a"]' AND target_business_models = '["b2b"]' AND thesis_instruments = '["equity"]' AND thesis_impact = '["climate", "women_led"]'
  FROM public.investor_profiles WHERE user_id = '00000000-0000-0000-0000-0000000022c1'), 'only known words are saved');
SELECT set_config('test.t', public.thesis_terms_of('00000000-0000-0000-0000-0000000022c1')::text, true);
SELECT pg_temp.check(current_setting('test.t')::jsonb->'stages' @> '["Series A", "Pre-Series B"]' AND NOT current_setting('test.t')::jsonb->'stages' ? 'Series B'
  AND current_setting('test.t')::jsonb->'stage_labels' = '["Series A"]', 'Series A means Series A, not up to growth');

-- VC: Series A, B2B, equity, climate and women-led
SELECT set_config('test.f', public.investor_fits(0)::text, true);
SELECT pg_temp.check((SELECT array_agg(x->>'company' ORDER BY x->>'company') FROM jsonb_array_elements(current_setting('test.f')::jsonb->'rounds') x WHERE x->>'slug' LIKE 'tv-%')
  = ARRAY['TV B2B', 'TV Unknown'], 'B2C left out, unknown model kept, debt and Series B left out');
SELECT pg_temp.check((SELECT x->'fit'->>'why' FROM jsonb_array_elements(current_setting('test.f')::jsonb->'rounds') x WHERE x->>'slug' = 'tv-b2b')
  = 'Tvtech · Kenya · B2B · Series A · woman-led · climate · your cheque would be up to 25% of the round · the article names no lead', 'why: model, impact, woman-led');
SELECT pg_temp.check(current_setting('test.f')::jsonb->'rounds'->0->>'slug' = 'tv-b2b', 'the better fit first');
SELECT pg_temp.check(NOT current_setting('test.f')::jsonb ? 'fund_closes' AND NOT current_setting('test.f')::jsonb ? 'early', 'a VC gets no DFI or angel sections');

-- DFI: debt too, fund closes, DFI rounds with private co-investors
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000022c2');
SELECT public.update_my_investor_profile(jsonb_build_object('investor_type', 'DFI', 'target_sectors', '["Tvtech"]'::jsonb, 'target_geographies', '["East Africa"]'::jsonb,
  'thesis_stages', '["series_a", "series_b"]'::jsonb, 'thesis_instruments', '["equity", "debt"]'::jsonb, 'check_size_min_usd', 5000000, 'check_size_max_usd', 30000000));
SELECT set_config('test.f', public.investor_fits(0)::text, true);
SELECT pg_temp.check((SELECT count(*) FROM jsonb_array_elements(current_setting('test.f')::jsonb->'rounds') x WHERE x->>'slug' = 'tv-debt') = 1, 'a DFI that lends sees debt rounds');
SELECT pg_temp.check((SELECT x->'fit'->>'instrument' FROM jsonb_array_elements(current_setting('test.f')::jsonb->'rounds') x WHERE x->>'slug' = 'tv-debt') = 'debt', 'the round says it is debt');
SELECT pg_temp.check(current_setting('test.f')::jsonb->>'kind' = 'dfi'
  AND (SELECT count(*) FROM jsonb_array_elements(current_setting('test.f')::jsonb->'fund_closes') x WHERE x->>'url' = 'https://tv.test/fund') = 1, 'DFIs see new funds');
SELECT pg_temp.check((SELECT x->'private'->0->>'name' FROM jsonb_array_elements(current_setting('test.f')::jsonb->'dfi_rounds'->'rows') x WHERE x->>'slug' = 'tv-debt') = 'TV VC Fund',
  'DFI rounds show the private investors next to the DFI');

-- Angel: small rounds, angels in the round, no cheque share
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000022c3');
SELECT public.update_my_investor_profile(jsonb_build_object('investor_type', 'Angel', 'target_sectors', '["Tvtech"]'::jsonb, 'target_geographies', '["Kenya"]'::jsonb,
  'thesis_stages', '["pre_seed", "seed"]'::jsonb, 'check_size_min_usd', 5000, 'check_size_max_usd', 25000));
SELECT set_config('test.f', public.investor_fits(0)::text, true);
SELECT pg_temp.check((SELECT x->'fit'->>'why' FROM jsonb_array_elements(current_setting('test.f')::jsonb->'early') x WHERE x->>'id' = (SELECT id::text FROM public.deals WHERE source_url = 'https://tv.test/small'))
  = 'Tvtech · Kenya · Pre-Seed · angels in the round: TV Angel · small round · the article names no lead', 'angels: small round, angels in it, no cheque share');
SELECT pg_temp.check((SELECT count(*) FROM jsonb_array_elements(current_setting('test.f')::jsonb->'early') x WHERE x->>'slug' = 'tv-b2b') >= 1, 'early companies include ones founded recently');

-- Corporate: words only
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000022c4');
SELECT public.update_my_investor_profile(jsonb_build_object('investor_type', 'Corporate', 'thesis_keywords', '["cold chain", "x", "a1","a2","a3","a4","a5","a6","a7","a8","a9","a10"]'::jsonb));
SELECT pg_temp.check((SELECT jsonb_array_length(thesis_keywords) FROM public.investor_profiles WHERE user_id = '00000000-0000-0000-0000-0000000022c4') = 10, 'at most 10 words, one-letter words dropped');
SELECT set_config('test.f', public.investor_fits(0)::text, true);
SELECT pg_temp.check(current_setting('test.f')::jsonb->>'kind' = 'cvc' AND (current_setting('test.f')::jsonb->>'has_thesis')::boolean, 'words alone make a thesis');
SELECT pg_temp.check((SELECT array_agg(x->>'slug') FROM jsonb_array_elements(current_setting('test.f')::jsonb->'strategic') x WHERE x->>'slug' LIKE 'tv-%') = ARRAY['tv-b2b'],
  'companies whose words match');
SELECT pg_temp.check((SELECT x->'fit'->>'why' FROM jsonb_array_elements(current_setting('test.f')::jsonb->'rounds') x WHERE x->>'slug' = 'tv-b2b') LIKE '%mentions cold chain%', 'why: the word');
SELECT pg_temp.check(public.thesis_alert_set('weekly') = 'weekly', 'a words-only thesis can have an alert');
ROLLBACK;
