-- ─────────────────────────────────────────────────────────────────────────────
-- Investor Command Center P0: investors read and edit their own firm + thesis.
-- investor_profiles was carried over from the old project (3 verified rows) and
-- is the single source for firm, title and thesis.
--  • owner reads their row; admins read all
--  • edits go through update_my_investor_profile(), which can't touch
--    `verified` / `matched_listing_id` (only admins change those)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE UNIQUE INDEX IF NOT EXISTS investor_profiles_user_id_key ON public.investor_profiles (user_id);

DROP POLICY IF EXISTS "Investors read own profile" ON public.investor_profiles;
CREATE POLICY "Investors read own profile" ON public.investor_profiles
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins read investor profiles" ON public.investor_profiles;
CREATE POLICY "Admins read investor profiles" ON public.investor_profiles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins update investor profiles" ON public.investor_profiles;
CREATE POLICY "Admins update investor profiles" ON public.investor_profiles
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Investors read own application" ON public.investor_applications;
CREATE POLICY "Investors read own application" ON public.investor_applications
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- Owner edit: only the fields an investor controls. Creates the row on first save
-- for investor accounts that never had one (verified stays false until an admin
-- or an approved role application sets it).
CREATE OR REPLACE FUNCTION public.update_my_investor_profile(p jsonb)
RETURNS public.investor_profiles
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  row public.investor_profiles;
  arr text[];
  lo double precision;
  hi double precision;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '28000'; END IF;
  IF NOT (public.has_role(uid, 'investor') OR public.has_role(uid, 'admin')) THEN
    RAISE EXCEPTION 'Only investor accounts have an investor profile' USING ERRCODE = '42501';
  END IF;

  lo := NULLIF(p->>'check_size_min_usd', '')::double precision;
  hi := NULLIF(p->>'check_size_max_usd', '')::double precision;
  IF lo < 0 OR hi < 0 OR (lo IS NOT NULL AND hi IS NOT NULL AND lo > hi) THEN
    RAISE EXCEPTION 'Cheque size: minimum must be ≤ maximum and not negative' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.investor_profiles (user_id, full_name, verified, created_at)
  SELECT uid,
         left(coalesce(NULLIF(trim(p->>'full_name'), ''), u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1), 'Investor'), 200),
         false, now()
  FROM auth.users u WHERE u.id = uid
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.investor_profiles SET
    full_name   = CASE WHEN NULLIF(trim(p->>'full_name'), '') IS NOT NULL THEN left(trim(p->>'full_name'), 200) ELSE full_name END,
    firm_name   = CASE WHEN p ? 'firm_name'    THEN left(NULLIF(trim(p->>'firm_name'), ''), 200)    ELSE firm_name END,
    title       = CASE WHEN p ? 'title'        THEN left(NULLIF(trim(p->>'title'), ''), 120)        ELSE title END,
    investor_type = CASE WHEN p ? 'investor_type' THEN left(NULLIF(trim(p->>'investor_type'), ''), 60) ELSE investor_type END,
    linkedin_url = CASE WHEN p ? 'linkedin_url' THEN left(NULLIF(trim(p->>'linkedin_url'), ''), 300) ELSE linkedin_url END,
    website     = CASE WHEN p ? 'website'      THEN left(NULLIF(trim(p->>'website'), ''), 300)      ELSE website END,
    check_size_min_usd = CASE WHEN p ? 'check_size_min_usd' THEN lo ELSE check_size_min_usd END,
    check_size_max_usd = CASE WHEN p ? 'check_size_max_usd' THEN hi ELSE check_size_max_usd END,
    target_sectors = CASE WHEN jsonb_typeof(p->'target_sectors') = 'array'
      THEN (SELECT to_jsonb(coalesce(array_agg(DISTINCT left(trim(v), 60)), '{}')) FROM jsonb_array_elements_text(p->'target_sectors') v WHERE trim(v) <> '')
      ELSE target_sectors END,
    target_stages = CASE WHEN jsonb_typeof(p->'target_stages') = 'array'
      THEN (SELECT to_jsonb(coalesce(array_agg(DISTINCT left(trim(v), 60)), '{}')) FROM jsonb_array_elements_text(p->'target_stages') v WHERE trim(v) <> '')
      ELSE target_stages END,
    target_geographies = CASE WHEN jsonb_typeof(p->'target_geographies') = 'array'
      THEN (SELECT to_jsonb(coalesce(array_agg(DISTINCT left(trim(v), 60)), '{}')) FROM jsonb_array_elements_text(p->'target_geographies') v WHERE trim(v) <> '')
      ELSE target_geographies END,
    target_business_models = CASE WHEN jsonb_typeof(p->'target_business_models') = 'array'
      THEN (SELECT to_jsonb(coalesce(array_agg(DISTINCT left(trim(v), 60)), '{}')) FROM jsonb_array_elements_text(p->'target_business_models') v WHERE trim(v) <> '')
      ELSE target_business_models END
  WHERE user_id = uid
  RETURNING * INTO row;
  RETURN row;
END $$;

REVOKE EXECUTE ON FUNCTION public.update_my_investor_profile(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_investor_profile(jsonb) TO authenticated;
