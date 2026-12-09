-- ── Email system: preferences per kind of email, one-click unsubscribe, full send log ──
-- Every app email goes through _shared/mailer.ts, which checks these preferences,
-- adds an unsubscribe link and writes one email_log row per send (sent / failed / skipped).

-- 1. Preferences (missing row = defaults below; the mailer creates the row on first send).
ALTER TABLE public.email_prefs
  ADD COLUMN IF NOT EXISTS reports_auto    boolean NOT NULL DEFAULT false, -- email each finished report automatically
  ADD COLUMN IF NOT EXISTS advisor_updates boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS score_changes   boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS account_updates boolean NOT NULL DEFAULT true,  -- package ending / used up
  ADD COLUMN IF NOT EXISTS weekly_market   boolean NOT NULL DEFAULT false, -- opt-in
  ADD COLUMN IF NOT EXISTS weekly_market_at timestamptz,                   -- when they opted in
  ADD COLUMN IF NOT EXISTS unsub_token     uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS email_prefs_unsub_token_idx ON public.email_prefs (unsub_token);
-- Users may change their own switches but never their token (RLS keeps user_id their own;
-- user_id is in the UPDATE list because an upsert from the app sets it).
REVOKE UPDATE ON public.email_prefs FROM authenticated;
GRANT UPDATE (user_id, nudges, reports_auto, advisor_updates, score_changes, account_updates, weekly_market, weekly_market_at, updated_at)
  ON public.email_prefs TO authenticated;
REVOKE INSERT ON public.email_prefs FROM authenticated;
GRANT INSERT (user_id, nudges, reports_auto, advisor_updates, score_changes, account_updates, weekly_market, weekly_market_at, updated_at)
  ON public.email_prefs TO authenticated;

-- Carry over the three old switches in Account settings (profiles.notification_preferences).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'notification_preferences') THEN
    INSERT INTO public.email_prefs (user_id, reports_auto, advisor_updates, score_changes)
    SELECT p.id,
           coalesce((p.notification_preferences->>'email_deck_analysis')::boolean, false),
           coalesce((p.notification_preferences->>'email_advisor_updates')::boolean, true),
           coalesce((p.notification_preferences->>'email_score_changes')::boolean, true)
      FROM public.profiles p
      JOIN auth.users u ON u.id = p.id
     WHERE p.notification_preferences IS NOT NULL AND p.notification_preferences <> '{}'::jsonb
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
END $$;

-- 2. Send log: every email, with its outcome. Guests (Founder DNA without an account) have no user_id.
ALTER TABLE public.email_log DROP CONSTRAINT IF EXISTS email_log_user_id_template_key;
ALTER TABLE public.email_log ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.email_log
  ADD COLUMN IF NOT EXISTS category   text,
  ADD COLUMN IF NOT EXISTS status     text NOT NULL DEFAULT 'sent' CHECK (status IN ('sending', 'sent', 'failed', 'skipped')),
  ADD COLUMN IF NOT EXISTS error      text,
  ADD COLUMN IF NOT EXISTS dedupe_key text,
  ADD COLUMN IF NOT EXISTS subject    text;
-- The welcome email still goes once per account; other one-off emails use dedupe_key.
CREATE UNIQUE INDEX IF NOT EXISTS email_log_welcome_once_idx ON public.email_log (user_id) WHERE template = 'welcome' AND status IN ('sending', 'sent');
CREATE UNIQUE INDEX IF NOT EXISTS email_log_dedupe_idx ON public.email_log (dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('sending', 'sent');
CREATE INDEX IF NOT EXISTS email_log_created_idx ON public.email_log (created_at DESC);
CREATE INDEX IF NOT EXISTS email_log_recipient_idx ON public.email_log (lower(recipient), created_at DESC);

-- 3. Guests who ask for their Founder DNA report by email (with consent to hear from us).
CREATE TABLE IF NOT EXISTS public.dna_email_leads (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email        text NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(email) <= 254),
  session_id   uuid,
  consent      boolean NOT NULL DEFAULT false,
  consent_text text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dna_email_leads_email_idx ON public.dna_email_leads (lower(email));
ALTER TABLE public.dna_email_leads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read dna_email_leads" ON public.dna_email_leads;
CREATE POLICY "Admins read dna_email_leads" ON public.dna_email_leads FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.dna_email_leads TO authenticated;

-- 4. Admin view of the log: last sends with the person's role.
CREATE OR REPLACE FUNCTION public.admin_email_log(_limit int DEFAULT 100)
RETURNS TABLE (created_at timestamptz, template text, category text, status text, error text, recipient text, subject text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY SELECT l.created_at, l.template, l.category, l.status, l.error, l.recipient, l.subject
    FROM public.email_log l ORDER BY l.created_at DESC LIMIT least(greatest(_limit, 1), 500);
END $$;
REVOKE ALL ON FUNCTION public.admin_email_log(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_email_log(int) TO authenticated;

-- 5. Shared reports: who sent them (for the 3-a-day cap). Guests' DNA reports.
ALTER TABLE public.email_log ADD COLUMN IF NOT EXISTS sent_by uuid;
CREATE INDEX IF NOT EXISTS email_log_sent_by_idx ON public.email_log (sent_by, created_at DESC) WHERE sent_by IS NOT NULL;
ALTER TABLE public.dna_email_leads ADD COLUMN IF NOT EXISTS report jsonb;

-- 6. Welcome emails nobody got yet (service role only; the email-sweep cron and
--    the admin "send to everyone who missed it" button use this).
CREATE OR REPLACE FUNCTION public.email_welcome_due(_days int DEFAULT 7, _limit int DEFAULT 20)
RETURNS TABLE (user_id uuid, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT u.id, u.email::text
    FROM auth.users u
   WHERE u.email IS NOT NULL
     AND u.deleted_at IS NULL
     AND u.created_at > now() - make_interval(days => greatest(_days, 1))
     AND NOT EXISTS (SELECT 1 FROM public.email_log l WHERE l.user_id = u.id AND l.template = 'welcome' AND l.status IN ('sending', 'sent'))
     AND (SELECT count(*) FROM public.email_log l WHERE l.user_id = u.id AND l.template = 'welcome' AND l.status = 'failed') < 5
   ORDER BY u.created_at DESC
   LIMIT least(greatest(_limit, 1), 100);
$$;
REVOKE ALL ON FUNCTION public.email_welcome_due(int, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_welcome_due(int, int) TO service_role;

-- 7. Application decisions → an in-app notice (the sweep emails it).
CREATE OR REPLACE FUNCTION public.notify_application_decision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who text := CASE NEW.kind WHEN 'investor' THEN 'an investor' ELSE 'an advisor' END;
BEGIN
  IF NEW.status IN ('approved', 'rejected') AND NEW.status IS DISTINCT FROM OLD.status AND NEW.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, link, entity_id, entity_type)
    VALUES (NEW.user_id, 'application',
      CASE WHEN NEW.status = 'approved' THEN 'You''re approved as ' || who || ' on VenturePrep' ELSE 'About your application to join as ' || who END,
      CASE WHEN NEW.status = 'approved' THEN 'Your account is ready. Sign in to get started.'
           ELSE coalesce(nullif(NEW.review_note, ''), 'We couldn''t approve it this time. Reply to this email if you''d like to talk about it.') END,
      CASE WHEN NEW.status = 'approved' THEN CASE NEW.kind WHEN 'investor' THEN '/market-intelligence' ELSE '/advisor/panel' END ELSE '/dashboard' END,
      NEW.id::text, 'role_application');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS role_applications_notify_decision ON public.role_applications;
CREATE TRIGGER role_applications_notify_decision
  AFTER UPDATE OF status ON public.role_applications
  FOR EACH ROW EXECUTE FUNCTION public.notify_application_decision();

-- 8. Readiness score moved by 5 or more → an in-app notice (at most one a day).
CREATE OR REPLACE FUNCTION public.notify_score_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.previous IS NOT NULL AND abs(NEW.score - NEW.previous) >= 5
     AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = NEW.user_id AND n.type = 'score' AND n.created_at > now() - interval '20 hours') THEN
    INSERT INTO public.notifications (user_id, type, title, message, link, entity_id, entity_type)
    VALUES (NEW.user_id, 'score',
      'Your readiness score ' || CASE WHEN NEW.score > NEW.previous THEN 'went up' ELSE 'went down' END || ' to ' || round(NEW.score)::text,
      'It moved from ' || round(NEW.previous)::text || ' to ' || round(NEW.score)::text || '. Your Home page shows what counts towards it and your next step.',
      '/dashboard', NEW.id::text, 'readiness');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS readiness_history_notify ON public.readiness_history;
CREATE TRIGGER readiness_history_notify
  AFTER INSERT ON public.readiness_history
  FOR EACH ROW EXECUTE FUNCTION public.notify_score_change();

-- 9. Schedules: quick sweep every 10 minutes, daily at 06:47 Nairobi, weekly Monday
--    07:13 Nairobi with a second pass at 09:13 for anyone the first pass didn't reach
--    (dedupe keys stop doubles). pg_cron runs in UTC.
DO $$
DECLARE
  jobs text[][] := ARRAY[
    ARRAY['email-sweep-quick',   '*/10 * * * *', 'quick'],
    ARRAY['email-sweep-daily',   '47 3 * * *',   'daily'],
    ARRAY['email-sweep-weekly',  '13 4 * * 1',   'weekly'],
    ARRAY['email-sweep-weekly2', '13 6 * * 1',   'weekly']];
  j text[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'email-sweep schedules skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  FOREACH j SLICE 1 IN ARRAY jobs LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = j[1]) THEN PERFORM cron.unschedule(j[1]); END IF;
    PERFORM cron.schedule(j[1], j[2], format($job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/email-sweep',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
        body := jsonb_build_object('job', %L),
        timeout_milliseconds := 120000);
    $job$, j[3]));
  END LOOP;
END $$;
