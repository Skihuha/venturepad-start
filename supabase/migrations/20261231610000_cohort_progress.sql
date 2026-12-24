-- ── Hub and accelerator cohorts, part 2: plan, progress, people, proof ───────
-- Milestones and checkpoints (the same fictional investor, stage, difficulty and weights for
-- everyone at the start, middle and end), sessions and attendance, notes and actions, reports
-- shared one at a time, the startup's own numbers, frozen snapshots, and the views each person
-- gets of all this. Server only, like part 1. Roll back: drop what this file creates.

-- ── 1. Tables ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cohort_checkpoints (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id  uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  key        text NOT NULL CHECK (key IN ('baseline', 'midpoint', 'final')),
  opens_on   date NOT NULL,
  due_on     date NOT NULL,
  stage      text NOT NULL DEFAULT 'pre_seed' CHECK (stage IN ('pre_seed', 'seed', 'series_a')),
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  weights    jsonb NOT NULL DEFAULT '{}',   -- copied once, so all three are marked the same way
  frozen_at  timestamptz,
  UNIQUE (cohort_id, key), CHECK (due_on >= opens_on)
);
CREATE TABLE IF NOT EXISTS public.cohort_milestones (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  title     text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 140),
  detail    text CHECK (detail IS NULL OR length(detail) <= 600),
  -- manual: the founder ticks it. Everything else is noticed from the work itself.
  kind      text NOT NULL DEFAULT 'manual' CHECK (kind IN ('manual', 'dna', 'deck', 'checkpoint', 'tracker_listed', 'tracker_contacted', 'tracker_met', 'numbers')),
  target    int NOT NULL DEFAULT 1 CHECK (target BETWEEN 1 AND 500),
  point     text CHECK (point IN ('baseline', 'midpoint', 'final')),
  due_on    date NOT NULL,
  sort      int NOT NULL DEFAULT 0,
  CHECK ((kind IN ('checkpoint', 'numbers')) = (point IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS cohort_milestones_idx ON public.cohort_milestones (cohort_id, due_on);
CREATE TABLE IF NOT EXISTS public.cohort_milestone_results (
  milestone_id uuid NOT NULL REFERENCES public.cohort_milestones(id) ON DELETE CASCADE,
  startup_id   uuid NOT NULL REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  done_at      timestamptz NOT NULL DEFAULT now(),
  done_by      uuid,                         -- null = noticed from the work
  PRIMARY KEY (milestone_id, startup_id)
);
CREATE TABLE IF NOT EXISTS public.cohort_numbers (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id    uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  startup_id   uuid NOT NULL REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  point        text NOT NULL CHECK (point IN ('baseline', 'midpoint', 'final')),
  submitted_by uuid NOT NULL,
  currency     text NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  monthly_revenue numeric(16,2) CHECK (monthly_revenue >= 0),
  customers    int CHECK (customers >= 0),
  jobs_full    int CHECK (jobs_full BETWEEN 0 AND 100000),
  jobs_part    int CHECK (jobs_part BETWEEN 0 AND 100000),
  raised_equity numeric(16,2) CHECK (raised_equity >= 0),   -- since the programme started; 0 at the start
  raised_debt  numeric(16,2) CHECK (raised_debt >= 0),
  raised_grant numeric(16,2) CHECK (raised_grant >= 0),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cohort_numbers_idx ON public.cohort_numbers (startup_id, point, created_at DESC);
CREATE TABLE IF NOT EXISTS public.cohort_snapshots (
  cohort_id  uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  startup_id uuid NOT NULL REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key        text NOT NULL CHECK (key IN ('baseline', 'midpoint', 'final')),
  method     int NOT NULL DEFAULT 1,
  data       jsonb NOT NULL,                -- scores with the id of the review or pitch each came from
  taken_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cohort_id, user_id, key)
);
CREATE TABLE IF NOT EXISTS public.cohort_notes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id  uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  startup_id uuid NOT NULL REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  author_id  uuid NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('note', 'action', 'comment', 'message', 'help')),
  body       text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 4000),
  due_on     date,
  share_id   uuid,                           -- a comment on a shared report
  session_id uuid REFERENCES public.group_sessions(id) ON DELETE SET NULL,
  done_at    timestamptz, done_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cohort_notes_idx ON public.cohort_notes (startup_id, created_at DESC);
CREATE TABLE IF NOT EXISTS public.cohort_report_shares (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id  uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  startup_id uuid NOT NULL REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('deck', 'sim')),
  report_id  uuid NOT NULL,
  note       text CHECK (note IS NULL OR length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (cohort_id, user_id, kind, report_id)
);
/* "Dealt with" on the attention list: hides one reason for one startup for a week. */
CREATE TABLE IF NOT EXISTS public.cohort_attention_marks (
  startup_id uuid NOT NULL REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  rule       text NOT NULL,
  marked_by  uuid NOT NULL,
  until      timestamptz NOT NULL,
  PRIMARY KEY (startup_id, rule)
);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['cohort_checkpoints', 'cohort_milestones', 'cohort_milestone_results', 'cohort_numbers', 'cohort_snapshots', 'cohort_notes',
                           'cohort_report_shares', 'cohort_attention_marks'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;
GRANT SELECT ON public.cohort_snapshots, public.cohort_report_shares TO authenticated;
DROP POLICY IF EXISTS "Own snapshots" ON public.cohort_snapshots;
CREATE POLICY "Own snapshots" ON public.cohort_snapshots FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Own shared reports" ON public.cohort_report_shares;
CREATE POLICY "Own shared reports" ON public.cohort_report_shares FOR SELECT TO authenticated USING (user_id = auth.uid());

ALTER TABLE public.simulation_sessions ADD COLUMN IF NOT EXISTS cohort_checkpoint_id uuid REFERENCES public.cohort_checkpoints(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS simulation_sessions_checkpoint_idx ON public.simulation_sessions (cohort_checkpoint_id) WHERE cohort_checkpoint_id IS NOT NULL;

ALTER TABLE public.group_sessions ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.group_session_attendees
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS reply text CHECK (reply IN ('going', 'not_going')),
  ADD COLUMN IF NOT EXISTS attendance text CHECK (attendance IN ('present', 'late', 'absent')),
  ADD COLUMN IF NOT EXISTS marked_by uuid,
  ADD COLUMN IF NOT EXISTS marked_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS group_session_attendees_user_idx ON public.group_session_attendees (session_id, user_id);

-- ── 2. The plan every new cohort starts with (its admin can change it) ───────
CREATE OR REPLACE FUNCTION public.cohort_seed_plan(_cohort uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.cohorts; days int; mid date; w jsonb;
BEGIN
  SELECT * INTO c FROM public.cohorts WHERE id = _cohort;
  days := c.end_date - c.start_date; mid := c.start_date + days / 2;
  SELECT coalesce(jsonb_object_agg(dim_key, weight), '{}') INTO w FROM public.sim_weights WHERE stage = 'pre_seed';
  INSERT INTO public.cohort_checkpoints (cohort_id, key, opens_on, due_on, weights) VALUES
    (_cohort, 'baseline', c.start_date - 14, least(c.start_date + 10, c.end_date), w),
    (_cohort, 'midpoint', greatest(mid - 5, c.start_date), least(mid + 5, c.end_date), w),
    (_cohort, 'final', greatest(c.end_date - 10, c.start_date), c.end_date, w);
  INSERT INTO public.cohort_milestones (cohort_id, title, detail, kind, target, point, due_on, sort) VALUES
    (_cohort, 'Founder DNA', 'How investors will read you. Your programme sees that it''s done, never what it says.', 'dna', 1, NULL, least(c.start_date + 5, c.end_date), 1),
    (_cohort, 'First deck review', 'Your deck as it is today. Don''t polish it first: this is your starting line.', 'deck', 1, NULL, least(c.start_date + 7, c.end_date), 2),
    (_cohort, 'Starting pitch', 'Everyone pitches the same investor, with the same questions asked of each subject.', 'checkpoint', 1, 'baseline', least(c.start_date + 10, c.end_date), 3),
    (_cohort, 'Where the business is today', 'Revenue, customers and jobs, in two minutes.', 'numbers', 1, 'baseline', least(c.start_date + 10, c.end_date), 4),
    (_cohort, '10 investors in the tracker', 'Investors who back companies like yours.', 'tracker_listed', 10, NULL, c.start_date + days * 3 / 10, 5),
    (_cohort, 'Second deck version reviewed', NULL, 'deck', 2, NULL, c.start_date + days * 4 / 10, 6),
    (_cohort, 'Halfway pitch', 'The same investor again. See what moved.', 'checkpoint', 1, 'midpoint', least(mid + 5, c.end_date), 7),
    (_cohort, '5 investors contacted', NULL, 'tracker_contacted', 5, NULL, c.start_date + days * 6 / 10, 8),
    (_cohort, '3 investor meetings', NULL, 'tracker_met', 3, NULL, c.start_date + days * 8 / 10, 9),
    (_cohort, 'Final pitch', 'Same investor, last time.', 'checkpoint', 1, 'final', c.end_date, 10),
    (_cohort, 'Where the business is now', NULL, 'numbers', 1, 'final', c.end_date, 11);
END $$;

-- ── 3. Reading the work ──────────────────────────────────────────────────────
/* Completed pitches of one person, both old rows (founder id) and new (user id). */
CREATE OR REPLACE FUNCTION public.cohort_pitches(_user uuid)
RETURNS TABLE (id uuid, score numeric, at timestamptz, checkpoint uuid, weak jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, round(s.overall_score::numeric), coalesce(s.updated_at, s.created_at), s.cohort_checkpoint_id,
         (SELECT jsonb_agg(d->>'label' ORDER BY (d->>'score')::numeric) FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(s.reasoning_state->'_report'->'dimensions') = 'array' THEN s.reasoning_state->'_report'->'dimensions' ELSE '[]' END) d
           WHERE jsonb_typeof(d->'score') = 'number' AND (d->>'score')::numeric < 60)
    FROM public.simulation_sessions s
   WHERE (s.user_id = _user OR s.founder_id IN (SELECT f.id FROM public.founder_profiles f WHERE f.user_id = _user))
     AND s.status = 'completed' AND s.overall_score IS NOT NULL
$$;

/* Every reviewed deck version: score, date and which standard slides are missing. No slide text. */
CREATE OR REPLACE FUNCTION public.cohort_decks(_user uuid, _since date)
RETURNS TABLE (id uuid, n int, score int, at timestamptz, missing jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.id, (row_number() OVER (ORDER BY d.created_at))::int, d.health, d.created_at,
         coalesce((SELECT jsonb_agg(r->>'label') FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.result->'map'->'rows') = 'array' THEN d.result->'map'->'rows' ELSE '[]' END) r
                    WHERE r->>'status' = 'missing'), '[]')
    FROM public.deck_reviews d WHERE d.user_id = _user AND d.status = 'done' AND d.health IS NOT NULL AND d.created_at >= _since
$$;

/* One person's work since the cohort began (and the 30 days before, so a deck reviewed in the
   week before day one still counts as the starting line). Callers apply the sharing choices. */
CREATE OR REPLACE FUNCTION public.cohort_work(_cohort uuid, _user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (SELECT *, start_date - 30 AS since, (start_date::timestamp AT TIME ZONE time_zone) AS t0 FROM public.cohorts WHERE id = _cohort)
  SELECT jsonb_build_object(
    'progress', jsonb_build_object(
      'decks', coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.at) FROM c, public.cohort_decks(_user, c.since) d), '[]'),
      'pitches', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'key', k.key, 'score', p.score, 'at', p.at, 'weak', coalesce(p.weak, '[]')) ORDER BY p.at)
                             FROM public.cohort_checkpoints k JOIN LATERAL (SELECT * FROM public.cohort_pitches(_user) x WHERE x.checkpoint = k.id ORDER BY x.at LIMIT 1) p ON true WHERE k.cohort_id = _cohort), '[]'),
      'practices', (SELECT count(*) FROM c, public.cohort_pitches(_user) p WHERE p.at >= c.since AND p.checkpoint IS NULL),
      'readiness_start', (SELECT round(r.score) FROM c, public.readiness_history r WHERE r.user_id = _user AND r.created_at <= c.t0 + interval '10 days' ORDER BY r.created_at DESC LIMIT 1),
      'readiness_now', (SELECT round(f.readiness_score) FROM public.founder_profiles f WHERE f.user_id = _user)),
    'tracker', jsonb_build_object('start', (SELECT public.crm_counts_at(_user, c.t0) FROM c), 'now', public.crm_counts_at(_user, now())))
$$;

/* The last real thing they did: a review, a pitch, a tracker move, a tick, a session. Never a sign-in. */
CREATE OR REPLACE FUNCTION public.cohort_last_work(_cohort uuid, _startup uuid, _private boolean)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH who AS (SELECT user_id, joined_at FROM public.cohort_members WHERE startup_id = _startup AND role = 'founder' AND left_at IS NULL)
  SELECT greatest(
    (SELECT max(joined_at) FROM who),
    (SELECT max(done_at) FROM public.cohort_milestone_results WHERE startup_id = _startup),
    (SELECT max(done_at) FROM public.cohort_notes WHERE startup_id = _startup),
    (SELECT max(s.scheduled_at) FROM public.group_session_attendees a JOIN public.group_sessions s ON s.id = a.session_id JOIN who ON who.user_id = a.user_id
      WHERE s.cohort_id = _cohort AND a.attendance IN ('present', 'late')),
    (SELECT max(d.created_at) FROM public.deck_reviews d JOIN who USING (user_id) WHERE d.status = 'done' AND (_private OR public.cohort_shares(_cohort, d.user_id, 'progress'))),
    (SELECT max(p.at) FROM who, LATERAL public.cohort_pitches(who.user_id) p WHERE _private OR public.cohort_shares(_cohort, who.user_id, 'progress')),
    (SELECT max(e.created_at) FROM public.crm_stage_events e JOIN who USING (user_id) WHERE NOT e.backfilled AND (_private OR public.cohort_shares(_cohort, e.user_id, 'tracker'))))
$$;

/* Milestones the work itself proves. Once done they stay done. */
CREATE OR REPLACE FUNCTION public.cohort_sync(_cohort uuid, _startup uuid DEFAULT NULL)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  INSERT INTO public.cohort_milestone_results (milestone_id, startup_id)
  SELECT m.id, s.id
    FROM public.cohorts c JOIN public.cohort_milestones m ON m.cohort_id = c.id AND m.kind <> 'manual'
    JOIN public.cohort_startups s ON s.cohort_id = c.id AND s.removed_at IS NULL AND (_startup IS NULL OR s.id = _startup)
   WHERE c.id = _cohort AND c.status IN ('draft', 'live')
     AND NOT EXISTS (SELECT 1 FROM public.cohort_milestone_results r WHERE r.milestone_id = m.id AND r.startup_id = s.id)
     AND CASE WHEN m.kind = 'numbers' THEN EXISTS (SELECT 1 FROM public.cohort_numbers x WHERE x.startup_id = s.id AND x.point = m.point)
         ELSE EXISTS (SELECT 1 FROM public.cohort_members w WHERE w.startup_id = s.id AND w.role = 'founder' AND w.left_at IS NULL AND CASE m.kind
           WHEN 'dna' THEN EXISTS (SELECT 1 FROM public.agent0_sessions a JOIN public.agent0_reports r ON r.session_id = a.id
                                    WHERE a.user_id = w.user_id AND r.archetype !~ '^(Generating|Processing)')
           WHEN 'deck' THEN (SELECT count(*) FROM public.cohort_decks(w.user_id, c.start_date - 30)) >= m.target
           WHEN 'checkpoint' THEN EXISTS (SELECT 1 FROM public.cohort_checkpoints k JOIN LATERAL public.cohort_pitches(w.user_id) p ON p.checkpoint = k.id WHERE k.cohort_id = c.id AND k.key = m.point)
           WHEN 'tracker_listed' THEN (public.crm_counts_at(w.user_id, now())->>'listed')::int >= m.target
           WHEN 'tracker_contacted' THEN (public.crm_counts_at(w.user_id, now())->>'contacted')::int >= m.target
           WHEN 'tracker_met' THEN (public.crm_counts_at(w.user_id, now())->>'met')::int >= m.target
           ELSE false END) END
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;

/* Who may need a hand, and why. Every row says its reason; nothing private is used for someone
   who doesn't share it. */
CREATE OR REPLACE FUNCTION public.cohort_attention(_cohort uuid)
RETURNS TABLE (startup_id uuid, startup text, rule text, reason text, since date) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (SELECT *, public.cohort_today(id) AS today FROM public.cohorts WHERE id = _cohort AND status = 'live'),
  s AS (SELECT x.id, x.name, (SELECT min(joined_at) FROM public.cohort_members m WHERE m.startup_id = x.id AND m.role = 'founder' AND m.left_at IS NULL) AS joined
          FROM public.cohort_startups x JOIN c ON c.id = x.cohort_id WHERE x.removed_at IS NULL),
  r AS (
    SELECT s.id, s.name, 'help' AS rule, 'Asked for help: "' || left(n.body, 160) || CASE WHEN length(n.body) > 160 THEN '…"' ELSE '"' END AS reason, n.created_at::date AS since, 0 AS o
      FROM s JOIN LATERAL (SELECT * FROM public.cohort_notes n WHERE n.startup_id = s.id AND n.kind = 'help' AND n.done_at IS NULL ORDER BY n.created_at DESC LIMIT 1) n ON true
    UNION ALL
    SELECT s.id, s.name, 'baseline', 'Starting line not finished: ' || string_agg(m.title, ', ' ORDER BY m.sort), min(m.due_on), 1
      FROM c, s JOIN public.cohort_milestones m ON m.cohort_id = _cohort AND (m.point = 'baseline' OR m.kind = 'dna' OR (m.kind = 'deck' AND m.target = 1))
     WHERE s.joined IS NOT NULL AND c.today >= c.start_date + 10 AND s.joined < now() - interval '5 days'
       AND NOT EXISTS (SELECT 1 FROM public.cohort_milestone_results x WHERE x.milestone_id = m.id AND x.startup_id = s.id)
     GROUP BY s.id, s.name
    UNION ALL
    SELECT s.id, s.name, 'late', CASE count(*) WHEN 1 THEN min(m.title) || ' is ' || max(c.today - m.due_on) || ' days late' ELSE count(*) || ' milestones late, the oldest by ' || max(c.today - m.due_on) || ' days' END, min(m.due_on), 2
      FROM c, s JOIN public.cohort_milestones m ON m.cohort_id = _cohort AND NOT (coalesce(m.point, '') = 'baseline' OR m.kind = 'dna' OR (m.kind = 'deck' AND m.target = 1))
     WHERE s.joined IS NOT NULL AND c.today > m.due_on + 3
       AND NOT EXISTS (SELECT 1 FROM public.cohort_milestone_results x WHERE x.milestone_id = m.id AND x.startup_id = s.id)
     GROUP BY s.id, s.name
    UNION ALL
    SELECT s.id, s.name, 'quiet', 'No work we can see for ' || (c.today - w.at::date) || ' days', w.at::date, 3
      FROM c, s JOIN LATERAL (SELECT public.cohort_last_work(_cohort, s.id, false) AS at) w ON true
     WHERE s.joined IS NOT NULL AND c.today >= c.start_date + 10 AND w.at < now() - interval '10 days'
       -- only when the founder shares progress: otherwise silence may just mean privacy
       AND EXISTS (SELECT 1 FROM public.cohort_members m WHERE m.startup_id = s.id AND m.left_at IS NULL AND public.cohort_shares(_cohort, m.user_id, 'progress'))
    UNION ALL
    SELECT s.id, s.name, 'stuck', 'The last three deck versions all miss: ' || string_agg(DISTINCT lower(j.slide), ', '), max(d3.at)::date, 4
      FROM c, s JOIN public.cohort_members m ON m.startup_id = s.id AND m.left_at IS NULL AND public.cohort_shares(_cohort, m.user_id, 'progress')
      JOIN LATERAL (SELECT max(d.at) AS at, jsonb_agg(d.missing) AS sets FROM (SELECT * FROM public.cohort_decks(m.user_id, c.start_date - 30) ORDER BY at DESC LIMIT 3) d HAVING count(*) = 3) d3 ON true
      JOIN LATERAL jsonb_array_elements_text(d3.sets->0) j(slide) ON d3.sets->1 ? j.slide AND d3.sets->2 ? j.slide
     GROUP BY s.id, s.name)
  SELECT r.id, r.name, r.rule, r.reason, r.since FROM r
   WHERE NOT EXISTS (SELECT 1 FROM public.cohort_attention_marks k WHERE k.startup_id = r.id AND k.rule = r.rule AND k.until > now())
   ORDER BY r.o, r.since
$$;

-- ── 4. What each person sees ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cohort_mine(_actor uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'hub', o.name, 'role', m.role, 'status', c.status, 'start_date', c.start_date,
           'end_date', c.end_date, 'time_zone', c.time_zone, 'is_test', c.is_test, 'require_two_step', c.require_two_step AND m.role = 'admin',
           'startup_id', m.startup_id, 'startup', s.name) ORDER BY (c.status = 'live') DESC, c.start_date DESC), '[]')
    FROM public.cohort_members m JOIN public.cohorts c ON c.id = m.cohort_id JOIN public.organizations o ON o.id = c.organization_id
    LEFT JOIN public.cohort_startups s ON s.id = m.startup_id
   WHERE m.user_id = _actor AND m.left_at IS NULL AND public.cohort_can(_actor, c.id, NULL, 'member')
$$;

CREATE OR REPLACE FUNCTION public.cohort_head(_cohort uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', c.id, 'name', c.name, 'hub', o.name, 'about', c.about, 'status', c.status, 'start_date', c.start_date, 'end_date', c.end_date,
    'time_zone', c.time_zone, 'today', public.cohort_today(c.id), 'day', public.cohort_today(c.id) - c.start_date + 1, 'days', c.end_date - c.start_date + 1,
    'is_test', c.is_test, 'mygee_on', c.mygee_on, 'max_startups', c.max_startups, 'access_until', c.end_date + c.access_days, 'allowances', c.allowances,
    'require_two_step', c.require_two_step)
    FROM public.cohorts c JOIN public.organizations o ON o.id = c.organization_id WHERE c.id = _cohort
$$;

CREATE OR REPLACE FUNCTION public.cohort_plan_of(_cohort uuid, _startup uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title, 'detail', m.detail, 'kind', m.kind, 'target', m.target, 'point', m.point, 'due_on', m.due_on,
           'done_at', r.done_at, 'late', r.done_at IS NULL AND public.cohort_today(_cohort) > m.due_on,
           'checkpoint_id', k.id, 'opens_on', k.opens_on) ORDER BY m.due_on, m.sort), '[]')
    FROM public.cohort_milestones m LEFT JOIN public.cohort_milestone_results r ON r.milestone_id = m.id AND r.startup_id = _startup
    LEFT JOIN public.cohort_checkpoints k ON k.cohort_id = m.cohort_id AND k.key = m.point AND m.kind = 'checkpoint'
   WHERE m.cohort_id = _cohort
$$;

CREATE OR REPLACE FUNCTION public.cohort_sessions_of(_cohort uuid, _user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'description', s.description, 'kind', s.session_type, 'at', s.scheduled_at,
           'minutes', s.duration_minutes, 'link', s.meeting_link, 'recording', s.recording_url, 'status', s.status, 'my_reply', a.reply, 'my_attendance', a.attendance,
           'going', (SELECT count(*) FROM public.group_session_attendees x WHERE x.session_id = s.id AND x.reply = 'going'),
           'present', (SELECT count(*) FROM public.group_session_attendees x WHERE x.session_id = s.id AND x.attendance IN ('present', 'late')),
           'marked', (SELECT count(*) FROM public.group_session_attendees x WHERE x.session_id = s.id AND x.attendance IS NOT NULL)) ORDER BY s.scheduled_at), '[]')
    FROM public.group_sessions s LEFT JOIN public.group_session_attendees a ON a.session_id = s.id AND a.user_id = _user
   WHERE s.cohort_id = _cohort AND s.status <> 'cancelled'
$$;

CREATE OR REPLACE FUNCTION public.cohort_notes_of(_startup uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'due_on', n.due_on, 'done_at', n.done_at, 'at', n.created_at, 'share_id', n.share_id,
           'author', coalesce(nullif(btrim(p.full_name), ''), 'Someone'), 'author_id', n.author_id,
           'author_role', coalesce((SELECT role FROM public.cohort_members m WHERE m.cohort_id = n.cohort_id AND m.user_id = n.author_id), 'admin')) ORDER BY n.created_at DESC), '[]')
    FROM (SELECT * FROM public.cohort_notes WHERE startup_id = _startup ORDER BY created_at DESC LIMIT 100) n LEFT JOIN public.profiles p ON p.id = n.author_id
$$;

CREATE OR REPLACE FUNCTION public.cohort_numbers_of(_startup uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_object_agg(point, to_jsonb(n) - 'cohort_id' - 'startup_id' - 'submitted_by'), '{}')
    FROM (SELECT DISTINCT ON (point) * FROM public.cohort_numbers WHERE startup_id = _startup ORDER BY point, created_at DESC) n
$$;

/* A startup's page. Founders of the startup see their own work; programme staff see what each
   founder shares, and every opening by staff is written to the log. */
CREATE OR REPLACE FUNCTION public.cohort_startup(_actor uuid, _startup uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid; own boolean; nm text; out jsonb;
BEGIN
  SELECT cohort_id, name INTO cid, nm FROM public.cohort_startups WHERE id = _startup;
  PERFORM public.cohort_need(_actor, cid, _startup, 'startup');
  own := public.cohort_can(_actor, cid, _startup, 'own');
  PERFORM public.cohort_sync(cid, _startup);
  IF NOT own AND NOT EXISTS (SELECT 1 FROM public.cohort_access_log WHERE startup_id = _startup AND actor = _actor AND what = 'startup page' AND created_at > now() - interval '1 hour') THEN
    INSERT INTO public.cohort_access_log (cohort_id, startup_id, actor, what) VALUES (cid, _startup, _actor, 'startup page');
  END IF;
  SELECT jsonb_build_object('id', _startup, 'name', nm, 'cohort', public.cohort_head(cid), 'own', own, 'can_coach', public.cohort_can(_actor, cid, _startup, 'coach'),
    'milestones', public.cohort_plan_of(cid, _startup), 'notes', public.cohort_notes_of(_startup),
    'numbers', CASE WHEN own OR EXISTS (SELECT 1 FROM public.cohort_members m WHERE m.startup_id = _startup AND m.left_at IS NULL AND public.cohort_shares(cid, m.user_id, 'numbers'))
                    THEN public.cohort_numbers_of(_startup) END,
    'attention', coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM public.cohort_attention(cid) a WHERE a.startup_id = _startup), '[]'),
    'attendance', (SELECT jsonb_build_object('held', count(DISTINCT s.id), 'attended', count(DISTINCT s.id) FILTER (WHERE a.attendance IN ('present', 'late')))
                     FROM public.group_sessions s JOIN public.group_session_attendees a ON a.session_id = s.id AND a.attendance IS NOT NULL
                     JOIN public.cohort_members m ON m.user_id = a.user_id AND m.startup_id = _startup WHERE s.cohort_id = cid),
    'mentors', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.mentor_id, 'name', p.full_name)) FROM public.cohort_assignments a LEFT JOIN public.profiles p ON p.id = a.mentor_id WHERE a.startup_id = _startup), '[]'),
    'founders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.user_id, 'name', coalesce(nullif(btrim(p.full_name), ''), 'Founder'), 'me', m.user_id = _actor, 'joined_at', m.joined_at,
        'sector', f.sector, 'stage', f.stage, 'country', f.country, 'sharing', public.cohort_sharing_of(cid, m.user_id),
        'progress', CASE WHEN m.user_id = _actor OR public.cohort_shares(cid, m.user_id, 'progress') THEN w.j->'progress' END,
        'tracker', CASE WHEN m.user_id = _actor OR public.cohort_shares(cid, m.user_id, 'tracker') THEN w.j->'tracker' END,
        'snapshots', CASE WHEN m.user_id = _actor OR public.cohort_shares(cid, m.user_id, 'progress') THEN
            (SELECT coalesce(jsonb_object_agg(x.key, (CASE WHEN m.user_id = _actor OR public.cohort_shares(cid, m.user_id, 'tracker') THEN x.data ELSE x.data - 'tracker' END) || jsonb_build_object('taken_at', x.taken_at)), '{}')
               FROM public.cohort_snapshots x WHERE x.cohort_id = cid AND x.user_id = m.user_id) END) ORDER BY m.joined_at)
      FROM public.cohort_members m LEFT JOIN public.profiles p ON p.id = m.user_id LEFT JOIN public.founder_profiles f ON f.user_id = m.user_id
      JOIN LATERAL (SELECT public.cohort_work(cid, m.user_id) AS j) w ON true WHERE m.startup_id = _startup AND m.left_at IS NULL), '[]'),
    'reports', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'report_id', r.report_id, 'note', r.note, 'at', r.created_at, 'by', r.user_id, 'mine', r.user_id = _actor) ORDER BY r.created_at DESC)
                           FROM public.cohort_report_shares r WHERE r.startup_id = _startup AND r.revoked_at IS NULL), '[]'),
    'opened', CASE WHEN own THEN coalesce((SELECT jsonb_agg(o) FROM (SELECT coalesce(nullif(btrim(p.full_name), ''), 'Programme staff') AS name, l.what, l.created_at AS at FROM public.cohort_access_log l
                           LEFT JOIN public.profiles p ON p.id = l.actor WHERE l.startup_id = _startup ORDER BY l.created_at DESC LIMIT 20) o), '[]') END,
    'package', (SELECT jsonb_build_object('allowances', b.allowances, 'used', b.used, 'ends_at', b.ends_at) FROM public.billing_passes b WHERE b.cohort_startup_id = _startup)
  ) INTO out;
  RETURN out;
END $$;

/* The founder's programme page and Home card. */
CREATE OR REPLACE FUNCTION public.cohort_home(_actor uuid, _cohort uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sid uuid;
BEGIN
  SELECT startup_id INTO sid FROM public.cohort_members WHERE cohort_id = _cohort AND user_id = _actor AND role = 'founder' AND left_at IS NULL;
  IF sid IS NULL THEN RAISE EXCEPTION 'Programme not found' USING ERRCODE = 'P0002'; END IF;
  RETURN public.cohort_startup(_actor, sid) || jsonb_build_object('sessions', public.cohort_sessions_of(_cohort, _actor),
    'staff', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', p.full_name, 'role', m.role) ORDER BY m.role, m.joined_at), '[]')
                FROM public.cohort_members m LEFT JOIN public.profiles p ON p.id = m.user_id WHERE m.cohort_id = _cohort AND m.role <> 'founder' AND m.left_at IS NULL));
END $$;

/* The programme's view: every startup this person may see, what needs them, what's coming.
   A figure for the whole group appears only when 5 or more startups share it. */
CREATE OR REPLACE FUNCTION public.cohort_overview(_actor uuid, _cohort uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mgr boolean; cards jsonb; g jsonb;
BEGIN
  PERFORM public.cohort_need(_actor, _cohort, NULL, 'staff');
  mgr := EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = _cohort AND user_id = _actor AND role = 'admin' AND left_at IS NULL);
  PERFORM public.cohort_sync(_cohort);
  SELECT coalesce(jsonb_agg(x ORDER BY x->>'name'), '[]') INTO cards FROM (
    SELECT jsonb_build_object('id', s.id, 'name', s.name, 'founders', w.names, 'joined', w.n, 'invited', (SELECT count(*) FROM public.cohort_invites i WHERE i.startup_id = s.id AND i.accepted_at IS NULL AND i.cancelled_at IS NULL),
      'sector', w.sector, 'stage', w.stage, 'country', w.country,
      'shares_progress', w.sp, 'shares_tracker', w.st, 'shares_numbers', w.sn,
      'done', (SELECT count(*) FROM public.cohort_milestone_results r JOIN public.cohort_milestones m ON m.id = r.milestone_id WHERE r.startup_id = s.id),
      'total', (SELECT count(*) FROM public.cohort_milestones WHERE cohort_id = _cohort),
      'last_work', CASE WHEN w.n > 0 THEN public.cohort_last_work(_cohort, s.id, false) END,
      'deck', d.j, 'pitch', p.j, 'tracker', t.j,
      'weak', p.weak, 'missing', d.missing,
      'mentors', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.mentor_id, 'name', q.full_name)) FROM public.cohort_assignments a LEFT JOIN public.profiles q ON q.id = a.mentor_id WHERE a.startup_id = s.id), '[]')) AS x
    FROM public.cohort_startups s
    JOIN LATERAL (SELECT count(*) AS n, jsonb_agg(coalesce(nullif(btrim(q.full_name), ''), 'Founder') ORDER BY m.joined_at) AS names, min(f.sector) AS sector, min(f.stage) AS stage, min(f.country) AS country,
                         coalesce(bool_or(public.cohort_shares(_cohort, m.user_id, 'progress')), false) AS sp, coalesce(bool_or(public.cohort_shares(_cohort, m.user_id, 'tracker')), false) AS st,
                         coalesce(bool_or(public.cohort_shares(_cohort, m.user_id, 'numbers')), false) AS sn
                    FROM public.cohort_members m LEFT JOIN public.profiles q ON q.id = m.user_id LEFT JOIN public.founder_profiles f ON f.user_id = m.user_id WHERE m.startup_id = s.id AND m.left_at IS NULL) w ON true
    JOIN public.cohorts c ON c.id = s.cohort_id
    LEFT JOIN LATERAL (SELECT jsonb_build_object('first', (array_agg(z.score ORDER BY z.at))[1], 'now', (array_agg(z.score ORDER BY z.at DESC))[1], 'versions', count(*), 'trail', jsonb_agg(z.score ORDER BY z.at)) AS j,
                              (array_agg(z.missing ORDER BY z.at DESC))[1] AS missing
                         FROM public.cohort_members m, LATERAL public.cohort_decks(m.user_id, c.start_date - 30) z
                        WHERE m.startup_id = s.id AND m.left_at IS NULL AND public.cohort_shares(_cohort, m.user_id, 'progress') HAVING count(*) > 0) d ON true
    LEFT JOIN LATERAL (SELECT jsonb_object_agg(z.key, z.score) AS j, (array_agg(z.weak ORDER BY z.at DESC))[1] AS weak FROM (
                         SELECT DISTINCT ON (k.key) k.key, y.score, y.at, coalesce(y.weak, '[]') AS weak FROM public.cohort_checkpoints k, public.cohort_members m, LATERAL public.cohort_pitches(m.user_id) y
                          WHERE k.cohort_id = _cohort AND y.checkpoint = k.id AND m.startup_id = s.id AND m.left_at IS NULL AND public.cohort_shares(_cohort, m.user_id, 'progress') ORDER BY k.key, y.at) z HAVING count(*) > 0) p ON true
    LEFT JOIN LATERAL (SELECT jsonb_build_object('listed', sum((q.j->>'listed')::int), 'contacted', sum((q.j->>'contacted')::int), 'met', sum((q.j->>'met')::int), 'term_sheets', sum((q.j->>'term_sheets')::int), 'closed', sum((q.j->>'closed')::int)) AS j
                         FROM public.cohort_members m, LATERAL (SELECT public.crm_counts_at(m.user_id, now()) AS j) q
                        WHERE m.startup_id = s.id AND m.left_at IS NULL AND public.cohort_shares(_cohort, m.user_id, 'tracker') HAVING count(*) > 0) t ON true
    WHERE s.cohort_id = _cohort AND s.removed_at IS NULL AND (mgr OR public.cohort_can(_actor, _cohort, s.id, 'coach'))) q;
  SELECT jsonb_build_object(
      'startups', count(*), 'joined', count(*) FILTER (WHERE (x->>'joined')::int > 0), 'invited_only', count(*) FILTER (WHERE (x->>'joined')::int = 0),
      'sharing_progress', count(*) FILTER (WHERE (x->>'shares_progress')::boolean), 'sharing_tracker', count(*) FILTER (WHERE (x->>'shares_tracker')::boolean),
      'milestones_done', sum((x->>'done')::int), 'milestones_total', sum((x->>'total')::int) FILTER (WHERE (x->>'joined')::int > 0),
      'deck_first', CASE WHEN count(x->'deck'->>'first') >= 5 THEN round(percentile_cont(0.5) WITHIN GROUP (ORDER BY (x->'deck'->>'first')::numeric)) END,
      'deck_now', CASE WHEN count(x->'deck'->>'now') >= 5 THEN round(percentile_cont(0.5) WITHIN GROUP (ORDER BY (x->'deck'->>'now')::numeric)) END, 'deck_n', count(x->'deck'->>'now'),
      'pitch_baseline', CASE WHEN count(x->'pitch'->>'baseline') >= 5 THEN round(percentile_cont(0.5) WITHIN GROUP (ORDER BY (x->'pitch'->>'baseline')::numeric)) END, 'pitch_n', count(x->'pitch'->>'baseline'),
      'listed', CASE WHEN count(nullif(x->'tracker', 'null')) >= 5 THEN sum((x->'tracker'->>'listed')::int) END, 'contacted', CASE WHEN count(nullif(x->'tracker', 'null')) >= 5 THEN sum((x->'tracker'->>'contacted')::int) END,
      'met', CASE WHEN count(nullif(x->'tracker', 'null')) >= 5 THEN sum((x->'tracker'->>'met')::int) END, 'tracker_n', count(nullif(x->'tracker', 'null')))
    INTO g FROM jsonb_array_elements(cards) x;
  RETURN jsonb_build_object('cohort', public.cohort_head(_cohort), 'role', CASE WHEN mgr THEN 'admin' ELSE 'mentor' END, 'startups', cards, 'group', g,
    -- what most startups share as a weak spot: only from 5 or more who share progress
    'teach', coalesce(CASE WHEN (g->>'deck_n')::int >= 5 THEN (SELECT jsonb_agg(z) FROM (SELECT v AS slide, count(*) AS n FROM jsonb_array_elements(cards) x, jsonb_array_elements_text(coalesce(nullif(x->'missing', 'null'), '[]')) v GROUP BY v HAVING count(*) >= 2 ORDER BY 2 DESC, 1 LIMIT 3) z) END, '[]'),
    'teach_pitch', coalesce(CASE WHEN (g->>'pitch_n')::int >= 5 THEN (SELECT jsonb_agg(z) FROM (SELECT v AS subject, count(*) AS n FROM jsonb_array_elements(cards) x, jsonb_array_elements_text(coalesce(nullif(x->'weak', 'null'), '[]')) v GROUP BY v HAVING count(*) >= 2 ORDER BY 2 DESC, 1 LIMIT 3) z) END, '[]'),
    'attention', coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM public.cohort_attention(_cohort) a WHERE mgr OR public.cohort_can(_actor, _cohort, a.startup_id, 'coach')), '[]'),
    'milestones', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title, 'detail', m.detail, 'kind', m.kind, 'target', m.target, 'point', m.point, 'due_on', m.due_on, 'sort', m.sort,
                     'done', (SELECT count(*) FROM public.cohort_milestone_results r WHERE r.milestone_id = m.id)) ORDER BY m.due_on, m.sort), '[]') FROM public.cohort_milestones m WHERE m.cohort_id = _cohort),
    'checkpoints', (SELECT jsonb_agg(to_jsonb(k) - 'weights' - 'cohort_id' ORDER BY k.due_on) FROM public.cohort_checkpoints k WHERE k.cohort_id = _cohort),
    'sessions', public.cohort_sessions_of(_cohort, _actor));
END $$;

/* People and open invites (programme admins, and VenturePrep admins while setting up). */
CREATE OR REPLACE FUNCTION public.cohort_people(_actor uuid, _cohort uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.cohort_can(_actor, _cohort, NULL, 'setup') THEN PERFORM public.cohort_need(_actor, _cohort, NULL, 'staff'); END IF;
  RETURN jsonb_build_object('cohort', public.cohort_head(_cohort), 'can_edit', public.cohort_can(_actor, _cohort, NULL, 'setup'),
    'members', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.full_name, 'email', u.email, 'role', m.role, 'startup', s.name, 'startup_id', m.startup_id, 'joined_at', m.joined_at,
                   'startups', (SELECT coalesce(jsonb_agg(a.startup_id), '[]') FROM public.cohort_assignments a WHERE a.mentor_id = m.user_id AND a.cohort_id = _cohort)) ORDER BY m.role, s.name, m.joined_at), '[]')
                  FROM public.cohort_members m JOIN auth.users u ON u.id = m.user_id LEFT JOIN public.profiles p ON p.id = m.user_id LEFT JOIN public.cohort_startups s ON s.id = m.startup_id
                 WHERE m.cohort_id = _cohort AND m.left_at IS NULL),
    'invites', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'name', i.full_name, 'role', i.role, 'startup', s.name, 'sent_at', i.sent_at, 'send_count', i.send_count,
                   'expires_at', i.expires_at, 'expired', i.expires_at < now(), 'error', i.last_error) ORDER BY i.created_at DESC), '[]')
                  FROM public.cohort_invites i LEFT JOIN public.cohort_startups s ON s.id = i.startup_id WHERE i.cohort_id = _cohort AND i.accepted_at IS NULL AND i.cancelled_at IS NULL));
END $$;

-- ── 5. What people do ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cohort_save_milestone(_actor uuid, _cohort uuid, _p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mid uuid := nullif(_p->>'id', '')::uuid; k text;
BEGIN
  PERFORM public.cohort_need(_actor, _cohort, NULL, 'manage');
  IF coalesce((_p->>'remove')::boolean, false) THEN DELETE FROM public.cohort_milestones WHERE id = mid AND cohort_id = _cohort; RETURN mid; END IF;
  IF length(btrim(coalesce(_p->>'title', ''))) < 2 OR (_p->>'due_on') IS NULL THEN RAISE EXCEPTION 'Give the milestone a name and a date' USING ERRCODE = '22023'; END IF;
  IF mid IS NOT NULL THEN
    UPDATE public.cohort_milestones SET title = left(btrim(_p->>'title'), 140), detail = nullif(left(btrim(coalesce(_p->>'detail', '')), 600), ''), due_on = (_p->>'due_on')::date WHERE id = mid AND cohort_id = _cohort RETURNING kind INTO k;
    IF k IS NULL THEN RAISE EXCEPTION 'Milestone not found' USING ERRCODE = 'P0002'; END IF;
    IF k = 'checkpoint' THEN   -- the pitch opens and closes with its milestone
      UPDATE public.cohort_checkpoints c SET due_on = (_p->>'due_on')::date, opens_on = least(c.opens_on, (_p->>'due_on')::date - 5) FROM public.cohort_milestones m WHERE m.id = mid AND c.cohort_id = _cohort AND c.key = m.point AND c.frozen_at IS NULL;
    END IF;
    RETURN mid;
  END IF;
  IF (SELECT count(*) FROM public.cohort_milestones WHERE cohort_id = _cohort) >= 40 THEN RAISE EXCEPTION 'A plan holds 40 milestones at most' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.cohort_milestones (cohort_id, title, detail, kind, target, due_on, sort)
  VALUES (_cohort, left(btrim(_p->>'title'), 140), nullif(left(btrim(coalesce(_p->>'detail', '')), 600), ''),
          CASE WHEN _p->>'kind' IN ('deck', 'tracker_listed', 'tracker_contacted', 'tracker_met') THEN _p->>'kind' ELSE 'manual' END,
          greatest(1, least(500, coalesce((_p->>'target')::int, 1))), (_p->>'due_on')::date, 50) RETURNING id INTO mid;
  RETURN mid;
END $$;

/* A founder ticks (or unticks) a manual milestone or an action they were given. */
CREATE OR REPLACE FUNCTION public.cohort_tick(_actor uuid, _what text, _id uuid, _done boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid; sid uuid; k text; a uuid; b text;
BEGIN
  IF _what = 'milestone' THEN
    SELECT m.cohort_id, m.kind INTO cid, k FROM public.cohort_milestones m WHERE m.id = _id;
    SELECT startup_id INTO sid FROM public.cohort_members WHERE cohort_id = cid AND user_id = _actor AND role = 'founder' AND left_at IS NULL;
    IF sid IS NULL THEN RAISE EXCEPTION 'Milestone not found' USING ERRCODE = 'P0002'; END IF;
    IF k <> 'manual' THEN RAISE EXCEPTION 'This one is ticked by the work itself' USING ERRCODE = '22023'; END IF;
    IF _done THEN INSERT INTO public.cohort_milestone_results (milestone_id, startup_id, done_by) VALUES (_id, sid, _actor) ON CONFLICT DO NOTHING;
    ELSE DELETE FROM public.cohort_milestone_results WHERE milestone_id = _id AND startup_id = sid; END IF;
  ELSE
    SELECT cohort_id, startup_id, kind, author_id, body INTO cid, sid, k, a, b FROM public.cohort_notes WHERE id = _id AND kind IN ('action', 'help');
    IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE = 'P0002'; END IF;
    PERFORM public.cohort_need(_actor, cid, sid, CASE k WHEN 'help' THEN 'startup' ELSE 'own' END);
    UPDATE public.cohort_notes SET done_at = CASE WHEN _done THEN now() END, done_by = CASE WHEN _done THEN _actor END WHERE id = _id;
    IF _done AND k = 'action' AND a <> _actor THEN
      PERFORM public.cohort_notify(a, (SELECT name FROM public.cohort_startups WHERE id = sid) || ' finished an action', left(b, 200), '/portal/' || cid || '/startups/' || sid);
    END IF;
  END IF;
END $$;

/* A note, an action, a message, a comment on a shared report, or a founder asking for help.
   Whatever is written about a startup, its founders can read: there are no hidden notes. */
CREATE OR REPLACE FUNCTION public.cohort_write(_actor uuid, _startup uuid, _p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid; nid uuid; k text := _p->>'kind'; txt text := left(btrim(coalesce(_p->>'body', '')), 4000); sh uuid := nullif(_p->>'share_id', '')::uuid; who text; t record; sname text;
BEGIN
  SELECT cohort_id, name INTO cid, sname FROM public.cohort_startups WHERE id = _startup;
  IF k NOT IN ('note', 'action', 'comment', 'message', 'help') OR txt = '' THEN RAISE EXCEPTION 'Write something first' USING ERRCODE = '22023'; END IF;
  PERFORM public.cohort_need(_actor, cid, _startup, CASE k WHEN 'help' THEN 'own' ELSE 'coach' END);
  IF (SELECT status FROM public.cohorts WHERE id = cid) <> 'live' AND k IN ('action', 'help') THEN RAISE EXCEPTION 'This cohort isn''t running' USING ERRCODE = '22023'; END IF;
  IF k = 'comment' AND NOT EXISTS (SELECT 1 FROM public.cohort_report_shares WHERE id = sh AND startup_id = _startup AND revoked_at IS NULL) THEN RAISE EXCEPTION 'That report isn''t shared any more' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO public.cohort_notes (cohort_id, startup_id, author_id, kind, body, due_on, share_id, session_id)
  VALUES (cid, _startup, _actor, k, txt, CASE WHEN k = 'action' THEN nullif(_p->>'due_on', '')::date END, CASE WHEN k = 'comment' THEN sh END,
          (SELECT id FROM public.group_sessions WHERE id = nullif(_p->>'session_id', '')::uuid AND cohort_id = cid)) RETURNING id INTO nid;
  SELECT coalesce(nullif(btrim(full_name), ''), 'Your programme') INTO who FROM public.profiles WHERE id = _actor;
  IF k = 'help' THEN
    FOR t IN SELECT user_id FROM public.cohort_members WHERE cohort_id = cid AND left_at IS NULL AND role = 'admin' UNION SELECT mentor_id FROM public.cohort_assignments WHERE startup_id = _startup LOOP
      PERFORM public.cohort_notify(t.user_id, sname || ' asked for help', left(txt, 300), '/portal/' || cid || '/startups/' || _startup);
    END LOOP;
  ELSE
    FOR t IN SELECT user_id FROM public.cohort_members WHERE startup_id = _startup AND left_at IS NULL LOOP
      PERFORM public.cohort_notify(t.user_id, who || CASE k WHEN 'action' THEN ' gave you an action' WHEN 'comment' THEN ' commented on your report' WHEN 'message' THEN ' sent you a message' ELSE ' left you a note' END, left(txt, 300), '/programme#notes');
    END LOOP;
  END IF;
  RETURN nid;
END $$;

CREATE OR REPLACE FUNCTION public.cohort_share_report(_actor uuid, _cohort uuid, _kind text, _report uuid, _note text, _on boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sid uuid; rid uuid; t record; who text;
BEGIN
  SELECT startup_id INTO sid FROM public.cohort_members WHERE cohort_id = _cohort AND user_id = _actor AND role = 'founder' AND left_at IS NULL;
  IF sid IS NULL THEN RAISE EXCEPTION 'Programme not found' USING ERRCODE = 'P0002'; END IF;
  IF NOT _on THEN
    UPDATE public.cohort_report_shares SET revoked_at = now() WHERE cohort_id = _cohort AND user_id = _actor AND kind = _kind AND report_id = _report RETURNING id INTO rid; RETURN rid;
  END IF;
  IF NOT (CASE _kind WHEN 'deck' THEN EXISTS (SELECT 1 FROM public.deck_reviews WHERE id = _report AND user_id = _actor AND status = 'done')
                    WHEN 'sim' THEN EXISTS (SELECT 1 FROM public.cohort_pitches(_actor) p WHERE p.id = _report) ELSE false END) THEN
    RAISE EXCEPTION 'Report not found' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO public.cohort_report_shares (cohort_id, startup_id, user_id, kind, report_id, note) VALUES (_cohort, sid, _actor, _kind, _report, nullif(left(btrim(coalesce(_note, '')), 1000), ''))
  ON CONFLICT (cohort_id, user_id, kind, report_id) DO UPDATE SET revoked_at = NULL, note = coalesce(EXCLUDED.note, cohort_report_shares.note), created_at = now(), startup_id = EXCLUDED.startup_id RETURNING id INTO rid;
  SELECT coalesce(nullif(btrim(full_name), ''), 'A founder') INTO who FROM public.profiles WHERE id = _actor;
  FOR t IN SELECT user_id FROM public.cohort_members WHERE cohort_id = _cohort AND left_at IS NULL AND role = 'admin' UNION SELECT mentor_id FROM public.cohort_assignments WHERE startup_id = sid LOOP
    PERFORM public.cohort_notify(t.user_id, who || ' shared a ' || CASE _kind WHEN 'deck' THEN 'deck review' ELSE 'pitch debrief' END, coalesce(left(_note, 300), 'They''d like your comments.'), '/portal/' || _cohort || '/startups/' || sid);
  END LOOP;
  RETURN rid;
END $$;

/* A shared report, opened by staff (logged) or its owner. A pitch comes without the transcript. */
CREATE OR REPLACE FUNCTION public.cohort_open_report(_actor uuid, _share uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.cohort_report_shares; rep jsonb;
BEGIN
  SELECT * INTO r FROM public.cohort_report_shares WHERE id = _share AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'That report isn''t shared any more' USING ERRCODE = 'P0002'; END IF;
  IF r.user_id <> _actor THEN
    PERFORM public.cohort_need(_actor, r.cohort_id, r.startup_id, 'coach');
    IF NOT EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = r.cohort_id AND user_id = r.user_id AND left_at IS NULL) THEN RAISE EXCEPTION 'That report isn''t shared any more' USING ERRCODE = 'P0002'; END IF;
    INSERT INTO public.cohort_access_log (cohort_id, startup_id, actor, what, report_id) VALUES (r.cohort_id, r.startup_id, _actor, CASE r.kind WHEN 'deck' THEN 'deck review' ELSE 'pitch debrief' END, r.report_id);
  END IF;
  IF r.kind = 'deck' THEN
    SELECT jsonb_build_object('title', d.title, 'score', d.health, 'at', d.created_at, 'verdict', d.result->'deck'->>'verdict', 'top_changes', coalesce(d.result->'deck'->'top_changes', '[]'),
             'missing', (SELECT coalesce(jsonb_agg(x->>'label'), '[]') FROM jsonb_array_elements(coalesce(d.result->'map'->'rows', '[]')) x WHERE x->>'status' = 'missing'),
             'slides', (SELECT coalesce(jsonb_agg(jsonb_build_object('n', x->'n', 'verdict', x->'verdict', 'doing', x->'doing', 'question', x->'pushbacks'->0->'question')), '[]') FROM jsonb_array_elements(coalesce(d.result->'cards', '[]')) x))
      INTO rep FROM public.deck_reviews d WHERE d.id = r.report_id AND d.user_id = r.user_id;
  ELSE
    SELECT jsonb_build_object('title', 'Pitch debrief', 'score', round(s.overall_score::numeric), 'at', s.created_at, 'verdict', coalesce(x->'ic_memo'->>'summary', x->>'summary'),
             'dimensions', coalesce((SELECT jsonb_agg(jsonb_build_object('label', d->'label', 'score', d->'score')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(x->'dimensions') = 'array' THEN x->'dimensions' ELSE '[]' END) d), '[]'),
             'next', coalesce(x->'next_meeting_prep', '[]'))
      INTO rep FROM public.simulation_sessions s, LATERAL (SELECT s.reasoning_state->'_report' AS x) q WHERE s.id = r.report_id;
  END IF;
  RETURN jsonb_build_object('id', r.id, 'kind', r.kind, 'note', r.note, 'report', rep, 'startup_id', r.startup_id);
END $$;

CREATE OR REPLACE FUNCTION public.cohort_save_session(_actor uuid, _cohort uuid, _p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sid uuid := nullif(_p->>'id', '')::uuid; ttl text := left(btrim(coalesce(_p->>'title', '')), 160); at timestamptz; lnk text := nullif(btrim(coalesce(_p->>'link', '')), ''); rec text := nullif(btrim(coalesce(_p->>'recording', '')), ''); fresh boolean; tz text; t record;
BEGIN
  PERFORM public.cohort_need(_actor, _cohort, NULL, 'manage');
  SELECT time_zone INTO tz FROM public.cohorts WHERE id = _cohort;
  IF coalesce((_p->>'cancel')::boolean, false) THEN
    UPDATE public.group_sessions SET status = 'cancelled', updated_at = now() WHERE id = sid AND cohort_id = _cohort AND status <> 'cancelled' RETURNING title, scheduled_at INTO ttl, at;
    IF NOT FOUND THEN RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002'; END IF;
    FOR t IN SELECT user_id FROM public.cohort_members WHERE cohort_id = _cohort AND left_at IS NULL AND user_id <> _actor LOOP PERFORM public.cohort_notify(t.user_id, 'Cancelled: ' || ttl, to_char(at AT TIME ZONE tz, 'Dy DD Mon, HH24:MI'), '/programme#sessions'); END LOOP;
    RETURN sid;
  END IF;
  -- "2027-01-20T10:00" is the programme's local time
  BEGIN at := (_p->>'local')::timestamp AT TIME ZONE tz; EXCEPTION WHEN OTHERS THEN at := NULL; END;
  IF ttl = '' OR at IS NULL THEN RAISE EXCEPTION 'Give the session a name, a date and a time' USING ERRCODE = '22023'; END IF;
  IF lnk !~* '^https://' OR rec !~* '^https://' THEN RAISE EXCEPTION 'Links must start with https://' USING ERRCODE = '22023'; END IF;
  fresh := sid IS NULL;
  IF fresh THEN
    INSERT INTO public.group_sessions (cohort_id, created_by, title, description, session_type, scheduled_at, duration_minutes, meeting_link, status)
    VALUES (_cohort, _actor, ttl, nullif(left(btrim(coalesce(_p->>'description', '')), 1000), ''), CASE WHEN _p->>'kind' IN ('workshop', 'office_hours', 'demo_day', 'review') THEN _p->>'kind' ELSE 'workshop' END,
            at, greatest(10, least(600, coalesce((_p->>'minutes')::int, 60))), lnk, 'scheduled') RETURNING id INTO sid;
  ELSE
    UPDATE public.group_sessions SET title = ttl, description = nullif(left(btrim(coalesce(_p->>'description', '')), 1000), ''), scheduled_at = at, duration_minutes = greatest(10, least(600, coalesce((_p->>'minutes')::int, 60))),
      meeting_link = lnk, recording_url = rec, updated_at = now() WHERE id = sid AND cohort_id = _cohort AND status <> 'cancelled';
    IF NOT FOUND THEN RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF at > now() THEN
    FOR t IN SELECT user_id FROM public.cohort_members WHERE cohort_id = _cohort AND left_at IS NULL AND user_id <> _actor LOOP
      PERFORM public.cohort_notify(t.user_id, CASE WHEN fresh THEN 'New session: ' ELSE 'Changed: ' END || ttl, to_char(at AT TIME ZONE tz, 'Dy DD Mon, HH24:MI') || ' (' || tz || ')', '/programme#sessions'); END LOOP;
  END IF;
  RETURN sid;
END $$;

CREATE OR REPLACE FUNCTION public.cohort_session_reply(_actor uuid, _session uuid, _reply text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid;
BEGIN
  SELECT cohort_id INTO cid FROM public.group_sessions WHERE id = _session AND status <> 'cancelled';
  PERFORM public.cohort_need(_actor, cid, NULL, 'member');
  IF _reply NOT IN ('going', 'not_going') THEN RAISE EXCEPTION 'Say going or not going' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.group_session_attendees (session_id, user_id, reply) VALUES (_session, _actor, _reply) ON CONFLICT (session_id, user_id) DO UPDATE SET reply = EXCLUDED.reply;
END $$;

/* The register for a session: read with no marks, or save marks {user_id: present|late|absent}. */
CREATE OR REPLACE FUNCTION public.cohort_register(_actor uuid, _session uuid, _marks jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.group_sessions; k text; v text;
BEGIN
  SELECT * INTO s FROM public.group_sessions WHERE id = _session AND status <> 'cancelled';
  PERFORM public.cohort_need(_actor, s.cohort_id, NULL, 'staff');
  IF _marks IS NOT NULL THEN
    IF s.scheduled_at > now() + interval '30 minutes' THEN RAISE EXCEPTION 'You can mark attendance once the session starts' USING ERRCODE = '22023'; END IF;
    FOR k, v IN SELECT * FROM jsonb_each_text(_marks) LOOP
      IF v NOT IN ('present', 'late', 'absent') OR NOT EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = s.cohort_id AND user_id = k::uuid AND role = 'founder') THEN RAISE EXCEPTION 'Unknown mark' USING ERRCODE = '22023'; END IF;
      INSERT INTO public.group_session_attendees (session_id, user_id, attendance, attended, marked_by, marked_at) VALUES (_session, k::uuid, v, v <> 'absent', _actor, now())
      ON CONFLICT (session_id, user_id) DO UPDATE SET attendance = EXCLUDED.attendance, attended = EXCLUDED.attended, marked_by = EXCLUDED.marked_by, marked_at = now();
    END LOOP;
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', coalesce(nullif(btrim(p.full_name), ''), 'Founder'), 'startup', x.name, 'reply', a.reply, 'attendance', a.attendance) ORDER BY x.name, p.full_name), '[]')
            FROM public.cohort_members m LEFT JOIN public.profiles p ON p.id = m.user_id LEFT JOIN public.cohort_startups x ON x.id = m.startup_id
            LEFT JOIN public.group_session_attendees a ON a.session_id = _session AND a.user_id = m.user_id WHERE m.cohort_id = s.cohort_id AND m.role = 'founder' AND m.left_at IS NULL);
END $$;

CREATE OR REPLACE FUNCTION public.cohort_assign(_actor uuid, _startup uuid, _mentor uuid, _on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid; nm text;
BEGIN
  SELECT cohort_id, name INTO cid, nm FROM public.cohort_startups WHERE id = _startup;
  PERFORM public.cohort_need(_actor, cid, NULL, 'manage');
  IF NOT _on THEN DELETE FROM public.cohort_assignments WHERE startup_id = _startup AND mentor_id = _mentor; RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = cid AND user_id = _mentor AND role = 'mentor' AND left_at IS NULL) THEN RAISE EXCEPTION 'Pick a mentor in this cohort' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.cohort_assignments (cohort_id, startup_id, mentor_id, created_by) VALUES (cid, _startup, _mentor, _actor) ON CONFLICT DO NOTHING;
  IF FOUND THEN PERFORM public.cohort_notify(_mentor, 'You''re mentoring ' || nm, 'You can see what they share, leave notes and give actions.', '/portal/' || cid || '/startups/' || _startup); END IF;
END $$;

CREATE OR REPLACE FUNCTION public.cohort_submit_numbers(_actor uuid, _cohort uuid, _p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sid uuid; k text;
BEGIN
  SELECT startup_id INTO sid FROM public.cohort_members WHERE cohort_id = _cohort AND user_id = _actor AND role = 'founder' AND left_at IS NULL;
  IF sid IS NULL THEN RAISE EXCEPTION 'Programme not found' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT status FROM public.cohorts WHERE id = _cohort) NOT IN ('draft', 'live') THEN RAISE EXCEPTION 'This cohort has ended' USING ERRCODE = '22023'; END IF;
  IF _p->>'point' NOT IN ('baseline', 'midpoint', 'final') THEN RAISE EXCEPTION 'Which point in the programme?' USING ERRCODE = '22023'; END IF;
  FOREACH k IN ARRAY ARRAY['monthly_revenue', 'customers', 'jobs_full', 'jobs_part'] LOOP
    IF coalesce(_p->>k, '') !~ '^\d{1,12}(\.\d{1,2})?$' THEN RAISE EXCEPTION 'Fill in every number (0 is fine)' USING ERRCODE = '22023'; END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.cohort_numbers WHERE startup_id = sid AND created_at > now() - interval '1 day') >= 20 THEN RAISE EXCEPTION 'That''s a lot of changes for one day. Try tomorrow.' USING ERRCODE = '54000'; END IF;
  INSERT INTO public.cohort_numbers (cohort_id, startup_id, point, submitted_by, currency, monthly_revenue, customers, jobs_full, jobs_part, raised_equity, raised_debt, raised_grant)
  VALUES (_cohort, sid, _p->>'point', _actor, upper(coalesce(nullif(_p->>'currency', ''), 'USD')), (_p->>'monthly_revenue')::numeric, round((_p->>'customers')::numeric)::int, round((_p->>'jobs_full')::numeric)::int, round((_p->>'jobs_part')::numeric)::int,
          coalesce(nullif(_p->>'raised_equity', '')::numeric, 0), coalesce(nullif(_p->>'raised_debt', '')::numeric, 0), coalesce(nullif(_p->>'raised_grant', '')::numeric, 0));
  PERFORM public.cohort_sync(_cohort, sid);
  RETURN public.cohort_numbers_of(sid);
END $$;

/* May this founder take this checkpoint pitch now, and with which fixed settings? */
CREATE OR REPLACE FUNCTION public.cohort_checkpoint_open(_actor uuid, _checkpoint uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE k public.cohort_checkpoints; today date;
BEGIN
  SELECT * INTO k FROM public.cohort_checkpoints WHERE id = _checkpoint;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = k.cohort_id AND user_id = _actor AND role = 'founder' AND left_at IS NULL) THEN RAISE EXCEPTION 'Checkpoint pitch not found' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT status FROM public.cohorts WHERE id = k.cohort_id) NOT IN ('draft', 'live') THEN RAISE EXCEPTION 'This cohort has ended' USING ERRCODE = '22023'; END IF;
  today := public.cohort_today(k.cohort_id);
  IF today < k.opens_on THEN RAISE EXCEPTION 'This pitch opens on %', to_char(k.opens_on, 'FMDD Mon') USING ERRCODE = '22023'; END IF;
  IF k.frozen_at IS NOT NULL THEN RAISE EXCEPTION 'This checkpoint has closed' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.cohort_pitches(_actor) p WHERE p.checkpoint = k.id) THEN RAISE EXCEPTION 'You''ve done this one. Practise as much as you like: only the first counts.' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM public.simulation_sessions WHERE user_id = _actor AND cohort_checkpoint_id = k.id) >= 4 THEN RAISE EXCEPTION 'Started 4 times already. Ask your programme for help.' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('id', k.id, 'key', k.key, 'stage', k.stage, 'difficulty', k.difficulty, 'weights', k.weights);
END $$;

/* Leaving: sharing off, shared reports closed, own snapshots deleted; the startup's numbers go
   when its last founder does. The founder's own reviews and pitches stay theirs. */
CREATE OR REPLACE FUNCTION public.cohort_leave(_actor uuid, _cohort uuid, _who uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.cohort_members;
BEGIN
  IF _who <> _actor THEN PERFORM public.cohort_need(_actor, _cohort, NULL, 'setup'); END IF;
  SELECT * INTO m FROM public.cohort_members WHERE cohort_id = _cohort AND user_id = _who AND left_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not in this cohort' USING ERRCODE = 'P0002'; END IF;
  IF m.role = 'admin' AND (SELECT count(*) FROM public.cohort_members WHERE cohort_id = _cohort AND role = 'admin' AND left_at IS NULL) = 1
     AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'admin') THEN RAISE EXCEPTION 'You''re the only programme admin. Invite another first.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.cohort_sharing (cohort_id, user_id, scope, shared) SELECT _cohort, _who, k, false FROM unnest(ARRAY['progress', 'tracker', 'numbers']) k WHERE m.role = 'founder' AND public.cohort_shares(_cohort, _who, k);
  UPDATE public.cohort_report_shares SET revoked_at = now() WHERE cohort_id = _cohort AND user_id = _who AND revoked_at IS NULL;
  DELETE FROM public.cohort_snapshots WHERE cohort_id = _cohort AND user_id = _who;
  DELETE FROM public.cohort_assignments WHERE cohort_id = _cohort AND mentor_id = _who;
  UPDATE public.cohort_members SET left_at = now() WHERE id = m.id;
END $$;

/* When someone leaves (or deletes their account) the team keeps its package; the last one out ends it. */
CREATE OR REPLACE FUNCTION public.cohort_member_gone()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sid uuid := OLD.startup_id; next_user uuid;
BEGIN
  IF sid IS NULL OR (TG_OP = 'UPDATE' AND NOT (OLD.left_at IS NULL AND NEW.left_at IS NOT NULL)) THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cohort_startups WHERE id = sid) THEN RETURN NULL; END IF;   -- the whole cohort is being deleted
  IF TG_OP = 'DELETE' THEN DELETE FROM public.cohort_notes WHERE startup_id = sid AND author_id = OLD.user_id; END IF;   -- the account is being deleted
  SELECT user_id INTO next_user FROM public.cohort_members WHERE startup_id = sid AND left_at IS NULL AND user_id <> OLD.user_id ORDER BY joined_at LIMIT 1;
  IF next_user IS NOT NULL THEN UPDATE public.billing_passes SET user_id = next_user WHERE cohort_startup_id = sid AND user_id = OLD.user_id;
  ELSE
    UPDATE public.billing_passes SET ends_at = least(ends_at, now()) WHERE cohort_startup_id = sid;
    DELETE FROM public.cohort_numbers WHERE startup_id = sid;
    DELETE FROM public.cohort_notes WHERE startup_id = sid;
    UPDATE public.cohort_startups SET removed_at = now() WHERE id = sid;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS cohort_member_gone ON public.cohort_members;
CREATE TRIGGER cohort_member_gone AFTER DELETE OR UPDATE OF left_at ON public.cohort_members FOR EACH ROW EXECUTE FUNCTION public.cohort_member_gone();

-- ── 6. Snapshots and the end report ──────────────────────────────────────────
/* Freezes one checkpoint: what each founder had at that moment, with the review and pitch it came
   from. A baseline keeps the FIRST review and pitch; later ones keep the latest. Never rewritten. */
CREATE OR REPLACE FUNCTION public.cohort_freeze(_cohort uuid, _key text)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k public.cohort_checkpoints; n int;
BEGIN
  SELECT * INTO k FROM public.cohort_checkpoints WHERE cohort_id = _cohort AND key = _key FOR UPDATE;
  IF NOT FOUND OR k.frozen_at IS NOT NULL THEN RETURN 0; END IF;
  INSERT INTO public.cohort_snapshots (cohort_id, startup_id, user_id, key, data)
  SELECT _cohort, m.startup_id, m.user_id, _key, jsonb_build_object(
      'deck', (SELECT jsonb_build_object('id', d.id, 'score', d.score, 'at', d.at, 'version', d.n) FROM public.cohort_decks(m.user_id, c.start_date - 30) d
                ORDER BY CASE WHEN _key = 'baseline' THEN d.at END, d.at DESC LIMIT 1),
      'pitch', (SELECT jsonb_build_object('id', p.id, 'score', p.score, 'at', p.at) FROM public.cohort_pitches(m.user_id) p WHERE p.checkpoint = k.id ORDER BY p.at LIMIT 1),
      'readiness', (SELECT round(f.readiness_score) FROM public.founder_profiles f WHERE f.user_id = m.user_id),
      'tracker', public.crm_counts_at(m.user_id, now()))
    FROM public.cohort_members m JOIN public.cohorts c ON c.id = m.cohort_id WHERE m.cohort_id = _cohort AND m.role = 'founder' AND m.left_at IS NULL
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE public.cohort_checkpoints SET frozen_at = now() WHERE id = k.id;
  RETURN n;
END $$;

/* The report: each startup that shares, start against end, and group figures from 5 up. Someone
   who doesn't share is counted in the total and named nowhere. */
CREATE OR REPLACE FUNCTION public.cohort_report(_actor uuid, _cohort uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rows0 jsonb; g jsonb; tot int; att jsonb;
BEGIN
  PERFORM public.cohort_need(_actor, _cohort, NULL, 'staff');
  IF NOT EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = _cohort AND user_id = _actor AND role = 'admin' AND left_at IS NULL) THEN PERFORM public.cohort_need(_actor, _cohort, NULL, 'manage'); END IF;
  PERFORM public.cohort_sync(_cohort);
  SELECT count(*) INTO tot FROM public.cohort_startups s WHERE s.cohort_id = _cohort AND s.removed_at IS NULL AND EXISTS (SELECT 1 FROM public.cohort_members m WHERE m.startup_id = s.id AND m.left_at IS NULL);
  WITH mem AS (
    SELECT s.id AS sid, s.name, m.user_id, public.cohort_shares(_cohort, m.user_id, 'progress') AS sp, public.cohort_shares(_cohort, m.user_id, 'tracker') AS st, public.cohort_shares(_cohort, m.user_id, 'numbers') AS sn
      FROM public.cohort_startups s JOIN public.cohort_members m ON m.startup_id = s.id AND m.left_at IS NULL WHERE s.cohort_id = _cohort AND s.removed_at IS NULL),
  -- a frozen checkpoint if there is one, otherwise today's work
  live AS (SELECT mem.*, public.cohort_work(_cohort, mem.user_id) AS w,
             (SELECT data FROM public.cohort_snapshots x WHERE x.cohort_id = _cohort AND x.user_id = mem.user_id AND x.key = 'baseline') AS b,
             (SELECT data FROM public.cohort_snapshots x WHERE x.cohort_id = _cohort AND x.user_id = mem.user_id AND x.key = 'final') AS f FROM mem),
  per AS (SELECT sid, name, bool_or(sp) AS sp, bool_or(st) AS st, bool_or(sn) AS sn,
      (array_agg(coalesce(b->'deck'->>'score', w->'progress'->'decks'->0->>'score') ORDER BY coalesce(b->'deck'->>'at', w->'progress'->'decks'->0->>'at')) FILTER (WHERE sp AND coalesce(b->'deck'->>'score', w->'progress'->'decks'->0->>'score') IS NOT NULL))[1]::numeric AS deck_start,
      (array_agg(coalesce(f->'deck'->>'score', w->'progress'->'decks'->-1->>'score') ORDER BY coalesce(f->'deck'->>'at', w->'progress'->'decks'->-1->>'at') DESC) FILTER (WHERE sp AND coalesce(f->'deck'->>'score', w->'progress'->'decks'->-1->>'score') IS NOT NULL))[1]::numeric AS deck_end,
      max(jsonb_array_length(w->'progress'->'decks')) FILTER (WHERE sp) AS versions,
      min((SELECT (p->>'score')::numeric FROM jsonb_array_elements(w->'progress'->'pitches') p WHERE p->>'key' = 'baseline')) FILTER (WHERE sp) AS pitch_start,
      min((SELECT (p->>'score')::numeric FROM jsonb_array_elements(w->'progress'->'pitches') p WHERE p->>'key' = 'final')) FILTER (WHERE sp) AS pitch_end,
      sum((w->'tracker'->'now'->>'contacted')::int - (w->'tracker'->'start'->>'contacted')::int) FILTER (WHERE st) AS contacted,
      sum((w->'tracker'->'now'->>'met')::int - (w->'tracker'->'start'->>'met')::int) FILTER (WHERE st) AS met,
      sum((w->'tracker'->'now'->>'term_sheets')::int - (w->'tracker'->'start'->>'term_sheets')::int) FILTER (WHERE st) AS term_sheets
    FROM live GROUP BY sid, name)
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.sid, 'name', p.name, 'deck_start', p.deck_start, 'deck_end', CASE WHEN p.versions > 1 THEN p.deck_end END, 'versions', p.versions,
           'pitch_start', p.pitch_start, 'pitch_end', p.pitch_end, 'contacted', p.contacted, 'met', p.met, 'term_sheets', p.term_sheets,
           'numbers', CASE WHEN p.sn THEN public.cohort_numbers_of(p.sid) END, 'shares', p.sp OR p.st OR p.sn,
           'milestones', (SELECT count(*) FROM public.cohort_milestone_results r WHERE r.startup_id = p.sid)) ORDER BY p.name), '[]') INTO rows0 FROM per p WHERE p.sp OR p.st OR p.sn;
  SELECT jsonb_build_object(
      'deck', (SELECT CASE WHEN count(*) >= 5 THEN jsonb_build_object('n', count(*), 'start', round(percentile_cont(0.5) WITHIN GROUP (ORDER BY (x->>'deck_start')::numeric)), 'end', round(percentile_cont(0.5) WITHIN GROUP (ORDER BY (x->>'deck_end')::numeric)),
                                 'up', count(*) FILTER (WHERE (x->>'deck_end')::numeric > (x->>'deck_start')::numeric)) ELSE jsonb_build_object('n', count(*)) END FROM jsonb_array_elements(rows0) x WHERE x->>'deck_start' IS NOT NULL AND x->>'deck_end' IS NOT NULL),
      'pitch', (SELECT CASE WHEN count(*) >= 5 THEN jsonb_build_object('n', count(*), 'start', round(percentile_cont(0.5) WITHIN GROUP (ORDER BY (x->>'pitch_start')::numeric)), 'end', round(percentile_cont(0.5) WITHIN GROUP (ORDER BY (x->>'pitch_end')::numeric)),
                                 'up', count(*) FILTER (WHERE (x->>'pitch_end')::numeric > (x->>'pitch_start')::numeric)) ELSE jsonb_build_object('n', count(*)) END FROM jsonb_array_elements(rows0) x WHERE x->>'pitch_start' IS NOT NULL AND x->>'pitch_end' IS NOT NULL),
      'investors', (SELECT CASE WHEN count(*) >= 5 THEN jsonb_build_object('n', count(*), 'contacted', sum((x->>'contacted')::int), 'met', sum((x->>'met')::int), 'term_sheets', sum((x->>'term_sheets')::int)) ELSE jsonb_build_object('n', count(*)) END FROM jsonb_array_elements(rows0) x WHERE x->>'contacted' IS NOT NULL),
      -- money and jobs: startups that gave both a start and an end number; money added only within one currency
      'jobs', (SELECT CASE WHEN count(*) >= 5 THEN jsonb_build_object('n', count(*), 'full_start', sum((x->'numbers'->'baseline'->>'jobs_full')::int), 'full_end', sum((x->'numbers'->'final'->>'jobs_full')::int),
                                 'part_start', sum((x->'numbers'->'baseline'->>'jobs_part')::int), 'part_end', sum((x->'numbers'->'final'->>'jobs_part')::int)) ELSE jsonb_build_object('n', count(*)) END FROM jsonb_array_elements(rows0) x WHERE x->'numbers' ? 'baseline' AND x->'numbers' ? 'final'),
      'raised', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', cur, 'n', n, 'equity', eq, 'debt', de, 'grant', gr)), '[]') FROM (SELECT x->'numbers'->'final'->>'currency' AS cur, count(*) AS n, sum((x->'numbers'->'final'->>'raised_equity')::numeric) AS eq,
                                 sum((x->'numbers'->'final'->>'raised_debt')::numeric) AS de, sum((x->'numbers'->'final'->>'raised_grant')::numeric) AS gr FROM jsonb_array_elements(rows0) x WHERE x->'numbers' ? 'final' GROUP BY 1 HAVING count(*) >= 5) z)) INTO g;
  SELECT jsonb_build_object('sessions', count(DISTINCT s.id), 'marks', count(a.id), 'present', count(a.id) FILTER (WHERE a.attendance IN ('present', 'late'))) INTO att
    FROM public.group_sessions s LEFT JOIN public.group_session_attendees a ON a.session_id = s.id AND a.attendance IS NOT NULL WHERE s.cohort_id = _cohort AND s.status <> 'cancelled' AND s.scheduled_at < now();
  INSERT INTO public.cohort_access_log (cohort_id, actor, what) VALUES (_cohort, _actor, 'programme report');
  RETURN jsonb_build_object('cohort', public.cohort_head(_cohort), 'total', tot, 'sharing', jsonb_array_length(rows0), 'startups', rows0, 'group', g, 'attendance', att,
    'milestones', (SELECT coalesce(jsonb_agg(jsonb_build_object('title', m.title, 'done', (SELECT count(*) FROM public.cohort_milestone_results r JOIN public.cohort_startups s ON s.id = r.startup_id AND s.removed_at IS NULL WHERE r.milestone_id = m.id)) ORDER BY m.due_on, m.sort), '[]') FROM public.cohort_milestones m WHERE m.cohort_id = _cohort),
    'checkpoints', (SELECT jsonb_object_agg(key, frozen_at) FROM public.cohort_checkpoints WHERE cohort_id = _cohort), 'method', 1);
END $$;

/* For VenturePrep's admins: is each cohort alive and what does it cost? Counts only: no scores,
   no notes, no names of founders. */
CREATE OR REPLACE FUNCTION public.cohort_admin_list(_actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(public.cohort_head(c.id) || jsonb_build_object('access_days', c.access_days, 'contact_email', o.contact_email, 'country', o.country,
      'startups', (SELECT count(*) FROM public.cohort_startups s WHERE s.cohort_id = c.id AND s.removed_at IS NULL),
      'founders', (SELECT count(*) FROM public.cohort_members m WHERE m.cohort_id = c.id AND m.role = 'founder' AND m.left_at IS NULL),
      'admins', (SELECT count(*) FROM public.cohort_members m WHERE m.cohort_id = c.id AND m.role = 'admin' AND m.left_at IS NULL),
      'mentors', (SELECT count(*) FROM public.cohort_members m WHERE m.cohort_id = c.id AND m.role = 'mentor' AND m.left_at IS NULL),
      'invites_open', (SELECT count(*) FROM public.cohort_invites i WHERE i.cohort_id = c.id AND i.accepted_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at > now()),
      'invites_failed', (SELECT count(*) FROM public.cohort_invites i WHERE i.cohort_id = c.id AND i.last_error IS NOT NULL AND i.accepted_at IS NULL AND i.cancelled_at IS NULL),
      'active_7d', (SELECT count(*) FROM public.cohort_startups s WHERE s.cohort_id = c.id AND s.removed_at IS NULL AND public.cohort_last_work(c.id, s.id, true) > now() - interval '7 days'),
      'baseline_done', (SELECT count(*) FROM public.cohort_startups s WHERE s.cohort_id = c.id AND s.removed_at IS NULL AND (SELECT count(*) FROM public.cohort_milestone_results r JOIN public.cohort_milestones m ON m.id = r.milestone_id WHERE r.startup_id = s.id AND m.point = 'baseline') = (SELECT count(*) FROM public.cohort_milestones m WHERE m.cohort_id = c.id AND m.point = 'baseline')),
      'sharing', (SELECT count(*) FROM public.cohort_members m WHERE m.cohort_id = c.id AND m.role = 'founder' AND m.left_at IS NULL AND public.cohort_shares(c.id, m.user_id, 'progress')),
      'used', (SELECT coalesce(jsonb_object_agg(u, n), '{}') FROM (SELECT x.key AS u, sum(x.value::int) AS n FROM public.billing_passes b JOIN public.cohort_startups s ON s.id = b.cohort_startup_id, LATERAL jsonb_each_text(b.used) x WHERE s.cohort_id = c.id GROUP BY 1) q),
      'staff_opens_7d', (SELECT count(*) FROM public.cohort_access_log l WHERE l.cohort_id = c.id AND l.created_at > now() - interval '7 days'),
      'model_calls', q.n, 'model_cost', q.cost, 'model_priced', q.priced) ORDER BY (c.status = 'live') DESC, c.created_at DESC), '[]')
    FROM public.cohorts c JOIN public.organizations o ON o.id = c.organization_id
    LEFT JOIN LATERAL (SELECT count(*) AS n, round(sum(a.cost_usd), 4) AS cost, count(a.cost_usd) AS priced FROM public.ai_calls a JOIN public.cohort_members m ON m.user_id = a.user_id AND m.cohort_id = c.id WHERE a.created_at >= m.joined_at AND (m.left_at IS NULL OR a.created_at < m.left_at)) q ON true);
END $$;

/* Deletes a cohort for good. Only one that is archived, or a test. */
CREATE OR REPLACE FUNCTION public.cohort_delete(_actor uuid, _cohort uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.cohorts;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM public.cohorts WHERE id = _cohort;
  IF NOT FOUND THEN RAISE EXCEPTION 'Programme not found' USING ERRCODE = 'P0002'; END IF;
  IF c.status <> 'archived' AND NOT c.is_test THEN RAISE EXCEPTION 'Archive it first' USING ERRCODE = '22023'; END IF;
  UPDATE public.billing_passes SET ends_at = least(ends_at, now()), cohort_startup_id = NULL WHERE cohort_startup_id IN (SELECT id FROM public.cohort_startups WHERE cohort_id = _cohort);
  DELETE FROM public.cohorts WHERE id = _cohort;
  DELETE FROM public.organizations o WHERE o.id = c.organization_id AND c.is_test AND NOT EXISTS (SELECT 1 FROM public.cohorts x WHERE x.organization_id = o.id);
END $$;

/* Every night: close checkpoints that are past due, end cohorts, close access, tidy old invites. */
CREATE OR REPLACE FUNCTION public.cohort_nightly()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; ended int := 0; frozen int := 0; archived int := 0; tidied int;
BEGIN
  FOR r IN SELECT id FROM public.cohorts WHERE status = 'live' LOOP PERFORM public.cohort_sync(r.id); END LOOP;
  FOR r IN SELECT k.cohort_id, k.key FROM public.cohort_checkpoints k JOIN public.cohorts c ON c.id = k.cohort_id
            WHERE c.status = 'live' AND k.frozen_at IS NULL AND public.cohort_today(c.id) > least(k.due_on + 7, c.end_date) LOOP
    PERFORM public.cohort_freeze(r.cohort_id, r.key); frozen := frozen + 1; END LOOP;
  FOR r IN SELECT id FROM public.cohorts WHERE status = 'live' AND public.cohort_today(id) > end_date LOOP
    UPDATE public.cohorts SET status = 'ended', ended_at = now(), updated_at = now() WHERE id = r.id; ended := ended + 1; END LOOP;
  FOR r IN SELECT id FROM public.cohorts WHERE status = 'ended' AND public.cohort_today(id) > end_date + access_days LOOP
    UPDATE public.cohorts SET status = 'archived', updated_at = now() WHERE id = r.id; archived := archived + 1; END LOOP;
  DELETE FROM public.cohort_invites WHERE accepted_at IS NULL AND expires_at < now() - interval '30 days';
  GET DIAGNOSTICS tidied = ROW_COUNT;
  RETURN jsonb_build_object('checkpoints_closed', frozen, 'ended', ended, 'archived', archived, 'invites_deleted', tidied);
END $$;

/* Ending by hand closes any open checkpoint too, so the report has its end point. */
CREATE OR REPLACE FUNCTION public.cohort_on_end()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'ended' AND OLD.status = 'live' THEN
    PERFORM public.cohort_freeze(NEW.id, k.key) FROM public.cohort_checkpoints k WHERE k.cohort_id = NEW.id AND k.frozen_at IS NULL;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS cohort_on_end ON public.cohorts;
CREATE TRIGGER cohort_on_end AFTER UPDATE OF status ON public.cohorts FOR EACH ROW EXECUTE FUNCTION public.cohort_on_end();

DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'cohort\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('cohort-nightly') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cohort-nightly');
    PERFORM cron.schedule('cohort-nightly', '23 22 * * *', 'SELECT public.cohort_nightly()');   -- 01:23 in Nairobi
  END IF;
END $$;

/* What every agent may know about the founder's programme (founder-context.ts): its name, the day,
   the next steps and what they were asked to do. */
CREATE OR REPLACE FUNCTION public.cohort_context(_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('name', c.name, 'hub', o.name, 'day', public.cohort_today(c.id) - c.start_date + 1, 'days', c.end_date - c.start_date + 1,
    'next', coalesce((SELECT jsonb_agg(x) FROM (SELECT p.title || ' (due ' || to_char(p.due_on, 'FMDD Mon') || ')' AS x FROM public.cohort_milestones p WHERE p.cohort_id = c.id
               AND NOT EXISTS (SELECT 1 FROM public.cohort_milestone_results r WHERE r.milestone_id = p.id AND r.startup_id = m.startup_id) ORDER BY p.due_on, p.sort LIMIT 3) q), '[]'),
    'actions', coalesce((SELECT jsonb_agg(x) FROM (SELECT left(n.body, 160) || coalesce(' (by ' || to_char(n.due_on, 'FMDD Mon') || ')', '') AS x FROM public.cohort_notes n
               WHERE n.startup_id = m.startup_id AND n.kind = 'action' AND n.done_at IS NULL ORDER BY n.due_on NULLS LAST LIMIT 3) q), '[]'))
    FROM public.cohort_members m JOIN public.cohorts c ON c.id = m.cohort_id JOIN public.organizations o ON o.id = c.organization_id
   WHERE m.user_id = _user AND m.role = 'founder' AND m.left_at IS NULL AND c.status = 'live' AND public.cohort_today(c.id) >= c.start_date ORDER BY c.start_date DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.cohort_context(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cohort_context(uuid) TO service_role;
