-- ─────────────────────────────────────────────────────────────────────────────
-- Billing: packages paid with M-Pesa / card through Paystack (KES, VAT included).
--   billing_products   the price list (change prices here, no deploy needed)
--   billing_payments   every Paystack payment: packages and advisor jobs
--   billing_passes     what a payment bought: allowances valid until ends_at
--   billing_usage      every use, so a failed AI call can be refunded exactly
--   billing_unlocks    investor profiles a founder has opened ("key investors")
-- The Edge Functions keep calling sim_spend_credits / sim_refund_credits; those now
-- use an active package first and old credits second.
-- Advisor jobs: VenturePrep collects the full amount; the split (30% ours when we found
-- the client, 10% when the advisor brought them) is recorded and paid out by an admin.
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Price list ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.billing_products (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  tagline     text NOT NULL DEFAULT '',
  price_kes   integer NOT NULL CHECK (price_kes >= 0),
  hours       integer NOT NULL CHECK (hours > 0),
  allowances  jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {"deck":2,"meeting":2,"investor":5,...}
  sort        integer NOT NULL DEFAULT 0,
  public      boolean NOT NULL DEFAULT true,        -- false: not for sale (welcome gift)
  active      boolean NOT NULL DEFAULT true,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.billing_products (id, name, tagline, price_kes, hours, allowances, sort, public) VALUES
  ('day',     'Day Access',   'Everything you need for one focused day',            100,  24, '{"deck":2,"meeting":2,"investor":5}', 1, true),
  ('pitch',   'Pitch Pack',   'A week to get your deck and pitch investor-ready',   300, 168, '{"deck":4,"meeting":6,"investor":15,"dna":1}', 2, true),
  ('deal',    'Deal Pack',    'Got a term sheet? Read it, practise, negotiate',      500, 336, '{"termsheet":4,"practice":4,"meeting":2,"investor":5}', 3, true),
  ('week',    'Raise Week',   'The week before your investor meetings',             700, 168, '{"deck":6,"meeting":12,"investor":30,"termsheet":2,"practice":3,"dna":1}', 4, true),
  ('month',   'Raise Month',  'A full month of raising — one payment, no renewal', 1999, 720, '{"deck":15,"meeting":40,"investor":100,"termsheet":6,"practice":10,"dna":2}', 5, true),
  ('welcome', 'Welcome gift', 'Try it free',                                          0, 168, '{"deck":1,"meeting":1,"investor":2}', 0, false)
ON CONFLICT (id) DO NOTHING;

-- ── Payments ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.billing_payments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind           text NOT NULL CHECK (kind IN ('package', 'advisor')),
  product_id     text REFERENCES public.billing_products(id),
  advisor_job_id uuid,                                -- advisor_requests.id (no FK: legacy table)
  reference      text NOT NULL UNIQUE,
  amount_kes     integer NOT NULL CHECK (amount_kes > 0),
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed', 'abandoned')),
  method         text,                                -- mpesa | checkout
  channel        text,                                -- what Paystack reports: mobile_money, card…
  phone          text,
  paystack       jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  paid_at        timestamptz,
  -- advisor split
  advisor_id     text,
  source         text NOT NULL DEFAULT 'marketplace' CHECK (source IN ('marketplace', 'advisor')),
  fee_pct        numeric,
  platform_kes   integer,
  advisor_kes    integer,
  payout_status  text NOT NULL DEFAULT 'not_due' CHECK (payout_status IN ('not_due', 'owed', 'paid')),
  payout_reference text,
  payout_note    text,
  paid_out_at    timestamptz,
  paid_out_by    uuid
);
CREATE INDEX IF NOT EXISTS billing_payments_user_idx ON public.billing_payments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS billing_payments_payout_idx ON public.billing_payments (kind, payout_status);

-- ── Passes ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.billing_passes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id  text NOT NULL REFERENCES public.billing_products(id),
  payment_id  uuid UNIQUE REFERENCES public.billing_payments(id) ON DELETE SET NULL,
  starts_at   timestamptz NOT NULL DEFAULT now(),
  ends_at     timestamptz NOT NULL,
  allowances  jsonb NOT NULL,
  used        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS billing_passes_user_idx ON public.billing_passes (user_id, ends_at DESC);

CREATE TABLE IF NOT EXISTS public.billing_usage (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  feature     text NOT NULL,
  unit        text,
  pass_id     uuid REFERENCES public.billing_passes(id) ON DELETE SET NULL,
  credits     integer NOT NULL DEFAULT 0,
  refunded    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS billing_usage_user_idx ON public.billing_usage (user_id, feature, id DESC);

CREATE TABLE IF NOT EXISTS public.billing_unlocks (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  investor_key text NOT NULL,
  source       text NOT NULL CHECK (source IN ('pass', 'free')),
  pass_id      uuid REFERENCES public.billing_passes(id) ON DELETE SET NULL,
  expires_at   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS billing_unlocks_user_idx ON public.billing_unlocks (user_id, investor_key, expires_at DESC);

-- ── Access ───────────────────────────────────────────────────────────────────
ALTER TABLE public.billing_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_passes   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_usage    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_unlocks  ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Price list is public" ON public.billing_products;
CREATE POLICY "Price list is public" ON public.billing_products FOR SELECT TO anon, authenticated USING (active AND public);
DROP POLICY IF EXISTS "Own payments" ON public.billing_payments;
CREATE POLICY "Own payments" ON public.billing_payments FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Own passes" ON public.billing_passes;
CREATE POLICY "Own passes" ON public.billing_passes FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Own usage" ON public.billing_usage;
CREATE POLICY "Own usage" ON public.billing_usage FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Own unlocks" ON public.billing_unlocks;
CREATE POLICY "Own unlocks" ON public.billing_unlocks FOR SELECT TO authenticated USING (user_id = auth.uid());
GRANT SELECT ON public.billing_products TO anon, authenticated;
GRANT SELECT ON public.billing_payments, public.billing_passes, public.billing_usage, public.billing_unlocks TO authenticated;
GRANT ALL ON public.billing_products, public.billing_payments, public.billing_passes, public.billing_usage, public.billing_unlocks TO service_role;

-- ── Spending ─────────────────────────────────────────────────────────────────
-- Feature names the Edge Functions use → the package allowance they draw on.
CREATE OR REPLACE FUNCTION public.billing_unit(_feature text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _feature
    WHEN 'deck_doctor' THEN 'deck'
    WHEN 'simulation' THEN 'meeting'
    WHEN 'deal_review' THEN 'termsheet'
    WHEN 'deal_practice' THEN 'practice'
    WHEN 'founder_dna' THEN 'dna'
    WHEN 'agent0' THEN 'dna'
    WHEN 'investor' THEN 'investor'
    ELSE NULL END
$$;

/** Takes one use from the package that ends soonest. Returns the pass id, or NULL. */
CREATE OR REPLACE FUNCTION public.billing_take(_user uuid, _unit text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p record;
BEGIN
  SELECT id, used INTO p FROM public.billing_passes
   WHERE user_id = _user AND now() >= starts_at AND now() < ends_at
     AND COALESCE((allowances->>_unit)::int, 0) > COALESCE((used->>_unit)::int, 0)
   ORDER BY ends_at LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.billing_passes SET used = jsonb_set(used, ARRAY[_unit], to_jsonb(COALESCE((used->>_unit)::int, 0) + 1))
   WHERE id = p.id;
  RETURN p.id;
END $$;

CREATE OR REPLACE FUNCTION public.sim_spend_credits(_user uuid, _feature text, _cost integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE bal integer; u text := public.billing_unit(_feature); pid uuid;
BEGIN
  IF _cost <= 0 OR _feature = 'deal_counter' THEN RETURN NULL; END IF;   -- counter-offer emails are free
  IF u IS NOT NULL THEN
    pid := public.billing_take(_user, u);
    IF pid IS NOT NULL THEN
      INSERT INTO public.billing_usage (user_id, feature, unit, pass_id) VALUES (_user, _feature, u, pid);
      RETURN NULL;
    END IF;
  END IF;
  -- Old credits still work until they run out.
  SELECT balance INTO bal FROM public.user_credits WHERE user_id = _user FOR UPDATE;
  IF NOT FOUND OR bal < _cost THEN
    RAISE EXCEPTION 'insufficient_credits: get a package to continue' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.user_credits SET balance = balance - _cost, lifetime_spent = lifetime_spent + _cost, updated_at = now() WHERE user_id = _user;
  INSERT INTO public.credit_transactions (id, user_id, amount, description, feature)
    VALUES (gen_random_uuid(), _user, -_cost, format('Used %s credits for %s', _cost, initcap(replace(_feature, '_', ' '))), _feature);
  INSERT INTO public.billing_usage (user_id, feature, unit, credits) VALUES (_user, _feature, u, _cost);
  RETURN bal - _cost;
END $$;

CREATE OR REPLACE FUNCTION public.sim_refund_credits(_user uuid, _feature text, _cost integer, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  SELECT * INTO r FROM public.billing_usage
   WHERE user_id = _user AND feature = _feature AND NOT refunded AND created_at > now() - interval '3 hours'
   ORDER BY id DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.billing_usage SET refunded = true WHERE id = r.id;
  IF r.pass_id IS NOT NULL THEN
    UPDATE public.billing_passes SET used = jsonb_set(used, ARRAY[r.unit], to_jsonb(greatest(COALESCE((used->>r.unit)::int, 0) - 1, 0)))
     WHERE id = r.pass_id;
  ELSIF r.credits > 0 THEN
    UPDATE public.user_credits SET balance = balance + r.credits, lifetime_spent = greatest(lifetime_spent - r.credits, 0), updated_at = now()
     WHERE user_id = _user;
    INSERT INTO public.credit_transactions (id, user_id, amount, description, feature)
      VALUES (gen_random_uuid(), _user, r.credits, format('Refund: %s (%s)', initcap(replace(_feature, '_', ' ')), _reason), _feature);
  END IF;
END $$;

/** Opens an investor's full profile: already open → free; else one "key investor" from a
    package (open while the package lasts); else one free a day. */
CREATE OR REPLACE FUNCTION public.billing_unlock_investor(_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); pid uuid; until timestamptz; free_used int;
BEGIN
  IF uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'auth_required'); END IF;
  IF _key IS NULL OR length(_key) > 200 THEN RETURN jsonb_build_object('ok', false, 'reason', 'bad_request'); END IF;
  SELECT expires_at INTO until FROM public.billing_unlocks WHERE user_id = uid AND investor_key = _key AND expires_at > now() ORDER BY expires_at DESC LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('ok', true, 'source', 'already', 'until', until); END IF;
  pid := public.billing_take(uid, 'investor');
  IF pid IS NOT NULL THEN
    SELECT ends_at INTO until FROM public.billing_passes WHERE id = pid;
    INSERT INTO public.billing_unlocks (user_id, investor_key, source, pass_id, expires_at) VALUES (uid, _key, 'pass', pid, until);
    INSERT INTO public.billing_usage (user_id, feature, unit, pass_id) VALUES (uid, 'investor', 'investor', pid);
    RETURN jsonb_build_object('ok', true, 'source', 'pass', 'until', until);
  END IF;
  SELECT count(*) INTO free_used FROM public.billing_unlocks WHERE user_id = uid AND source = 'free' AND created_at > now() - interval '24 hours';
  IF free_used < 1 THEN
    INSERT INTO public.billing_unlocks (user_id, investor_key, source, expires_at) VALUES (uid, _key, 'free', now() + interval '24 hours')
      RETURNING expires_at INTO until;
    RETURN jsonb_build_object('ok', true, 'source', 'free', 'until', until);
  END IF;
  RETURN jsonb_build_object('ok', false, 'reason', 'no_allowance');
END $$;

-- ── Fulfilment (called by the payments Edge Function after Paystack confirms) ──
/** Idempotent: grants a package or records an advisor payment once. _amount is in cents. */
CREATE OR REPLACE FUNCTION public.billing_fulfil(_reference text, _amount integer, _currency text, _channel text, _data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p record; prod record; pct numeric; ours integer; pid uuid;
BEGIN
  SELECT * INTO p FROM public.billing_payments WHERE reference = _reference FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'unknown_reference'); END IF;
  IF p.status = 'success' THEN RETURN jsonb_build_object('ok', true, 'already', true, 'kind', p.kind); END IF;
  IF upper(COALESCE(_currency, '')) <> 'KES' OR _amount < p.amount_kes * 100 THEN
    UPDATE public.billing_payments SET status = 'failed', paystack = _data WHERE id = p.id;
    RETURN jsonb_build_object('ok', false, 'reason', 'amount_mismatch');
  END IF;
  UPDATE public.billing_payments SET status = 'success', paid_at = now(), channel = _channel, paystack = _data WHERE id = p.id;
  IF p.kind = 'package' THEN
    SELECT * INTO prod FROM public.billing_products WHERE id = p.product_id;
    INSERT INTO public.billing_passes (user_id, product_id, payment_id, ends_at, allowances)
      VALUES (p.user_id, prod.id, p.id, now() + make_interval(hours => prod.hours), prod.allowances) RETURNING id INTO pid;
    INSERT INTO public.notifications (user_id, type, title, message, link)
      VALUES (p.user_id, 'payment', format('%s is active', prod.name), format('Paid KES %s. Valid until %s.', p.amount_kes, to_char(now() + make_interval(hours => prod.hours), 'DD Mon HH24:MI')), '/credits');
    RETURN jsonb_build_object('ok', true, 'kind', 'package', 'pass_id', pid);
  END IF;
  -- advisor job: we hold the money; record the split for payout
  pct := CASE p.source WHEN 'advisor' THEN 0.10 ELSE 0.30 END;
  ours := round(p.amount_kes * pct);
  UPDATE public.billing_payments SET fee_pct = pct, platform_kes = ours, advisor_kes = p.amount_kes - ours, payout_status = 'owed' WHERE id = p.id;
  UPDATE public.advisor_requests SET status = CASE WHEN status IN ('pending', 'accepted', 'review_pending', 'review_accepted') THEN 'in_progress' ELSE status END,
    payment_status = 'held', payment_reference = p.reference, payment_provider = 'paystack', payment_method = _channel, updated_at = now()
   WHERE id = p.advisor_job_id;
  -- the advisor's own panel reads advisor_transactions (in USD, at the app's fixed rate)
  BEGIN
    INSERT INTO public.advisor_transactions (id, request_id, amount_usd, status, paystack_reference, reference, provider, payment_method,
      platform_fee_usd, advisor_payout_usd, payout_status, created_at)
    VALUES (gen_random_uuid(), p.advisor_job_id, round(p.amount_kes / 130.0, 2), 'held', p.reference, p.reference, 'paystack', _channel,
      round(ours / 130.0, 2), round((p.amount_kes - ours) / 130.0, 2), 'pending', now());
  EXCEPTION WHEN others THEN NULL;  -- never block the payment over the legacy table
  END;
  RETURN jsonb_build_object('ok', true, 'kind', 'advisor', 'job_id', p.advisor_job_id);
END $$;

-- ── Admin: advisor payouts ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.billing_admin_payout(_payment uuid, _action text, _value text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p record; pct numeric; ours integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.billing_payments WHERE id = _payment AND kind = 'advisor' AND status = 'success' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payment not found'; END IF;
  IF _action = 'source' THEN
    IF p.payout_status = 'paid' THEN RAISE EXCEPTION 'already paid out'; END IF;
    IF _value NOT IN ('marketplace', 'advisor') THEN RAISE EXCEPTION 'bad source'; END IF;
    pct := CASE _value WHEN 'advisor' THEN 0.10 ELSE 0.30 END;
    ours := round(p.amount_kes * pct);
    UPDATE public.billing_payments SET source = _value, fee_pct = pct, platform_kes = ours, advisor_kes = p.amount_kes - ours WHERE id = p.id;
  ELSIF _action = 'paid' THEN
    UPDATE public.billing_payments SET payout_status = 'paid', payout_reference = left(_value, 120), paid_out_at = now(), paid_out_by = auth.uid() WHERE id = p.id;
  ELSIF _action = 'unpaid' THEN
    UPDATE public.billing_payments SET payout_status = 'owed', payout_reference = NULL, paid_out_at = NULL, paid_out_by = NULL WHERE id = p.id;
  ELSE RAISE EXCEPTION 'bad action';
  END IF;
  RETURN (SELECT to_jsonb(x) FROM public.billing_payments x WHERE id = p.id);
END $$;

REVOKE ALL ON FUNCTION public.billing_take(uuid, text), public.billing_fulfil(text, integer, text, text, jsonb),
  public.sim_spend_credits(uuid, text, integer), public.sim_refund_credits(uuid, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_take(uuid, text), public.billing_fulfil(text, integer, text, text, jsonb),
  public.sim_spend_credits(uuid, text, integer), public.sim_refund_credits(uuid, text, integer, text) TO service_role;
REVOKE ALL ON FUNCTION public.billing_unlock_investor(text), public.billing_admin_payout(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_unlock_investor(text), public.billing_admin_payout(uuid, text, text) TO authenticated;

-- ── Only the payments function can mark an advisor job paid ──────────────────
CREATE OR REPLACE FUNCTION public.advisor_requests_guard_payment() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.payment_status := 'unpaid'; NEW.payment_reference := NULL; NEW.payment_provider := NULL; NEW.payment_method := NULL;
    ELSIF NEW.payment_status IS DISTINCT FROM OLD.payment_status OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
       OR NEW.payment_provider IS DISTINCT FROM OLD.payment_provider OR NEW.payment_method IS DISTINCT FROM OLD.payment_method THEN
      -- a founder releasing held money to the advisor on acceptance is the one change allowed
      IF NOT (OLD.payment_status = 'held' AND NEW.payment_status IN ('released', 'transferred')
              AND NEW.payment_reference IS NOT DISTINCT FROM OLD.payment_reference) THEN
        RAISE EXCEPTION 'Payments are recorded by VenturePrep only' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advisor_requests_guard_payment ON public.advisor_requests;
CREATE TRIGGER advisor_requests_guard_payment BEFORE INSERT OR UPDATE ON public.advisor_requests
  FOR EACH ROW EXECUTE FUNCTION public.advisor_requests_guard_payment();

-- ── New users: a welcome package instead of 50 free credits ──────────────────
ALTER TABLE public.user_credits ALTER COLUMN balance SET DEFAULT 0;
CREATE OR REPLACE FUNCTION public.handle_new_user_extras()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w record;
BEGIN
  INSERT INTO public.user_credits (user_id, balance) VALUES (NEW.id, 0) ON CONFLICT DO NOTHING;
  SELECT * INTO w FROM public.billing_products WHERE id = 'welcome' AND active;
  IF FOUND THEN
    INSERT INTO public.billing_passes (user_id, product_id, ends_at, allowances)
      VALUES (NEW.id, w.id, now() + make_interval(hours => w.hours), w.allowances);
  END IF;
  INSERT INTO public.notifications (user_id, type, title, message, link)
    VALUES (NEW.id, 'welcome', 'Welcome to VenturePrep', 'Your Founder DNA is free, and so is your first deck review and investor meeting this week.', '/agent0');
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_extras() FROM PUBLIC, anon, authenticated;
