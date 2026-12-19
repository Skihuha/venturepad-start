-- Data API keys: only plans with API access make keys; the key is shown once and only its
-- hash is kept (and never readable from the browser); revoked keys and lapsed plans stop
-- working.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000012f1', 'api-licensed@test.local'), ('00000000-0000-0000-0000-0000000012f2', 'api-pro@test.local');
INSERT INTO public.billing_passes (user_id, product_id, ends_at, allowances)
  SELECT '00000000-0000-0000-0000-0000000012f1', id, now() + interval '30 days', allowances FROM public.billing_products WHERE id = 'data_licence_year';
INSERT INTO public.billing_passes (user_id, product_id, ends_at, allowances)
  SELECT '00000000-0000-0000-0000-0000000012f2', id, now() + interval '30 days', allowances FROM public.billing_products WHERE id = 'data_pro_year';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000012f1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000012f1', true);
SELECT set_config('test.key', public.data_api_key_create('My laptop')->>'key', true);
SELECT pg_temp.check(current_setting('test.key') ~ '^vpd_[0-9a-f]{64}$', 'a licence makes a key, shown once');
SELECT pg_temp.check((SELECT prefix = left(current_setting('test.key'), 12) FROM public.data_api_keys), 'the list shows the key''s start');
DO $$ BEGIN
  BEGIN PERFORM key_hash FROM public.data_api_keys; RAISE EXCEPTION 'FAILED: browser read a key hash';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  hashes are never readable'; END;
  BEGIN PERFORM public.data_api_resolve('x'); RAISE EXCEPTION 'FAILED: browser resolved a key';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only the server checks keys'; END;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000012f2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000012f2', true);
DO $$ BEGIN
  BEGIN PERFORM public.data_api_key_create('nope'); RAISE EXCEPTION 'FAILED: a Pro plan made an API key';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  API keys need the licence'; END;
END $$;
RESET ROLE;

SELECT pg_temp.check((public.data_api_resolve(public.data_api_key_hash(current_setting('test.key')))->>'user_id') = '00000000-0000-0000-0000-0000000012f1', 'the server finds the key by its hash');
SELECT pg_temp.check(public.data_api_resolve(public.data_api_key_hash('vpd_wrong')) IS NULL, 'a wrong key finds nothing');
UPDATE public.billing_passes SET ends_at = now() - interval '1 minute' WHERE user_id = '00000000-0000-0000-0000-0000000012f1';
SELECT pg_temp.check((public.data_api_resolve(public.data_api_key_hash(current_setting('test.key')))->>'expired')::boolean, 'a lapsed plan stops the key');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000012f1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000012f1', true);
SELECT public.data_api_key_revoke((SELECT id FROM public.data_api_keys));
RESET ROLE;
SELECT pg_temp.check(public.data_api_resolve(public.data_api_key_hash(current_setting('test.key'))) IS NULL, 'a revoked key stops working');
ROLLBACK;
