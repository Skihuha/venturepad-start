-- Shared review links: founders read their own links; counts and links are written only by the server.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text), pg_temp.act_as(uuid) TO authenticated, anon;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000000c1', 'rl-a@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'rl-b@test.local');
INSERT INTO public.deck_reviews (id, user_id, status) VALUES
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000c1', 'done');
INSERT INTO public.report_links (id, token, user_id, report_id) VALUES
  ('00000000-0000-0000-0000-00000000f101', 'aaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000f001');

DO $$ BEGIN
  BEGIN INSERT INTO public.report_links (token, user_id, report_id) VALUES ('short', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000f001');
    RAISE EXCEPTION 'FAILED: a guessable token was accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  tokens are long and URL-safe'; END;
END $$;
SELECT pg_temp.check(public.report_link_downloaded('00000000-0000-0000-0000-00000000f101', '00000000-0000-0000-0000-0000000000c2'), 'a first download counts');
SELECT pg_temp.check(NOT public.report_link_downloaded('00000000-0000-0000-0000-00000000f101', '00000000-0000-0000-0000-0000000000c2'), 'the same reader counts once');
SELECT pg_temp.check((SELECT downloads = 1 FROM public.report_links WHERE id = '00000000-0000-0000-0000-00000000f101'), 'the link shows one download');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.report_links), 'the founder sees their link');
DO $$ BEGIN
  BEGIN UPDATE public.report_links SET downloads = 99, expires_at = now() + interval '10 years';
    RAISE EXCEPTION 'FAILED: a founder can change counts or expiry';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  a founder cannot change counts or expiry'; END;
  BEGIN INSERT INTO public.report_links (token, user_id, report_id) VALUES ('bbbbbbbbbbbbbbbbbbbbbbbb', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000f001');
    RAISE EXCEPTION 'FAILED: a founder can make links without the server';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only the server makes links'; END;
  BEGIN PERFORM count(*) FROM public.report_link_downloads;
    RAISE EXCEPTION 'FAILED: a founder can see who downloaded';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  readers stay private'; END;
  BEGIN PERFORM public.report_link_downloaded('00000000-0000-0000-0000-00000000f101', '00000000-0000-0000-0000-0000000000c1');
    RAISE EXCEPTION 'FAILED: a browser can bump download counts';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only the server counts downloads'; END;
END $$;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.report_links), 'a reader cannot list someone else''s links');
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM count(*) FROM public.report_links;
    RAISE EXCEPTION 'FAILED: visitors can list links';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  visitors cannot list links'; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo 'Report link tests passed'
