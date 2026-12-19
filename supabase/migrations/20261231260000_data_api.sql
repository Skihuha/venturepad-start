-- ── Data API keys (plan §7.1.7): read-only keys for plans with "data_api" ────────
-- A key is shown once when it is made ("vpd_" + 64 hex characters, 244 random bits) and
-- only its SHA-256 is kept. The data-api function looks a key up by its hash
-- (data_api_resolve, server only), which also checks that the plan behind it still has
-- API access. Up to 5 live keys per person; a key can be revoked at any time.

CREATE TABLE IF NOT EXISTS public.data_api_keys (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  prefix       text NOT NULL,                 -- first 8 characters, to tell keys apart
  key_hash     text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
CREATE INDEX IF NOT EXISTS data_api_keys_user_idx ON public.data_api_keys (user_id, created_at DESC);
ALTER TABLE public.data_api_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_api_keys FROM anon, authenticated;
-- The hash is never sent to the browser.
GRANT SELECT (id, user_id, name, prefix, created_at, last_used_at, revoked_at) ON public.data_api_keys TO authenticated;
GRANT ALL ON public.data_api_keys TO service_role;
DROP POLICY IF EXISTS "Own API keys" ON public.data_api_keys;
CREATE POLICY "Own API keys" ON public.data_api_keys FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.data_api_key_hash(_key text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(_key, 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.data_api_key_create(_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); p record; k text; kid uuid;
BEGIN
  SELECT * INTO p FROM public.data_plan_pass(uid);
  IF p.pass_id IS NULL OR COALESCE((p.allowances->>'data_api')::int, 0) = 0 THEN
    RAISE EXCEPTION 'API keys come with the Data licence' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM public.data_api_keys WHERE user_id = uid AND revoked_at IS NULL) >= 5 THEN
    RAISE EXCEPTION 'You have 5 keys; revoke one first';
  END IF;
  k := 'vpd_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO public.data_api_keys (user_id, name, prefix, key_hash)
  VALUES (uid, left(trim(coalesce(_name, '')), 60), left(k, 12), public.data_api_key_hash(k)) RETURNING id INTO kid;
  RETURN jsonb_build_object('id', kid, 'key', k);
END $$;

CREATE OR REPLACE FUNCTION public.data_api_key_revoke(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.data_api_keys SET revoked_at = now() WHERE id = _id AND user_id = auth.uid() AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'No live key with that id'; END IF;
END $$;

-- Server only: the key's owner, if the key is live and their plan still includes the API.
CREATE OR REPLACE FUNCTION public.data_api_resolve(_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k public.data_api_keys; p record;
BEGIN
  SELECT * INTO k FROM public.data_api_keys WHERE key_hash = _hash AND revoked_at IS NULL;
  IF k.id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.data_plan_pass(k.user_id);
  IF p.pass_id IS NULL OR COALESCE((p.allowances->>'data_api')::int, 0) = 0 THEN RETURN jsonb_build_object('key_id', k.id, 'expired', true); END IF;
  UPDATE public.data_api_keys SET last_used_at = now() WHERE id = k.id AND (last_used_at IS NULL OR last_used_at < now() - interval '5 minutes');
  RETURN jsonb_build_object('key_id', k.id, 'user_id', k.user_id, 'plan_ends_at', p.ends_at);
END $$;

REVOKE ALL ON FUNCTION public.data_api_key_create(text), public.data_api_key_revoke(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.data_api_key_create(text), public.data_api_key_revoke(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.data_api_resolve(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.data_api_resolve(text) TO service_role;
