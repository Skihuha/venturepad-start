-- Founder DNA v4 (Dec 2026): investors back the founder before the product.
-- The quiz now reads six traits (Energy, Risk, Decisions, Control, Conviction,
-- Storytelling) from everyday scenario taps and two short stories, then shows how an
-- investor reads each strong trait (founder-dna Edge Function, _shared/dna-v4.ts).
-- 1. agent0_sessions: bank_version and the context answers (stage, proof, raise).
-- 2. agent0_answers: the stable question key (the integer id breaks when the bank
--    changes) and where the picked option sat on screen (options are shuffled).
-- 3. dna_traits: one row per trait per report. Server-written; founders read their own.
-- 4. dna_ratings: "Is this you?" 1-5 per report. Server-written; founders read their own.
-- 5. dna_fixes: the trait and tool each to-do came from.
-- 6. Setting dna_v4_share (0-100): the share of new visitors who get v4 while it is
--    compared with v3. Starts at 50.
-- 7. admin_dna_quality(): ratings per archetype and bank version, and the drop-off
--    per quiz step from funnel_events. Admins only.
-- Readiness is unchanged: v4 writes report_data.readiness_score (the context check).
-- Rollback: DROP TABLE public.dna_ratings, public.dna_traits; DROP FUNCTION
-- public.admin_dna_quality(); drop the added columns; re-run admin_set_setting from
-- 20261231250000_data_plans.sql; DELETE FROM app_settings WHERE key = 'dna_v4_share'.

-- ── 1–2. Sessions and answers ─────────────────────────────────────────────────
ALTER TABLE public.agent0_sessions ADD COLUMN IF NOT EXISTS bank_version int;
ALTER TABLE public.agent0_sessions ADD COLUMN IF NOT EXISTS context jsonb;
ALTER TABLE public.agent0_answers ADD COLUMN IF NOT EXISTS question_key text CHECK (question_key IS NULL OR question_key ~ '^[a-z0-9_]{2,40}$');
ALTER TABLE public.agent0_answers ADD COLUMN IF NOT EXISTS shown_order int CHECK (shown_order IS NULL OR shown_order BETWEEN 0 AND 9);

-- ── 3. Trait scores ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dna_traits (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.agent0_sessions(id) ON DELETE CASCADE,
  trait      text NOT NULL CHECK (trait IN ('energy', 'risk', 'decide', 'control', 'conviction', 'story')),
  score      smallint NOT NULL CHECK (score BETWEEN -100 AND 100),
  confidence text NOT NULL CHECK (confidence IN ('low', 'medium', 'high')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, trait)
);
CREATE INDEX IF NOT EXISTS dna_traits_user_idx ON public.dna_traits (user_id, created_at DESC);
ALTER TABLE public.dna_traits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own DNA traits read" ON public.dna_traits;
CREATE POLICY "Own DNA traits read" ON public.dna_traits FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
REVOKE ALL ON public.dna_traits FROM anon, authenticated;
GRANT SELECT ON public.dna_traits TO authenticated;
GRANT ALL ON public.dna_traits TO service_role;

-- ── 4. "Is this you?" ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dna_ratings (
  session_id uuid PRIMARY KEY REFERENCES public.agent0_sessions(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  note       text CHECK (note IS NULL OR char_length(note) <= 400),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dna_ratings_user_idx ON public.dna_ratings (user_id);
ALTER TABLE public.dna_ratings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own DNA ratings read" ON public.dna_ratings;
CREATE POLICY "Own DNA ratings read" ON public.dna_ratings FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
REVOKE ALL ON public.dna_ratings FROM anon, authenticated;
GRANT SELECT ON public.dna_ratings TO authenticated;
GRANT ALL ON public.dna_ratings TO service_role;

-- ── 5. Where each to-do came from ────────────────────────────────────────────
ALTER TABLE public.dna_fixes ADD COLUMN IF NOT EXISTS trait text
  CHECK (trait IS NULL OR trait IN ('energy', 'risk', 'decide', 'control', 'conviction', 'story'));
ALTER TABLE public.dna_fixes ADD COLUMN IF NOT EXISTS tool text CHECK (tool IS NULL OR tool ~ '^[a-z_]{2,30}$');
-- (The founder can still only tick done_at: column grants from dna_v3 are unchanged.)

-- ── 6. Setting: share of new visitors on v4 ──────────────────────────────────
INSERT INTO public.app_settings (key, value) VALUES ('dna_v4_share', '50') ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_set_setting(_key text, _value jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _key = 'admin_mfa_required' THEN
    IF jsonb_typeof(_value) <> 'boolean' THEN RAISE EXCEPTION 'On or off' USING ERRCODE = '22023'; END IF;
    IF _value = 'true'::jsonb AND public.current_aal() <> 'aal2' THEN
      RAISE EXCEPTION 'Set up two-step sign-in and sign in with your code first, so you are not locked out' USING ERRCODE = '42501';
    END IF;
  ELSIF _key = 'kes_per_usd' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text::numeric NOT BETWEEN 50 AND 500 THEN
      RAISE EXCEPTION 'Exchange rate must be between 50 and 500 KES per USD' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'gee_free_uses' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int NOT BETWEEN 0 AND 100 THEN
      RAISE EXCEPTION 'Free Gee uses must be a whole number from 0 to 100' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'invoice_issuer' THEN
    IF jsonb_typeof(_value) <> 'object' OR jsonb_typeof(_value->'name') <> 'string' OR length(_value->>'name') NOT BETWEEN 2 AND 200
       OR (_value ? 'lines' AND (jsonb_typeof(_value->'lines') <> 'array' OR jsonb_array_length(_value->'lines') > 6)) THEN
      RAISE EXCEPTION 'Issuer needs a name and up to 6 lines' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'dna_v4_share' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int NOT BETWEEN 0 AND 100 THEN
      RAISE EXCEPTION 'The Founder DNA v4 share must be a whole number from 0 to 100' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown setting %', _key USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.app_settings (key, value, updated_at, updated_by) VALUES (_key, _value, now(), auth.uid())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now(), updated_by = auth.uid();
  RETURN _value;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_set_setting(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_setting(text, jsonb) TO authenticated;

-- ── 7. Is v4 working? Ratings and drop-off, for admins ───────────────────────
CREATE OR REPLACE FUNCTION public.admin_dna_quality(_days int DEFAULT 28)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(_days, 28), 365)));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'days', greatest(1, least(coalesce(_days, 28), 365)),
    'ratings', coalesce((
      SELECT jsonb_agg(x ORDER BY x.n DESC) FROM (
        SELECT r2.archetype, coalesce(s.bank_version, 3) AS bank_version, count(*) AS n, round(avg(r.rating)::numeric, 2) AS avg
        FROM public.dna_ratings r
        JOIN public.agent0_sessions s ON s.id = r.session_id
        JOIN public.agent0_reports r2 ON r2.session_id = r.session_id
        WHERE r.created_at >= since
        GROUP BY r2.archetype, coalesce(s.bank_version, 3)
      ) x), '[]'::jsonb),
    'steps', coalesce((
      SELECT jsonb_agg(x ORDER BY x.ord) FROM (
        SELECT e.event, coalesce(e.props->>'v', '3') AS version,
               CASE e.event WHEN 'dna_started' THEN 1 WHEN 'dna_context_done' THEN 2 WHEN 'dna_chapter_done' THEN 3
                 WHEN 'dna_story_done' THEN 4 WHEN 'dna_gate_shown' THEN 5 WHEN 'dna_report_viewed' THEN 6 ELSE 7 END AS ord,
               e.props->>'chapter' AS chapter,
               count(DISTINCT coalesce(e.session_token, e.user_id::text)) AS people
        FROM public.funnel_events e
        WHERE e.created_at >= since AND e.event IN ('dna_started', 'dna_context_done', 'dna_chapter_done', 'dna_story_done', 'dna_gate_shown', 'dna_report_viewed', 'dna_counter_clicked')
        GROUP BY e.event, coalesce(e.props->>'v', '3'), e.props->>'chapter'
      ) x), '[]'::jsonb)
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_dna_quality(int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_dna_quality(int) TO authenticated;
