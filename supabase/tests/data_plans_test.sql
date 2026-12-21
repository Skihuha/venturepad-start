-- Market data plans: not for sale until an admin switches them on; renewing adds time
-- after the current end; seats by email; exports counted per month against the owner;
-- alerts within the plan's number; invoices numbered on payment, readable by the payer.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
-- Looks a row up as the database owner: the tables behind the Market are closed to
-- signed-in users (20261231500000_data_access.sql), and tests still need ids.
CREATE FUNCTION pg_temp.lookup(_t text, _col text, _where text, _val text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $lk$
DECLARE r text; BEGIN EXECUTE format('SELECT %I::text FROM public.%I WHERE %I = $1 LIMIT 1', _col, _t, _where) INTO r USING _val; RETURN r; END $lk$;
GRANT EXECUTE ON FUNCTION pg_temp.lookup(text, text, text, text) TO anon, authenticated;


SELECT pg_temp.check((SELECT bool_and(NOT public) FROM public.billing_products WHERE id LIKE 'data_%'), 'data plans start not for sale');
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000011d9', 'dp-admin@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000011d9', 'admin') ON CONFLICT DO NOTHING;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000011d9","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000011d9', true);
SELECT public.admin_set_product('data_pro_month', 6500, true, true);
SELECT pg_temp.check((SELECT price_kes = 6500 FROM public.billing_products WHERE id = 'data_pro_month'), 'an admin prices a plan and puts it on sale');
DO $$ BEGIN
  BEGIN PERFORM public.admin_set_product('welcome', 100, true, true); RAISE EXCEPTION 'FAILED: welcome gift put on sale';
  EXCEPTION WHEN raise_exception THEN RAISE NOTICE 'ok  the welcome gift stays free'; END;
END $$;
RESET ROLE;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000011d1', 'dp-owner@test.local'),
  ('00000000-0000-0000-0000-0000000011d2', 'dp-seat@test.local'), ('00000000-0000-0000-0000-0000000011d3', 'dp-free@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000011d1', 'investor'), ('00000000-0000-0000-0000-0000000011d2', 'investor'),
  ('00000000-0000-0000-0000-0000000011d3', 'founder') ON CONFLICT DO NOTHING;

-- A team plan paid twice: the second year starts when the first ends.
INSERT INTO public.billing_payments (id, user_id, kind, product_id, reference, amount_kes, status, paid_at) VALUES
  ('00000000-0000-0000-0000-0000000011e1', '00000000-0000-0000-0000-0000000011d1', 'package', 'data_team_year', 'dp-ref-1', 195000, 'pending', NULL);
UPDATE public.billing_payments SET status = 'success', paid_at = now() WHERE id = '00000000-0000-0000-0000-0000000011e1';
SELECT pg_temp.check((SELECT invoice_no ~ '^VP-\d{4}-\d{6}$' FROM public.billing_payments WHERE id = '00000000-0000-0000-0000-0000000011e1'), 'a paid payment gets an invoice number');
INSERT INTO public.billing_passes (user_id, product_id, payment_id, ends_at, allowances)
  SELECT '00000000-0000-0000-0000-0000000011d1', id, '00000000-0000-0000-0000-0000000011e1', now() + make_interval(hours => hours), allowances FROM public.billing_products WHERE id = 'data_team_year';
INSERT INTO public.billing_passes (user_id, product_id, ends_at, allowances)
  SELECT '00000000-0000-0000-0000-0000000011d1', id, now() + make_interval(hours => hours), allowances FROM public.billing_products WHERE id = 'data_team_year';
SELECT pg_temp.check((SELECT max(ends_at) > now() + interval '729 days' FROM public.billing_passes WHERE user_id = '00000000-0000-0000-0000-0000000011d1'),
  'renewing adds a year after the current end');

INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES ('dp-co', 'Plan Test Co', 'KE', '{Fintech}');
INSERT INTO public.investors (slug, name) VALUES ('dp-inv', 'Plan Test Ventures');
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url)
  SELECT pg_temp.lookup('companies', 'id', 'slug', 'dp-co')::uuid, 'Seed', 1000000, ('2025-0' || g || '-01')::date, 'published', 'https://dp.test/' || g FROM generate_series(1, 3) g;
INSERT INTO public.deal_investors (deal_id, investor_id, role)
  SELECT d.id, pg_temp.lookup('investors', 'id', 'slug', 'dp-inv')::uuid, 'lead' FROM public.deals d WHERE d.source_url LIKE 'https://dp.test/%';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000011d1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000011d1', true);
SELECT pg_temp.check((public.data_plan()->>'seats')::int = 5 AND (public.data_plan()->>'export_limit')::int = 5000, 'the owner sees the team plan');
SELECT public.data_seat_set('DP-Seat@test.local', true);
SELECT pg_temp.check((SELECT (x->>'count')::int = 3 AND x->'rows'->0->>'leads' = 'Plan Test Ventures' AND x->'rows'->0->>'sources' LIKE 'https://dp.test/%'
  FROM public.data_export_deals(_investor => pg_temp.lookup('investors', 'id', 'slug', 'dp-inv')::uuid, _lead_only => true) x), 'export with leads and sources');
SELECT pg_temp.check((public.billing_invoice('00000000-0000-0000-0000-0000000011e1')->>'item') = 'Market Team (year)', 'the payer reads their invoice');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000011d2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000011d2', true);
SELECT pg_temp.check((public.data_plan()->>'is_owner')::boolean = false AND (public.data_plan()->>'export_used')::int = 3, 'a seat uses the owner''s plan and monthly rows');
DO $$ BEGIN
  BEGIN PERFORM public.data_seat_set('someone@test.local', true); RAISE EXCEPTION 'FAILED: a seat changed seats';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only the owner changes seats'; END;
  BEGIN PERFORM public.billing_invoice('00000000-0000-0000-0000-0000000011e1'); RAISE EXCEPTION 'FAILED: someone else read the invoice';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  invoices are private'; END;
END $$;

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000011d3","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000011d3', true);
SELECT public.data_alert_add('sector', 'Fintech');
SELECT public.data_alert_add('investor', 'dp-inv', true);
SELECT pg_temp.check((SELECT label FROM public.data_alerts WHERE kind = 'investor') = 'Plan Test Ventures', 'an alert''s name comes from the data');
DO $$ BEGIN
  BEGIN PERFORM public.data_alert_add('country', 'KE'); RAISE EXCEPTION 'FAILED: a third free alert';
  EXCEPTION WHEN raise_exception THEN RAISE NOTICE 'ok  two alerts without a plan'; END;
  BEGIN PERFORM public.data_export_deals(); RAISE EXCEPTION 'FAILED: export without a plan';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  export needs a plan'; END;
  BEGIN PERFORM public.data_alerts_due(); RAISE EXCEPTION 'FAILED: browser ran the alert sender';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only the server sends alerts'; END;
END $$;
RESET ROLE;
-- (inside one transaction now() doesn't move: the alerts were set up a minute before the rounds)
UPDATE public.data_alerts SET created_at = now() - interval '1 minute' WHERE user_id = '00000000-0000-0000-0000-0000000011d3';
SELECT set_config('test.due', public.data_alerts_due()::text, true);
SELECT pg_temp.check((SELECT count(*) = 3 FROM jsonb_array_elements(current_setting('test.due')::jsonb) x, jsonb_array_elements(x->'items') it
  WHERE x->>'user_id' = '00000000-0000-0000-0000-0000000011d3' AND it->>'company' = 'Plan Test Co'),
  'new rounds reach the alerts, once per round even when two alerts match');
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.data_alerts_due()) x WHERE x->>'user_id' = '00000000-0000-0000-0000-0000000011d3'),
  'nothing is sent twice');
ROLLBACK;
