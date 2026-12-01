-- ─────────────────────────────────────────────────────────────────────────────
-- Auth hardening + role applications (Lovable Cloud)
--
-- 1. claim_signup_role(): lets a brand-new account (< 30 min old) pick
--    founder / advisor / investor ONCE. Needed for Google sign-up: when
--    handle_new_user() runs, Google's metadata has no role, so every Google
--    sign-up was stored as 'founder' for good.
-- 2. role_applications: advisor / investor applications, previously POSTed to
--    the Python API (unreachable in production).
-- 3. admin_list_role_mismatches(): lets admins find existing accounts whose
--    chosen role (metadata) differs from their stored role, for manual review.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. One-time signup role claim ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.signup_role_claims (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role       public.app_role NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
-- No policies: only SECURITY DEFINER functions and service_role touch it.
ALTER TABLE public.signup_role_claims ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.signup_role_claims TO service_role;

CREATE OR REPLACE FUNCTION public.current_app_role(_user_id uuid)
RETURNS public.app_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.user_roles
  WHERE user_id = _user_id
  ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'advisor' THEN 1 WHEN 'investor' THEN 2 ELSE 3 END
  LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.current_app_role(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_signup_role(p_role public.app_role)
RETURNS public.app_role
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid      uuid := auth.uid();
  created  timestamptz;
  existing public.app_role;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  IF p_role NOT IN ('founder', 'advisor', 'investor') THEN
    RAISE EXCEPTION 'Role % cannot be self-assigned', p_role USING ERRCODE = '42501';
  END IF;

  existing := public.current_app_role(uid);
  -- Admins are never downgraded by this path.
  IF existing = 'admin' THEN RETURN existing; END IF;

  -- Already claimed once: return what was stored, never change it again.
  IF EXISTS (SELECT 1 FROM public.signup_role_claims WHERE user_id = uid) THEN
    RETURN coalesce(existing, 'founder');
  END IF;

  SELECT u.created_at INTO created FROM auth.users u WHERE u.id = uid;
  IF created IS NULL OR created < now() - interval '30 minutes' THEN
    -- Existing accounts can't switch role themselves; an admin must do it.
    RETURN coalesce(existing, 'founder');
  END IF;

  INSERT INTO public.signup_role_claims (user_id, role) VALUES (uid, p_role);
  DELETE FROM public.user_roles WHERE user_id = uid AND role <> 'admin';
  INSERT INTO public.user_roles (user_id, role) VALUES (uid, p_role) ON CONFLICT DO NOTHING;
  RETURN p_role;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_signup_role(public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_signup_role(public.app_role) TO authenticated;

-- Admin-only report of accounts whose sign-up choice and stored role differ.
CREATE OR REPLACE FUNCTION public.admin_list_role_mismatches()
RETURNS TABLE (user_id uuid, email text, chosen_role text, stored_role public.app_role, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT u.id, u.email::text, (u.raw_user_meta_data->>'role')::text, public.current_app_role(u.id), u.created_at
    FROM auth.users u
    WHERE (u.raw_user_meta_data->>'role') IN ('advisor', 'investor')
      AND public.current_app_role(u.id) IS DISTINCT FROM (u.raw_user_meta_data->>'role')::public.app_role
      AND public.current_app_role(u.id) <> 'admin'
    ORDER BY u.created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_list_role_mismatches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_role_mismatches() TO authenticated;

-- Admin action: set a user's role (replaces non-admin roles).
CREATE OR REPLACE FUNCTION public.admin_set_user_role(p_user_id uuid, p_role public.app_role)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  IF p_role = 'admin' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (p_user_id, 'admin') ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.user_roles WHERE user_id = p_user_id AND role <> 'admin';
    INSERT INTO public.user_roles (user_id, role) VALUES (p_user_id, p_role) ON CONFLICT DO NOTHING;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, public.app_role) TO authenticated;

-- ── 2. Advisor / investor applications ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.role_applications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('advisor', 'investor')),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  review_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind)
);
GRANT SELECT, INSERT, UPDATE ON public.role_applications TO authenticated;
GRANT ALL ON public.role_applications TO service_role;
ALTER TABLE public.role_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read own or admin applications" ON public.role_applications;
CREATE POLICY "Read own or admin applications" ON public.role_applications FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Submit own application" ON public.role_applications;
CREATE POLICY "Submit own application" ON public.role_applications FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND status = 'pending' AND reviewed_by IS NULL);

-- Applicants may edit their own application only while it is pending, and can't change its status.
DROP POLICY IF EXISTS "Edit own pending application" ON public.role_applications;
CREATE POLICY "Edit own pending application" ON public.role_applications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND status = 'pending')
  WITH CHECK (auth.uid() = user_id AND status = 'pending' AND reviewed_by IS NULL);

DROP POLICY IF EXISTS "Admins review applications" ON public.role_applications;
CREATE POLICY "Admins review applications" ON public.role_applications FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP TRIGGER IF EXISTS role_applications_updated ON public.role_applications;
CREATE TRIGGER role_applications_updated BEFORE UPDATE ON public.role_applications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
