-- History back to 2015: seeded sites, years read in turn, read articles skipped,
-- progress for admins only, tables closed to everyone else.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

SELECT pg_temp.check((SELECT count(*) >= 19 FROM public.history_sites WHERE active AND cursor IS NULL), 'the history sites are seeded, not started');
SELECT pg_temp.check((SELECT NOT africa FROM public.history_sites WHERE domain = 'techcrunch.com'), 'global sites need an Africa mention');

INSERT INTO public.history_articles (url, domain, year, title, published_on) VALUES
  ('https://disrupt-africa.com/2015/01/a/', 'disrupt-africa.com', 2015, 'A raises', '2015-01-05'),
  ('https://disrupt-africa.com/2015/02/b/', 'disrupt-africa.com', 2015, 'B raises', '2015-02-05'),
  ('https://disrupt-africa.com/2015/03/c/', 'disrupt-africa.com', 2015, 'C raises', '2015-03-05'),
  ('https://techcabal.com/2016/01/d/', 'techcabal.com', 2016, 'D raises', '2016-01-05'),
  ('https://techcabal.com/2017/01/e/', 'techcabal.com', 2017, 'E raises', '2017-01-05');
SELECT pg_temp.check((SELECT array_agg(year ORDER BY ord) = ARRAY[2015, 2016, 2017, 2015]
  FROM (SELECT year, row_number() OVER () ord FROM public.history_next(4)) t), 'years are read in turn');

INSERT INTO public.deal_radar_seen (url, source, outcome) VALUES ('https://disrupt-africa.com/2015/01/a/', 'disrupt-africa.com', 'deal');
SELECT pg_temp.check((SELECT NOT bool_or(url = 'https://disrupt-africa.com/2015/01/a/') AND count(*) = 4 FROM public.history_next(10)),
  'an article already read is not picked again');

-- Admins only.
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000006a1', 'hist-admin@test.local'), ('00000000-0000-0000-0000-0000000006a2', 'hist-founder@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000006a1', 'admin') ON CONFLICT DO NOTHING;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000006a2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000006a2', true);
DO $$ BEGIN
  BEGIN PERFORM 1 FROM public.history_articles; RAISE EXCEPTION 'FAILED: a founder read history_articles';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  founders cannot read the history tables'; END;
  BEGIN PERFORM public.history_next(5); RAISE EXCEPTION 'FAILED: a founder picked history articles';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  picking articles is for the server'; END;
  BEGIN PERFORM public.admin_history_summary(); RAISE EXCEPTION 'FAILED: a founder read the history summary';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the history summary is for admins'; END;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000006a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000006a1', true);
SELECT pg_temp.check((SELECT (s->>'found')::int = 5 AND (s->>'read')::int = 1 AND (s->>'sites')::int >= 19
  FROM public.admin_history_summary() s), 'admins see how far the history read has got');
RESET ROLE;

-- Sites the reader can't list itself are listed from the Internet Archive.
UPDATE public.history_sites SET method = 'archive', cursor = '{"method":"archive","year":2015,"month":1}' WHERE domain = 'menabytes.com';
SELECT pg_temp.check((SELECT method = 'archive' FROM public.history_sites WHERE domain = 'menabytes.com'), 'a site can be listed from the Internet Archive');
DO $$ BEGIN
  UPDATE public.history_sites SET method = 'rss' WHERE domain = 'menabytes.com';
  RAISE EXCEPTION 'FAILED: an unknown listing method was accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  only known listing methods'; END $$;

ROLLBACK;
