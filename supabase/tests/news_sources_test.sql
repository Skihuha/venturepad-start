-- Funding-news sources: the seeded site list; the SME list's rows and counts; deals
-- known only by their year; admin-only reading and switching; nobody else reads them.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text) TO authenticated, anon;

SELECT pg_temp.check((SELECT count(*) >= 285 FROM public.news_sources), 'every SME site and Deal Radar feed is listed');
SELECT pg_temp.check((SELECT count(*) = 11 FROM public.news_sources WHERE active AND feed_status = 'ok'), 'the old feeds stay on');
SELECT pg_temp.check((SELECT kind = 'news' AND NOT active AND feed_status = 'unchecked' AND sme_articles = 70 FROM public.news_sources WHERE domain = 'techcrunch.com'), 'a news site waits for its feed check');
SELECT pg_temp.check((SELECT kind = 'shortener' AND feed_status = 'skipped' FROM public.news_sources WHERE domain = 'bit.ly'), 'link shorteners are not news');
SELECT pg_temp.check((SELECT found_via @> ARRAY['sme-supportcentre', 'deal-radar'] FROM public.news_sources WHERE domain = 'techcabal.com'), 'sites found both ways say so');

-- The SME list: rows in, counts and new sites out.
INSERT INTO public.sme_funding_news (sme_id, year, company, url, domain) VALUES
  (1, 2026, 'NewCo', 'https://brand-new-news.africa/a', 'brand-new-news.africa'),
  (2, 2024, 'OldCo', 'https://brand-new-news.africa/b', 'brand-new-news.africa'),
  (3, 2025, 'X', 'https://techcrunch.com/x', 'techcrunch.com');
SELECT pg_temp.check((SELECT public.news_sources_from_sme() >= 2), 'counts updated from the SME rows');
SELECT pg_temp.check((SELECT kind = 'unsorted' AND sme_articles = 2 AND first_year = 2024 AND last_year = 2026 FROM public.news_sources WHERE domain = 'brand-new-news.africa'), 'a new site arrives unsorted, with its years');
SELECT pg_temp.check((SELECT kind = 'news' AND sme_articles = 1 FROM public.news_sources WHERE domain = 'techcrunch.com'), 'a sorted site keeps its kind');
SELECT pg_temp.check((SELECT public.news_sources_from_sme() = 0), 'nothing changes on a second run');

-- A deal known only by its year.
SELECT public.deal_radar_ingest('https://gone.example/yearco', 'sme-supportcentre.com', '{
  "kind": "deal", "company": {"name": "YearCo Test"}, "round": null, "amount_usd": 1000000, "date": "2021-01-01", "date_precision": "year",
  "investors": [{"name": "Year Angels Test", "lead": true}], "people": [], "new_fund": null}'::jsonb);
SELECT pg_temp.check((SELECT d.date_precision = 'year' AND d.date_announced = '2021-01-01' AND d.source_name = 'sme-supportcentre.com'
  FROM public.deals d WHERE d.source_url = 'https://gone.example/yearco'), 'a year-only deal is stored as such');
SELECT public.deal_radar_ingest('https://news.example/yearco-later', 'news.example', '{
  "kind": "deal", "company": {"name": "YearCo Test"}, "amount_usd": 1000000, "date": "2021-09-14",
  "investors": [{"name": "Year Angels Test", "lead": true}], "people": [], "new_fund": null}'::jsonb);
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.deals d JOIN public.companies c ON c.id = d.company_id WHERE c.name = 'YearCo Test'),
  'the same deal reported later in that year is not counted twice');
SELECT pg_temp.check((SELECT d.date_precision = 'day' AND d.date_announced = '2021-09-14' AND d.corroborating_url = 'https://news.example/yearco-later'
  FROM public.deals d WHERE d.source_url = 'https://gone.example/yearco'), 'the exact date replaces the year-only date');

-- Admins only.
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000005a1', 'ns-admin@test.local'), ('00000000-0000-0000-0000-0000000005a2', 'ns-founder@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000005a1', 'admin') ON CONFLICT DO NOTHING;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005a2', true);
DO $$ BEGIN
  BEGIN PERFORM 1 FROM public.news_sources; RAISE EXCEPTION 'FAILED: a founder read news_sources';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  founders cannot read the source table'; END;
  BEGIN PERFORM * FROM public.admin_news_sources(); RAISE EXCEPTION 'FAILED: a founder listed sources';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the list is for admins only'; END;
  BEGIN PERFORM public.admin_set_news_source('techcrunch.com', NULL, false); RAISE EXCEPTION 'FAILED: a founder switched a source';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only admins switch sources'; END;
  BEGIN PERFORM public.news_sources_from_sme(); RAISE EXCEPTION 'FAILED: a founder ran the SME count';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the SME count is for the server'; END;
END $$;

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005a1', true);
SELECT pg_temp.check((SELECT count(*) = 20 AND max(total) >= 285 FROM public.admin_news_sources()), 'admins get the list a page at a time');
SELECT pg_temp.check((SELECT count(*) = 11 FROM public.admin_news_sources('active', NULL, 0, 50)), 'admins can filter to the daily feeds');
SELECT pg_temp.check((SELECT (public.admin_news_summary()->>'sme_rows')::int = 3), 'the summary counts SME rows');
DO $$ BEGIN
  PERFORM public.admin_set_news_source('techcrunch.com', NULL, true);
  RAISE EXCEPTION 'FAILED: switched on a site with no feed';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'ok  a site without a feed cannot be switched on'; END $$;
SELECT public.admin_set_news_source('techcabal.com', NULL, false);
SELECT public.admin_set_news_source('brand-new-news.africa', 'news', NULL);
RESET ROLE;
SELECT pg_temp.check((SELECT NOT active FROM public.news_sources WHERE domain = 'techcabal.com'), 'an admin can switch a feed off');
SELECT pg_temp.check((SELECT kind = 'news' AND feed_status = 'unchecked' AND 'admin' = ANY (found_via) FROM public.news_sources WHERE domain = 'brand-new-news.africa'), 'an admin can sort a site');
SELECT pg_temp.check((SELECT count(*) >= 2 FROM public.admin_audit_log WHERE table_name = 'news_sources'), 'admin changes are logged');

SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM 1 FROM public.sme_funding_news;
  RAISE EXCEPTION 'FAILED: visitors read the SME rows';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  visitors cannot read the SME rows'; END $$;
RESET ROLE;
ROLLBACK;
\echo 'News source tests passed'
