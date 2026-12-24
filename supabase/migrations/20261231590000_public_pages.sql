-- ── Public answer pages: "Who invests in fintech startups in Kenya?" ─────────
-- Pages anyone, a search engine or ChatGPT can read without an account (founder's decision,
-- 24 Dec 2026: up to 10 investors per page, each with the article behind it; the homepage
-- still shows no investor names).
--
-- How the rest of the graph stays closed: a nightly job writes finished pages into
-- public_pages, and visitors can read those rows and nothing else. There is no search, no
-- free text and no paging, so the pages can't be used to read the graph out.
--
-- What gets a page:
--   investors/<country>/<sector>   8 rounds and 20 investors in 3 years (a page already up
--                                  stays while it has 5 and 12, so addresses don't flicker)
--   investors/fund/<slug>          the 25 funds in most rounds (raise FUNDS below once
--                                  search engines have taken the first batch)
--   seed-round-size                medians, only from groups of 10 rounds or more
CREATE TABLE IF NOT EXISTS public.public_pages (
  key         text PRIMARY KEY CHECK (key ~ '^[a-z0-9][a-z0-9/-]{1,118}$'),
  kind        text NOT NULL CHECK (kind IN ('sector', 'fund', 'seed')),
  value       jsonb NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.public_pages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_pages FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.public_pages TO service_role;

CREATE OR REPLACE FUNCTION public.public_slug(_t text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public, extensions AS $$
  SELECT trim(both '-' FROM regexp_replace(lower(translate(coalesce(_t, ''), 'éèêëàâäôöîïùûüç''’', 'eeeeaaaooiiuuuc')), '[^a-z0-9]+', '-', 'g'))
$$;

CREATE OR REPLACE FUNCTION public.rebuild_public_pages() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE FUNDS constant int := 25; n_sector int; n_fund int; today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
BEGIN
  -- One row per investor in a startup's equity round, last 3 years, with an article to show.
  -- Lists we read from are never shown (people see the article itself), and only
  -- organisations whose type we know count, so a misread name can't become an investor here.
  CREATE TEMP TABLE pp_r ON COMMIT DROP AS
  SELECT d.id AS deal, d.date_announced AS day, d.amount_usd AS usd, public.deal_stage_norm(d.stage) AS stage,
         CASE WHEN d.date_precision = 'year' THEN to_char(d.date_announced, 'YYYY') ELSE to_char(d.date_announced, 'YYYY-MM') END AS shown,
         regexp_replace(u.url, '[?&]utm_.*$', '') AS url,
         c.id AS company, c.name AS cname, public.company_key(c.name) AS ckey, c.hq_country AS iso, c.sectors,
         i.id AS inv, i.name AS iname, i.slug AS islug, public.company_key(i.name) AS ikey, i.website, i.hq_country AS ihq
    FROM public.deals d
    JOIN public.companies c ON c.id = d.company_id
    JOIN LATERAL (SELECT x.url FROM (SELECT d.source_url AS url, 0 AS o UNION ALL SELECT s.url, 1 FROM public.deal_sources s WHERE s.deal_id = d.id) x
                   WHERE x.url ~* '^https?://' AND x.url !~* '//([a-z0-9-]+\.)*sme-supportcentre\.com' ORDER BY x.o, x.url LIMIT 1) u ON true
    JOIN public.deal_investors di ON di.deal_id = d.id AND coalesce(di.role, '') NOT IN ('grant_maker', 'debt_provider')
    JOIN public.investors i ON i.id = di.investor_id AND i.is_active IS NOT FALSE AND i.entity_kind = 'organization'
         AND i.investor_type IN ('vc', 'cvc', 'accelerator', 'angel_network', 'impact_fund', 'family_office', 'dfi')
   WHERE d.status = 'published' AND d.scope = 'startup' AND coalesce(d.instrument, '') !~* 'grant|debt|loan'
     AND d.date_announced > today - 1095 AND d.date_announced <= today
     AND NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = i.claimed_by);

  -- One name per fund family: "Launch Africa" next to "Launch Africa Ventures" keeps the busier one.
  CREATE TEMP TABLE pp_twin ON COMMIT DROP AS
  WITH k AS (SELECT inv, ikey, count(DISTINCT ckey) AS n FROM pp_r GROUP BY 1, 2)
  SELECT a.inv FROM k a WHERE EXISTS (
    SELECT 1 FROM k b WHERE b.inv <> a.inv AND least(length(a.ikey), length(b.ikey)) >= 4
       AND (a.ikey LIKE b.ikey || '%' OR b.ikey LIKE a.ikey || '%') AND (b.n, b.inv::text) > (a.n, a.inv::text));
  DELETE FROM pp_r WHERE inv IN (SELECT inv FROM pp_twin);

  -- One round stored under two spellings of a startup ("Orca", "Orca Fraud": same amount, same
  -- months) counts once; the longer name goes.
  CREATE TEMP TABLE pp_dup ON COMMIT DROP AS
  WITH k AS (SELECT DISTINCT deal, ckey, usd, day FROM pp_r)
  SELECT DISTINCT a.deal FROM k a JOIN k b ON b.deal <> a.deal AND b.usd = a.usd AND abs(a.day - b.day) <= 45
     AND length(b.ckey) >= 4 AND a.ckey LIKE b.ckey || '%' AND (length(a.ckey), a.deal::text) > (length(b.ckey), b.deal::text);
  DELETE FROM pp_r WHERE deal IN (SELECT deal FROM pp_dup);

  CREATE TEMP TABLE pp_new (key text PRIMARY KEY, kind text, value jsonb) ON COMMIT DROP;

  -- ── Funds ──
  INSERT INTO pp_new
  WITH f AS (
    SELECT inv, iname, public.public_slug(islug) AS slug, website, ihq, count(DISTINCT deal) AS rounds, count(DISTINCT ckey) AS startups, max(day) AS latest
      FROM pp_r GROUP BY 1, 2, 3, 4, 5
  ), pick AS (
    SELECT DISTINCT ON (slug) * FROM (
      SELECT f.*, row_number() OVER (ORDER BY rounds DESC, latest DESC, iname) AS place FROM f WHERE startups >= 5 AND length(slug) >= 2) x
     WHERE place <= FUNDS OR (EXISTS (SELECT 1 FROM public.public_pages p WHERE p.key = 'investors/fund/' || x.slug) AND place <= FUNDS * 2)
     ORDER BY slug, place
  )
  SELECT 'investors/fund/' || p.slug, 'fund', jsonb_build_object(
    'name', p.iname, 'slug', p.slug, 'rounds', p.rounds, 'startups', p.startups,
    'website', CASE WHEN p.website ~* '^https?://' THEN p.website END,
    'hq', (SELECT rc.name FROM public.ref_countries rc WHERE rc.iso2 = p.ihq),
    'countries', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', z.name, 'startups', z.n) ORDER BY z.n DESC, z.name), '[]') FROM (
        SELECT rc.name, count(DISTINCT r.ckey) AS n FROM pp_r r JOIN public.ref_countries rc ON rc.iso2 = r.iso WHERE r.inv = p.inv GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 6) z),
    'stages', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', z.stage, 'rounds', z.n) ORDER BY z.n DESC, z.stage), '[]') FROM (
        SELECT stage, count(DISTINCT deal) AS n FROM pp_r r WHERE r.inv = p.inv AND stage IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 6) z),
    'recent', (SELECT coalesce(jsonb_agg(jsonb_build_object('company', z.cname, 'country', z.country, 'stage', z.stage, 'usd', z.usd, 'date', z.shown, 'url', z.url) ORDER BY z.day DESC, z.cname), '[]') FROM (
        SELECT * FROM (SELECT DISTINCT ON (r.ckey) r.cname, rc.name AS country, r.stage, r.usd, r.shown, r.day, r.url
                         FROM pp_r r LEFT JOIN public.ref_countries rc ON rc.iso2 = r.iso WHERE r.inv = p.inv ORDER BY r.ckey, r.day DESC, r.deal) q
         ORDER BY q.day DESC, q.cname LIMIT 10) z))
    FROM pick p;

  -- ── Country and sector ──
  INSERT INTO pp_new
  WITH sec(slug, label, noun, re) AS (VALUES
      ('fintech', 'Fintech', 'fintech', '^(fintech|payments|insurtech|digital banking)'),
      ('health', 'Health', 'health', '^(health|biotech|medtech|pharma)'),
      ('agritech', 'Agritech', 'agritech', '^(agri|agtech|foodtech)'),
      ('climate', 'Climate and energy', 'climate and energy', '(climate|energy|solar|cleantech)'),
      ('mobility', 'Mobility', 'mobility', '^(mobility|transport)'),
      ('logistics', 'Logistics', 'logistics', '^logistics'),
      ('education', 'Education', 'education', '^(ed-?tech|education)'),
      ('ecommerce', 'E-commerce', 'e-commerce', '^(e.?commerce|retail|marketplace)'),
      ('software', 'Software', 'software', '^(ai|saas|enterprise|software|artificial intelligence|cloud)( |$|&)')
  ), s AS (
    SELECT sec.slug AS sslug, sec.label, sec.noun, public.public_slug(rc.name) AS cslug, rc.name AS country, r.*
      FROM pp_r r JOIN public.ref_countries rc ON rc.iso2 = r.iso AND public.is_african_country(r.iso)
      JOIN sec ON EXISTS (SELECT 1 FROM unnest(r.sectors) x WHERE x ~* sec.re)
  ), g AS (
    SELECT sslug, label, noun, cslug, country, count(DISTINCT deal) AS rounds, count(DISTINCT inv) AS investors, count(DISTINCT ckey) AS startups
      FROM s GROUP BY 1, 2, 3, 4, 5
  ), ok AS (
    SELECT g.*, 'investors/' || cslug || '/' || sslug AS key FROM g
     WHERE (rounds >= 8 AND investors >= 20)
        OR (rounds >= 5 AND investors >= 12 AND EXISTS (SELECT 1 FROM public.public_pages p WHERE p.key = 'investors/' || g.cslug || '/' || g.sslug))
  ), d AS (   -- each round once
    SELECT DISTINCT ON (sslug, cslug, deal) sslug, cslug, deal, cname, stage, usd, shown, day, url FROM s ORDER BY sslug, cslug, deal, url
  )
  SELECT ok.key, 'sector', jsonb_build_object(
    'country', ok.country, 'country_slug', ok.cslug, 'sector', ok.label, 'noun', ok.noun, 'sector_slug', ok.sslug,
    'rounds', ok.rounds, 'investors', ok.investors, 'startups', ok.startups,
    'median', (SELECT CASE WHEN count(usd) >= 5 THEN jsonb_build_object('usd', percentile_cont(0.5) WITHIN GROUP (ORDER BY usd), 'n', count(usd)) END
                 FROM d WHERE d.sslug = ok.sslug AND d.cslug = ok.cslug),
    'top', (SELECT jsonb_agg(jsonb_build_object('name', t.iname, 'startups', t.n,
                'page', CASE WHEN EXISTS (SELECT 1 FROM pp_new w WHERE w.key = 'investors/fund/' || t.slug) THEN t.slug END,
                'backed', (SELECT jsonb_agg(jsonb_build_object('company', b.cname, 'stage', b.stage, 'date', b.shown, 'url', b.url) ORDER BY b.day DESC, b.cname) FROM (
                    SELECT * FROM (SELECT DISTINCT ON (s.ckey) s.cname, s.stage, s.shown, s.day, s.url FROM s
                                    WHERE s.inv = t.inv AND s.sslug = ok.sslug AND s.cslug = ok.cslug ORDER BY s.ckey, s.day DESC, s.deal) q
                     ORDER BY q.day DESC, q.cname LIMIT 3) b)) ORDER BY t.n DESC, t.everywhere DESC, t.latest DESC, t.iname)
              FROM (SELECT inv, iname, public.public_slug(islug) AS slug, count(DISTINCT ckey) AS n, max(day) AS latest,
                           (SELECT count(DISTINCT r.ckey) FROM pp_r r WHERE r.inv = s.inv) AS everywhere FROM s
                     WHERE s.sslug = ok.sslug AND s.cslug = ok.cslug GROUP BY 1, 2, 3 ORDER BY 4 DESC, 6 DESC, 5 DESC, 2 LIMIT 10) t),
    'latest', (SELECT jsonb_agg(jsonb_build_object('company', q.cname, 'stage', q.stage, 'usd', q.usd, 'date', q.shown, 'url', q.url) ORDER BY q.day DESC, q.cname)
                 FROM (SELECT * FROM d WHERE d.sslug = ok.sslug AND d.cslug = ok.cslug ORDER BY day DESC, cname LIMIT 8) q))
    FROM ok;

  -- ── Seed round size: stated stages and amounts only, equity, African companies ──
  INSERT INTO pp_new
  WITH e AS (
    SELECT public.deal_stage_norm(d.stage) AS stage, d.amount_usd AS usd, d.date_announced AS day, rc.name AS country
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id LEFT JOIN public.ref_countries rc ON rc.iso2 = c.hq_country
     WHERE d.status = 'published' AND d.scope = 'startup' AND d.amount_usd > 0 AND coalesce(d.instrument, '') !~* 'grant|debt|loan'
       AND (c.hq_country IS NULL OR public.is_african_country(c.hq_country)) AND d.date_announced <= today
  ), two AS (SELECT * FROM e WHERE day > today - 730),
  q AS (
    SELECT 'stage' AS g, stage AS name, count(*) AS n, percentile_cont(ARRAY[0.25, 0.5, 0.75]) WITHIN GROUP (ORDER BY usd) AS p FROM two WHERE stage IN ('Pre-Seed', 'Seed', 'Series A') GROUP BY 2
    UNION ALL SELECT 'country', country, count(*), percentile_cont(ARRAY[0.25, 0.5, 0.75]) WITHIN GROUP (ORDER BY usd) FROM two WHERE stage = 'Seed' AND country IS NOT NULL GROUP BY 2
    UNION ALL SELECT 'year', extract(year FROM day)::text, count(*), percentile_cont(ARRAY[0.25, 0.5, 0.75]) WITHIN GROUP (ORDER BY usd) FROM e WHERE stage = 'Seed' GROUP BY 2
  ), j AS (SELECT g, name, n, jsonb_build_object('name', name, 'n', n, 'low', p[1], 'median', p[2], 'high', p[3]) AS v FROM q WHERE n >= 10)
  SELECT 'seed-round-size', 'seed', jsonb_build_object(
    'from', today - 729, 'to', today,
    'stages', (SELECT jsonb_agg(v ORDER BY array_position(ARRAY['Pre-Seed', 'Seed', 'Series A'], name)) FROM j WHERE g = 'stage'),
    'countries', (SELECT coalesce(jsonb_agg(v ORDER BY n DESC, name), '[]') FROM j WHERE g = 'country'),
    'years', (SELECT coalesce(jsonb_agg(v ORDER BY name), '[]') FROM j WHERE g = 'year'))
   WHERE EXISTS (SELECT 1 FROM j WHERE g = 'stage' AND name = 'Seed');

  DELETE FROM public.public_pages p WHERE NOT EXISTS (SELECT 1 FROM pp_new w WHERE w.key = p.key);
  -- "Updated" on a page means its facts changed, not that the job ran.
  INSERT INTO public.public_pages (key, kind, value) SELECT key, kind, value FROM pp_new
  ON CONFLICT (key) DO UPDATE SET kind = EXCLUDED.kind, value = EXCLUDED.value, computed_at = now()
    WHERE public.public_pages.value - 'from' - 'to' IS DISTINCT FROM EXCLUDED.value - 'from' - 'to';
  SELECT count(*) FILTER (WHERE kind = 'sector'), count(*) FILTER (WHERE kind = 'fund') INTO n_sector, n_fund FROM pp_new;
  DROP TABLE pp_new, pp_dup, pp_twin, pp_r;
  RETURN jsonb_build_object('sector', n_sector, 'fund', n_fund);
END $$;
REVOKE ALL ON FUNCTION public.rebuild_public_pages() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rebuild_public_pages() TO service_role;

-- The list of pages that are up (for the hub, the sitemap and links between pages).
CREATE OR REPLACE FUNCTION public.public_page_index() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('key', key, 'kind', kind, 'updated', (computed_at AT TIME ZONE 'Africa/Nairobi')::date,
           'name', value->>'name', 'country', value->>'country', 'sector', value->>'sector', 'noun', value->>'noun',
           'rounds', value->'rounds', 'investors', value->'investors', 'startups', value->'startups')
           ORDER BY kind DESC, (value->>'rounds')::int DESC NULLS LAST, key), '[]'::jsonb) FROM public.public_pages
$$;
CREATE OR REPLACE FUNCTION public.public_page(_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT value || jsonb_build_object('updated', (computed_at AT TIME ZONE 'Africa/Nairobi')::date) FROM public.public_pages WHERE key = _key
$$;
REVOKE ALL ON FUNCTION public.public_page_index() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_page(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_page_index(), public.public_page(text) TO anon, authenticated, service_role;

-- ── Where visitors and sign-ups come from ────────────────────────────────────
-- The browser records one "landed" event per visit with where it came from (ChatGPT, Google,
-- …); signup_done carries the first one. Same exclusions as admin_funnel.
CREATE OR REPLACE FUNCTION public.admin_traffic_sources(_since timestamptz DEFAULT now() - interval '30 days')
RETURNS TABLE (source text, visits bigint, signups bigint, top_page text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  WITH team AS (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin' UNION SELECT ae.user_id FROM public.analytics_excluded ae
  ), e AS (
    SELECT f.event, coalesce(f.session_token, f.id::text) AS who, coalesce(left(f.props->>'source', 40), 'unknown') AS src, left(f.props->>'page', 120) AS page
      FROM public.funnel_events f
     WHERE f.created_at >= _since AND f.event IN ('landed', 'signup_done') AND (f.user_id IS NULL OR f.user_id NOT IN (SELECT t.user_id FROM team t))
  )
  SELECT e.src, count(DISTINCT e.who) FILTER (WHERE e.event = 'landed'), count(DISTINCT e.who) FILTER (WHERE e.event = 'signup_done'),
         mode() WITHIN GROUP (ORDER BY e.page) FILTER (WHERE e.event = 'landed')
    FROM e GROUP BY 1 ORDER BY 2 DESC, 3 DESC, 1;
END $$;
REVOKE ALL ON FUNCTION public.admin_traffic_sources(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_traffic_sources(timestamptz) TO authenticated;

SELECT public.rebuild_public_pages();
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'public-pages-nightly') THEN PERFORM cron.unschedule('public-pages-nightly'); END IF;
  PERFORM cron.schedule('public-pages-nightly', '26 2 * * *', 'SELECT public.rebuild_public_pages()');
END
$outer$;
