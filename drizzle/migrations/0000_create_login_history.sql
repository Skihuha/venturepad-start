CREATE TABLE public.login_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  provider text NOT NULL DEFAULT 'unknown',
  signed_in_at timestamp with time zone NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.login_history TO authenticated;
GRANT ALL ON public.login_history TO service_role;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users and admins read login history"
  ON public.login_history
  FOR SELECT
  TO authenticated
  USING (
    user_id = (select auth.uid())
    OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
  );
CREATE POLICY "Users record own login history"
  ON public.login_history
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (select auth.uid()));
CREATE INDEX login_history_user_signed_in_at_idx
  ON public.login_history (user_id, signed_in_at DESC);
CREATE INDEX login_history_signed_in_at_idx
  ON public.login_history (signed_in_at DESC);