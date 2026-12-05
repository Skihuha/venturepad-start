-- ── Data room hardening (Phase 0 of docs/plans/VAULT_SHARE_DATAROOM_PLAN.md) ──
-- 1. Close the Python API's bucket: it was created public, so pitch-deck PDFs and
--    slide thumbnails could be downloaded by anyone holding their URL. Every reader
--    of this bucket uses the service-role key, so nothing depends on public access.
-- 2. Limit what the vault bucket accepts (size + type allowlist; no HTML/SVG/executables).
-- 3. Per-link investor settings the founder chooses: ask for email, password, downloads.
-- 4. NDA acceptance recorded per viewer (it used to be one flag per link, so the first
--    person to accept unlocked the room for everyone holding the link).
-- 5. Visit-level view tracking + throttling of wrong passwords.
-- All investor-facing reads/writes go through the `dataroom` Edge Function (service role);
-- investors never get table access.

-- 1 ────────────────────────────────────────────────────────────────────────────
UPDATE storage.buckets SET public = false WHERE id = 'ventureprep-uploads';

-- 2 ────────────────────────────────────────────────────────────────────────────
UPDATE storage.buckets
SET file_size_limit = 104857600, -- 100 MB (videos are kept light: played as uploaded, no transcoding)
    allowed_mime_types = ARRAY[
      'application/pdf',
      'image/png', 'image/jpeg', 'image/webp', 'image/gif',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint', 'application/msword', 'application/vnd.ms-excel',
      'application/vnd.oasis.opendocument.presentation',
      'application/vnd.oasis.opendocument.text',
      'application/vnd.oasis.opendocument.spreadsheet',
      'text/csv', 'text/plain', 'text/markdown',
      'video/mp4', 'video/webm', 'video/quicktime'
    ]
WHERE id = 'vault';

-- 3 ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.dataroom_shares
  ADD COLUMN IF NOT EXISTS require_email boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allow_download boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_hash text;
ALTER TABLE public.dataroom_shares
  ADD COLUMN IF NOT EXISTS has_password boolean GENERATED ALWAYS AS (password_hash IS NOT NULL) STORED;

-- The founder's app writes the plain password into password_hash; it is bcrypt-hashed
-- here before it is stored, so plain text never reaches the table. An empty string clears it.
CREATE OR REPLACE FUNCTION public.dataroom_shares_hash_password()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, extensions AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.password_hash IS NOT DISTINCT FROM OLD.password_hash THEN
    RETURN NEW;
  END IF;
  IF NEW.password_hash IS NULL OR NEW.password_hash = '' THEN
    NEW.password_hash := NULL;
    RETURN NEW;
  END IF;
  IF length(NEW.password_hash) < 4 OR length(NEW.password_hash) > 128 THEN
    RAISE EXCEPTION 'Link password must be 4–128 characters' USING ERRCODE = '22023';
  END IF;
  NEW.password_hash := extensions.crypt(NEW.password_hash, extensions.gen_salt('bf', 10));
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS dataroom_shares_hash_password ON public.dataroom_shares;
CREATE TRIGGER dataroom_shares_hash_password BEFORE INSERT OR UPDATE OF password_hash ON public.dataroom_shares
  FOR EACH ROW EXECUTE FUNCTION public.dataroom_shares_hash_password();

CREATE OR REPLACE FUNCTION public.dataroom_check_password(p_share_id uuid, p_password text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $fn$
  SELECT COALESCE((
    SELECT password_hash IS NOT NULL AND password_hash = extensions.crypt(p_password, password_hash)
    FROM public.dataroom_shares WHERE id = p_share_id
  ), false);
$fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_check_password(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dataroom_check_password(uuid, text) TO service_role;

-- 4 ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dataroom_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id uuid NOT NULL REFERENCES public.dataroom_shares(id) ON DELETE CASCADE,
  visit_id uuid NOT NULL,
  viewer_name text NOT NULL,
  viewer_email text,
  agreement_text text NOT NULL,
  ip_address text,
  user_agent text,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dataroom_agreements_share_idx ON public.dataroom_agreements (share_id, accepted_at DESC);
GRANT SELECT ON public.dataroom_agreements TO authenticated;
GRANT ALL ON public.dataroom_agreements TO service_role;
ALTER TABLE public.dataroom_agreements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owners read agreements" ON public.dataroom_agreements;
CREATE POLICY "Owners read agreements" ON public.dataroom_agreements FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.dataroom_shares s WHERE s.id = share_id AND s.user_id = auth.uid()));

-- 5 ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.dataroom_views
  ADD COLUMN IF NOT EXISTS visit_id uuid,
  ADD COLUMN IF NOT EXISTS file_id uuid,
  ADD COLUMN IF NOT EXISTS user_agent text;
CREATE INDEX IF NOT EXISTS dataroom_views_share_created_idx ON public.dataroom_views (share_id, created_at DESC);
CREATE INDEX IF NOT EXISTS dataroom_views_visit_idx ON public.dataroom_views (visit_id);

-- One visit = one counted view (refreshes, file clicks and NDA accepts no longer count).
CREATE OR REPLACE FUNCTION public.dataroom_count_visit(p_share_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  UPDATE public.dataroom_shares
  SET total_views = total_views + 1, last_viewed_at = now()
  WHERE id = p_share_id;
$fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_count_visit(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dataroom_count_visit(uuid) TO service_role;

CREATE TABLE IF NOT EXISTS public.dataroom_access_attempts (
  id bigserial PRIMARY KEY,
  share_id uuid NOT NULL REFERENCES public.dataroom_shares(id) ON DELETE CASCADE,
  ip_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dataroom_access_attempts_lookup_idx
  ON public.dataroom_access_attempts (share_id, ip_hash, created_at DESC);
GRANT ALL ON public.dataroom_access_attempts TO service_role;
GRANT USAGE ON SEQUENCE public.dataroom_access_attempts_id_seq TO service_role;
ALTER TABLE public.dataroom_access_attempts ENABLE ROW LEVEL SECURITY; -- no policies: service role only
