-- Rate limits (audit #8, #12, #27).
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text) TO anon, authenticated;

SELECT pg_temp.check(public.rl_hit('t', 2, 60) AND public.rl_hit('t', 2, 60) AND NOT public.rl_hit('t', 2, 60), 'rl_hit allows 2 then refuses');

INSERT INTO public.articles (id, title) VALUES ('00000000-0000-0000-0000-0000000000aa', 'Test article');
SET LOCAL ROLE anon;
SELECT set_config('request.headers', '{"x-forwarded-for": "203.0.113.9, 10.0.0.1"}', true);
SELECT pg_temp.check(public.client_ip() = '203.0.113.9', 'client address read from the gateway header');
DO $$ BEGIN
  BEGIN PERFORM public.rl_hit('x', 1, 60); RAISE EXCEPTION 'FAILED: anon can call rl_hit';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  anon cannot call rl_hit'; END;
END $$;
SELECT public.article_open('00000000-0000-0000-0000-0000000000aa') FROM generate_series(1, 5);
SELECT pg_temp.check((SELECT (public.article_open('00000000-0000-0000-0000-0000000000aa') ->> 'views_count')::int = 1), 'five opens by one reader count as one view');
SELECT public.track_event('abcdefghijklmnop', 'page_ping', '{}') FROM generate_series(1, 320);
RESET ROLE;
SELECT pg_temp.check((SELECT count(*) = 300 FROM public.funnel_events WHERE event = 'page_ping'), 'one address can send at most 300 events an hour');
ROLLBACK;
\echo 'Rate limit tests passed'
