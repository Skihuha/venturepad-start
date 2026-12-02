-- ─────────────────────────────────────────────────────────────────────────────
-- Keep investor_profiles in step with investor role applications.
--  • An approved investor application creates/updates the investor's profile
--    from the application form (firm, title, thesis) and marks it verified.
--  • A rejected one un-verifies it.
-- Runs server-side, so it applies whichever admin screen made the decision.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.sync_investor_profile_from_application()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p jsonb := coalesce(NEW.payload, '{}'::jsonb);
  arr_or_empty jsonb;
BEGIN
  IF NEW.kind <> 'investor' OR NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'approved' THEN
    INSERT INTO public.investor_profiles AS ip (
      user_id, full_name, firm_name, title, investor_type, linkedin_url, website, verified,
      check_size_min_usd, check_size_max_usd,
      target_sectors, target_stages, target_geographies, target_business_models, created_at)
    SELECT NEW.user_id,
      left(coalesce(NULLIF(trim(p->>'full_name'), ''), u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1), 'Investor'), 200),
      left(NULLIF(trim(p->>'firm_name'), ''), 200),
      left(NULLIF(trim(p->>'title'), ''), 120),
      left(NULLIF(trim(p->>'investor_type'), ''), 60),
      left(NULLIF(trim(p->>'linkedin_url'), ''), 300),
      left(NULLIF(trim(p->>'website'), ''), 300),
      true,
      NULLIF(p->>'check_size_min_usd', '')::double precision,
      NULLIF(p->>'check_size_max_usd', '')::double precision,
      CASE WHEN jsonb_typeof(p->'target_sectors') = 'array' THEN p->'target_sectors' ELSE '[]'::jsonb END,
      CASE WHEN jsonb_typeof(p->'target_stages') = 'array' THEN p->'target_stages' ELSE '[]'::jsonb END,
      CASE WHEN jsonb_typeof(p->'target_geographies') = 'array' THEN p->'target_geographies' ELSE '[]'::jsonb END,
      CASE WHEN jsonb_typeof(p->'target_business_models') = 'array' THEN p->'target_business_models' ELSE '[]'::jsonb END,
      now()
    FROM auth.users u WHERE u.id = NEW.user_id
    ON CONFLICT (user_id) DO UPDATE SET
      verified = true,
      -- keep what the investor already edited; fill only the gaps from the form
      firm_name = coalesce(ip.firm_name, EXCLUDED.firm_name),
      title = coalesce(ip.title, EXCLUDED.title),
      investor_type = coalesce(ip.investor_type, EXCLUDED.investor_type),
      linkedin_url = coalesce(ip.linkedin_url, EXCLUDED.linkedin_url),
      website = coalesce(ip.website, EXCLUDED.website),
      check_size_min_usd = coalesce(ip.check_size_min_usd, EXCLUDED.check_size_min_usd),
      check_size_max_usd = coalesce(ip.check_size_max_usd, EXCLUDED.check_size_max_usd),
      target_sectors = CASE WHEN coalesce(jsonb_array_length(ip.target_sectors), 0) > 0 THEN ip.target_sectors ELSE EXCLUDED.target_sectors END,
      target_stages = CASE WHEN coalesce(jsonb_array_length(ip.target_stages), 0) > 0 THEN ip.target_stages ELSE EXCLUDED.target_stages END,
      target_geographies = CASE WHEN coalesce(jsonb_array_length(ip.target_geographies), 0) > 0 THEN ip.target_geographies ELSE EXCLUDED.target_geographies END,
      target_business_models = CASE WHEN coalesce(jsonb_array_length(ip.target_business_models), 0) > 0 THEN ip.target_business_models ELSE EXCLUDED.target_business_models END;
  ELSIF NEW.status = 'rejected' THEN
    UPDATE public.investor_profiles SET verified = false WHERE user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_investor_profile_from_application() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sync_investor_profile_from_application ON public.role_applications;
CREATE TRIGGER sync_investor_profile_from_application
  AFTER UPDATE OF status ON public.role_applications
  FOR EACH ROW EXECUTE FUNCTION public.sync_investor_profile_from_application();

-- Application status for the signed-in investor across both sources:
-- role_applications (current) and the 3 approvals carried over from the old project.
CREATE OR REPLACE FUNCTION public.my_investor_application_status()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    (SELECT jsonb_build_object('status', status, 'rejection_reason', review_note, 'applied_at', created_at)
       FROM public.role_applications WHERE user_id = auth.uid() AND kind = 'investor' LIMIT 1),
    (SELECT jsonb_build_object('status', 'approved', 'auto_verified', true, 'applied_at', created_at)
       FROM public.investor_profiles WHERE user_id = auth.uid() AND verified LIMIT 1),
    (SELECT jsonb_build_object('status', status, 'auto_verified', auto_verified,
                               'rejection_reason', rejection_reason, 'applied_at', created_at)
       FROM public.investor_applications WHERE user_id = auth.uid() ORDER BY created_at DESC LIMIT 1),
    jsonb_build_object('status', 'not_applied'))
$$;
REVOKE EXECUTE ON FUNCTION public.my_investor_application_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_investor_application_status() TO authenticated;
