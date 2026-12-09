-- Founder DNA v3 (Dec 2026).
-- 1. dna_fixes: the blind-spot fixes from a Founder DNA report become to-dos on Home.
--    The founder-dna Edge Function writes them; the founder can only tick them
--    (done_at) and read their own. Deleted with the account (cascade).
-- 2. Readiness weights: Founder DNA 30 → 20, Deck Doctor 35 → 40, Simulator 35 → 40.
--    Founder DNA now scores a 5-item stage checklist from a short quiz; the deck and
--    a practice meeting are stronger evidence. Every stored score is recomputed
--    quietly (no history point, no notice).
-- Rollback: DROP TABLE public.dna_fixes; re-run compute_readiness from
-- 20261220090000_server_owned_fields.sql and recompute.

CREATE TABLE IF NOT EXISTS public.dna_fixes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.agent0_sessions(id) ON DELETE CASCADE,
  idx        int  NOT NULL,
  text       text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 400),
  done_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, idx)
);
CREATE INDEX IF NOT EXISTS dna_fixes_user_idx ON public.dna_fixes (user_id, created_at DESC);
ALTER TABLE public.dna_fixes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own DNA fixes read" ON public.dna_fixes;
CREATE POLICY "Own DNA fixes read" ON public.dna_fixes FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Own DNA fixes tick" ON public.dna_fixes;
CREATE POLICY "Own DNA fixes tick" ON public.dna_fixes FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
-- Only the tick can change from the browser; no inserts or deletes.
REVOKE ALL ON public.dna_fixes FROM anon, authenticated;
GRANT SELECT ON public.dna_fixes TO authenticated;
GRANT UPDATE (done_at) ON public.dna_fixes TO authenticated;

-- ── Readiness: DNA 20, deck 40, simulator 40 ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.compute_readiness(_uid uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  dna_raw text;
  dna  numeric;
  deck numeric;
  sim  numeric;
  overall numeric := 0;
BEGIN
  IF _uid IS NULL THEN RETURN NULL; END IF;

  SELECT r.report_data ->> 'readiness_score' INTO dna_raw
  FROM public.agent0_sessions s
  JOIN public.agent0_reports r ON r.session_id = s.id
  WHERE s.user_id = _uid AND r.archetype IS NOT NULL AND r.archetype !~ '^(Generating|Processing)'
  ORDER BY s.created_at DESC
  LIMIT 1;
  IF dna_raw ~ '^-?[0-9]+(\.[0-9]+)?$' THEN dna := dna_raw::numeric; END IF;

  SELECT d.health INTO deck
  FROM public.deck_reviews d
  WHERE d.user_id = _uid AND d.status = 'done' AND d.health IS NOT NULL
  ORDER BY d.created_at DESC
  LIMIT 1;

  SELECT s.overall_score INTO sim
  FROM public.simulation_sessions s
  WHERE (s.user_id = _uid OR s.founder_id IN (SELECT f.id FROM public.founder_profiles f WHERE f.user_id = _uid))
    AND s.status = 'completed' AND s.overall_score IS NOT NULL
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF dna  IS NOT NULL THEN overall := overall + round(20 * greatest(0, least(100, dna))  / 10) / 10; END IF;
  IF deck IS NOT NULL THEN overall := overall + round(40 * greatest(0, least(100, deck)) / 10) / 10; END IF;
  IF sim  IS NOT NULL THEN overall := overall + round(40 * greatest(0, least(100, sim))  / 10) / 10; END IF;
  overall := round(overall * 10) / 10;

  UPDATE public.founder_profiles SET readiness_score = overall
   WHERE user_id = _uid AND readiness_score IS DISTINCT FROM overall;

  RETURN jsonb_build_object('overall', overall, 'dna', dna, 'deck', deck, 'simulator', sim);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.compute_readiness(uuid) FROM public, anon, authenticated;

-- Recompute every founder's stored score with the new weights. This is a change of
-- method, not of anyone's work: the history line and "your score went down" notices
-- (and their emails) are switched off while it runs.
ALTER TABLE public.founder_profiles DISABLE TRIGGER founder_profiles_readiness_history;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT user_id FROM public.founder_profiles WHERE user_id IS NOT NULL LOOP
    PERFORM public.compute_readiness(r.user_id);
  END LOOP;
END $$;
ALTER TABLE public.founder_profiles ENABLE TRIGGER founder_profiles_readiness_history;
