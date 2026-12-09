-- ── Refunds and chargebacks after a successful payment (audit #6) ────────────
-- Before: a payment that Paystack later refunded, or a card holder disputed,
-- kept its package running and its advisor payout "owed".
-- Now the payments webhook calls billing_reverse():
--   refund            payment 'refunded'; its package ends now; advisor payout cancelled
--                     (or flagged if already paid out); the founder is told
--   dispute           payment 'disputed'; advisor payout on hold; admins are told
--   dispute_won       back to 'success'; payout owed again
--   dispute_lost      treated as a refund
-- Rollback: drop billing_reverse; restore the two CHECK constraints below.

ALTER TABLE public.billing_payments DROP CONSTRAINT IF EXISTS billing_payments_status_check;
ALTER TABLE public.billing_payments ADD CONSTRAINT billing_payments_status_check
  CHECK (status = ANY (ARRAY['pending', 'success', 'failed', 'abandoned', 'refunded', 'disputed']));
ALTER TABLE public.billing_payments DROP CONSTRAINT IF EXISTS billing_payments_payout_status_check;
ALTER TABLE public.billing_payments ADD CONSTRAINT billing_payments_payout_status_check
  CHECK (payout_status = ANY (ARRAY['not_due', 'owed', 'paid', 'on_hold', 'cancelled']));
ALTER TABLE public.billing_payments ADD COLUMN IF NOT EXISTS reversed_at timestamptz;
ALTER TABLE public.billing_payments ADD COLUMN IF NOT EXISTS reversal jsonb;

CREATE OR REPLACE FUNCTION public.billing_reverse(_reference text, _kind text, _data jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.billing_payments;
  ended int := 0;
  admin_id uuid;
BEGIN
  IF _kind NOT IN ('refund', 'dispute', 'dispute_won', 'dispute_lost') THEN RAISE EXCEPTION 'bad kind %', _kind; END IF;
  SELECT * INTO p FROM public.billing_payments WHERE reference = _reference FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_found'); END IF;
  IF p.status NOT IN ('success', 'disputed') THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_paid', 'status', p.status); END IF;

  IF _kind IN ('refund', 'dispute_lost') THEN
    IF p.status = 'refunded' THEN RETURN jsonb_build_object('ok', true, 'already', true); END IF;
    UPDATE public.billing_payments SET status = 'refunded', reversed_at = now(),
      reversal = jsonb_build_object('kind', _kind, 'data', _data),
      payout_status = CASE WHEN payout_status = 'paid' THEN 'paid' WHEN kind = 'advisor' THEN 'cancelled' ELSE payout_status END,
      payout_note = CASE WHEN payout_status = 'paid' THEN 'Refunded to the founder after the advisor was paid: recover or write off.' ELSE payout_note END
     WHERE id = p.id;
    UPDATE public.billing_passes SET ends_at = least(ends_at, now()) WHERE payment_id = p.id AND ends_at > now();
    GET DIAGNOSTICS ended = ROW_COUNT;
    IF p.kind = 'advisor' AND p.advisor_job_id IS NOT NULL THEN
      UPDATE public.advisor_requests SET payment_status = 'refunded', updated_at = now() WHERE id = p.advisor_job_id;
    END IF;
    INSERT INTO public.notifications (user_id, type, title, message, link, entity_id, entity_type)
    VALUES (p.user_id, 'payment', 'Your payment was refunded',
      format('KES %s (%s) was refunded.%s', p.amount_kes, p.reference,
             CASE WHEN ended > 0 THEN ' The package it paid for has ended.' ELSE '' END),
      '/credits', p.id::text, 'billing_payment');

  ELSIF _kind = 'dispute' THEN
    UPDATE public.billing_payments SET status = 'disputed', reversal = jsonb_build_object('kind', 'dispute', 'data', _data),
      payout_status = CASE WHEN payout_status = 'owed' THEN 'on_hold' ELSE payout_status END
     WHERE id = p.id;

  ELSIF _kind = 'dispute_won' THEN
    UPDATE public.billing_payments SET status = 'success', reversal = jsonb_build_object('kind', 'dispute_won', 'data', _data),
      payout_status = CASE WHEN payout_status = 'on_hold' THEN 'owed' ELSE payout_status END
     WHERE id = p.id;
  END IF;

  -- Tell every admin: money moved back, or might.
  FOR admin_id IN SELECT user_id FROM public.user_roles WHERE role = 'admin' LOOP
    INSERT INTO public.notifications (user_id, type, title, message, link, entity_id, entity_type)
    VALUES (admin_id, 'admin', format('Payment %s: %s', p.reference, replace(_kind, '_', ' ')),
      format('KES %s, %s payment. Check Admin › Payouts.', p.amount_kes, p.kind), '/admin/dashboard', p.id::text, 'billing_payment');
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'kind', _kind, 'passes_ended', ended);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.billing_reverse(text, text, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_reverse(text, text, jsonb) TO service_role;

-- Payout actions must not pay out money that was refunded or is disputed.
CREATE OR REPLACE FUNCTION public.billing_admin_payout(_payment uuid, _action text, _value text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE p record; pct numeric; ours integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.billing_payments WHERE id = _payment AND kind = 'advisor' AND status = 'success' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payment not found, refunded or disputed'; END IF;
  IF _action = 'source' THEN
    IF p.payout_status = 'paid' THEN RAISE EXCEPTION 'already paid out'; END IF;
    IF _value NOT IN ('marketplace', 'advisor') THEN RAISE EXCEPTION 'bad source'; END IF;
    pct := CASE _value WHEN 'advisor' THEN 0.10 ELSE 0.30 END;
    ours := round(p.amount_kes * pct);
    UPDATE public.billing_payments SET source = _value, fee_pct = pct, platform_kes = ours, advisor_kes = p.amount_kes - ours WHERE id = p.id;
  ELSIF _action = 'paid' THEN
    IF p.payout_status NOT IN ('owed', 'paid') THEN RAISE EXCEPTION 'this payout is %', p.payout_status; END IF;
    UPDATE public.billing_payments SET payout_status = 'paid', payout_reference = left(_value, 120), paid_out_at = now(), paid_out_by = auth.uid() WHERE id = p.id;
  ELSIF _action = 'unpaid' THEN
    UPDATE public.billing_payments SET payout_status = 'owed', payout_reference = NULL, paid_out_at = NULL, paid_out_by = NULL WHERE id = p.id;
  ELSE RAISE EXCEPTION 'bad action';
  END IF;
  RETURN (SELECT to_jsonb(x) FROM public.billing_payments x WHERE id = p.id);
END;
$$;
GRANT EXECUTE ON FUNCTION public.billing_admin_payout(uuid, text, text) TO authenticated;
