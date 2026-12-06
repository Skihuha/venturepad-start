-- ── WhatsApp channel teasers ─────────────────────────────────────────────────
-- Mon / Wed / Fri the whatsapp-digest function drafts a short post (1–2 funding calls
-- or events + a link to the public "This week" page). An admin copies it into the
-- channel (route C), or, once a gateway is set up and auto-send is on, it is posted
-- automatically (route A). One post per slot, ever.
CREATE TABLE IF NOT EXISTS public.whatsapp_posts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot          text NOT NULL UNIQUE,                 -- e.g. 2026-12-14-mon
  kind          text NOT NULL CHECK (kind IN ('weekly', 'single')),
  items         jsonb NOT NULL DEFAULT '[]',          -- [{kind:'opportunity'|'event', id, title}]
  body          text NOT NULL,
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'posted_manually', 'skipped', 'failed')),
  route         text CHECK (route IN ('manual', 'gateway')),
  sent_at       timestamptz,
  provider_id   text,
  error         text,
  clicks        integer NOT NULL DEFAULT 0,
  edited_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_posts_created ON public.whatsapp_posts (created_at DESC);
ALTER TABLE public.whatsapp_posts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read whatsapp posts" ON public.whatsapp_posts;
CREATE POLICY "admins read whatsapp posts" ON public.whatsapp_posts FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.whatsapp_posts TO authenticated;
GRANT ALL ON public.whatsapp_posts TO service_role;

-- One row of settings. Auto-send stays off until an admin turns it on.
CREATE TABLE IF NOT EXISTS public.whatsapp_settings (
  id          boolean PRIMARY KEY DEFAULT true CHECK (id),
  autosend    boolean NOT NULL DEFAULT false,
  paused      boolean NOT NULL DEFAULT false,
  channel_url text NOT NULL DEFAULT 'https://whatsapp.com/channel/0029VbCpU1o7tkj090SXzX40',
  updated_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.whatsapp_settings (id) VALUES (true) ON CONFLICT DO NOTHING;
ALTER TABLE public.whatsapp_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read whatsapp settings" ON public.whatsapp_settings;
CREATE POLICY "admins read whatsapp settings" ON public.whatsapp_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.whatsapp_settings TO authenticated;
GRANT ALL ON public.whatsapp_settings TO service_role;

-- Clicks from the channel link (/?wa=<first 8 of the post id>). Anyone may count one.
CREATE OR REPLACE FUNCTION public.wa_click(_code text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.whatsapp_posts SET clicks = clicks + 1
   WHERE _code ~ '^[0-9a-f]{8}$' AND left(id::text, 8) = _code AND created_at > now() - interval '60 days';
$$;
REVOKE ALL ON FUNCTION public.wa_click(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wa_click(text) TO anon, authenticated;

-- Draft at 07:31 Nairobi (after the feeds and the link check), send at 08:13. Mon/Wed/Fri.
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'whatsapp-digest schedule skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'whatsapp-compose') THEN PERFORM cron.unschedule('whatsapp-compose'); END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'whatsapp-send') THEN PERFORM cron.unschedule('whatsapp-send'); END IF;
  PERFORM cron.schedule('whatsapp-compose', '31 4 * * 1,3,5', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/whatsapp-digest',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"compose"}'::jsonb, timeout_milliseconds := 60000);
  $job$);
  PERFORM cron.schedule('whatsapp-send', '13 5 * * 1,3,5', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/whatsapp-digest',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"send"}'::jsonb, timeout_milliseconds := 60000);
  $job$);
END
$outer$;
