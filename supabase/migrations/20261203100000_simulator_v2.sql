-- Investor Simulator v2 (sim-room Edge Function)
--  • sim_weights      — what investors weigh at each stage (admin-editable; drives
--                       how long the investor spends on each area and the score)
--  • sim_eval_runs    — nightly scripted-founder quality checks
--  • sim_spend_credits / sim_refund_credits — atomic credit charge for a meeting
--    (same rules as the Python backend: 50 free credits on first use)

CREATE TABLE IF NOT EXISTS public.sim_weights (
  stage       text NOT NULL CHECK (stage IN ('pre_seed','seed','series_a','series_b')),
  dim_key     text NOT NULL,
  weight      integer NOT NULL CHECK (weight BETWEEN 0 AND 100),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  PRIMARY KEY (stage, dim_key)
);
ALTER TABLE public.sim_weights ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Signed-in users read sim weights" ON public.sim_weights;
CREATE POLICY "Signed-in users read sim weights" ON public.sim_weights FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admins manage sim weights" ON public.sim_weights;
CREATE POLICY "Admins manage sim weights" ON public.sim_weights FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

INSERT INTO public.sim_weights (stage, dim_key, weight) VALUES
  ('pre_seed','founder_team',35), ('pre_seed','problem_insight',20), ('pre_seed','market',15),
  ('pre_seed','early_signal',15), ('pre_seed','vision',10), ('pre_seed','ask',5),
  ('seed','traction',30), ('seed','team',20), ('seed','customers_gtm',15),
  ('seed','market',15), ('seed','unit_economics',10), ('seed','round',10),
  ('series_a','growth_metrics',30), ('series_a','unit_economics',25), ('series_a','gtm_efficiency',15),
  ('series_a','moat',10), ('series_a','team',10), ('series_a','plan',10),
  ('series_b','scale_metrics',25), ('series_b','efficiency',25), ('series_b','market_position',15),
  ('series_b','org',15), ('series_b','profitability',10), ('series_b','plan',10)
ON CONFLICT (stage, dim_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.sim_eval_runs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  stage       text NOT NULL,
  profile     text NOT NULL,
  passed      boolean NOT NULL,
  checks      jsonb NOT NULL DEFAULT '{}'::jsonb,
  transcript  jsonb NOT NULL DEFAULT '[]'::jsonb,
  model_info  jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.sim_eval_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read sim eval runs" ON public.sim_eval_runs;
CREATE POLICY "Admins read sim eval runs" ON public.sim_eval_runs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE INDEX IF NOT EXISTS sim_eval_runs_created_idx ON public.sim_eval_runs (created_at DESC);

-- Charge credits for a feature atomically. Returns the new balance; raises
-- 'insufficient_credits' (P0001) when the balance is too low.
CREATE OR REPLACE FUNCTION public.sim_spend_credits(_user uuid, _feature text, _cost integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE bal integer;
BEGIN
  IF _cost <= 0 THEN RETURN NULL; END IF;
  SELECT balance INTO bal FROM public.user_credits WHERE user_id = _user FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.user_credits (id, user_id, balance, lifetime_spent) VALUES (gen_random_uuid(), _user, 50, 0);
    INSERT INTO public.credit_transactions (id, user_id, amount, description, feature)
      VALUES (gen_random_uuid(), _user, 50, 'Welcome bonus — 50 free VenturePrepCredits', 'signup_bonus');
    bal := 50;
  END IF;
  IF bal < _cost THEN
    RAISE EXCEPTION 'insufficient_credits: this costs % credits and you have %', _cost, bal USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.user_credits SET balance = balance - _cost, lifetime_spent = lifetime_spent + _cost, updated_at = now()
    WHERE user_id = _user;
  INSERT INTO public.credit_transactions (id, user_id, amount, description, feature)
    VALUES (gen_random_uuid(), _user, -_cost, format('Used %s credits for %s', _cost, initcap(replace(_feature, '_', ' '))), _feature);
  RETURN bal - _cost;
END $$;

CREATE OR REPLACE FUNCTION public.sim_refund_credits(_user uuid, _feature text, _cost integer, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _cost <= 0 THEN RETURN; END IF;
  UPDATE public.user_credits SET balance = balance + _cost, lifetime_spent = greatest(lifetime_spent - _cost, 0), updated_at = now()
    WHERE user_id = _user;
  INSERT INTO public.credit_transactions (id, user_id, amount, description, feature)
    VALUES (gen_random_uuid(), _user, _cost, format('Refund: %s (%s)', initcap(replace(_feature, '_', ' ')), _reason), _feature);
END $$;

REVOKE ALL ON FUNCTION public.sim_spend_credits(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sim_refund_credits(uuid, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sim_spend_credits(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.sim_refund_credits(uuid, text, integer, text) TO service_role;
