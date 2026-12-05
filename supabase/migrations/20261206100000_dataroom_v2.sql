-- ── Data room v2: phases A–C of docs/plans/VAULT_SHARE_DATAROOM_REVIEW.md ──────
-- A: analytics counted in the database (no more 1,000-row truncation), stuck-render recovery,
--    AI answers the founder approves first, scanned-page warning, retention.
-- B: round card, "share with my team" child links, follow-up tracking.
-- C: server rendering/OCR bookkeeping, verified revenue snapshots, advisor review links,
--    funnel metrics for admins, nightly cleanup.

-- ── Documents ────────────────────────────────────────────────────────────────
ALTER TABLE public.vault_files
  ADD COLUMN IF NOT EXISTS render_started_at timestamptz,          -- a 'processing' row older than 10 min is stale
  ADD COLUMN IF NOT EXISTS low_text_pages integer NOT NULL DEFAULT 0, -- pages with (almost) no text: scanned
  ADD COLUMN IF NOT EXISTS ocr_status text NOT NULL DEFAULT 'none';   -- none|running|done|failed

-- ── Links ────────────────────────────────────────────────────────────────────
ALTER TABLE public.dataroom_shares
  ADD COLUMN IF NOT EXISTS ai_review boolean NOT NULL DEFAULT false,      -- AI drafts answers; founder approves
  ADD COLUMN IF NOT EXISTS parent_share_id uuid REFERENCES public.dataroom_shares(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS invited_by text,                                -- email of the investor who shared it
  ADD COLUMN IF NOT EXISTS followed_up_at timestamptz,
  ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'investor',        -- investor|advisor
  ADD COLUMN IF NOT EXISTS allow_comments boolean NOT NULL DEFAULT false;   -- advisor page comments
CREATE INDEX IF NOT EXISTS dataroom_shares_parent_idx ON public.dataroom_shares (parent_share_id) WHERE parent_share_id IS NOT NULL;
DO $$ BEGIN
  ALTER TABLE public.dataroom_shares ADD CONSTRAINT dataroom_shares_purpose_chk CHECK (purpose IN ('investor', 'advisor'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Questions: drafts awaiting approval, founder corrections, advisor comments ─
ALTER TABLE public.dataroom_questions
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'question',   -- question|comment
  ADD COLUMN IF NOT EXISTS draft_answer text,
  ADD COLUMN IF NOT EXISTS revised_at timestamptz;                  -- founder changed an answer already shown
ALTER TABLE public.dataroom_questions DROP CONSTRAINT IF EXISTS dataroom_questions_status_check;
ALTER TABLE public.dataroom_questions ADD CONSTRAINT dataroom_questions_status_check
  CHECK (status IN ('open', 'answered', 'ai_answered', 'ai_draft', 'hidden'));
DO $$ BEGIN
  ALTER TABLE public.dataroom_questions ADD CONSTRAINT dataroom_questions_kind_chk CHECK (kind IN ('question', 'comment'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Rooms: the round card and the verified badge switch ──────────────────────
ALTER TABLE public.dataroom_rooms
  ADD COLUMN IF NOT EXISTS round jsonb NOT NULL DEFAULT '{}'::jsonb,  -- {amount, currency, instrument, valuation, min_ticket, committed, close_date, lead}
  ADD COLUMN IF NOT EXISTS show_verified boolean NOT NULL DEFAULT true;

-- ── Verified revenue (snapshots written only by the Edge Function) ───────────
CREATE TABLE IF NOT EXISTS public.dataroom_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  provider text NOT NULL,                       -- paystack
  account_label text,                           -- business name the provider reports
  period_start date NOT NULL,
  period_end date NOT NULL,
  monthly jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{month:'2026-06', currency:'NGN', amount: 123.45, count: 10}]
  verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dataroom_verifications_user_idx ON public.dataroom_verifications (user_id, verified_at DESC);
GRANT SELECT, DELETE ON public.dataroom_verifications TO authenticated;
GRANT ALL ON public.dataroom_verifications TO service_role;
ALTER TABLE public.dataroom_verifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own verifications read" ON public.dataroom_verifications;
CREATE POLICY "Own verifications read" ON public.dataroom_verifications FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Own verifications delete" ON public.dataroom_verifications;
CREATE POLICY "Own verifications delete" ON public.dataroom_verifications FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- A child link ("shared with my team") must stay inside its parent founder's account.
CREATE OR REPLACE FUNCTION public.dataroom_shares_check_parent()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NEW.parent_share_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.dataroom_shares WHERE id = NEW.parent_share_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Parent link not found' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS dataroom_shares_check_parent ON public.dataroom_shares;
CREATE TRIGGER dataroom_shares_check_parent BEFORE INSERT OR UPDATE OF parent_share_id ON public.dataroom_shares
  FOR EACH ROW EXECUTE FUNCTION public.dataroom_shares_check_parent();

-- ── Analytics, counted where the data lives ──────────────────────────────────
-- The files a link exposes (same rules as the Edge Function's visibleFiles).
CREATE OR REPLACE FUNCTION public.dataroom_share_files(p_share uuid)
RETURNS TABLE (file_id uuid, version integer, units integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT f.id, f.version,
         CASE WHEN f.kind = 'sheet' THEN greatest(coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(f.sheet_meta) = 'array' THEN f.sheet_meta END), 1), 1)
              ELSE coalesce(f.page_count, 0) END
  FROM public.dataroom_shares s
  JOIN public.vault_files f ON f.user_id = s.user_id
  WHERE s.id = p_share
    AND (
      (s.file_id IS NOT NULL AND f.id = s.file_id)
      OR (s.file_id IS NULL AND s.room_id IS NOT NULL
          AND EXISTS (SELECT 1 FROM public.dataroom_room_items i WHERE i.room_id = s.room_id AND i.file_id = f.id))
      OR (s.file_id IS NULL AND s.room_id IS NULL
          AND (jsonb_array_length(s.allowed_file_ids) = 0 OR s.allowed_file_ids ? f.id::text)
          AND (jsonb_array_length(s.visible_sections) = 0 OR s.visible_sections ? coalesce(f.section, 'other')))
    );
$fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_share_files(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dataroom_share_files(uuid) TO service_role;

-- One row per link of the signed-in founder: everything the heat score and lists need.
CREATE OR REPLACE FUNCTION public.dataroom_link_stats()
RETURNS TABLE (
  share_id uuid, visits integer, visits_7d integer, total_seconds bigint, last_activity timestamptz,
  pages_seen integer, total_pages integer, downloads integer, questions integer, open_questions integer,
  viewers integer, team_links integer, team_visits integer, top_pages jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH mine AS (SELECT id FROM public.dataroom_shares WHERE user_id = auth.uid()),
  ev AS (
    SELECT v.share_id,
      count(DISTINCT coalesce(v.visit_id, v.id)) FILTER (WHERE v.event = 'room_open') AS visits,
      count(DISTINCT coalesce(v.visit_id, v.id)) FILTER (WHERE v.event = 'room_open' AND v.created_at > now() - interval '7 days') AS visits_7d,
      coalesce(sum(v.duration_seconds) FILTER (WHERE v.event = 'room_open'), 0) AS secs,
      max(v.created_at) AS last_at,
      count(*) FILTER (WHERE v.event = 'download') AS downloads,
      count(DISTINCT lower(v.viewer_email)) FILTER (WHERE v.viewer_email IS NOT NULL) AS viewers
    FROM public.dataroom_views v JOIN mine ON mine.id = v.share_id GROUP BY v.share_id
  ),
  pv AS (
    SELECT p.share_id, sum(p.ms) AS ms, max(p.last_at) AS last_at FROM public.dataroom_page_views p JOIN mine ON mine.id = p.share_id GROUP BY p.share_id
  ),
  cov AS (
    SELECT m.id AS share_id,
      (SELECT count(DISTINCT (p.file_id, p.page_no)) FROM public.dataroom_page_views p
         JOIN public.dataroom_share_files(m.id) f ON f.file_id = p.file_id AND f.version = p.version
        WHERE p.share_id = m.id) AS seen,
      (SELECT coalesce(sum(units), 0) FROM public.dataroom_share_files(m.id)) AS total,
      (SELECT coalesce(jsonb_agg(t ORDER BY t.ms DESC), '[]'::jsonb) FROM (
         SELECT p.file_id, p.page_no, sum(p.ms) AS ms FROM public.dataroom_page_views p
           JOIN public.dataroom_share_files(m.id) f ON f.file_id = p.file_id AND f.version = p.version
          WHERE p.share_id = m.id GROUP BY p.file_id, p.page_no ORDER BY sum(p.ms) DESC LIMIT 3) t) AS top
    FROM mine m
  ),
  q AS (
    SELECT q.share_id, count(*) FILTER (WHERE q.kind = 'question') AS n,
      count(*) FILTER (WHERE q.status IN ('open', 'ai_draft')) AS open_n
    FROM public.dataroom_questions q JOIN mine ON mine.id = q.share_id GROUP BY q.share_id
  ),
  team AS (
    SELECT c.parent_share_id AS share_id, count(*) AS links, coalesce(sum(c.total_views), 0) AS visits
    FROM public.dataroom_shares c WHERE c.parent_share_id IN (SELECT id FROM mine) GROUP BY c.parent_share_id
  )
  SELECT m.id,
    coalesce(ev.visits, 0)::int, coalesce(ev.visits_7d, 0)::int,
    greatest(coalesce(ev.secs, 0), coalesce(pv.ms, 0) / 1000)::bigint,
    greatest(ev.last_at, pv.last_at),
    coalesce(cov.seen, 0)::int, coalesce(cov.total, 0)::int,
    coalesce(ev.downloads, 0)::int, coalesce(q.n, 0)::int, coalesce(q.open_n, 0)::int,
    coalesce(ev.viewers, 0)::int, coalesce(team.links, 0)::int, coalesce(team.visits, 0)::int,
    coalesce(cov.top, '[]'::jsonb)
  FROM mine m
  LEFT JOIN ev ON ev.share_id = m.id
  LEFT JOIN pv ON pv.share_id = m.id
  LEFT JOIN cov ON cov.share_id = m.id
  LEFT JOIN q ON q.share_id = m.id
  LEFT JOIN team ON team.share_id = m.id;
$fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_link_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dataroom_link_stats() TO authenticated, service_role;

-- Per page of each document on one link: total time and how many visits reached it.
CREATE OR REPLACE FUNCTION public.dataroom_page_stats(p_share uuid)
RETURNS TABLE (file_id uuid, version integer, page_no integer, ms bigint, viewers integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT p.file_id, p.version, p.page_no, sum(p.ms)::bigint, count(DISTINCT p.visit_id)::int
  FROM public.dataroom_page_views p
  WHERE p.share_id = p_share
    AND EXISTS (SELECT 1 FROM public.dataroom_shares s WHERE s.id = p_share AND s.user_id = auth.uid())
  GROUP BY p.file_id, p.version, p.page_no;
$fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_page_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dataroom_page_stats(uuid) TO authenticated, service_role;

-- The latest visits on one link, one row each.
CREATE OR REPLACE FUNCTION public.dataroom_visits(p_share uuid, p_limit integer DEFAULT 100)
RETURNS TABLE (visit_id uuid, started_at timestamptz, viewer_name text, viewer_email text, seconds integer,
  files integer, downloads integer, voice boolean, user_agent text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH ok AS (SELECT 1 FROM public.dataroom_shares s WHERE s.id = p_share AND s.user_id = auth.uid()),
  v AS (
    SELECT coalesce(e.visit_id, e.id) AS vid, min(e.created_at) AS started_at,
      max(e.viewer_name) AS viewer_name, max(e.viewer_email) AS viewer_email,
      max(e.duration_seconds) FILTER (WHERE e.event = 'room_open') AS dur,
      count(DISTINCT e.file_id) AS files, count(*) FILTER (WHERE e.event = 'download') AS downloads,
      bool_or(e.event = 'voice_play') AS voice, max(e.user_agent) AS ua
    FROM public.dataroom_views e WHERE e.share_id = p_share AND EXISTS (SELECT 1 FROM ok)
    GROUP BY coalesce(e.visit_id, e.id)
    ORDER BY min(e.created_at) DESC LIMIT least(greatest(p_limit, 1), 500)
  )
  SELECT v.vid, v.started_at, v.viewer_name, v.viewer_email,
    greatest(coalesce(v.dur, 0), coalesce((SELECT sum(p.ms) / 1000 FROM public.dataroom_page_views p WHERE p.visit_id = v.vid), 0))::int,
    v.files::int, v.downloads::int, coalesce(v.voice, false), v.ua
  FROM v ORDER BY v.started_at DESC;
$fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_visits(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dataroom_visits(uuid, integer) TO authenticated, service_role;

-- ── Funnel for admins: does sharing lead to reading, questions and meetings? ─
CREATE OR REPLACE FUNCTION public.dataroom_admin_funnel(p_days integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE r jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  WITH s AS (SELECT * FROM public.dataroom_shares WHERE created_at > now() - make_interval(days => greatest(p_days, 1)) AND parent_share_id IS NULL),
  opened AS (SELECT DISTINCT v.share_id FROM public.dataroom_views v JOIN s ON s.id = v.share_id
             WHERE v.event = 'room_open' AND v.created_at < s.created_at + interval '7 days'),
  deep AS (
    SELECT s.id FROM s WHERE (
      SELECT count(DISTINCT (p.file_id, p.page_no)) FROM public.dataroom_page_views p
        JOIN public.dataroom_share_files(s.id) f ON f.file_id = p.file_id AND f.version = p.version WHERE p.share_id = s.id
    ) >= 0.6 * greatest((SELECT sum(units) FROM public.dataroom_share_files(s.id)), 1)
  ),
  asked AS (SELECT DISTINCT q.share_id FROM public.dataroom_questions q JOIN s ON s.id = q.share_id WHERE q.kind = 'question'),
  meeting AS (SELECT s.id FROM s JOIN public.crm_investor_entries c ON c.id = s.crm_entry_id
              WHERE c.stage_id NOT IN ('lead', 'outreach'))
  SELECT jsonb_build_object(
    'days', p_days,
    'founders', (SELECT count(DISTINCT user_id) FROM s),
    'links', (SELECT count(*) FROM s),
    'opened_7d', (SELECT count(*) FROM opened),
    'deep_read', (SELECT count(*) FROM deep),
    'asked', (SELECT count(*) FROM asked),
    'meetings', (SELECT count(*) FROM meeting),
    'team_links', (SELECT count(*) FROM public.dataroom_shares c WHERE c.parent_share_id IN (SELECT id FROM s)),
    'followed_up', (SELECT count(*) FROM s WHERE followed_up_at IS NOT NULL),
    'ai_answers', (SELECT count(*) FROM public.dataroom_questions q JOIN s ON s.id = q.share_id WHERE q.answer_source IN ('ai', 'answer_bank')),
    'ai_corrected', (SELECT count(*) FROM public.dataroom_questions q JOIN s ON s.id = q.share_id WHERE q.revised_at IS NOT NULL),
    'stuck_docs', (SELECT count(*) FROM public.vault_files WHERE render_status = 'processing' AND coalesce(render_started_at, updated_at) < now() - interval '10 minutes')
  ) INTO r;
  RETURN r;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_admin_funnel(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dataroom_admin_funnel(integer) TO authenticated, service_role;

-- ── Nightly cleanup + retention (see the viewer's privacy notice) ────────────
CREATE OR REPLACE FUNCTION public.dataroom_cleanup()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE codes int; attempts int; views int; pages int; insights int; stale int;
BEGIN
  DELETE FROM public.dataroom_email_codes WHERE created_at < now() - interval '30 days'; GET DIAGNOSTICS codes = ROW_COUNT;
  DELETE FROM public.dataroom_access_attempts WHERE created_at < now() - interval '30 days'; GET DIAGNOSTICS attempts = ROW_COUNT;
  -- Raw reading records are kept 18 months; link totals (total_views) stay.
  DELETE FROM public.dataroom_views WHERE created_at < now() - interval '18 months'; GET DIAGNOSTICS views = ROW_COUNT;
  DELETE FROM public.dataroom_page_views WHERE last_at < now() - interval '18 months'; GET DIAGNOSTICS pages = ROW_COUNT;
  -- Keep the latest 5 insights of each kind per subject.
  DELETE FROM public.dataroom_insights i USING (
    SELECT id, row_number() OVER (PARTITION BY user_id, kind, subject_id ORDER BY created_at DESC) AS rn FROM public.dataroom_insights
  ) r WHERE r.id = i.id AND r.rn > 5; GET DIAGNOSTICS insights = ROW_COUNT;
  -- A render abandoned for a day is marked failed, so the founder sees "Prepare again".
  UPDATE public.vault_files SET render_status = 'failed', render_error = 'Preparing stopped before it finished.'
  WHERE render_status = 'processing' AND coalesce(render_started_at, updated_at) < now() - interval '1 day'; GET DIAGNOSTICS stale = ROW_COUNT;
  RETURN jsonb_build_object('codes', codes, 'attempts', attempts, 'views', views, 'pages', pages, 'insights', insights, 'stale_renders', stale);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_cleanup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dataroom_cleanup() TO service_role;

-- Old page renders of replaced versions are removed by the founder's browser on replace
-- (vault-processing.ts); storage objects can't be deleted from SQL safely.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'dataroom-cleanup') THEN
      PERFORM cron.unschedule('dataroom-cleanup');
    END IF;
    PERFORM cron.schedule('dataroom-cleanup', '23 3 * * *', 'SELECT public.dataroom_cleanup()');
  END IF;
END $$;
