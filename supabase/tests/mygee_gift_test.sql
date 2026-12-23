-- MyGee's gift: no end date, used after paid packages; packages include applications;
-- the funnel leaves scripted sign-ups out and counts people who bought again.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
\set u '''00000000-0000-0000-0000-00000000c101'''
\set a '''00000000-0000-0000-0000-00000000c102'''
INSERT INTO auth.users (id, email) VALUES (:u, 'gift@test.local'), (:a, 'gift-admin@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES (:a, 'admin') ON CONFLICT DO NOTHING;

SELECT pg_temp.check((SELECT count(*) = 1 AND bool_and(allowances = '{"deck":2,"meeting":2,"investor":2}' AND ends_at > now() + interval '50 years')
  FROM public.billing_passes WHERE user_id = :u AND product_id = 'welcome'), 'a new account gets the gift, with no end date');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.notifications WHERE user_id = :u AND title LIKE '%MyGee%' AND message NOT LIKE '%week%'), 'the notice says what the gift is');

INSERT INTO public.billing_passes (user_id, product_id, ends_at, allowances)
  SELECT :u, id, now() + interval '24 hours', allowances FROM public.billing_products WHERE id = 'day';
SELECT public.sim_spend_credits(:u, 'deck_doctor', 8);
SELECT pg_temp.check((SELECT (used->>'deck')::int = 1 FROM public.billing_passes WHERE user_id = :u AND product_id = 'day'), 'a paid package is used before the gift');
SELECT pg_temp.check((SELECT used = '{}' FROM public.billing_passes WHERE user_id = :u AND product_id = 'welcome'), 'the gift is untouched while a package has some left');

SELECT pg_temp.check((SELECT bool_and(COALESCE((allowances->>'gee')::int, 0) > 0) FROM public.billing_products WHERE id IN ('day','deal','pitch','week','month')), 'every founder package includes applications');
SELECT pg_temp.check((public.gee_account_state(:u) -> 'gee_pass' ->> 'remaining')::int = 3, 'Day Access opens 3 applications in MyGee');

INSERT INTO public.funnel_events (session_token, event, props, created_at) VALUES
  ('script-session-0001', 'signup_step', '{"step":0}', now() - interval '60 seconds'), ('script-session-0001', 'signup_step', '{"step":1}', now() - interval '59 seconds'),
  ('person-session-0001', 'signup_step', '{"step":0}', now() - interval '60 seconds'), ('person-session-0001', 'signup_step', '{"step":1}', now() - interval '40 seconds'),
  ('quick-session-00001', 'signup_step', '{"step":0}', now() - interval '60 seconds'), ('quick-session-00001', 'signup_step', '{"step":1}', now() - interval '59 seconds'),
  ('quick-session-00001', 'signup_done', '{}', now());
INSERT INTO public.billing_payments (user_id, kind, product_id, amount_kes, reference, status, paid_at) VALUES
  (:u, 'package', 'day', 100, 'vp_gift_1', 'success', now() - interval '3 days'), (:u, 'package', 'day', 100, 'vp_gift_2', 'success', now() - interval '1 hour');
SELECT set_config('request.jwt.claim.sub', :a, true), set_config('request.jwt.claims', json_build_object('sub', :a, 'role', 'authenticated')::text, true);
SELECT pg_temp.check((SELECT people = 2 FROM public.admin_funnel(now() - interval '1 day') WHERE event = 'signup_step'), 'scripted sign-ups are left out; people who finished stay in');
SELECT pg_temp.check((SELECT people = 1 FROM public.admin_funnel(now() - interval '1 day') WHERE event = 'paid_again'), 'someone who bought twice counts as bought again');
ROLLBACK;
\echo 'MyGee gift tests passed'
