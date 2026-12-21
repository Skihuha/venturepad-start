-- Review fixes (20261231510000): investor activity cache, similar companies on demand,
-- AI cost from admin prices, settings visitors can read, private advisor reviews, Vault size.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text) TO anon, authenticated;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000fe001', 'rf-admin@test.local'),
  ('00000000-0000-0000-0000-0000000fe002', 'rf-founder@test.local'), ('00000000-0000-0000-0000-0000000fe003', 'rf-other@test.local'),
  ('00000000-0000-0000-0000-0000000fe004', 'rf-advisor@test.local');
DELETE FROM public.user_roles WHERE user_id::text LIKE '00000000-0000-0000-0000-0000000fe00_';
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000fe001', 'admin'),
  ('00000000-0000-0000-0000-0000000fe002', 'founder'), ('00000000-0000-0000-0000-0000000fe003', 'founder'), ('00000000-0000-0000-0000-0000000fe004', 'advisor');

-- Investor activity comes from the cache, refreshed on a schedule.
INSERT INTO public.companies (slug, name, hq_country) VALUES ('rf-a', 'RF Alpha', 'KE'), ('rf-b', 'RF Beta', 'KE'), ('rf-c', 'RF Gamma', 'NG');
INSERT INTO public.investors (slug, name, is_active) VALUES ('rf-one', 'RF One Capital', true), ('rf-two', 'RF Two Ventures', true);
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url)
SELECT id, 'Seed', 1000000, current_date - 30, 'published', 'https://rf.test/' || slug FROM public.companies WHERE slug LIKE 'rf-%';
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'participant' FROM public.deals d JOIN public.companies c ON c.id = d.company_id, public.investors i
 WHERE c.slug IN ('rf-a', 'rf-b') AND i.slug IN ('rf-one', 'rf-two');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'lead' FROM public.deals d JOIN public.companies c ON c.id = d.company_id, public.investors i WHERE c.slug = 'rf-c' AND i.slug = 'rf-one';
SELECT pg_temp.check(public.refresh_investor_activity_cache() > 0, 'the activity cache refreshes');
SELECT pg_temp.check((SELECT deals_total FROM public.investor_activity_cache a JOIN public.investors i ON i.id = a.investor_id WHERE i.slug = 'rf-one') = 3,
  'the cache counts an investor''s rounds');
SELECT pg_temp.check((SELECT deals_total FROM public.search_investors(p_q => 'RF One')) = 3, 'search_investors reads the cache');
SELECT pg_temp.check(pg_get_functiondef('public.search_investors'::regproc) ~ 'investor_activity_cache', 'search_investors no longer recounts every investor');

-- Similar companies, worked out when asked.
SELECT pg_temp.check(to_regclass('public.company_shared_investor_edges') IS NULL, 'the 800k-row edges table is gone');
SELECT set_config('test.rfa', (SELECT id::text FROM public.companies WHERE slug = 'rf-a'), true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000fe002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000fe002', true);
SELECT set_config('test.net', public.get_company_network(current_setting('test.rfa')::uuid)::text, true);
RESET ROLE;
SELECT pg_temp.check((current_setting('test.net')::jsonb->'similar_companies'->0->>'slug') = 'rf-b'
  AND (current_setting('test.net')::jsonb->'similar_companies'->0->>'shared_investors')::int = 2
  AND (current_setting('test.net')::jsonb->'similar_companies'->1->>'slug') = 'rf-c', 'similar companies: most shared investors first');

-- AI cost from the admin's prices, past calls included.
INSERT INTO public.ai_calls (agent, model, ok, tokens_in, tokens_out, ms) VALUES ('rf-test', 'groq:rf-model', true, 2000000, 1000000, 100);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000fe001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000fe001', true);
SELECT pg_temp.check((SELECT cost_usd IS NULL FROM public.admin_agent_usage(1) WHERE agent = 'rf-test'), 'no price, no cost');
DO $$ BEGIN
  BEGIN PERFORM public.admin_set_setting('ai_prices', '{"groq:rf-model": [1, "two"]}'::jsonb); RAISE EXCEPTION 'FAILED: a bad price was saved';
  EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'ok  prices must be two numbers'; END;
END $$;
SELECT public.admin_set_setting('ai_prices', '{"groq:rf-model": [0.5, 2]}'::jsonb);
SELECT pg_temp.check((SELECT cost_usd = 3 AND priced_calls = 1 FROM public.admin_agent_usage(1) WHERE agent = 'rf-test'), 'cost = 2M × $0.50 + 1M × $2 = $3, for calls made before the price');
SELECT pg_temp.check((SELECT (price->>1)::numeric = 2 FROM public.admin_ai_models(1) WHERE model = 'groq:rf-model'), 'admins see each model with its price');

-- Settings: visitors read only what pages need.
RESET ROLE;
INSERT INTO public.app_settings (key, value) VALUES ('kes_per_usd', '130') ON CONFLICT (key) DO NOTHING;
SET LOCAL ROLE anon;
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.app_settings WHERE key IN ('admin_mfa_required', 'ai_prices'))
  AND EXISTS (SELECT 1 FROM public.app_settings WHERE key = 'kes_per_usd'), 'visitors read the exchange rate, not the admin rules or prices');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000fe002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000fe002', true);
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.app_settings WHERE key = 'ai_prices'), 'founders don''t read AI prices');
RESET ROLE;

-- Old investor tables: admins only.
SELECT pg_temp.check(NOT has_table_privilege('anon', 'public.investment_tickets', 'SELECT'), 'visitors cannot read the old investor tables');

-- Private advisor reviews.
INSERT INTO public.advisor_profiles (id, user_id, full_name) VALUES ('00000000-0000-0000-0000-0000000fea01', '00000000-0000-0000-0000-0000000fe004', 'RF Advisor');
INSERT INTO public.founder_profiles (user_id, full_name) SELECT '00000000-0000-0000-0000-0000000fe002', 'RF Founder'
 WHERE NOT EXISTS (SELECT 1 FROM public.founder_profiles WHERE user_id = '00000000-0000-0000-0000-0000000fe002');
INSERT INTO public.advisor_requests (id, founder_id, advisor_id, status, user_id)
SELECT v.id::uuid, f.id, '00000000-0000-0000-0000-0000000fea01', 'completed', f.user_id
  FROM public.founder_profiles f, (VALUES ('00000000-0000-0000-0000-0000000fea02'), ('00000000-0000-0000-0000-0000000fea03')) v(id)
 WHERE f.user_id = '00000000-0000-0000-0000-0000000fe002';
INSERT INTO public.advisor_reviews (founder_id, request_id, rating, review_text, is_public)
SELECT f.id, v.q::uuid, v.r, v.t, v.p
  FROM public.founder_profiles f, (VALUES ('00000000-0000-0000-0000-0000000fea02', 5, 'rf public', true), ('00000000-0000-0000-0000-0000000fea03', 3, 'rf private', false)) v(q, r, t, p)
 WHERE f.user_id = '00000000-0000-0000-0000-0000000fe002';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000fe003","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000fe003', true);
SELECT pg_temp.check((SELECT array_agg(review_text) FROM public.advisor_reviews WHERE review_text LIKE 'rf %') = ARRAY['rf public'], 'others see public reviews only');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000fe002', true);
SELECT pg_temp.check((SELECT count(*) FROM public.advisor_reviews WHERE review_text LIKE 'rf %') = 2, 'the founder sees both of theirs');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000fe004', true);
SELECT pg_temp.check((SELECT count(*) FROM public.advisor_reviews WHERE review_text LIKE 'rf %') = 2, 'the advisor sees reviews of them');
RESET ROLE;

SELECT pg_temp.check((SELECT file_size_limit FROM storage.buckets WHERE id = 'vault') <= 52428800 OR NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'vault'),
  'Vault files are 50 MB at most');
-- Homepage numbers come from a 10-minute cache.
RESET ROLE;
DELETE FROM public.public_stats_cache;
SET LOCAL ROLE anon;
SELECT pg_temp.check((public.public_stats() ? 'investors'), 'visitors get the homepage numbers');
SELECT pg_temp.check(NOT has_table_privilege('anon', 'public.public_stats_cache', 'SELECT'), 'visitors cannot read the cache table');
RESET ROLE;
SELECT pg_temp.check((SELECT count(*) FROM public.public_stats_cache) = 1, 'the numbers are cached');
UPDATE public.public_stats_cache SET value = '{"investors": -1}';
SELECT pg_temp.check((public.public_stats()->>'investors') = '-1', 'a fresh cache is reused');
UPDATE public.public_stats_cache SET computed_at = now() - interval '11 minutes';
SELECT pg_temp.check((public.public_stats()->>'investors') <> '-1', 'an old cache is recomputed');

-- The admin funnel leaves out headless browsers.
RESET ROLE;
INSERT INTO public.user_sessions (session_token, user_agent) VALUES
  ('rf-headless-token-0001', 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/159.0'),
  ('rf-person-token-000001', 'Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/153.0');
INSERT INTO public.funnel_events (session_token, event, props) VALUES
  ('rf-headless-token-0001', 'rf_probe', '{}'), ('rf-person-token-000001', 'rf_probe', '{}');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000fe001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000fe001', true);
SELECT pg_temp.check((SELECT people FROM public.admin_funnel() WHERE event = 'rf_probe') = 1, 'the funnel leaves out headless browsers');
ROLLBACK;
\echo 'Review fixes tests passed'
