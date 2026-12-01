-- login_history: successful sign-ins reported by the app (see frontend/src/lib/login-history.ts).
-- Originally created via drizzle/migrations/0000_create_login_history.sql on Lovable Cloud;
-- kept here (idempotent) so a fresh Supabase project gets it too.
CREATE TABLE IF NOT EXISTS public.login_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  provider text NOT NULL DEFAULT 'unknown',
  signed_in_at timestamp with time zone NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.login_history TO authenticated;
GRANT ALL ON public.login_history TO service_role;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users and admins read login history" ON public.login_history;
CREATE POLICY "Users and admins read login history"
  ON public.login_history FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
DROP POLICY IF EXISTS "Users record own login history" ON public.login_history;
CREATE POLICY "Users record own login history"
  ON public.login_history FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));
CREATE INDEX IF NOT EXISTS login_history_user_signed_in_at_idx ON public.login_history (user_id, signed_in_at DESC);
CREATE INDEX IF NOT EXISTS login_history_signed_in_at_idx ON public.login_history (signed_in_at DESC);
