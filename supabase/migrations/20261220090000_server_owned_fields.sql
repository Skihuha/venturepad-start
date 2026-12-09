-- ── Server-owned fields (audit #1, #18, #36) ─────────────────────────────────
-- Anything another person sees, or that money depends on, is written by the
-- server only: Edge Functions (service_role), SECURITY DEFINER functions, or an
-- admin. A signed-in user's own write to one of these columns is quietly put
-- back to its old value (UPDATE) or to a safe starting value (INSERT).
--
-- Rollback: drop the guard_* triggers and restore the agent0/simulation policies
-- from 20261201091000_legacy_app_tables.sql.

-- ── Generic guard ────────────────────────────────────────────────────────────
-- Trigger arguments name the protected columns:
--   'col'        UPDATE keeps the old value; INSERT sets NULL
--   'col=<json>' UPDATE keeps the old value; INSERT sets this value
--   'col=*'      UPDATE keeps the old value; INSERT keeps what was sent
-- Not SECURITY DEFINER on purpose: current_user tells us who is writing.
CREATE OR REPLACE FUNCTION public.guard_server_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  a   text;
  col text;
  val text;
  n   jsonb;
  o   jsonb;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL AND public.has_role(auth.uid(), 'admin') THEN RETURN NEW; END IF;
  n := to_jsonb(NEW);
  IF TG_OP = 'UPDATE' THEN o := to_jsonb(OLD); END IF;
  FOREACH a IN ARRAY TG_ARGV LOOP
    col := split_part(a, '=', 1);
    IF TG_OP = 'UPDATE' THEN
      n := jsonb_set(n, ARRAY[col], coalesce(o -> col, 'null'::jsonb));
    ELSIF position('=' IN a) > 0 THEN
      val := substr(a, position('=' IN a) + 1);
      IF val <> '*' THEN n := jsonb_set(n, ARRAY[col], val::jsonb); END IF;
    ELSE
      n := jsonb_set(n, ARRAY[col], 'null'::jsonb);
    END IF;
  END LOOP;
  NEW := jsonb_populate_record(NEW, n);
  RETURN NEW;
END;
$$;

-- Founders: the readiness score is worked out by compute_readiness() below.
-- `credits` is the old balance column (the real balance is user_credits).
DROP TRIGGER IF EXISTS guard_server_columns ON public.founder_profiles;
CREATE TRIGGER guard_server_columns BEFORE INSERT OR UPDATE ON public.founder_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_server_columns('readiness_score', 'credits=0');

-- Advisors: the badge is given by an admin; rating and job count come from
-- reviews and finished jobs.
DROP TRIGGER IF EXISTS guard_server_columns ON public.advisor_profiles;
CREATE TRIGGER guard_server_columns BEFORE INSERT OR UPDATE ON public.advisor_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_server_columns('verified=false', 'avg_rating', 'jobs_completed=0');

-- Articles: featuring is an admin choice; counts come from article_open / article_like_toggle.
DROP TRIGGER IF EXISTS guard_server_columns ON public.articles;
CREATE TRIGGER guard_server_columns BEFORE INSERT OR UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.guard_server_columns('is_featured=false', 'views_count=0', 'likes_count=0');

-- Advisor jobs: status changes go through advisor-panel (checks who may do
-- what); the payment fields already have their own guard
-- (advisor_requests_guard_payment, billing migration). The browser may still
-- set the brief, the files shared and (on insert) which advisor and price.
DROP TRIGGER IF EXISTS guard_server_columns ON public.advisor_requests;
CREATE TRIGGER guard_server_columns BEFORE INSERT OR UPDATE ON public.advisor_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_server_columns(
    'status="pending"', 'revision_count=0', 'max_revisions=2', 'tier_multiplier=1', 'base_price_usd', 'price_usd=*',
    'advisor_id=*', 'user_id=*', 'founder_id=*', 'extra_data={}');

-- Reviews only on a finished job (one per job is already a unique constraint).
CREATE OR REPLACE FUNCTION public.advisor_reviews_fill()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE st text;
BEGIN
  SELECT advisor_id, status INTO NEW.advisor_id, st FROM public.advisor_requests WHERE id = NEW.request_id;
  IF NEW.rating IS NULL OR NEW.rating < 1 OR NEW.rating > 5 THEN RAISE EXCEPTION 'Rating must be 1 to 5 stars'; END IF;
  -- current_setting('role') is the caller's role even inside SECURITY DEFINER.
  IF current_setting('role', true) IN ('authenticated', 'anon') AND coalesce(st, '') <> 'completed' THEN
    RAISE EXCEPTION 'You can review an advisor once the job is finished' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- ── Founder DNA: only the founder-dna Edge Function writes ──────────────────
-- The old guest rule ("no owner and less than a day old") let anyone list every
-- guest's session, email included. Guests now get their report by email.
CREATE OR REPLACE FUNCTION public.can_access_agent0_session(_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.agent0_sessions s WHERE s.id = _id AND s.user_id = auth.uid())
    OR public.has_role(auth.uid(), 'admin'));
$$;
REVOKE EXECUTE ON FUNCTION public.can_access_agent0_session(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.can_access_agent0_session(uuid) TO authenticated;

DROP POLICY IF EXISTS "Agent0 answers insert" ON public.agent0_answers;
DROP POLICY IF EXISTS "Agent0 reports insert" ON public.agent0_reports;
DROP POLICY IF EXISTS "Agent0 reports update" ON public.agent0_reports;
DROP POLICY IF EXISTS "Agent0 sessions insert" ON public.agent0_sessions;
DROP POLICY IF EXISTS "Agent0 sessions update" ON public.agent0_sessions;

DROP POLICY IF EXISTS "Agent0 answers read" ON public.agent0_answers;
CREATE POLICY "Agent0 answers read" ON public.agent0_answers FOR SELECT TO authenticated
  USING (public.can_access_agent0_session(session_id));
DROP POLICY IF EXISTS "Agent0 reports read" ON public.agent0_reports;
CREATE POLICY "Agent0 reports read" ON public.agent0_reports FOR SELECT TO authenticated
  USING (public.can_access_agent0_session(session_id));
DROP POLICY IF EXISTS "Agent0 sessions read" ON public.agent0_sessions;
CREATE POLICY "Agent0 sessions read" ON public.agent0_sessions FOR SELECT TO authenticated
  USING (public.can_access_agent0_session(id));

-- ── Investor Simulator: only sim-room / sim-eval write ───────────────────────
DROP POLICY IF EXISTS "Own simulations insert" ON public.simulation_sessions;
DROP POLICY IF EXISTS "Own simulations update" ON public.simulation_sessions;
DROP POLICY IF EXISTS "Own simulation reports" ON public.simulation_reports;
CREATE POLICY "Own simulation reports" ON public.simulation_reports FOR SELECT TO authenticated
  USING ((user_id = auth.uid()) OR public.can_access_sim_session(session_id));

-- ── Readiness score, worked out in the database ──────────────────────────────
-- Same rule the Home page shows: Founder DNA 30, Deck Doctor 35, Simulator 35;
-- a part not done counts 0. Inputs are all written by the server.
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

  IF dna  IS NOT NULL THEN overall := overall + round(30 * greatest(0, least(100, dna))  / 10) / 10; END IF;
  IF deck IS NOT NULL THEN overall := overall + round(35 * greatest(0, least(100, deck)) / 10) / 10; END IF;
  IF sim  IS NOT NULL THEN overall := overall + round(35 * greatest(0, least(100, sim))  / 10) / 10; END IF;
  overall := round(overall * 10) / 10;

  UPDATE public.founder_profiles SET readiness_score = overall
   WHERE user_id = _uid AND readiness_score IS DISTINCT FROM overall;

  RETURN jsonb_build_object('overall', overall, 'dna', dna, 'deck', deck, 'simulator', sim);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.compute_readiness(uuid) FROM public, anon, authenticated;

-- The Home page asks for the signed-in founder's own score.
CREATE OR REPLACE FUNCTION public.my_readiness()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$ SELECT public.compute_readiness(auth.uid()); $$;
REVOKE EXECUTE ON FUNCTION public.my_readiness() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_readiness() TO authenticated;

-- Keep the stored score fresh when a new result lands, even if the founder
-- never opens Home (the advisors list and investor views sort on it).
CREATE OR REPLACE FUNCTION public.readiness_input_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE uid uuid;
BEGIN
  IF TG_TABLE_NAME = 'agent0_reports' THEN
    SELECT user_id INTO uid FROM public.agent0_sessions WHERE id = NEW.session_id;
  ELSIF TG_TABLE_NAME = 'deck_reviews' THEN
    uid := NEW.user_id;
  ELSIF TG_TABLE_NAME = 'simulation_sessions' THEN
    uid := NEW.user_id;
    IF uid IS NULL AND NEW.founder_id IS NOT NULL THEN
      SELECT user_id INTO uid FROM public.founder_profiles WHERE id = NEW.founder_id;
    END IF;
  END IF;
  IF uid IS NOT NULL THEN PERFORM public.compute_readiness(uid); END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.readiness_input_changed() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS readiness_input_changed ON public.agent0_reports;
CREATE TRIGGER readiness_input_changed AFTER INSERT OR UPDATE OF report_data, archetype ON public.agent0_reports
  FOR EACH ROW EXECUTE FUNCTION public.readiness_input_changed();
DROP TRIGGER IF EXISTS readiness_input_changed ON public.deck_reviews;
CREATE TRIGGER readiness_input_changed AFTER INSERT OR UPDATE OF status, health ON public.deck_reviews
  FOR EACH ROW EXECUTE FUNCTION public.readiness_input_changed();
DROP TRIGGER IF EXISTS readiness_input_changed ON public.simulation_sessions;
CREATE TRIGGER readiness_input_changed AFTER INSERT OR UPDATE OF status, overall_score ON public.simulation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.readiness_input_changed();

-- Free investor unlocks always end (audit #3).
UPDATE public.billing_unlocks SET expires_at = created_at + interval '24 hours' WHERE expires_at IS NULL;
ALTER TABLE public.billing_unlocks ALTER COLUMN expires_at SET NOT NULL;
