-- ── Founder goals: what the founder told Gee on their first sign-in ─────────
-- The goal interview (frontend OnboardingFlow) asks three things: the main
-- goal, what would get them over the line in the next 30 days, and where the
-- raise stands; plus, once, how they found us. One row per founder. The
-- founder reads and writes their own row (nothing here is a score, a payment
-- or something another person sees). Every agent reads it through
-- _shared/founder-context.ts; Home orders the path by it.

CREATE TABLE IF NOT EXISTS public.founder_goals (
  user_id        uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  goal           text NOT NULL CHECK (goal IN ('raise_first', 'raise_next', 'grant', 'deck', 'termsheet', 'meeting', 'explore')),
  goal_text      text CHECK (goal_text IS NULL OR length(goal_text) <= 300),
  win_30d        text CHECK (win_30d IS NULL OR win_30d ~ '^[a-z_]{2,30}$'),
  win_30d_text   text CHECK (win_30d_text IS NULL OR length(win_30d_text) <= 300),
  raising_status text CHECK (raising_status IS NULL OR raising_status IN ('not_yet', 'soon', 'now', 'term_sheet')),
  heard_from     text CHECK (heard_from IS NULL OR heard_from ~ '^[a-z_]{2,30}$'),
  heard_from_text text CHECK (heard_from_text IS NULL OR length(heard_from_text) <= 120),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.founder_goals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.founder_goals FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.founder_goals TO authenticated;
GRANT ALL ON public.founder_goals TO service_role;

DROP POLICY IF EXISTS "Founders read own goal" ON public.founder_goals;
CREATE POLICY "Founders read own goal" ON public.founder_goals FOR SELECT TO authenticated
  USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Founders add own goal" ON public.founder_goals;
CREATE POLICY "Founders add own goal" ON public.founder_goals FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Founders change own goal" ON public.founder_goals;
CREATE POLICY "Founders change own goal" ON public.founder_goals FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- created_at is kept; updated_at is the server's clock.
CREATE OR REPLACE FUNCTION public.founder_goals_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN NEW.created_at := now(); ELSE NEW.created_at := OLD.created_at; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS founder_goals_touch ON public.founder_goals;
CREATE TRIGGER founder_goals_touch BEFORE INSERT OR UPDATE ON public.founder_goals
  FOR EACH ROW EXECUTE FUNCTION public.founder_goals_touch();

-- Admin › Funnel: how founders found us and what they came for (counts only).
CREATE OR REPLACE FUNCTION public.admin_goal_mix(_since timestamptz DEFAULT now() - interval '30 days')
RETURNS TABLE (kind text, key text, people bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT 'goal'::text, g.goal, count(*) FROM public.founder_goals g WHERE g.created_at >= _since GROUP BY g.goal
    UNION ALL
    SELECT 'heard_from'::text, coalesce(g.heard_from, 'not_said'), count(*) FROM public.founder_goals g WHERE g.created_at >= _since GROUP BY 2
    ORDER BY 1, 3 DESC;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_goal_mix(timestamptz) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_goal_mix(timestamptz) TO authenticated;
