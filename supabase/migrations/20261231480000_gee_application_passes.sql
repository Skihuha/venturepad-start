-- ── Gee: one use per application, not per answer ────────────────────────────
-- The first draft on an application (one form page: host + path) takes one Gee use;
-- every other draft on that application in the next 30 days is free, up to 80
-- drafts (three options per question, redos included). Lets Gee draft ahead when
-- the founder opens an application without spending a use per box.
-- Server only: written by the gee function through these two functions.

CREATE TABLE IF NOT EXISTS public.gee_application_passes (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  app_key    text NOT NULL CHECK (length(app_key) BETWEEN 3 AND 300),
  pass_id    uuid,                 -- the billing pass charged (null: a free use)
  drafts     integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, app_key)
);
ALTER TABLE public.gee_application_passes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gee_application_passes FROM anon, authenticated;
GRANT ALL ON public.gee_application_passes TO service_role;
-- founders can see their own (Your account in the extension); nothing writes from the browser
DROP POLICY IF EXISTS gee_application_passes_own ON public.gee_application_passes;
CREATE POLICY gee_application_passes_own ON public.gee_application_passes FOR SELECT TO authenticated USING (user_id = auth.uid());
GRANT SELECT ON public.gee_application_passes TO authenticated;

/** One draft on an application. Charges one use only for the first draft in 30 days. */
CREATE OR REPLACE FUNCTION public.gee_application_use(_user uuid, _key text, _cap integer DEFAULT 80) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; t jsonb;
BEGIN
  IF _key IS NULL OR length(_key) < 3 THEN RAISE EXCEPTION 'no application key'; END IF;
  -- drafts for one application arrive together (Gee drafts ahead): one at a time here
  PERFORM pg_advisory_xact_lock(hashtextextended(_user::text || '|' || _key, 0));
  SELECT * INTO r FROM public.gee_application_passes WHERE user_id = _user AND app_key = _key FOR UPDATE;
  IF FOUND AND r.created_at > now() - interval '30 days' THEN
    IF r.drafts >= _cap THEN RETURN jsonb_build_object('ok', false, 'reason', 'application_cap'); END IF;
    UPDATE public.gee_application_passes SET drafts = drafts + 1, updated_at = now() WHERE user_id = _user AND app_key = _key;
    RETURN jsonb_build_object('ok', true, 'charged', false, 'pass_id', r.pass_id);
  END IF;
  t := public.gee_take(_user, 'gee_answer');
  IF NOT (t ->> 'ok')::boolean THEN RETURN t; END IF;
  INSERT INTO public.gee_application_passes (user_id, app_key, pass_id, drafts, created_at, updated_at)
  VALUES (_user, _key, NULLIF(t ->> 'pass_id', '')::uuid, 1, now(), now())
  ON CONFLICT (user_id, app_key) DO UPDATE SET pass_id = EXCLUDED.pass_id, drafts = 1, created_at = now(), updated_at = now();
  RETURN jsonb_build_object('ok', true, 'charged', true, 'pass_id', t ->> 'pass_id');
END $$;

/** The draft failed (AI down): give it back. A charged first draft gives the use back too. */
CREATE OR REPLACE FUNCTION public.gee_application_release(_user uuid, _key text, _charged boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_user::text || '|' || _key, 0));
  IF _charged THEN
    DELETE FROM public.gee_application_passes WHERE user_id = _user AND app_key = _key AND drafts <= 1;
    IF FOUND THEN PERFORM public.gee_refund(_user, 'gee_answer', 'ai_failed'); RETURN; END IF;
  END IF;
  UPDATE public.gee_application_passes SET drafts = greatest(drafts - 1, 0), updated_at = now() WHERE user_id = _user AND app_key = _key;
END $$;

REVOKE ALL ON FUNCTION public.gee_application_use(uuid, text, integer), public.gee_application_release(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gee_application_use(uuid, text, integer), public.gee_application_release(uuid, text, boolean) TO service_role;

-- ── Admin › Funnel: how long the extension's first steps take ──────────────────
-- The extension sends after_min (minutes since it was installed) with its first-time
-- events; this gives the median per event. Admins only; the team is left out as in admin_funnel.
CREATE OR REPLACE FUNCTION public.admin_gee_timing(_since timestamptz DEFAULT now() - interval '30 days')
RETURNS TABLE (event text, people bigint, median_min numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  WITH team AS (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
    UNION SELECT ae.user_id FROM public.analytics_excluded ae
  )
  SELECT f.event, count(DISTINCT f.user_id),
         round((percentile_cont(0.5) WITHIN GROUP (ORDER BY (f.props ->> 'after_min')::numeric))::numeric, 1)
    FROM public.funnel_events f
   WHERE f.created_at >= _since
     AND f.event LIKE 'gee\_%'
     AND f.props ->> 'after_min' ~ '^[0-9]+(\.[0-9]+)?$'
     AND (f.user_id IS NULL OR f.user_id NOT IN (SELECT user_id FROM team))
   GROUP BY f.event;
END $$;
REVOKE ALL ON FUNCTION public.admin_gee_timing(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_gee_timing(timestamptz) TO authenticated;
