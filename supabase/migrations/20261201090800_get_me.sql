-- ─────────────────────────────────────────────────────────────────────────────
-- get_me(): the signed-in user's role + profile in ONE round trip.
-- Replaces three sequential calls on every sign-in / page load
-- (auth getUser → user_roles → profiles). SECURITY INVOKER: it reads the
-- caller's own rows through the existing RLS policies, nothing more.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_me()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'role', coalesce(
      (SELECT r.role::text FROM public.user_roles r
        WHERE r.user_id = auth.uid()
        ORDER BY CASE r.role WHEN 'admin' THEN 0 WHEN 'advisor' THEN 1 WHEN 'investor' THEN 2 ELSE 3 END
        LIMIT 1),
      'founder'),
    'profile', (SELECT to_jsonb(p) FROM public.profiles p WHERE p.id = auth.uid())
  )
  WHERE auth.uid() IS NOT NULL
$$;
REVOKE EXECUTE ON FUNCTION public.get_me() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_me() TO authenticated;
