-- ─────────────────────────────────────────────────────────────────────────────
-- Packages only: old credits are retired.
--   1. sim_spend_credits draws only on an active package; no credit fallback.
--      (Name, arguments and the 'insufficient_credits' error stay, so the Edge
--      Functions need no change.)
--   2. Every remaining credit balance (the old 50 welcome credits) is set to 0,
--      with one line in credit_transactions per user so the history stays honest.
-- New users already get the free welcome package and 0 credits
-- (handle_new_user_extras, 20261212090000). Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.sim_spend_credits(_user uuid, _feature text, _cost integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u text := public.billing_unit(_feature); pid uuid;
BEGIN
  IF _cost <= 0 OR _feature = 'deal_counter' THEN RETURN NULL; END IF;   -- counter-offer emails are free
  IF u IS NOT NULL THEN
    pid := public.billing_take(_user, u);
    IF pid IS NOT NULL THEN
      INSERT INTO public.billing_usage (user_id, feature, unit, pass_id) VALUES (_user, _feature, u, pid);
      RETURN NULL;
    END IF;
  END IF;
  RAISE EXCEPTION 'insufficient_credits: get a package to continue' USING ERRCODE = 'P0001';
END $$;
REVOKE ALL ON FUNCTION public.sim_spend_credits(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sim_spend_credits(uuid, text, integer) TO service_role;

-- Retire the old balances.
INSERT INTO public.credit_transactions (id, user_id, amount, description, feature)
  SELECT gen_random_uuid(), user_id, -balance, 'Old credits retired: VenturePrep now uses packages', 'credits_retired'
    FROM public.user_credits WHERE balance > 0;
UPDATE public.user_credits SET balance = 0, updated_at = now() WHERE balance <> 0;
