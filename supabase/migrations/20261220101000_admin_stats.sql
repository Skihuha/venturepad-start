-- Real admin numbers, counted in SQL (audit #26 and "truth only").
-- The old Admin overview showed a fixed average readiness (74.5), every user as
-- "active", guessed AI costs and fixed zero advisor-job counts.
-- Also user_emails(ids): account emails in one query for the email sweep (#29).
-- Rollback: DROP FUNCTION public.admin_stats(); DROP FUNCTION public.user_emails(uuid[]);

CREATE OR REPLACE FUNCTION public.admin_stats()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'total_users',          (SELECT count(*) FROM auth.users WHERE deleted_at IS NULL),
    'active_users_30d',     (SELECT count(*) FROM auth.users WHERE deleted_at IS NULL AND last_sign_in_at > now() - interval '30 days'),
    'total_decks_analyzed', (SELECT count(*) FROM public.deck_reviews),
    'total_simulations',    (SELECT count(*) FROM public.simulation_sessions),
    'avg_readiness_score',  (SELECT round(avg(readiness_score)::numeric, 1) FROM public.founder_profiles WHERE readiness_score IS NOT NULL),
    'ai_calls_24h',         (SELECT count(*) FROM public.rate_limit_hits WHERE key = 'ai:day' AND at > now() - interval '1 day'),
    'advisor_jobs', (
      SELECT jsonb_build_object(
        'pending',   count(*) FILTER (WHERE status IN ('pending', 'review_pending', 'review_accepted')),
        'active',    count(*) FILTER (WHERE status IN ('accepted', 'in_progress', 'revision_requested')),
        'completed', count(*) FILTER (WHERE status IN ('delivered', 'completed')),
        'overdue',   count(*) FILTER (WHERE status IN ('accepted', 'in_progress', 'revision_requested') AND deadline < now()))
      FROM public.advisor_requests)
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_stats() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_stats() TO authenticated;

CREATE OR REPLACE FUNCTION public.user_emails(_ids uuid[])
RETURNS TABLE (id uuid, email text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.email::text FROM auth.users u WHERE u.id = ANY(_ids) AND u.deleted_at IS NULL
$$;
REVOKE EXECUTE ON FUNCTION public.user_emails(uuid[]) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_emails(uuid[]) TO service_role;
