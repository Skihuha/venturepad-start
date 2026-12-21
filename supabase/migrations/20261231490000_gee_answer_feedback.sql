-- ── Gee: what founders think of Gee's answers, and what they want in every answer ──
-- After a few inserted answers the extension asks how they are. Each reply is kept
-- (gee_answer_feedback), and the latest reasons plus the founder's own note become their
-- standing wishes (gee_answer_wishes), which Gee reads before writing any answer.
-- Written by the gee function (service role) only; founders read their own rows.

CREATE TABLE IF NOT EXISTS public.gee_answer_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  verdict text NOT NULL CHECK (verdict IN ('good', 'mixed', 'poor')),
  reasons text[] NOT NULL DEFAULT '{}' CHECK (reasons <@ ARRAY['generic','off_topic','wrong_facts','too_long','too_short','not_my_voice','missing_key_point']::text[]),
  note text CHECK (note IS NULL OR char_length(note) <= 600),
  answer_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(answer_ids) <= 20),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gee_answer_feedback_user ON public.gee_answer_feedback (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.gee_answer_wishes (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  reasons text[] NOT NULL DEFAULT '{}' CHECK (reasons <@ ARRAY['generic','off_topic','wrong_facts','too_long','too_short','not_my_voice','missing_key_point']::text[]),
  wishes text CHECK (wishes IS NULL OR char_length(wishes) <= 600),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.gee_answer_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gee_answer_wishes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gee_answer_feedback, public.gee_answer_wishes FROM anon, authenticated;
GRANT SELECT ON public.gee_answer_feedback, public.gee_answer_wishes TO authenticated;
DROP POLICY IF EXISTS gee_answer_feedback_own ON public.gee_answer_feedback;
CREATE POLICY gee_answer_feedback_own ON public.gee_answer_feedback FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS gee_answer_wishes_own ON public.gee_answer_wishes;
CREATE POLICY gee_answer_wishes_own ON public.gee_answer_wishes FOR SELECT TO authenticated USING (user_id = auth.uid());
GRANT ALL ON public.gee_answer_feedback, public.gee_answer_wishes TO service_role;

-- ── Admin › Funnel: how founders rate Gee's answers ──────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_gee_answer_feedback(_since timestamptz DEFAULT now() - interval '30 days')
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE out jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  WITH team AS (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
    UNION SELECT ae.user_id FROM public.analytics_excluded ae
  ), f AS (
    SELECT * FROM public.gee_answer_feedback
     WHERE created_at >= _since AND user_id NOT IN (SELECT user_id FROM team)
  )
  SELECT jsonb_build_object(
    'replies', (SELECT count(*) FROM f),
    'people', (SELECT count(DISTINCT user_id) FROM f),
    'verdicts', (SELECT coalesce(jsonb_object_agg(verdict, n), '{}'::jsonb) FROM (SELECT verdict, count(*) n FROM f GROUP BY verdict) v),
    'reasons', (SELECT coalesce(jsonb_object_agg(r, n), '{}'::jsonb) FROM (SELECT unnest(reasons) r, count(*) n FROM f GROUP BY 1) x),
    'notes', (SELECT coalesce(jsonb_agg(jsonb_build_object('verdict', verdict, 'note', note, 'at', created_at) ORDER BY created_at DESC), '[]'::jsonb)
                FROM (SELECT * FROM f WHERE note IS NOT NULL AND note <> '' ORDER BY created_at DESC LIMIT 30) n)
  ) INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.admin_gee_answer_feedback(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_gee_answer_feedback(timestamptz) TO authenticated;
