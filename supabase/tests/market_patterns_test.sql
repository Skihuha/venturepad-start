-- Market patterns: the nightly build writes every pattern with its counts; graph viewers read
-- them through market_pattern(); the monthly report is drafted and published only by admins,
-- and only published reports are shown to everyone else.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO public.investors (slug, name, hq_country) VALUES
  ('mp-a', 'Alpha Pattern Ventures', 'KE'), ('mp-b', 'Beta Pattern Capital', 'US'), ('mp-c', 'Gamma Pattern Partners', 'NG');
INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('mp-x', 'X Pattern', 'KE', '{Fintech}'), ('mp-y', 'Y Pattern', 'KE', '{Fintech}'), ('mp-z', 'Z Pattern', 'KE', '{Fintech}');
INSERT INTO public.deals (company_id, stage, instrument, amount_usd, date_announced, status, source_url) VALUES
  ((SELECT id FROM public.companies WHERE slug = 'mp-x'), 'Seed', 'Equity', 1000000, '2016-01-10', 'published', 'https://p.test/x1'),
  ((SELECT id FROM public.companies WHERE slug = 'mp-x'), 'Series A', 'Equity', 6000000, '2017-07-10', 'published', 'https://p.test/x2'),
  ((SELECT id FROM public.companies WHERE slug = 'mp-y'), 'Seed', 'Equity', 2000000, '2016-05-10', 'published', 'https://p.test/y1'),
  ((SELECT id FROM public.companies WHERE slug = 'mp-z'), 'Seed', 'Venture debt', 3000000, '2016-09-10', 'published', 'https://p.test/z1');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, r FROM (VALUES
  ('https://p.test/x1', 'mp-a', 'lead'), ('https://p.test/x1', 'mp-b', 'participant'), ('https://p.test/x1', 'mp-c', 'participant'),
  ('https://p.test/y1', 'mp-a', 'lead'), ('https://p.test/y1', 'mp-b', 'participant'), ('https://p.test/y1', 'mp-c', 'participant'),
  ('https://p.test/z1', 'mp-b', 'lead'), ('https://p.test/x2', 'mp-c', 'lead')) v(u, slug, r)
JOIN public.deals d ON d.source_url = v.u JOIN public.investors i ON i.slug = v.slug;

SELECT public.rebuild_investor_analytics();
SELECT pg_temp.check(public.rebuild_market_patterns() = 11, 'eleven patterns written');
SELECT pg_temp.check((SELECT result->'rows' @> '[{"lead":"Alpha Pattern Ventures","follower":"Beta Pattern Capital","times":2}]'::jsonb
  FROM public.market_patterns WHERE key = 'lead_follower'), 'lead → follower: who joins when Alpha leads');
SELECT pg_temp.check((SELECT (result->'rows'->0->>'rounds')::int = 2 AND jsonb_array_length(result->'rows'->0->'members') = 3
  FROM public.market_patterns WHERE key = 'syndicates'), 'a group of three in two rounds is a syndicate');
SELECT pg_temp.check((SELECT (result->'all'->>'n')::int >= 3 AND (result->'all'->>'graduated')::int >= 1
  FROM public.market_patterns WHERE key = 'graduation'), 'graduation: seed companies and those that raised a Series A');
SELECT pg_temp.check((SELECT result->'rows' @> '[{"stage":"Seed","year":2016,"rounds":3,"sized":3,"median":2000000}]'::jsonb
  FROM public.market_patterns WHERE key = 'round_sizes'), 'round sizes: median with n');
SELECT pg_temp.check((SELECT result->'rows' @> '[{"year":2016,"debt":1,"equity":2}]'::jsonb
  FROM public.market_patterns WHERE key = 'instruments'), 'debt share by year');
SELECT pg_temp.check((SELECT result->'rows' @> '[{"country":"KE","year":2016,"local":2,"foreign":1}]'::jsonb
  FROM public.market_patterns WHERE key = 'local_foreign'), 'local vs foreign leads');
SELECT pg_temp.check((SELECT (result->'all'->>'n')::int >= 1 FROM public.market_patterns WHERE key = 'time_between'), 'months from seed to Series A');

-- Reading and the report: graph viewers read, admins draft and publish.
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000009b1', 'mp-founder@test.local'),
  ('00000000-0000-0000-0000-0000000009b2', 'mp-admin@test.local'), ('00000000-0000-0000-0000-0000000009b3', 'mp-norole@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000009b1', 'founder'), ('00000000-0000-0000-0000-0000000009b2', 'admin') ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000009b3';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000009b1', true);
SELECT pg_temp.check((public.market_pattern('syndicates')->>'key') = 'syndicates', 'a founder reads a pattern');
DO $$ BEGIN
  BEGIN PERFORM public.admin_draft_report('2016-01-01'); RAISE EXCEPTION 'FAILED: a founder drafted a report';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only admins draft reports'; END;
  BEGIN PERFORM 1 FROM public.market_patterns; RAISE EXCEPTION 'FAILED: patterns table read directly';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  patterns are read through the checked function'; END;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000009b2', true);
SELECT pg_temp.check((public.admin_draft_report('2016-01-15')->>'rounds')::int >= 1, 'admin drafts January 2016');
DO $$ BEGIN
  BEGIN PERFORM public.admin_draft_report(current_date); RAISE EXCEPTION 'FAILED: drafted a month not over';
  EXCEPTION WHEN raise_exception THEN RAISE NOTICE 'ok  a month must be over'; END;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000009b1', true);
SELECT pg_temp.check(NOT (public.market_report_list() @> '[{"month":"2016-01-01"}]'::jsonb), 'a draft is hidden from founders');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000009b2', true);
SELECT public.admin_publish_report('2016-01-01', 'Checked against the articles.');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000009b1', true);
SELECT pg_temp.check(public.market_report_list() @> '[{"month":"2016-01-01","status":"published"}]'::jsonb, 'a published report is shown');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000009b3","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000009b3', true);
DO $$ BEGIN
  BEGIN PERFORM public.market_pattern('syndicates'); RAISE EXCEPTION 'FAILED: a user without a role read a pattern';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  patterns need graph access'; END;
END $$;
RESET ROLE;
ROLLBACK;
