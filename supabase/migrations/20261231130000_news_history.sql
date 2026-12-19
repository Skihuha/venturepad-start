-- ── History back to 2015: news sites' archives, read for funding rounds ─────────
-- Our rounds before 2026 were thin (11–29 a year), and investors look at 6–7 years.
-- deal-radar's "history" action lists each site's posts one year at a time (WordPress
-- posts API, else sitemaps; _shared/news-history.ts), keeps funding headlines in
-- history_articles, and reads them like any other article (deal_radar_seen marks
-- what's read). Service role only; admins see progress through admin_history_summary.

CREATE TABLE IF NOT EXISTS public.history_sites (
  domain        text PRIMARY KEY,
  africa        boolean NOT NULL DEFAULT true,       -- false: headlines need an Africa mention
  active        boolean NOT NULL DEFAULT true,
  method        text CHECK (method IN ('wp', 'sitemap', 'none')),
  cursor        jsonb,                               -- where listing stopped; null = not started
  found         integer NOT NULL DEFAULT 0,          -- funding headlines found
  listed_pages  integer NOT NULL DEFAULT 0,
  finished_at   timestamptz,                         -- every year listed
  last_run_at   timestamptz,
  last_error    text
);

CREATE TABLE IF NOT EXISTS public.history_articles (
  url           text PRIMARY KEY,
  domain        text NOT NULL REFERENCES public.history_sites(domain) ON DELETE CASCADE,
  year          integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  title         text,
  published_on  date,
  listed_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS history_articles_year_idx ON public.history_articles (year, published_on);

ALTER TABLE public.history_sites    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.history_articles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.history_sites, public.history_articles FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.history_sites, public.history_articles TO service_role;

-- The sites that covered African rounds from 2015 on (most-cited first; global sites
-- keep only headlines that mention Africa).
INSERT INTO public.history_sites (domain, africa) VALUES
  ('disrupt-africa.com', true), ('techcabal.com', true), ('techpoint.africa', true), ('techmoran.com', true),
  ('ventureburn.com', true), ('weetracker.com', true), ('techinafrica.com', true), ('kenyanwallstreet.com', true),
  ('afrikanheroes.com', true), ('techcentral.co.za', true), ('itnewsafrica.com', true), ('techloy.com', true),
  ('innovation-village.com', true), ('techtrendske.co.ke', true), ('techgistafrica.com', true), ('nairametrics.com', true),
  ('wamda.com', false), ('menabytes.com', false), ('techcrunch.com', false)
ON CONFLICT (domain) DO NOTHING;

-- The next articles to read: years taken in turn (2015, 2016, … then round again), so
-- every year fills up together; anything already read is skipped.
CREATE OR REPLACE FUNCTION public.history_next(_limit integer)
RETURNS TABLE (url text, domain text, year integer, title text, published_on date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.url, x.domain, x.year, x.title, x.published_on FROM (
    SELECT h.*, row_number() OVER (PARTITION BY h.year ORDER BY h.published_on NULLS LAST, h.url) rn
    FROM public.history_articles h
    WHERE NOT EXISTS (SELECT 1 FROM public.deal_radar_seen s WHERE s.url = h.url)
  ) x
  ORDER BY x.rn, x.year
  LIMIT greatest(1, least(_limit, 200));
$$;
REVOKE EXECUTE ON FUNCTION public.history_next(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.history_next(integer) TO service_role;

-- Admin › News sources: how far the history read has got, and rounds per year.
CREATE OR REPLACE FUNCTION public.admin_history_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'sites', (SELECT count(*) FROM public.history_sites WHERE active),
    'sites_listed', (SELECT count(*) FROM public.history_sites WHERE active AND finished_at IS NOT NULL),
    'found', (SELECT count(*) FROM public.history_articles),
    'read', (SELECT count(*) FROM public.history_articles h JOIN public.deal_radar_seen s ON s.url = h.url),
    'deals', (SELECT count(*) FROM public.history_articles h JOIN public.deal_radar_seen s ON s.url = h.url WHERE s.outcome = 'deal'),
    'per_site', (SELECT coalesce(jsonb_agg(jsonb_build_object('domain', hs.domain, 'method', hs.method, 'found', hs.found,
                   'year', hs.cursor->>'year', 'finished', hs.finished_at IS NOT NULL, 'error', hs.last_error) ORDER BY hs.found DESC), '[]'::jsonb)
                 FROM public.history_sites hs WHERE hs.active),
    'deals_per_year', (SELECT coalesce(jsonb_object_agg(y, n ORDER BY y), '{}'::jsonb) FROM (
                 SELECT extract(year FROM date_announced)::int y, count(*) n FROM public.deals
                 WHERE status = 'published' AND date_announced >= '2015-01-01' GROUP BY 1) t));
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_history_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_history_summary() TO authenticated;

-- Every hour: list a little more and read 30 articles (about 720 AI calls a day at most,
-- inside AI_DAILY_CALLS; deal-radar's own limit of 6 runs an hour still applies).
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE NOTICE 'history schedule skipped: pg_cron/pg_net/vault not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-history') THEN PERFORM cron.unschedule('deal-radar-history'); END IF;
  PERFORM cron.schedule('deal-radar-history', '47 * * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"history","limit":30}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
END
$outer$;
