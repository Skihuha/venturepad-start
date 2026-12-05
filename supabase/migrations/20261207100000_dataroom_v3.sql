-- ─────────────────────────────────────────────────────────────────────────────
-- Data room v3: the last items of the review plan.
--   1. Follow-ups write to the CRM (stage + last contact + interaction), creating the
--      CRM entry when the link has none.
--   2. Server renders run in chunks with a lease, so long decks survive the Edge
--      Function time limit (render_job on vault_files).
--   3. Page images of versions replaced more than 90 days ago are removed from
--      storage by a scheduled job (renders_purged_at on vault_file_versions).
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Follow-up → CRM ───────────────────────────────────────────────────────
-- p_outcome: 'sent' (I followed up) or 'call' (a call or meeting is booked).
CREATE OR REPLACE FUNCTION public.dataroom_record_followup(p_share uuid, p_outcome text DEFAULT 'sent')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  s public.dataroom_shares%ROWTYPE;
  fp uuid;
  entry uuid;
  cur_stage text;
  new_stage text;
BEGIN
  IF p_outcome NOT IN ('sent', 'call') THEN RAISE EXCEPTION 'Unknown outcome' USING ERRCODE = '22023'; END IF;
  SELECT * INTO s FROM public.dataroom_shares WHERE id = p_share AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Link not found' USING ERRCODE = '42501'; END IF;

  entry := s.crm_entry_id;
  IF entry IS NULL AND (p_outcome = 'call' OR coalesce(s.investor_name, s.investor_email, s.investor_firm) IS NOT NULL) THEN
    SELECT id INTO fp FROM public.founder_profiles WHERE user_id = auth.uid() LIMIT 1;
    IF fp IS NOT NULL THEN
      -- Reuse an entry with the same email before creating one.
      IF s.investor_email IS NOT NULL THEN
        SELECT id INTO entry FROM public.crm_investor_entries
          WHERE founder_id = fp AND lower(email) = lower(s.investor_email) ORDER BY created_at LIMIT 1;
      END IF;
      IF entry IS NULL THEN
        INSERT INTO public.crm_investor_entries (founder_id, name, organization, email, stage_id, notes)
        VALUES (fp, coalesce(nullif(s.investor_name, ''), nullif(s.investor_email, ''), nullif(s.label, ''), 'Investor'),
                coalesce(nullif(s.investor_firm, ''), '—'), s.investor_email, 'outreach', 'Added from a VenturePrep data room link.')
        RETURNING id INTO entry;
      END IF;
    END IF;
  END IF;

  IF entry IS NOT NULL THEN
    SELECT stage_id INTO cur_stage FROM public.crm_investor_entries WHERE id = entry;
    new_stage := cur_stage;
    IF cur_stage IN ('lead', 'outreach') OR cur_stage IS NULL THEN
      new_stage := CASE WHEN p_outcome = 'call' THEN 'first-call' ELSE 'outreach' END;
    END IF;
    UPDATE public.crm_investor_entries
       SET stage_id = new_stage, last_contact = to_char(now(), 'YYYY-MM-DD'), updated_at = now()
     WHERE id = entry;
    IF to_regclass('public.crm_investor_interactions') IS NOT NULL THEN
      INSERT INTO public.crm_investor_interactions (entry_id, interaction_type, notes)
      VALUES (entry, CASE WHEN p_outcome = 'call' THEN 'meeting_booked' ELSE 'follow_up' END,
              CASE WHEN p_outcome = 'call' THEN 'Call booked after the data room link.' ELSE 'Followed up on the data room link.' END);
    END IF;
  END IF;

  UPDATE public.dataroom_shares SET followed_up_at = now(), crm_entry_id = coalesce(crm_entry_id, entry) WHERE id = s.id;
  RETURN jsonb_build_object('followed_up_at', now(), 'crm_entry_id', coalesce(s.crm_entry_id, entry),
                            'stage_id', new_stage, 'stage_changed', new_stage IS DISTINCT FROM cur_stage);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_record_followup(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dataroom_record_followup(uuid, text) TO authenticated, service_role;

-- ── 2. Chunked server renders ────────────────────────────────────────────────
-- render_job: {job_id, total, next, ocr_pages, source_pages} while the server is working.
-- render_started_at doubles as the lease heartbeat (updated after every chunk).
ALTER TABLE public.vault_files ADD COLUMN IF NOT EXISTS render_job jsonb;

-- Atomically take over a server render whose worker has gone quiet (>60 s), or start one.
CREATE OR REPLACE FUNCTION public.vault_claim_render(p_file uuid, p_force boolean DEFAULT false)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  WITH c AS (
    UPDATE public.vault_files SET render_started_at = now()
     WHERE id = p_file AND render_status = 'processing' AND render_job IS NOT NULL
       AND (p_force OR render_started_at IS NULL OR render_started_at < now() - interval '60 seconds')
    RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM c);
$fn$;
REVOKE EXECUTE ON FUNCTION public.vault_claim_render(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vault_claim_render(uuid, boolean) TO service_role;

-- ── 3. Old page images ───────────────────────────────────────────────────────
ALTER TABLE public.vault_file_versions ADD COLUMN IF NOT EXISTS renders_purged_at timestamptz;

-- Versions whose page images can go: replaced more than 90 days ago. Page text rows stay
-- (the "what changed" summary and analytics use them); only images and voice notes go.
CREATE OR REPLACE FUNCTION public.vault_stale_render_versions(p_limit integer DEFAULT 50)
RETURNS TABLE (user_id uuid, file_id uuid, version integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT f.user_id, v.file_id, v.version
    FROM public.vault_file_versions v JOIN public.vault_files f ON f.id = v.file_id
   WHERE v.renders_purged_at IS NULL AND v.version < f.version AND v.created_at < now() - interval '90 days'
   ORDER BY v.created_at
   LIMIT greatest(1, least(p_limit, 500));
$fn$;
REVOKE EXECUTE ON FUNCTION public.vault_stale_render_versions(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vault_stale_render_versions(integer) TO service_role;

-- ── Schedules (need pg_cron, pg_net and the Vault secrets cron_secret + project_url,
--    as for opportunities-verify; otherwise skipped with a notice). ─────────────
DO $outer$
DECLARE job record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE NOTICE 'dataroom schedules skipped: pg_cron/pg_net/vault not available';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'dataroom schedules skipped: vault secrets cron_secret / project_url not set';
    RETURN;
  END IF;
  FOR job IN SELECT * FROM (VALUES
      ('dataroom-render-resume', '*/5 * * * *', 'resume_renders'),
      ('dataroom-render-purge', '41 3 * * *', 'purge_old_renders')) AS t(name, sched, action)
  LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = job.name) THEN PERFORM cron.unschedule(job.name); END IF;
    PERFORM cron.schedule(job.name, job.sched, format($job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/dataroom-intel',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-region', 'eu-west-1',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
        ),
        body := jsonb_build_object('action', %L),
        timeout_milliseconds := 150000
      );
    $job$, job.action));
  END LOOP;
END
$outer$;
