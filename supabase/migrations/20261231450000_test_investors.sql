-- ── Test investor accounts: one per investor type, for checking investor Home ──
-- An admin makes them in Admin › Users (admin-users "test_investor"): an email the admin
-- controls (e.g. their own address with +vc), a type, and a ready-made thesis for that
-- type. Sign-in is the normal email code. Test accounts:
--   * are verified investors with the thesis below (the admin can change it in the app);
--   * are left out of analytics (analytics_excluded);
--   * can look, but never contact founders or claim a fund (guard below and in
--     investor-dealflow), so no real founder ever hears from a made-up investor.

CREATE TABLE IF NOT EXISTS public.test_accounts (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  kind       text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.test_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read test accounts" ON public.test_accounts;
CREATE POLICY "admins read test accounts" ON public.test_accounts FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
REVOKE ALL ON public.test_accounts FROM anon;
GRANT SELECT ON public.test_accounts TO authenticated;

CREATE OR REPLACE FUNCTION public.is_test_account(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.test_accounts WHERE user_id = _uid)
$$;
REVOKE ALL ON FUNCTION public.is_test_account(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_test_account(uuid) TO authenticated, service_role;

-- The thesis each test type starts with (words from sign-up, lib/signup-options.ts).
CREATE OR REPLACE FUNCTION public.test_investor_preset(_type text)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _type
    WHEN 'VC' THEN '{"firm_name":"Test VC Fund","target_sectors":["Fintech","SaaS / B2B","Logistics"],"target_geographies":["Kenya","Nigeria","Egypt","South Africa"],
      "thesis_stages":["seed","series_a"],"target_business_models":["b2b","b2b2c"],"thesis_instruments":["equity","convertible"],
      "check_size_min_usd":250000,"check_size_max_usd":2000000}'
    WHEN 'Angel' THEN '{"firm_name":"Test Angel","target_sectors":["Fintech","Agtech","Healthtech","Edtech"],"target_geographies":["East Africa","West Africa"],
      "thesis_stages":["pre_seed","seed"],"thesis_instruments":["equity","convertible"],"check_size_min_usd":10000,"check_size_max_usd":50000}'
    WHEN 'DFI' THEN '{"firm_name":"Test DFI","target_sectors":["Climate/Cleantech","Fintech","Agtech","Logistics"],"target_geographies":["Pan-Africa"],
      "thesis_stages":["series_a","series_b","series_c_plus","growth"],"thesis_instruments":["equity","debt"],
      "thesis_impact":["climate","financial_inclusion","jobs","gender"],"invests_via_funds":true,"check_size_min_usd":2000000,"check_size_max_usd":25000000}'
    WHEN 'Family Office' THEN '{"firm_name":"Test Family Office","target_sectors":["Fintech","E-commerce","Healthtech"],"target_geographies":["Kenya","Nigeria","South Africa","Egypt"],
      "thesis_stages":["seed","series_a","series_b"],"thesis_instruments":["equity","debt"],"invests_via_funds":true,"check_size_min_usd":250000,"check_size_max_usd":3000000}'
    WHEN 'Accelerator' THEN '{"firm_name":"Test Accelerator","target_sectors":["Fintech","Agtech","Healthtech","Edtech","Climate/Cleantech","E-commerce"],"target_geographies":["East Africa","West Africa","Southern Africa"],
      "thesis_stages":["pre_seed"],"thesis_instruments":["equity","grant"],"check_size_min_usd":25000,"check_size_max_usd":150000}'
    WHEN 'Corporate' THEN '{"firm_name":"Test Corporate Ventures","target_sectors":["Fintech","Logistics","E-commerce"],"target_geographies":["Kenya","Nigeria","Ghana","Egypt","South Africa"],
      "thesis_stages":["seed","series_a","series_b"],"thesis_keywords":["payments","mobile money","logistics","insurance","delivery","merchants"],
      "check_size_min_usd":500000,"check_size_max_usd":5000000}'
    WHEN 'Impact fund' THEN '{"firm_name":"Test Impact Fund","target_sectors":["Climate/Cleantech","Agtech","Healthtech","Edtech"],"target_geographies":["East Africa","West Africa","Southern Africa"],
      "thesis_stages":["seed","series_a"],"thesis_instruments":["equity","debt"],"thesis_impact":["climate","food_security","health_access","education_access","women_led"],
      "invests_via_funds":true,"check_size_min_usd":250000,"check_size_max_usd":3000000}'
  END::jsonb
$$;

-- Makes _uid a verified test investor of _type (service role: called by admin-users after
-- it has checked the admin and created the sign-in).
CREATE OR REPLACE FUNCTION public.admin_test_investor_setup(_uid uuid, _type text, _by uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p jsonb := public.test_investor_preset(_type); name text := 'Test ' || _type || ' investor';
BEGIN
  IF p IS NULL THEN RAISE EXCEPTION 'Unknown investor type' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _uid AND role::text IN ('admin', 'advisor'))
     OR EXISTS (SELECT 1 FROM public.investor_profiles WHERE user_id = _uid AND NOT public.is_test_account(_uid)) THEN
    RAISE EXCEPTION 'That email belongs to a real account; use a new address' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.test_accounts (user_id, kind, created_by) VALUES (_uid, _type, _by)
  ON CONFLICT (user_id) DO UPDATE SET kind = EXCLUDED.kind;
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'investor') ON CONFLICT DO NOTHING;
  UPDATE public.profiles SET full_name = name WHERE id = _uid AND (full_name IS NULL OR full_name = '' OR full_name LIKE 'Test %');
  INSERT INTO public.analytics_excluded (user_id, note) VALUES (_uid, 'test investor: ' || _type) ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.investor_profiles (user_id, full_name, verified, created_at) VALUES (_uid, name, true, now())
  ON CONFLICT (user_id) DO UPDATE SET verified = true, full_name = name;
  UPDATE public.investor_profiles SET
    firm_name = p->>'firm_name', title = 'Test account', investor_type = _type,
    target_sectors = coalesce(p->'target_sectors', '[]'), target_stages = '[]', target_geographies = coalesce(p->'target_geographies', '[]'),
    target_business_models = coalesce(p->'target_business_models', '[]'), thesis_stages = coalesce(p->'thesis_stages', '[]'),
    thesis_instruments = coalesce(p->'thesis_instruments', '[]'), thesis_impact = coalesce(p->'thesis_impact', '[]'),
    thesis_keywords = coalesce(p->'thesis_keywords', '[]'), invests_via_funds = coalesce((p->>'invests_via_funds')::boolean, false),
    check_size_min_usd = (p->>'check_size_min_usd')::double precision, check_size_max_usd = (p->>'check_size_max_usd')::double precision
  WHERE user_id = _uid;
  RETURN jsonb_build_object('user_id', _uid, 'type', _type, 'kind', public.thesis_kind(_type));
END $$;
REVOKE ALL ON FUNCTION public.admin_test_investor_setup(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_test_investor_setup(uuid, text, uuid) TO service_role;

-- The list for Admin › Users.
CREATE OR REPLACE FUNCTION public.admin_test_accounts()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', t.user_id, 'email', u.email, 'type', t.kind, 'created_at', t.created_at,
                     'last_sign_in_at', u.last_sign_in_at) ORDER BY t.created_at)
                     FROM public.test_accounts t JOIN auth.users u ON u.id = t.user_id), '[]');
END $$;
REVOKE ALL ON FUNCTION public.admin_test_accounts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_test_accounts() TO authenticated;

-- ── Test accounts never reach real founders or funds ─────────────────────────
CREATE OR REPLACE FUNCTION public.guard_test_investor_intro()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_test_account(NEW.investor_user_id) THEN
    RAISE EXCEPTION 'Test accounts can''t contact founders' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_test_investor_intro ON public.intro_requests;
CREATE TRIGGER guard_test_investor_intro BEFORE INSERT ON public.intro_requests FOR EACH ROW EXECUTE FUNCTION public.guard_test_investor_intro();

CREATE OR REPLACE FUNCTION public.guard_test_fund_claim()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.claimed_by IS NOT NULL AND NEW.claimed_by IS DISTINCT FROM OLD.claimed_by AND public.is_test_account(NEW.claimed_by) THEN
    RAISE EXCEPTION 'Test accounts can''t claim a fund' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_test_fund_claim ON public.investors;
CREATE TRIGGER guard_test_fund_claim BEFORE UPDATE OF claimed_by ON public.investors FOR EACH ROW EXECUTE FUNCTION public.guard_test_fund_claim();

-- An existing sign-in by email (admin-users reuses it instead of making a second one).
CREATE OR REPLACE FUNCTION public.admin_user_id_by_email(_email text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM auth.users WHERE lower(email) = lower(trim(_email)) LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.admin_user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_user_id_by_email(text) TO service_role;
