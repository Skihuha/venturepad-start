-- ── Every user's goal, and a practice slot in their calendar ─────────────────
-- Founders keep founder_goals (20261231090000). Investors, accelerators and
-- advisors now answer Gee's questions too on their first sign-in (frontend
-- RoleOnboarding), saved here: one row per user, read and written by its owner
-- only (nothing here is a score, a payment or something another person sees).
-- The web app won't open until a non-admin has a goal row (AppLayout).
--
-- practice_days / practice_time: the weekly slot the user chose to put in their
-- calendar (founders: Pitch Simulator practice, e.g. Mon, Wed, Fri at 19:00
-- Nairobi; investors: deal review; accelerators: cohort check-in; advisors:
-- office hours). Days are 0 = Sunday … 6 = Saturday. Empty = no slot.

CREATE TABLE IF NOT EXISTS public.user_goals (
  user_id         uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  audience        text NOT NULL CHECK (audience IN ('investor', 'accelerator', 'advisor')),
  goal            text NOT NULL CHECK (goal ~ '^[a-z_]{2,30}$'),
  goal_text       text CHECK (goal_text IS NULL OR length(goal_text) <= 300),
  stage           text CHECK (stage IS NULL OR stage ~ '^[a-z_]{2,30}$'),
  win             text CHECK (win IS NULL OR win ~ '^[a-z_]{2,30}$'),
  win_text        text CHECK (win_text IS NULL OR length(win_text) <= 300),
  heard_from      text CHECK (heard_from IS NULL OR heard_from ~ '^[a-z_]{2,30}$'),
  heard_from_text text CHECK (heard_from_text IS NULL OR length(heard_from_text) <= 120),
  practice_days   smallint[] CHECK (practice_days IS NULL OR (cardinality(practice_days) <= 7 AND practice_days <@ ARRAY[0,1,2,3,4,5,6]::smallint[])),
  practice_time   text CHECK (practice_time IS NULL OR practice_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_goals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_goals FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_goals TO authenticated;
GRANT ALL ON public.user_goals TO service_role;

DROP POLICY IF EXISTS "Users read own goal" ON public.user_goals;
CREATE POLICY "Users read own goal" ON public.user_goals FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Users add own goal" ON public.user_goals;
CREATE POLICY "Users add own goal" ON public.user_goals FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Users change own goal" ON public.user_goals;
CREATE POLICY "Users change own goal" ON public.user_goals FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP TRIGGER IF EXISTS user_goals_touch ON public.user_goals;
CREATE TRIGGER user_goals_touch BEFORE INSERT OR UPDATE ON public.user_goals
  FOR EACH ROW EXECUTE FUNCTION public.founder_goals_touch();

-- Founders: the Pitch Simulator practice slot.
ALTER TABLE public.founder_goals
  ADD COLUMN IF NOT EXISTS practice_days smallint[],
  ADD COLUMN IF NOT EXISTS practice_time text;
DO $$ BEGIN
  ALTER TABLE public.founder_goals ADD CONSTRAINT founder_goals_practice_days_check
    CHECK (practice_days IS NULL OR (cardinality(practice_days) <= 7 AND practice_days <@ ARRAY[0,1,2,3,4,5,6]::smallint[]));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.founder_goals ADD CONSTRAINT founder_goals_practice_time_check
    CHECK (practice_time IS NULL OR practice_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Admin › Funnel: goals and sources for every audience (counts only).
DROP FUNCTION IF EXISTS public.admin_goal_mix(timestamptz);
CREATE FUNCTION public.admin_goal_mix(_since timestamptz DEFAULT now() - interval '30 days')
RETURNS TABLE (kind text, key text, people bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    WITH g AS (
      SELECT 'founder'::text AS audience, f.goal, f.heard_from, f.practice_days, f.created_at FROM public.founder_goals f
      UNION ALL
      SELECT u.audience, u.goal, u.heard_from, u.practice_days, u.created_at FROM public.user_goals u
    )
    SELECT 'goal'::text, CASE WHEN g.audience = 'founder' THEN g.goal ELSE g.audience || ':' || g.goal END, count(*) FROM g WHERE g.created_at >= _since GROUP BY 2
    UNION ALL
    SELECT 'heard_from'::text, coalesce(g.heard_from, 'not_said'), count(*) FROM g WHERE g.created_at >= _since GROUP BY 2
    UNION ALL
    SELECT 'practice'::text, g.audience || ':' || coalesce(cardinality(g.practice_days), 0)::text, count(*) FROM g WHERE g.created_at >= _since GROUP BY 2
    ORDER BY 1, 3 DESC;
END $$;
REVOKE ALL ON FUNCTION public.admin_goal_mix(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_goal_mix(timestamptz) TO authenticated;
