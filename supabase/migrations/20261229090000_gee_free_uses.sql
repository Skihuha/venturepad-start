-- Gee free tier: every signed-in founder may use Gee's non-AI features
-- (reading forms, matching documents, memory, rooms) and gets a small number of free
-- AI uses (drafts or opportunity reads) before a package is needed.
-- The number is an admin setting (app_settings 'gee_free_uses', default 10).
--
-- Down:
--   DROP FUNCTION IF EXISTS public.gee_refund(uuid, text, text), public.gee_free_allowance();
--   DROP TABLE IF EXISTS public.gee_free_uses;
--   then re-run gee_account_state / gee_take / admin_set_setting from their earlier migrations.

CREATE TABLE IF NOT EXISTS public.gee_free_uses (
  user_id     uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  used        integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.gee_free_uses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS gee_free_uses_own_read ON public.gee_free_uses;
CREATE POLICY gee_free_uses_own_read ON public.gee_free_uses FOR SELECT TO authenticated USING (user_id = auth.uid());
REVOKE INSERT, UPDATE, DELETE ON public.gee_free_uses FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.gee_free_allowance() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT (value)::text::int FROM public.app_settings WHERE key = 'gee_free_uses'), 10)
$$;

CREATE OR REPLACE FUNCTION public.gee_account_state(_user uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  u record; best record; any_pass boolean; any_active boolean; last_end timestamptz;
  free_allow integer := public.gee_free_allowance(); free_used integer;
BEGIN
  SELECT id, email, banned_until, deleted_at INTO u FROM auth.users WHERE id = _user;
  IF NOT FOUND THEN RETURN jsonb_build_object('exists', false); END IF;

  SELECT EXISTS (SELECT 1 FROM public.billing_passes WHERE user_id = _user) INTO any_pass;
  SELECT EXISTS (SELECT 1 FROM public.billing_passes WHERE user_id = _user AND now() >= starts_at AND now() < ends_at) INTO any_active;
  SELECT max(ends_at) INTO last_end FROM public.billing_passes WHERE user_id = _user AND ends_at <= now()
     AND COALESCE((allowances->>'gee')::int, 0) > 0;
  SELECT COALESCE((SELECT used FROM public.gee_free_uses WHERE user_id = _user), 0) INTO free_used;

  SELECT p.id, p.product_id, pr.name AS product_name, p.ends_at,
         COALESCE((p.allowances->>'gee')::int, 0) AS allowance, COALESCE((p.used->>'gee')::int, 0) AS used
    INTO best
    FROM public.billing_passes p LEFT JOIN public.billing_products pr ON pr.id = p.product_id
   WHERE p.user_id = _user AND now() >= p.starts_at AND now() < p.ends_at
     AND COALESCE((p.allowances->>'gee')::int, 0) > 0
   ORDER BY (COALESCE((p.allowances->>'gee')::int, 0) > COALESCE((p.used->>'gee')::int, 0)) DESC, p.ends_at
   LIMIT 1;

  RETURN jsonb_build_object(
    'exists', true,
    'suspended', (u.banned_until IS NOT NULL AND u.banned_until > now()) OR u.deleted_at IS NOT NULL,
    'has_any_pass', any_pass,
    'has_active_pass', any_active,
    'gee_pass', CASE WHEN best.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', best.id, 'product_id', best.product_id, 'product_name', best.product_name, 'ends_at', best.ends_at,
        'allowance', best.allowance, 'used', best.used,
        'remaining', (SELECT COALESCE(sum(greatest(COALESCE((allowances->>'gee')::int, 0) - COALESCE((used->>'gee')::int, 0), 0)), 0)
                        FROM public.billing_passes WHERE user_id = _user AND now() >= starts_at AND now() < ends_at)) END,
    'last_gee_pass_ended_at', last_end,
    'free', jsonb_build_object('allowance', free_allow, 'used', least(free_used, free_allow), 'remaining', greatest(free_allow - free_used, 0))
  );
END $$;

/** Takes one Gee use: from the Gee pass that ends soonest, else from the free uses.
    Never falls back to old credits. Free uses are recorded with unit 'gee_free'. */
CREATE OR REPLACE FUNCTION public.gee_take(_user uuid, _feature text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid; took integer;
BEGIN
  IF public.billing_unit(_feature) IS DISTINCT FROM 'gee' THEN RAISE EXCEPTION 'not a Gee feature: %', _feature; END IF;
  pid := public.billing_take(_user, 'gee');
  IF pid IS NOT NULL THEN
    INSERT INTO public.billing_usage (user_id, feature, unit, pass_id) VALUES (_user, _feature, 'gee', pid);
    RETURN jsonb_build_object('ok', true, 'pass_id', pid);
  END IF;
  INSERT INTO public.gee_free_uses (user_id, used) VALUES (_user, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.gee_free_uses SET used = used + 1, updated_at = now()
   WHERE user_id = _user AND used < public.gee_free_allowance()
   RETURNING used INTO took;
  IF took IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'no_allowance'); END IF;
  INSERT INTO public.billing_usage (user_id, feature, unit, pass_id) VALUES (_user, _feature, 'gee_free', NULL);
  RETURN jsonb_build_object('ok', true, 'pass_id', NULL, 'free', true);
END $$;

/** Gives back the latest Gee use of this feature (AI failed): to its pass, or to the free uses. */
CREATE OR REPLACE FUNCTION public.gee_refund(_user uuid, _feature text, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  SELECT * INTO r FROM public.billing_usage
   WHERE user_id = _user AND feature = _feature AND unit IN ('gee', 'gee_free') AND NOT refunded
     AND created_at > now() - interval '3 hours'
   ORDER BY id DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.billing_usage SET refunded = true WHERE id = r.id;
  IF r.unit = 'gee_free' THEN
    UPDATE public.gee_free_uses SET used = greatest(used - 1, 0), updated_at = now() WHERE user_id = _user;
  ELSIF r.pass_id IS NOT NULL THEN
    UPDATE public.billing_passes SET used = jsonb_set(used, ARRAY['gee'], to_jsonb(greatest(COALESCE((used->>'gee')::int, 0) - 1, 0)))
     WHERE id = r.pass_id;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.gee_free_allowance(), public.gee_refund(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gee_free_allowance(), public.gee_refund(uuid, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.gee_account_state(uuid), public.gee_take(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gee_account_state(uuid), public.gee_take(uuid, text) TO service_role;

-- admins can change the number of free uses (0–100)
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
  ELSIF _key = 'gee_free_uses' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int NOT BETWEEN 0 AND 100 THEN
      RAISE EXCEPTION 'Free Gee uses must be a whole number from 0 to 100' USING ERRCODE = '22023';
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

-- ── One tracker: applications tracked in Gee get the same deadline reminders ──
ALTER TABLE public.gee_applications ADD COLUMN IF NOT EXISTS reminded_7d_at timestamptz;
ALTER TABLE public.gee_applications ADD COLUMN IF NOT EXISTS reminded_1d_at timestamptz;
CREATE INDEX IF NOT EXISTS gee_applications_deadline_idx ON public.gee_applications (deadline) WHERE deleted_at IS NULL AND deadline IS NOT NULL;

-- ── Gee team seat: a co-founder writes from the founder's Vault ─────────────
-- The owner invites with a one-time code (only its hash is kept, 7 days). A member
-- reads the owner's Vault through the gee function only; their own answers,
-- applications and Gee uses stay theirs. At most 2 members per owner.
CREATE TABLE IF NOT EXISTS public.gee_team (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id    uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash    text NOT NULL UNIQUE,
  label        text CHECK (length(label) <= 80),
  expires_at   timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_at  timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (member_id IS NULL OR member_id <> owner_id)
);
-- one active team per member
CREATE UNIQUE INDEX IF NOT EXISTS gee_team_one_per_member ON public.gee_team (member_id) WHERE member_id IS NOT NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS gee_team_owner_idx ON public.gee_team (owner_id) WHERE revoked_at IS NULL;
ALTER TABLE public.gee_team ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gee_team FROM anon, authenticated;
GRANT ALL ON public.gee_team TO service_role;
DROP POLICY IF EXISTS gee_team_own_read ON public.gee_team;
CREATE POLICY gee_team_own_read ON public.gee_team FOR SELECT TO authenticated USING (owner_id = auth.uid() OR member_id = auth.uid());
GRANT SELECT (id, owner_id, member_id, label, expires_at, accepted_at, revoked_at, created_at) ON public.gee_team TO authenticated;
