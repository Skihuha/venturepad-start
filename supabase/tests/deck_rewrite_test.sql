-- Deck Rewrite: founders read their own rewrites; only the server writes them; a rewrite uses a deck from a package.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text), pg_temp.act_as(uuid) TO authenticated;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'rw-a@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'rw-b@test.local');
INSERT INTO public.deck_reviews (id, user_id, status, source_kind, source_path) VALUES
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-0000000000a1', 'done', 'pptx', '00000000-0000-0000-0000-0000000000a1/deck-reviews/x/source.pptx');
INSERT INTO public.deck_rewrites (id, user_id, review_id, status, charged, changes) VALUES
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000d001', 'ready', 1, '[{"id":"s1:2/0"}]'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000b2', NULL, 'ready', 1, '[]');

DO $$ BEGIN
  BEGIN INSERT INTO public.deck_reviews (user_id, status, source_kind) VALUES ('00000000-0000-0000-0000-0000000000a1', 'done', 'keynote');
    RAISE EXCEPTION 'FAILED: unknown source kind accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  source kind is one of pdf, pptx, gslides'; END;
END $$;
SELECT pg_temp.check(public.billing_unit('deck_rewrite') = 'deck', 'a rewrite uses a deck from a package');
SELECT pg_temp.check(public.billing_unit('deck_doctor') = 'deck' AND public.billing_unit('gee_answer') = 'gee', 'other features keep their units');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.deck_rewrites), 'a founder sees only their own rewrites');
DO $$ BEGIN
  BEGIN UPDATE public.deck_rewrites SET charged = 0, status = 'ready', output_path = 'elsewhere' WHERE id = '00000000-0000-0000-0000-00000000e001';
    RAISE EXCEPTION 'FAILED: a founder can change a rewrite';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  a founder cannot change status, charges or output'; END;
  BEGIN INSERT INTO public.deck_rewrites (user_id, status) VALUES ('00000000-0000-0000-0000-0000000000a1', 'ready');
    RAISE EXCEPTION 'FAILED: a founder can create a rewrite without paying';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  a founder cannot insert rewrites'; END;
END $$;
-- reviews are server-owned: no update policy and no update grant for founders
DO $$ BEGIN
  BEGIN UPDATE public.deck_reviews SET source_path = 'someone-else/file.pptx' WHERE id = '00000000-0000-0000-0000-00000000d001';
    RAISE EXCEPTION 'FAILED: a founder can change a review source file';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  a founder cannot change a review source file'; END;
END $$;
RESET ROLE;
SELECT pg_temp.check((SELECT source_path LIKE '00000000-0000-0000-0000-0000000000a1/%' FROM public.deck_reviews WHERE id = '00000000-0000-0000-0000-00000000d001'), 'a founder cannot change a review''s source file');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
DELETE FROM public.deck_rewrites WHERE id = '00000000-0000-0000-0000-00000000e002';
DELETE FROM public.deck_rewrites WHERE id = '00000000-0000-0000-0000-00000000e001';
RESET ROLE;
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.deck_rewrites WHERE id = '00000000-0000-0000-0000-00000000e002'), 'a founder cannot delete someone else''s rewrite');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.deck_rewrites WHERE id = '00000000-0000-0000-0000-00000000e001'), 'a founder can delete their own rewrite');
ROLLBACK;
\echo 'Deck Rewrite tests passed'
