-- ── UX review (Dec 2026) ─────────────────────────────────────────────────────
-- 1. Time on page is recorded (it was always 0).
-- 2. public_stats(): true live numbers for the homepage.
-- 3. Funnel events + an admin funnel that leaves out the team's own accounts.
-- 4. One-tap "Was this useful?" feedback per tool.
-- 5. Readiness score history (one row each time the score changes).
-- 6. Investor tracker follow-up dates.

-- ── 1. Time on page ──────────────────────────────────────────────────────────
-- When the next page in a session is recorded, the previous page's time is
-- now minus its start, capped at 30 minutes (a tab left open isn't reading).
CREATE OR REPLACE FUNCTION public.track_page_visit(_token text, _path text, _title text DEFAULT NULL,
  _referrer text DEFAULT NULL, _user_agent text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.user_sessions; uid uuid := auth.uid(); prev_id uuid; prev_at timestamptz;
BEGIN
  IF _token IS NULL OR length(_token) < 16 OR length(_token) > 64 OR _path IS NULL THEN RETURN; END IF;
  SELECT * INTO s FROM public.user_sessions WHERE session_token = _token;
  IF s.id IS NULL THEN
    INSERT INTO public.user_sessions (user_id, session_token, user_agent, referrer, entry_page, last_activity, is_bounce)
    VALUES (uid, _token, left(_user_agent, 500), left(_referrer, 500), left(_path, 500), now(), true)
    ON CONFLICT (session_token) DO NOTHING
    RETURNING * INTO s;
    IF s.id IS NULL THEN SELECT * INTO s FROM public.user_sessions WHERE session_token = _token; END IF;
  ELSE
    IF s.user_id IS NOT NULL AND uid IS NOT NULL AND s.user_id <> uid THEN RETURN; END IF;
    UPDATE public.user_sessions
       SET last_activity = now(), is_bounce = false, user_id = coalesce(user_id, uid),
           duration_seconds = extract(epoch FROM now() - created_at)
     WHERE id = s.id;
  END IF;
  SELECT id, created_at INTO prev_id, prev_at FROM public.page_visits
   WHERE session_id = s.id ORDER BY created_at DESC LIMIT 1;
  IF prev_id IS NOT NULL THEN
    UPDATE public.page_visits
       SET time_spent_seconds = least(extract(epoch FROM now() - prev_at), 1800)
     WHERE id = prev_id AND coalesce(time_spent_seconds, 0) = 0;
  END IF;
  INSERT INTO public.page_visits (session_id, path, title) VALUES (s.id, left(_path, 500), left(_title, 300));
END $$;
REVOKE ALL ON FUNCTION public.track_page_visit(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_page_visit(text, text, text, text, text) TO anon, authenticated;

-- ── 2. Live numbers for the homepage ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.public_stats() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'investors', (SELECT count(*) FROM public.investors),
    'dna_reports', (SELECT count(*) FROM public.agent0_reports),
    'open_calls', (SELECT count(*) FROM public.opportunities
                    WHERE status = 'open'
                      AND (deadline >= current_date OR (deadline IS NULL AND is_rolling IS TRUE)))
  );
$$;
REVOKE ALL ON FUNCTION public.public_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_stats() TO anon, authenticated;

-- ── 3. Funnel events ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.funnel_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_token text,
  user_id     uuid,
  event       text NOT NULL,
  props       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS funnel_events_event_time_idx ON public.funnel_events (event, created_at);
ALTER TABLE public.funnel_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read funnel_events" ON public.funnel_events;
CREATE POLICY "Admins read funnel_events" ON public.funnel_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Writes go through this function only: event names are short snake_case,
-- props are capped, and the user id comes from the session, never the client.
CREATE OR REPLACE FUNCTION public.track_event(_token text, _event text, _props jsonb DEFAULT '{}'::jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _event IS NULL OR _event !~ '^[a-z][a-z0-9_]{1,48}$' THEN RETURN; END IF;
  IF _token IS NOT NULL AND (length(_token) < 16 OR length(_token) > 64) THEN _token := NULL; END IF;
  IF _props IS NULL OR jsonb_typeof(_props) <> 'object' OR length(_props::text) > 2000 THEN _props := '{}'::jsonb; END IF;
  INSERT INTO public.funnel_events (session_token, user_id, event, props) VALUES (_token, auth.uid(), _event, _props);
END $$;
REVOKE ALL ON FUNCTION public.track_event(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_event(text, text, jsonb) TO anon, authenticated;

-- Accounts left out of every count (the team's own testing). Admins are always left out.
CREATE TABLE IF NOT EXISTS public.analytics_excluded (
  user_id    uuid PRIMARY KEY,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.analytics_excluded ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage analytics_excluded" ON public.analytics_excluded;
CREATE POLICY "Admins manage analytics_excluded" ON public.analytics_excluded FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Distinct sessions (or users, when signed in) per funnel event since a date.
CREATE OR REPLACE FUNCTION public.admin_funnel(_since timestamptz DEFAULT now() - interval '30 days')
RETURNS TABLE (event text, people bigint, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  WITH team AS (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
    UNION SELECT ae.user_id FROM public.analytics_excluded ae
  ), team_tokens AS (
    SELECT us.session_token FROM public.user_sessions us WHERE us.user_id IN (SELECT user_id FROM team)
  )
  SELECT f.event,
         count(DISTINCT coalesce(f.user_id::text, f.session_token, f.id::text)) AS people,
         count(*) AS total
    FROM public.funnel_events f
   WHERE f.created_at >= _since
     AND (f.user_id IS NULL OR f.user_id NOT IN (SELECT user_id FROM team))
     AND (f.session_token IS NULL OR f.session_token NOT IN (SELECT session_token FROM team_tokens WHERE session_token IS NOT NULL))
   GROUP BY f.event;
END $$;
REVOKE ALL ON FUNCTION public.admin_funnel(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_funnel(timestamptz) TO authenticated;

-- ── 4. Tool feedback ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tool_feedback (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL DEFAULT auth.uid(),
  tool       text NOT NULL CHECK (tool ~ '^[a-z][a-z0-9-]{1,40}$'),
  useful     boolean NOT NULL,
  comment    text CHECK (comment IS NULL OR length(comment) <= 1000),
  path       text CHECK (path IS NULL OR length(path) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tool_feedback ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users add own tool_feedback" ON public.tool_feedback;
CREATE POLICY "Users add own tool_feedback" ON public.tool_feedback FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Users read own tool_feedback" ON public.tool_feedback;
CREATE POLICY "Users read own tool_feedback" ON public.tool_feedback FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- ── 5. Readiness score history ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.readiness_history (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL,
  score      double precision NOT NULL,
  previous   double precision,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS readiness_history_user_idx ON public.readiness_history (user_id, created_at);
ALTER TABLE public.readiness_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users read own readiness_history" ON public.readiness_history;
CREATE POLICY "Users read own readiness_history" ON public.readiness_history FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.log_readiness_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.readiness_score IS NOT NULL AND NEW.user_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.readiness_score IS DISTINCT FROM OLD.readiness_score) THEN
    INSERT INTO public.readiness_history (user_id, score, previous)
    VALUES (NEW.user_id, NEW.readiness_score, CASE WHEN TG_OP = 'UPDATE' THEN OLD.readiness_score END);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS founder_profiles_readiness_history ON public.founder_profiles;
CREATE TRIGGER founder_profiles_readiness_history
  AFTER INSERT OR UPDATE OF readiness_score ON public.founder_profiles
  FOR EACH ROW EXECUTE FUNCTION public.log_readiness_change();

-- Seed one starting point for founders who already have a score.
INSERT INTO public.readiness_history (user_id, score, created_at)
SELECT fp.user_id, fp.readiness_score, now()
  FROM public.founder_profiles fp
 WHERE fp.readiness_score IS NOT NULL AND fp.user_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.readiness_history rh WHERE rh.user_id = fp.user_id);

-- ── 6. Investor tracker follow-ups ───────────────────────────────────────────
ALTER TABLE public.crm_investor_entries ADD COLUMN IF NOT EXISTS next_follow_up date;
