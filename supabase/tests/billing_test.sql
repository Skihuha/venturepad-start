-- Money: refunds and disputes (audit #6).
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000a1', 'payer@test.local');
INSERT INTO public.billing_payments (id, user_id, kind, product_id, amount_kes, reference, status)
  SELECT '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'package', id, 100, 'vp_test_1', 'pending'
  FROM public.billing_products ORDER BY price_kes LIMIT 1;
SELECT public.billing_fulfil('vp_test_1', 10000, 'KES', 'card', '{}'::jsonb);
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.billing_passes WHERE payment_id = '00000000-0000-0000-0000-0000000000b1' AND ends_at > now()), 'a paid package is active');
SELECT pg_temp.check((SELECT (public.billing_fulfil('vp_test_1', 10000, 'KES', 'card', '{}'::jsonb) ->> 'already')::boolean), 'the same payment cannot be fulfilled twice');

SELECT public.billing_reverse('vp_test_1', 'dispute', '{}');
SELECT pg_temp.check((SELECT status = 'disputed' FROM public.billing_payments WHERE reference = 'vp_test_1'), 'a chargeback marks the payment disputed');
SELECT public.billing_reverse('vp_test_1', 'dispute_lost', '{}');
SELECT pg_temp.check((SELECT status = 'refunded' FROM public.billing_payments WHERE reference = 'vp_test_1'), 'a lost dispute refunds');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.billing_passes WHERE payment_id = '00000000-0000-0000-0000-0000000000b1' AND ends_at > now()), 'the refunded package has ended');
SELECT pg_temp.check((SELECT (public.billing_reverse('vp_test_1', 'refund', '{}') ->> 'ok')::boolean = false), 'a second refund does nothing');

INSERT INTO public.billing_payments (user_id, kind, product_id, amount_kes, reference, status)
  SELECT '00000000-0000-0000-0000-0000000000a1', 'package', id, 100, 'vp_test_2', 'pending' FROM public.billing_products ORDER BY price_kes LIMIT 1;
SELECT pg_temp.check((SELECT public.billing_fulfil('vp_test_2', 500, 'KES', 'card', '{}'::jsonb) ->> 'reason') = 'amount_mismatch', 'paying less than the price grants nothing');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.billing_passes p JOIN public.billing_payments b ON b.id = p.payment_id WHERE b.reference = 'vp_test_2'), 'no package for an underpayment');

-- Packages only: old credits no longer pay for anything.
DELETE FROM public.billing_passes WHERE user_id = '00000000-0000-0000-0000-0000000000a1';
INSERT INTO public.user_credits (user_id, balance) VALUES ('00000000-0000-0000-0000-0000000000a1', 50)
  ON CONFLICT (user_id) DO UPDATE SET balance = 50;
DO $$ BEGIN
  BEGIN PERFORM public.sim_spend_credits('00000000-0000-0000-0000-0000000000a1', 'deck_doctor', 8);
    RAISE EXCEPTION 'FAILED: old credits still pay for a deck review';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'insufficient_credits%' THEN RAISE; END IF;
    RAISE NOTICE 'ok  old credits do not pay; a package is needed';
  END;
END $$;
SELECT pg_temp.check((SELECT balance = 50 FROM public.user_credits WHERE user_id = '00000000-0000-0000-0000-0000000000a1'), 'a refused use takes no credits');

SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM public.billing_reverse('vp_test_2', 'dispute_won', '{}'); RAISE EXCEPTION 'FAILED: users can call billing_reverse';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  users cannot call billing_reverse'; END;
  BEGIN PERFORM public.billing_fulfil('vp_test_2', 10000, 'KES', 'card', '{}'::jsonb); RAISE EXCEPTION 'FAILED: users can call billing_fulfil';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  users cannot call billing_fulfil'; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo 'Billing tests passed'
