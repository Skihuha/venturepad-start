-- One row per (user, template) for app emails sent by the send-email Edge Function.
-- The unique key is what makes "welcome email at most once" safe under retries.
-- Written by the service role only; users can't read or write it.
CREATE TABLE IF NOT EXISTS public.email_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  template    text NOT NULL,
  recipient   text NOT NULL,
  provider_id text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  sent_at     timestamptz,
  UNIQUE (user_id, template)
);
ALTER TABLE public.email_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_log FROM anon, authenticated;
GRANT ALL ON public.email_log TO service_role;
DROP POLICY IF EXISTS "Admins read email log" ON public.email_log;
CREATE POLICY "Admins read email log" ON public.email_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.email_log TO authenticated;

-- send-email resolves the recipient's role through this (service role only).
GRANT EXECUTE ON FUNCTION public.current_app_role(uuid) TO service_role;
