-- Clean data and privacy (audit #5, #20, #23, #24, #43).
-- 1. Profile facts have one owner each and the other copy follows it:
--    profiles owns the person's name; founder_profiles owns sector, stage,
--    country and founder type. The copies existed because sign-up wrote one table
--    and the tools read the other (14 founders were missing from the investor
--    graph's filters for this reason). Whichever side is written, the other
--    follows, so old readers keep working while code moves to the owner.
-- 2. founder_profiles.credits is dropped: the balance lives in user_credits.
-- 3. Rows that must have an owner say so (NOT NULL user_id).
-- 4. Events: event_date (a real date) is filled from starts_at; dates must be in
--    order. date_time stays as a display label only.
-- 5. Retention (Kenya Data Protection Act, data minimisation): a nightly job
--    deletes guest Founder DNA runs after 30 days, analytics and email logs after
--    12 months, resolved errors after 90 days.
-- 6. export_my_data(): everything stored about the signed-in person, as JSON.
-- Rollback: SELECT cron.unschedule('data-retention-nightly'); drop the sync
-- triggers and functions; ALTER TABLE founder_profiles ADD COLUMN credits integer DEFAULT 0.

-- ── 1. One owner per fact ────────────────────────────────────────────────────
-- Backfill: fill whichever side is empty from the other. A real name in profiles
-- wins over the old "Founder" placeholder.
UPDATE public.founder_profiles fp SET
  full_name    = CASE WHEN nullif(btrim(p.full_name), '') IS NOT NULL THEN p.full_name ELSE nullif(fp.full_name, 'Founder') END,
  sector       = coalesce(nullif(btrim(fp.sector), ''), nullif(btrim(p.sector), '')),
  stage        = coalesce(nullif(btrim(fp.stage), ''), nullif(btrim(p.stage), '')),
  country      = coalesce(nullif(btrim(fp.country), ''), nullif(btrim(p.country), '')),
  founder_type = coalesce(nullif(btrim(fp.founder_type), ''), nullif(btrim(p.founder_type), ''))
FROM public.profiles p WHERE p.id = fp.user_id;

UPDATE public.profiles p SET
  full_name    = coalesce(nullif(btrim(p.full_name), ''), nullif(fp.full_name, 'Founder')),
  sector       = fp.sector,
  stage        = fp.stage,
  country      = fp.country,
  founder_type = fp.founder_type
FROM public.founder_profiles fp WHERE fp.user_id = p.id
  AND (p.sector, p.stage, p.country, p.founder_type) IS DISTINCT FROM (fp.sector, fp.stage, fp.country, fp.founder_type)
   OR (fp.user_id = p.id AND nullif(btrim(p.full_name), '') IS NULL AND nullif(fp.full_name, 'Founder') IS NOT NULL);

-- A new founder row starts with what sign-up already stored in profiles.
CREATE OR REPLACE FUNCTION public.founder_profile_fill()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = NEW.user_id;
  IF FOUND THEN
    NEW.full_name    := coalesce(nullif(btrim(p.full_name), ''), nullif(NEW.full_name, 'Founder'));
    NEW.sector       := coalesce(nullif(btrim(NEW.sector), ''), p.sector);
    NEW.stage        := coalesce(nullif(btrim(NEW.stage), ''), p.stage);
    NEW.country      := coalesce(nullif(btrim(NEW.country), ''), p.country);
    NEW.founder_type := coalesce(nullif(btrim(NEW.founder_type), ''), p.founder_type);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS founder_profile_fill ON public.founder_profiles;
CREATE TRIGGER founder_profile_fill BEFORE INSERT ON public.founder_profiles
  FOR EACH ROW EXECUTE FUNCTION public.founder_profile_fill();

-- Keep the two copies equal. pg_trigger_depth stops the ping-pong.
CREATE OR REPLACE FUNCTION public.sync_profile_facts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'profiles' THEN
    UPDATE public.founder_profiles SET
      full_name    = coalesce(nullif(btrim(NEW.full_name), ''), full_name),
      sector       = coalesce(nullif(btrim(NEW.sector), ''), sector),
      stage        = coalesce(nullif(btrim(NEW.stage), ''), stage),
      country      = coalesce(nullif(btrim(NEW.country), ''), country),
      founder_type = coalesce(nullif(btrim(NEW.founder_type), ''), founder_type)
    WHERE user_id = NEW.id;
  ELSE
    UPDATE public.profiles SET
      full_name    = coalesce(nullif(nullif(btrim(NEW.full_name), ''), 'Founder'), full_name),
      sector       = coalesce(nullif(btrim(NEW.sector), ''), sector),
      stage        = coalesce(nullif(btrim(NEW.stage), ''), stage),
      country      = coalesce(nullif(btrim(NEW.country), ''), country),
      founder_type = coalesce(nullif(btrim(NEW.founder_type), ''), founder_type)
    WHERE id = NEW.user_id;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sync_profile_facts ON public.profiles;
CREATE TRIGGER sync_profile_facts AFTER UPDATE OF full_name, sector, stage, country, founder_type ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_facts();
DROP TRIGGER IF EXISTS sync_profile_facts ON public.founder_profiles;
CREATE TRIGGER sync_profile_facts AFTER INSERT OR UPDATE OF full_name, sector, stage, country, founder_type ON public.founder_profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_facts();
REVOKE EXECUTE ON FUNCTION public.sync_profile_facts(), public.founder_profile_fill() FROM public, anon, authenticated;

-- ── 2. The old credits column ────────────────────────────────────────────────
DROP TRIGGER IF EXISTS guard_server_columns ON public.founder_profiles;
CREATE TRIGGER guard_server_columns BEFORE INSERT OR UPDATE ON public.founder_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_server_columns('readiness_score');
ALTER TABLE public.founder_profiles DROP COLUMN IF EXISTS credits;

-- ── 3. Owners required ───────────────────────────────────────────────────────
ALTER TABLE public.founder_profiles ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.advisor_profiles ALTER COLUMN user_id SET NOT NULL;

-- ── 4. Event dates ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.networking_event_dates()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.starts_at IS NOT NULL THEN
    NEW.event_date := (NEW.starts_at AT TIME ZONE 'Africa/Nairobi')::date;
  END IF;
  IF NEW.ends_at IS NOT NULL THEN
    NEW.event_end_date := (NEW.ends_at AT TIME ZONE 'Africa/Nairobi')::date;
  END IF;
  IF nullif(btrim(NEW.date_time), '') IS NULL AND NEW.starts_at IS NOT NULL THEN
    NEW.date_time := to_char(NEW.starts_at AT TIME ZONE 'Africa/Nairobi', 'Dy, DD Mon YYYY, HH24:MI') || ' EAT';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS networking_event_dates ON public.networking_events;
CREATE TRIGGER networking_event_dates BEFORE INSERT OR UPDATE ON public.networking_events
  FOR EACH ROW EXECUTE FUNCTION public.networking_event_dates();
UPDATE public.networking_events SET event_date = (starts_at AT TIME ZONE 'Africa/Nairobi')::date
 WHERE starts_at IS NOT NULL AND event_date IS NULL;

ALTER TABLE public.networking_events DROP CONSTRAINT IF EXISTS networking_events_dates_ok;
ALTER TABLE public.networking_events ADD CONSTRAINT networking_events_dates_ok CHECK (
  (event_end_date IS NULL OR event_date IS NULL OR event_end_date >= event_date)
  AND (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at)
  AND (registration_deadline IS NULL OR registration_deadline <= coalesce(event_end_date, event_date, registration_deadline))
  AND (event_date IS NULL OR event_date BETWEEN DATE '2000-01-01' AND DATE '2100-01-01')
);
-- A listed event needs a real date (the list and reminders filter on it).
ALTER TABLE public.networking_events DROP CONSTRAINT IF EXISTS networking_events_active_dated;
ALTER TABLE public.networking_events ADD CONSTRAINT networking_events_active_dated
  CHECK (NOT is_active OR event_date IS NOT NULL) NOT VALID;

-- ── 5. Retention ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.run_data_retention()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r jsonb := '{}'::jsonb; n int;
BEGIN
  -- Guest Founder DNA runs (answers and reports go with them, ON DELETE CASCADE).
  DELETE FROM public.agent0_sessions WHERE user_id IS NULL AND created_at < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('guest_dna', n);
  DELETE FROM public.dna_email_leads WHERE created_at < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('dna_email_leads', n);
  DELETE FROM public.page_visits WHERE created_at < now() - interval '12 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('page_visits', n);
  DELETE FROM public.funnel_events WHERE created_at < now() - interval '12 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('funnel_events', n);
  DELETE FROM public.email_log WHERE created_at < now() - interval '12 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('email_log', n);
  DELETE FROM public.login_history WHERE signed_in_at < now() - interval '12 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('login_history', n);
  DELETE FROM public.error_logs WHERE (resolved AND created_at < now() - interval '90 days') OR created_at < now() - interval '12 months';
  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('error_logs', n);
  RETURN r;
END $$;
REVOKE EXECUTE ON FUNCTION public.run_data_retention() FROM public, anon, authenticated;

DO $$
BEGIN
  PERFORM cron.unschedule('data-retention-nightly') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'data-retention-nightly');
  PERFORM cron.schedule('data-retention-nightly', '23 0 * * *', 'SELECT public.run_data_retention()');
END $$;

-- ── 6. Download my data ──────────────────────────────────────────────────────
-- Runs as the caller, so row-level security still decides what is returned:
-- every table with a user_id column, filtered to the caller, plus their profile.
CREATE OR REPLACE FUNCTION public.export_my_data()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  uid uuid := auth.uid();
  out jsonb;
  t record;
  rows jsonb;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF NOT public.rl_allow_export() THEN RAISE EXCEPTION 'You can download your data 5 times a day' USING ERRCODE = '54000'; END IF;
  out := jsonb_build_object('exported_at', now(), 'user_id', uid,
    'profile', (SELECT to_jsonb(p) FROM public.profiles p WHERE p.id = uid));
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
      JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
     WHERE c.table_schema = 'public' AND c.column_name = 'user_id'
       AND c.table_name NOT IN ('admin_audit_log', 'rate_limit_hits')
     ORDER BY c.table_name
  LOOP
    BEGIN
      EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) FROM (SELECT * FROM public.%I WHERE user_id = $1 LIMIT 5000) x', t.table_name)
        INTO rows USING uid;
      IF rows <> '[]'::jsonb THEN out := out || jsonb_build_object(t.table_name, rows); END IF;
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;  -- a table members can't read directly (server-only data)
    END;
  END LOOP;
  RETURN out;
END $$;

-- The export is heavy: 5 a day per person.
CREATE OR REPLACE FUNCTION public.rl_allow_export()
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND public.rl_hit('export:' || auth.uid()::text, 5, 86400)
$$;
REVOKE EXECUTE ON FUNCTION public.rl_allow_export() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rl_allow_export() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.export_my_data() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.export_my_data() TO authenticated;

-- ── 7. Payment records outlive a deleted account (accounting) ───────────────
-- They lose the link to the person (user_id becomes NULL) instead of vanishing.
ALTER TABLE public.billing_payments ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.billing_payments DROP CONSTRAINT IF EXISTS billing_payments_user_id_fkey;
ALTER TABLE public.billing_payments ADD CONSTRAINT billing_payments_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
