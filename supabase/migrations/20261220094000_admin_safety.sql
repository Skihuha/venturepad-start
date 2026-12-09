-- ── Admin safety (audit #7, #15, #35, #39) ───────────────────────────────────
-- 1. app_settings: small admin-set switches (admin MFA, exchange rate).
-- 2. Two-step sign-in for admins: when admin_mfa_required is on, an admin's own
--    session counts as admin only after the authenticator-app step (aal2).
--    Only an admin who has already done that step can switch it on, so nobody
--    locks themselves out.
-- 3. admin_audit_log becomes append-only and fills itself: every admin change to
--    the tables that matter, and every change to roles, payments and passes.
-- 4. Advisor/investor applications are decided in one step (admin_review_application).
-- 5. Admins can read founders' reports, simulations and reviews but no longer
--    rewrite them (the generic "admin edit" the audit warns about).
-- Rollback: restore has_role's old body (no MFA clause); recreate the
-- "Admins manage …" ALL policies; drop the audit triggers.

-- ── 1. Settings ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.app_settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Settings are readable" ON public.app_settings;
CREATE POLICY "Settings are readable" ON public.app_settings FOR SELECT TO anon, authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.app_settings FROM anon, authenticated;
GRANT SELECT ON public.app_settings TO anon, authenticated;
INSERT INTO public.app_settings (key, value) VALUES ('admin_mfa_required', 'false') ON CONFLICT (key) DO NOTHING;

-- The aal claim of the caller's token ('aal1' password/OTP only, 'aal2' after the app code).
CREATE OR REPLACE FUNCTION public.current_aal()
RETURNS text
LANGUAGE sql
STABLE
AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1'); $$;

-- ── 2. has_role with the admin MFA rule ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
     AND NOT (
       _role = 'admin'
       AND _user_id = auth.uid()
       AND public.current_aal() <> 'aal2'
       AND coalesce((SELECT value = 'true'::jsonb FROM public.app_settings WHERE key = 'admin_mfa_required'), false)
     );
$$;

CREATE OR REPLACE FUNCTION public.admin_set_setting(_key text, _value jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _key = 'admin_mfa_required' THEN
    IF jsonb_typeof(_value) <> 'boolean' THEN RAISE EXCEPTION 'On or off' USING ERRCODE = '22023'; END IF;
    IF _value = 'true'::jsonb AND public.current_aal() <> 'aal2' THEN
      RAISE EXCEPTION 'Set up two-step sign-in and sign in with your code first, so you are not locked out' USING ERRCODE = '42501';
    END IF;
  ELSIF _key = 'kes_per_usd' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text::numeric NOT BETWEEN 50 AND 500 THEN
      RAISE EXCEPTION 'Exchange rate must be between 50 and 500 KES per USD' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown setting %', _key USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.app_settings (key, value, updated_at, updated_by) VALUES (_key, _value, now(), auth.uid())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now(), updated_by = auth.uid();
  RETURN _value;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_set_setting(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_setting(text, jsonb) TO authenticated;

-- ── 3. Audit log: append-only, written by triggers ───────────────────────────
ALTER TABLE public.admin_audit_log DROP CONSTRAINT IF EXISTS admin_audit_log_admin_id_fkey;
ALTER TABLE public.admin_audit_log ADD COLUMN IF NOT EXISTS table_name text;
ALTER TABLE public.admin_audit_log ADD COLUMN IF NOT EXISTS by_admin boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS admin_audit_log_created ON public.admin_audit_log (created_at DESC);
DROP POLICY IF EXISTS "Admins manage admin_audit_log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Admins read admin_audit_log" ON public.admin_audit_log;
CREATE POLICY "Admins read admin_audit_log" ON public.admin_audit_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
REVOKE INSERT, UPDATE, DELETE ON public.admin_audit_log FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.audit_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  is_admin boolean;
  o jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  n jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
  changed jsonb := '{}'::jsonb;
  k text;
  short jsonb;
BEGIN
  is_admin := actor IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = actor AND role = 'admin');
  -- Admins' changes everywhere; anyone's changes to roles, money and settings.
  IF NOT is_admin AND TG_TABLE_NAME NOT IN ('user_roles', 'billing_payments', 'billing_passes', 'app_settings') THEN
    RETURN NULL;
  END IF;
  FOR k IN SELECT jsonb_object_keys(coalesce(n, o)) LOOP
    IF k IN ('updated_at', 'last_activity') THEN CONTINUE; END IF;
    IF TG_OP = 'UPDATE' AND (o -> k) IS NOT DISTINCT FROM (n -> k) THEN CONTINUE; END IF;
    short := CASE WHEN length(coalesce(n -> k, o -> k)::text) > 300 THEN '"(long value)"'::jsonb ELSE coalesce(n -> k, 'null'::jsonb) END;
    changed := changed || jsonb_build_object(k, CASE WHEN TG_OP = 'UPDATE'
      THEN jsonb_build_array(CASE WHEN length((o -> k)::text) > 300 THEN '"(long value)"'::jsonb ELSE o -> k END, short)
      ELSE CASE WHEN TG_OP = 'DELETE' THEN CASE WHEN length((o -> k)::text) > 300 THEN '"(long value)"'::jsonb ELSE o -> k END ELSE short END END);
  END LOOP;
  IF TG_OP = 'UPDATE' AND changed = '{}'::jsonb THEN RETURN NULL; END IF;
  INSERT INTO public.admin_audit_log (admin_id, action, target, table_name, details, by_admin)
  VALUES (actor, lower(TG_OP) || ' ' || TG_TABLE_NAME, coalesce(n ->> 'id', o ->> 'id', n ->> 'key', o ->> 'key', n ->> 'user_id', o ->> 'user_id'),
          TG_TABLE_NAME, jsonb_build_object('changed', changed, 'role', current_setting('role', true)), is_admin);
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.audit_change() FROM public, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['user_roles', 'role_applications', 'billing_payments', 'billing_passes', 'app_settings',
    'advisor_profiles', 'advisors', 'founder_profiles', 'profiles', 'opportunities', 'networking_events',
    'investor_listings', 'deals', 'testimonials', 'articles', 'advisor_requests', 'listing_queue',
    'cohorts', 'cohort_invites', 'cohort_members', 'sim_weights', 'analytics_excluded']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS audit_change ON public.%I', t);
      EXECUTE format('CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_change()', t);
    END IF;
  END LOOP;
END $$;

-- ── 4. Applications decided in one step ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_review_application(_id uuid, _kind text, _decision text, _note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE a public.role_applications; p jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _decision NOT IN ('approved', 'rejected') THEN RAISE EXCEPTION 'Decision must be approved or rejected' USING ERRCODE = '22023'; END IF;
  SELECT * INTO a FROM public.role_applications WHERE id = _id AND kind = _kind FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.role_applications
     SET status = _decision, review_note = left(_note, 2000), reviewed_by = auth.uid(), reviewed_at = now()
   WHERE id = _id;
  IF _decision = 'approved' THEN
    DELETE FROM public.user_roles WHERE user_id = a.user_id AND role <> 'admin';
    INSERT INTO public.user_roles (user_id, role) VALUES (a.user_id, _kind::public.app_role) ON CONFLICT DO NOTHING;
    IF _kind = 'advisor' THEN
      p := coalesce(a.payload, '{}'::jsonb);
      INSERT INTO public.advisors (id, user_id, full_name, bio, expertise, linkedin_url, geography, verified, is_active)
      VALUES (a.user_id::text, a.user_id, coalesce(nullif(p ->> 'full_name', ''), 'Advisor'), coalesce(p ->> 'bio', ''),
              CASE WHEN jsonb_typeof(p -> 'expertise_areas') = 'array' THEN p -> 'expertise_areas' ELSE '[]'::jsonb END,
              nullif(p ->> 'linkedin_url', ''), nullif(p ->> 'geography', ''), true, true)
      ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, bio = excluded.bio, expertise = excluded.expertise,
        linkedin_url = excluded.linkedin_url, geography = excluded.geography, verified = true, is_active = true, updated_at = now();
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', true, 'status', _decision);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_review_application(uuid, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_application(uuid, text, text, text) TO authenticated;

-- ── 5. Admins read, but don't rewrite, people's results ──────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['agent0_answers', 'agent0_reports', 'agent0_sessions', 'simulation_reports', 'simulation_sessions',
    'pitch_reports', 'pitch_sessions', 'advisor_messages', 'advisor_transactions']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Admins manage ' || t, t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Admins read ' || t, t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.has_role(auth.uid(), ''admin''))', 'Admins read ' || t, t);
    END IF;
  END LOOP;
END $$;
-- Reviews: admins may read and remove (moderation), not write them.
DROP POLICY IF EXISTS "Admins manage advisor_reviews" ON public.advisor_reviews;
DROP POLICY IF EXISTS "Admins read advisor_reviews" ON public.advisor_reviews;
DROP POLICY IF EXISTS "Admins remove advisor_reviews" ON public.advisor_reviews;
CREATE POLICY "Admins read advisor_reviews" ON public.advisor_reviews FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins remove advisor_reviews" ON public.advisor_reviews FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Admin check for Edge Functions (service role): the same rule as has_role,
-- for the user whose token the function received.
CREATE OR REPLACE FUNCTION public.is_admin_session(_user_id uuid, _aal text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'admin')
     AND (coalesce(_aal, 'aal1') = 'aal2'
          OR NOT coalesce((SELECT value = 'true'::jsonb FROM public.app_settings WHERE key = 'admin_mfa_required'), false));
$$;
REVOKE EXECUTE ON FUNCTION public.is_admin_session(uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin_session(uuid, text) TO service_role;
