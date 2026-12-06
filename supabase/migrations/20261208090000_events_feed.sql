-- ─────────────────────────────────────────────────────────────────────────────
-- Events tab: real upcoming events in Nairobi for founders, developers and the
-- business community, plus trade fairs and expos across Africa,
-- refreshed every morning by the events-feed Edge Function (06:37 Nairobi).
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.networking_events
  ADD COLUMN IF NOT EXISTS audience text,              -- founders | developers | both | business
  ADD COLUMN IF NOT EXISTS country text,               -- where it happens (null when online)
  ADD COLUMN IF NOT EXISTS full_description text,      -- the event page's own text
  ADD COLUMN IF NOT EXISTS starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS attendee_count integer,
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
CREATE INDEX IF NOT EXISTS networking_events_link_idx ON public.networking_events (link);
CREATE INDEX IF NOT EXISTS networking_events_upcoming_idx ON public.networking_events (event_date) WHERE is_active;

-- Past events off the list now (the job does this every morning from here on).
UPDATE public.networking_events SET is_active = false
 WHERE is_active AND event_date < (now() AT TIME ZONE 'Africa/Nairobi')::date
   AND (event_end_date IS NULL OR event_end_date < (now() AT TIME ZONE 'Africa/Nairobi')::date);
-- Placeholder rows that link to our own marketing page are not real events.
UPDATE public.networking_events SET is_active = false WHERE link LIKE 'https://ventureprep.africa/events%';

DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'events-feed schedule skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'events-feed-daily') THEN
    PERFORM cron.unschedule('events-feed-daily');
  END IF;
  PERFORM cron.schedule('events-feed-daily', '37 3 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/events-feed',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 150000
    );
  $job$);
END
$outer$;
