-- ── Access rules, December 2026 ─────────────────────────────────────────────
-- 1. Founder Vault rows may only point at files in their owner's own folder.
-- 2. Advisor jobs: payment status is changed by the server only; a message carries its real
--    sender; each side changes only its own part of a deliverable.
-- 3. Data room links: a colleague's link keeps the password and the end date of the link it
--    came from.
-- 4. Links people type are web links, never scripts.
-- 5. Browsers no longer write error_logs (only Edge Functions do).
-- 6. Suspending someone ends their sessions.
-- 7. The job that pinged the closed Python API stops.
-- Rollback: drop the triggers, functions and *_web_link constraints named below; restore
--   advisor_requests_guard_payment from 20261212090000 and dataroom_shares_hash_password from
--   its earlier migration; recreate policy "Users log their own errors" on error_logs.

-- ── 1. Vault paths ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.own_vault_path(_owner uuid, _path text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT _path IS NULL OR _path = '' OR (
    _owner IS NOT NULL AND starts_with(_path, _owner::text || '/')
    AND _path !~ '(^|/)\.{1,2}(/|$)' AND position('//' in _path) = 0 AND position(E'\\' in _path) = 0 AND position('%' in _path) = 0);
$$;

-- Runs after vault_files_fill_legacy (triggers fire in name order), which copies file_url to storage_path.
CREATE OR REPLACE FUNCTION public.vault_path_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE owner uuid;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'vault_files' THEN
    IF (TG_OP = 'INSERT' OR NEW.storage_path IS DISTINCT FROM OLD.storage_path OR NEW.user_id IS DISTINCT FROM OLD.user_id)
       AND NOT public.own_vault_path(NEW.user_id, NEW.storage_path) THEN
      RAISE EXCEPTION 'That file is not in your vault' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  SELECT user_id INTO owner FROM public.vault_files WHERE id = NEW.file_id;
  IF TG_TABLE_NAME = 'vault_file_pages' THEN
    IF NOT public.own_vault_path(owner, NEW.voice_path) THEN
      RAISE EXCEPTION 'That recording is not in your vault' USING ERRCODE = '42501';
    END IF;
  ELSIF NOT public.own_vault_path(owner, NEW.storage_path) THEN
    RAISE EXCEPTION 'That file is not in your vault' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS vault_path_guard ON public.vault_files;
CREATE TRIGGER vault_path_guard BEFORE INSERT OR UPDATE ON public.vault_files
  FOR EACH ROW EXECUTE FUNCTION public.vault_path_guard();
DROP TRIGGER IF EXISTS vault_path_guard ON public.vault_file_pages;
CREATE TRIGGER vault_path_guard BEFORE INSERT OR UPDATE OF voice_path, file_id ON public.vault_file_pages
  FOR EACH ROW EXECUTE FUNCTION public.vault_path_guard();
DROP TRIGGER IF EXISTS vault_path_guard ON public.vault_file_versions;
CREATE TRIGGER vault_path_guard BEFORE INSERT OR UPDATE OF storage_path, file_id ON public.vault_file_versions
  FOR EACH ROW EXECUTE FUNCTION public.vault_path_guard();

-- ── 2. Advisor jobs ──────────────────────────────────────────────────────────
-- Held money is released by the advisor-panel function when the founder accepts the work.
CREATE OR REPLACE FUNCTION public.advisor_requests_guard_payment() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.payment_status := 'unpaid'; NEW.payment_reference := NULL; NEW.payment_provider := NULL; NEW.payment_method := NULL;
    ELSIF (NEW.payment_status IS DISTINCT FROM OLD.payment_status OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
       OR NEW.payment_provider IS DISTINCT FROM OLD.payment_provider OR NEW.payment_method IS DISTINCT FROM OLD.payment_method)
       AND NOT public.has_role(auth.uid(), 'admin') THEN
      RAISE EXCEPTION 'Payments are recorded by VenturePrep only' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- True when the signed-in person is the advisor on this job.
CREATE OR REPLACE FUNCTION public.is_job_advisor(_request uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.advisor_requests r JOIN public.advisor_profiles a ON a.id = r.advisor_id
                 WHERE r.id = _request AND a.user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.is_job_advisor(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_job_advisor(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.advisor_messages_sender() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  NEW.sender_id := auth.uid();
  NEW.sender_role := CASE WHEN public.is_job_advisor(NEW.request_id) THEN 'advisor' ELSE 'founder' END;
  NEW.is_read_by_advisor := NEW.sender_role = 'advisor';
  NEW.is_read_by_founder := NEW.sender_role = 'founder';
  NEW.read_at := NULL;
  NEW.created_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advisor_messages_sender ON public.advisor_messages;
CREATE TRIGGER advisor_messages_sender BEFORE INSERT ON public.advisor_messages
  FOR EACH ROW EXECUTE FUNCTION public.advisor_messages_sender();

CREATE OR REPLACE FUNCTION public.advisor_deliverables_sides() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE by_advisor boolean;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.has_role(auth.uid(), 'admin') THEN RETURN NEW; END IF;
  by_advisor := public.is_job_advisor(NEW.request_id);
  IF TG_OP = 'INSERT' THEN
    IF NOT by_advisor THEN RAISE EXCEPTION 'Only the advisor on this job can deliver work' USING ERRCODE = '42501'; END IF;
    NEW.status := 'submitted'; NEW.revision_notes := NULL;
    RETURN NEW;
  END IF;
  IF by_advisor THEN
    -- the founder's verdict on the work stays theirs
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'submitted' THEN
      RAISE EXCEPTION 'Only the founder can accept this work' USING ERRCODE = '42501';
    END IF;
    IF OLD.status = 'accepted' THEN RAISE EXCEPTION 'This work has been accepted' USING ERRCODE = '42501'; END IF;
    NEW.revision_notes := OLD.revision_notes; NEW.request_id := OLD.request_id;
  ELSE
    -- the founder answers; the work itself stays as delivered
    NEW := jsonb_populate_record(OLD, jsonb_build_object('status', NEW.status, 'revision_notes', NEW.revision_notes));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advisor_deliverables_sides ON public.advisor_deliverables;
CREATE TRIGGER advisor_deliverables_sides BEFORE INSERT OR UPDATE ON public.advisor_deliverables
  FOR EACH ROW EXECUTE FUNCTION public.advisor_deliverables_sides();

-- ── 3. Data room links shared with a colleague ──────────────────────────────
CREATE OR REPLACE FUNCTION public.dataroom_shares_hash_password() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF NEW.parent_share_id IS NOT NULL THEN
    -- always the password of the link it came from (already hashed)
    SELECT p.password_hash INTO NEW.password_hash FROM public.dataroom_shares p
     WHERE p.id = NEW.parent_share_id AND p.user_id = NEW.user_id;
    RETURN NEW;
  END IF;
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
END $$;

CREATE OR REPLACE FUNCTION public.dataroom_shares_to_team() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.dataroom_shares SET password_hash = NEW.password_hash,
    expires_at = CASE WHEN NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN NEW.expires_at ELSE expires_at END
   WHERE parent_share_id = NEW.id;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS dataroom_shares_to_team ON public.dataroom_shares;
CREATE TRIGGER dataroom_shares_to_team AFTER UPDATE ON public.dataroom_shares FOR EACH ROW
  WHEN (NEW.parent_share_id IS NULL AND (NEW.password_hash IS DISTINCT FROM OLD.password_hash OR NEW.expires_at IS DISTINCT FROM OLD.expires_at))
  EXECUTE FUNCTION public.dataroom_shares_to_team();
-- links made before this rule
UPDATE public.dataroom_shares c SET password_hash = p.password_hash FROM public.dataroom_shares p
 WHERE c.parent_share_id = p.id AND c.password_hash IS DISTINCT FROM p.password_hash;

-- ── 4. Web links only ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_web_link(_v text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT _v IS NULL OR regexp_replace(_v, '[[:cntrl:][:space:]]', '', 'g') !~* '^(javascript|data|vbscript|blob|file|about|view-source):';
$$;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.table_name t, c.column_name col FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.data_type IN ('text', 'character varying') AND (c.table_name, c.column_name) IN (
      ('vault_files','external_url'), ('advisor_profiles','linkedin_url'), ('advisor_profiles','portfolio_url'), ('advisor_profiles','calendar_link'),
      ('advisor_applications','linkedin_url'), ('advisor_applications','portfolio_url'), ('investor_applications','linkedin_url'),
      ('investor_profiles','linkedin_url'), ('investor_profiles','website'), ('founder_profiles','website'),
      ('advisor_deliverables','file_url'), ('advisor_deliverables','loom_url'), ('advisor_deliverables','voice_url'), ('advisor_deliverables','video_url'),
      ('advisor_messages','file_url'), ('crm_investor_entries','website'), ('data_error_reports','source_url'),
      ('fund_round_submissions','source_url'), ('fund_round_submissions','company_website'), ('investors','website'), ('investors','application_url'),
      ('investors','linkedin_url'), ('articles','url'), ('group_sessions','meeting_link'))
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r.t, r.t || '_' || r.col || '_web_link');
    -- NOT VALID: new and changed rows are checked; old rows can't block the deploy
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (public.is_web_link(%I)) NOT VALID', r.t, r.t || '_' || r.col || '_web_link', r.col);
  END LOOP;
END $$;

-- ── 5. error_logs ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Users log their own errors" ON public.error_logs;

-- ── 6. Suspending ends sessions ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.end_user_sessions(_uid uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  DELETE FROM auth.sessions WHERE user_id = _uid;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.end_user_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.end_user_sessions(uuid) TO service_role;

-- ── 7. Stop pinging the closed Python API ───────────────────────────────────
DO $$ BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'render-keepalive';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.vault_path_guard(), public.advisor_messages_sender(), public.advisor_deliverables_sides(),
  public.dataroom_shares_to_team() FROM PUBLIC, anon, authenticated;
