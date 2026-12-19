-- ── Patterns, monthly snapshots, monthly report (INVESTOR_DATA_PRODUCT_PLAN.md, phase 3) ──
-- rebuild_market_patterns() (nightly, after rebuild_investor_analytics) writes one row per
-- pattern into market_patterns: numbers only, each with its n; the page writes the sentence.
--   lead_follower     when X leads, who joins (investor_relationships, ≥ 2 times)
--   syndicates        groups of three investors in two or more rounds together
--   graduation        seed companies that raised a Series A or later, by country, with months
--   lead_market       who leads Seed / Series A rounds by country × sector (last 5 years)
--   local_foreign     rounds with a local vs a foreign lead, by country and year
--   momentum          investors speeding up, going quiet, and new names (90 days)
--   fund_cycle        funds that announced a fund, and their rounds since
--   round_sizes       median and quartiles by round and year (n with a known size)
--   time_between      months from seed to Series A, by sector and country
--   instruments       share of rounds that are debt or grants, by year
--   demand_supply     founders raising in a sector (our users, anonymous totals ≥ 5) vs
--                     investors active in it in the last 12 months
-- market_snapshots: monthly totals by country, sector and round, frozen once a month has
-- been over for 30 days (from December 2026; older months are history still being read
-- and stay live). market_reports: a monthly report drafted from them, published only
-- after a person approves it.

CREATE TABLE IF NOT EXISTS public.market_patterns (
  key         text PRIMARY KEY,
  computed_at timestamptz NOT NULL DEFAULT now(),
  result      jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS public.market_snapshots (
  month     date NOT NULL,
  country   text NOT NULL,
  sector    text NOT NULL,
  stage     text NOT NULL,
  rounds    int  NOT NULL,
  sized     int  NOT NULL,
  usd       numeric NOT NULL DEFAULT 0,
  frozen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (month, country, sector, stage)
);
CREATE TABLE IF NOT EXISTS public.market_reports (
  month       date PRIMARY KEY,
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  body        jsonb NOT NULL,
  note        text CHECK (note IS NULL OR length(note) <= 2000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz
);
ALTER TABLE public.market_patterns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_patterns, public.market_snapshots, public.market_reports FROM anon, authenticated;
GRANT ALL ON public.market_patterns, public.market_snapshots, public.market_reports TO service_role;

CREATE OR REPLACE FUNCTION public.rebuild_market_patterns()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n int := 0;
BEGIN
  -- One row per investor per published round (vehicles counted for their firm).
  CREATE TEMP TABLE _r ON COMMIT DROP AS
  SELECT DISTINCT ON (d.id, coalesce(vh.investor_id, di.investor_id))
         d.id AS deal_id, d.company_id, d.date_announced, extract(year FROM d.date_announced)::int AS yr,
         public.deal_stage_norm(d.stage) AS stage, d.instrument, d.amount_usd,
         coalesce(vh.investor_id, di.investor_id) AS investor_id, di.role = 'lead' AS led,
         coalesce(c.sectors, '{}') AS sectors, c.hq_country AS company_country, i.hq_country AS investor_country
    FROM public.deals d
    JOIN public.deal_investors di ON di.deal_id = d.id
    JOIN public.companies c ON c.id = d.company_id
    LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
    JOIN public.investors i ON i.id = coalesce(vh.investor_id, di.investor_id)
   WHERE d.status = 'published' AND d.date_announced IS NOT NULL
   ORDER BY d.id, coalesce(vh.investor_id, di.investor_id), (di.role = 'lead') DESC;
  -- One row per published round.
  CREATE TEMP TABLE _d ON COMMIT DROP AS
  SELECT d.id AS deal_id, d.company_id, d.date_announced, extract(year FROM d.date_announced)::int AS yr,
         public.deal_stage_norm(d.stage) AS stage, d.instrument, d.amount_usd, coalesce(c.sectors, '{}') AS sectors, c.hq_country AS country
    FROM public.deals d JOIN public.companies c ON c.id = d.company_id
   WHERE d.status = 'published' AND d.date_announced IS NOT NULL;

  DELETE FROM public.market_patterns;

  INSERT INTO public.market_patterns (key, result)
  SELECT 'lead_follower', jsonb_build_object('rows', coalesce(jsonb_agg(x ORDER BY (x->>'times')::int DESC, x->>'lead'), '[]'::jsonb))
    FROM (SELECT jsonb_build_object('lead', a.name, 'lead_slug', a.slug, 'follower', b.name, 'follower_slug', b.slug,
                 'times', r.led_other_joined, 'last_on', r.last_on) AS x
            FROM public.investor_relationships r JOIN public.investors a ON a.id = r.investor_id JOIN public.investors b ON b.id = r.other_id
           WHERE r.led_other_joined >= 2 ORDER BY r.led_other_joined DESC, r.last_on DESC LIMIT 60) t;

  INSERT INTO public.market_patterns (key, result)
  WITH x AS (SELECT DISTINCT deal_id, investor_id, date_announced FROM _r),
  t AS (
    SELECT a.investor_id AS a, b.investor_id AS b, c.investor_id AS c, count(*) AS n, max(a.date_announced) AS last_on
      FROM x a JOIN x b ON b.deal_id = a.deal_id AND b.investor_id > a.investor_id
               JOIN x c ON c.deal_id = a.deal_id AND c.investor_id > b.investor_id
     GROUP BY 1, 2, 3 HAVING count(*) >= 2 ORDER BY count(*) DESC, max(a.date_announced) DESC LIMIT 30)
  SELECT 'syndicates', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object(
           'members', (SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug) ORDER BY i.name) FROM public.investors i WHERE i.id IN (t.a, t.b, t.c)),
           'rounds', t.n, 'last_on', t.last_on) ORDER BY t.n DESC, t.last_on DESC), '[]'::jsonb))
    FROM t;

  INSERT INTO public.market_patterns (key, result)
  WITH first_seed AS (
    SELECT DISTINCT ON (cr.company_id) cr.company_id, cr.date_announced, c.hq_country AS country
      FROM public.company_rounds cr JOIN public.companies c ON c.id = cr.company_id
     WHERE cr.stage IN ('Pre-Seed', 'Seed') ORDER BY cr.company_id, cr.round_no),
  grad AS (
    SELECT f.company_id, f.country, f.date_announced,
           (SELECT min(cr.date_announced) FROM public.company_rounds cr
             WHERE cr.company_id = f.company_id AND cr.date_announced > f.date_announced
               AND cr.stage IN ('Series A', 'Series B', 'Series C', 'Series D+', 'Growth')) AS a_on
      FROM first_seed f WHERE f.date_announced >= '2015-01-01' AND f.date_announced <= current_date - 730)
  SELECT 'graduation', jsonb_build_object(
    'all', (SELECT jsonb_build_object('n', count(*), 'graduated', count(a_on),
              'median_months', round((percentile_cont(0.5) WITHIN GROUP (ORDER BY (a_on - date_announced) / 30.44))::numeric, 1)) FROM grad),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object('country', country, 'n', n, 'graduated', g, 'median_months', m) ORDER BY n DESC)
      FROM (SELECT country, count(*) n, count(a_on) g,
                   round((percentile_cont(0.5) WITHIN GROUP (ORDER BY (a_on - date_announced) / 30.44))::numeric, 1) m
              FROM grad WHERE country IS NOT NULL GROUP BY country) y), '[]'::jsonb));

  INSERT INTO public.market_patterns (key, result)
  WITH l AS (
    SELECT r.company_country AS country, s AS sector, r.stage, r.investor_id, count(*) AS n
      FROM _r r, unnest(r.sectors) s
     WHERE r.led AND r.stage IN ('Seed', 'Series A') AND r.company_country IS NOT NULL AND r.date_announced >= current_date - 1826
     GROUP BY 1, 2, 3, 4),
  cell AS (
    SELECT r.company_country AS country, s AS sector, r.stage, count(DISTINCT r.deal_id) AS rounds
      FROM _r r, unnest(r.sectors) s
     WHERE r.led AND r.stage IN ('Seed', 'Series A') AND r.company_country IS NOT NULL AND r.date_announced >= current_date - 1826
     GROUP BY 1, 2, 3 HAVING count(DISTINCT r.deal_id) >= 3)
  SELECT 'lead_market', jsonb_build_object('since', current_date - 1826, 'rows', coalesce(jsonb_agg(jsonb_build_object(
           'country', cell.country, 'sector', cell.sector, 'stage', cell.stage, 'rounds', cell.rounds,
           'leads', (SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'rounds', l.n) ORDER BY l.n DESC, i.name)
                       FROM (SELECT * FROM l WHERE l.country = cell.country AND l.sector = cell.sector AND l.stage = cell.stage ORDER BY l.n DESC LIMIT 5) l
                       JOIN public.investors i ON i.id = l.investor_id))
           ORDER BY cell.rounds DESC), '[]'::jsonb))
    FROM cell;

  INSERT INTO public.market_patterns (key, result)
  WITH x AS (
    SELECT DISTINCT ON (deal_id) deal_id, company_country AS country, yr,
           bool_or(company_country = investor_country) OVER (PARTITION BY deal_id) AS local_lead
      FROM _r WHERE led AND company_country IS NOT NULL AND investor_country IS NOT NULL)
  SELECT 'local_foreign', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object('country', country, 'year', yr, 'local', lo, 'foreign', fo) ORDER BY country, yr), '[]'::jsonb))
    FROM (SELECT country, yr, count(*) FILTER (WHERE local_lead) lo, count(*) FILTER (WHERE NOT local_lead) fo FROM x GROUP BY 1, 2) y;

  INSERT INTO public.market_patterns (key, result)
  WITH a AS (
    SELECT investor_id,
           count(DISTINCT deal_id) FILTER (WHERE date_announced > current_date - 90) AS r90,
           count(DISTINCT deal_id) FILTER (WHERE date_announced <= current_date - 90 AND date_announced > current_date - 455) AS r_prev,
           min(date_announced) AS first_on
      FROM _r GROUP BY investor_id)
  SELECT 'momentum', jsonb_build_object(
    'speeding_up', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'r90', a.r90, 'quarterly_before', round(a.r_prev / 4.0, 1)) ORDER BY a.r90 DESC)
       FROM a JOIN public.investors i ON i.id = a.investor_id WHERE a.r90 >= 2 AND a.r90 > 1.5 * (a.r_prev / 4.0) AND a.first_on <= current_date - 90 LIMIT 20), '[]'::jsonb),
    'going_quiet', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'quarterly_before', round(a.r_prev / 4.0, 1)) ORDER BY a.r_prev DESC)
       FROM a JOIN public.investors i ON i.id = a.investor_id WHERE a.r90 = 0 AND a.r_prev >= 4 LIMIT 20), '[]'::jsonb),
    'new_names', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'r90', a.r90, 'first_on', a.first_on) ORDER BY a.first_on DESC)
       FROM a JOIN public.investors i ON i.id = a.investor_id WHERE a.first_on > current_date - 90 LIMIT 30), '[]'::jsonb));

  INSERT INTO public.market_patterns (key, result)
  SELECT 'fund_cycle', jsonb_build_object('rows', coalesce(jsonb_agg(x ORDER BY x->>'announced_on' DESC), '[]'::jsonb))
    FROM (SELECT jsonb_build_object('name', i.name, 'slug', i.slug, 'fund', f.title, 'amount_usd', f.amount_usd, 'announced_on', f.announced_on, 'url', f.url,
                 'rounds_since', (SELECT count(DISTINCT r.deal_id) FROM _r r WHERE r.investor_id = coalesce(vh.investor_id, f.investor_id) AND r.date_announced >= f.announced_on)) AS x
            FROM public.fund_news f JOIN public.investors i ON i.id = f.investor_id
            LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = f.investor_id
           WHERE f.announced_on >= current_date - 1095 ORDER BY f.announced_on DESC LIMIT 60) t;

  INSERT INTO public.market_patterns (key, result)
  SELECT 'round_sizes', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object('stage', stage, 'year', yr, 'rounds', n, 'sized', s,
           'p25', p25, 'median', med, 'p75', p75) ORDER BY stage, yr), '[]'::jsonb))
    FROM (SELECT stage, yr, count(*) n, count(amount_usd) s,
                 percentile_cont(0.25) WITHIN GROUP (ORDER BY amount_usd) p25, percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd) med,
                 percentile_cont(0.75) WITHIN GROUP (ORDER BY amount_usd) p75
            FROM _d WHERE stage IS NOT NULL GROUP BY 1, 2) y;

  INSERT INTO public.market_patterns (key, result)
  WITH pairs AS (
    SELECT cr.company_id, cr.months_since_prev AS m, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors
      FROM public.company_rounds cr JOIN public.company_rounds p ON p.company_id = cr.company_id AND p.round_no = cr.round_no - 1
      JOIN public.companies c ON c.id = cr.company_id
     WHERE cr.stage = 'Series A' AND p.stage IN ('Pre-Seed', 'Seed') AND cr.months_since_prev IS NOT NULL)
  SELECT 'time_between', jsonb_build_object(
    'all', (SELECT jsonb_build_object('n', count(*), 'median_months', round((percentile_cont(0.5) WITHIN GROUP (ORDER BY m))::numeric, 1)) FROM pairs),
    'by_sector', coalesce((SELECT jsonb_agg(jsonb_build_object('sector', s, 'n', n, 'median_months', med) ORDER BY n DESC)
       FROM (SELECT s, count(*) n, round((percentile_cont(0.5) WITHIN GROUP (ORDER BY m))::numeric, 1) med FROM pairs, unnest(sectors) s GROUP BY s) y), '[]'::jsonb),
    'by_country', coalesce((SELECT jsonb_agg(jsonb_build_object('country', country, 'n', n, 'median_months', med) ORDER BY n DESC)
       FROM (SELECT country, count(*) n, round((percentile_cont(0.5) WITHIN GROUP (ORDER BY m))::numeric, 1) med FROM pairs WHERE country IS NOT NULL GROUP BY country) y), '[]'::jsonb));

  INSERT INTO public.market_patterns (key, result)
  SELECT 'instruments', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object('year', yr, 'rounds', n, 'debt', debt, 'grant', grant_n, 'equity', eq, 'unknown', unk) ORDER BY yr), '[]'::jsonb))
    FROM (SELECT yr, count(*) n, count(*) FILTER (WHERE instrument IN ('Venture debt', 'Bond', 'Securitisation', 'Commercial paper')) debt,
                 count(*) FILTER (WHERE instrument = 'Grant') grant_n, count(*) FILTER (WHERE instrument IN ('Equity', 'SAFE', 'Convertible note')) eq,
                 count(*) FILTER (WHERE instrument IS NULL) unk
            FROM _d GROUP BY yr) y;

  -- Our founders raising (anonymous totals; a sector shows only with ≥ 5 founders) next to
  -- investors who joined a round in that sector in the last 12 months.
  INSERT INTO public.market_patterns (key, result)
  WITH demand AS (
    SELECT lower(trim(fp.sector)) AS sector, min(trim(fp.sector)) AS label, count(*) AS founders
      FROM public.founder_profiles fp WHERE nullif(trim(fp.sector), '') IS NOT NULL GROUP BY 1 HAVING count(*) >= 5),
  supply AS (
    SELECT lower(s) AS sector, count(DISTINCT investor_id) AS investors, count(DISTINCT deal_id) AS rounds
      FROM _r, unnest(sectors) s WHERE date_announced > current_date - 365 GROUP BY 1)
  SELECT 'demand_supply', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object('sector', d.label, 'founders', d.founders,
           'investors', coalesce(s.investors, 0), 'rounds', coalesce(s.rounds, 0)) ORDER BY d.founders DESC), '[]'::jsonb))
    FROM demand d LEFT JOIN supply s ON s.sector = d.sector;

  -- Monthly snapshots: months over for 30+ days, from December 2026, written once.
  INSERT INTO public.market_snapshots (month, country, sector, stage, rounds, sized, usd)
  SELECT date_trunc('month', d.date_announced)::date, coalesce(d.country, '??'), coalesce(s, 'Unknown'), coalesce(d.stage, 'Not stated'),
         count(*), count(d.amount_usd), coalesce(sum(d.amount_usd), 0)
    FROM _d d LEFT JOIN LATERAL unnest(CASE WHEN cardinality(d.sectors) = 0 THEN ARRAY[NULL::text] ELSE d.sectors END) s ON true
   WHERE d.date_announced >= '2026-12-01' AND date_trunc('month', d.date_announced) < date_trunc('month', current_date - 30)
     AND NOT EXISTS (SELECT 1 FROM public.market_snapshots m WHERE m.month = date_trunc('month', d.date_announced)::date)
   GROUP BY 1, 2, 3, 4;

  SELECT count(*) INTO _n FROM public.market_patterns;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.rebuild_market_patterns() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rebuild_market_patterns() TO service_role;

-- ── Reading ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.market_pattern(_key text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT jsonb_build_object('key', key, 'computed_at', computed_at, 'result', result) FROM public.market_patterns WHERE key = _key);
END $$;

-- ── Monthly report ───────────────────────────────────────────────────────────
-- Built from the round data for one month (live for the month before December 2026, the
-- frozen snapshot after); a person reads it and publishes it.
CREATE OR REPLACE FUNCTION public.admin_draft_report(_month date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m date := date_trunc('month', _month)::date; b jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF m >= date_trunc('month', current_date)::date THEN RAISE EXCEPTION 'That month is not over yet'; END IF;
  IF EXISTS (SELECT 1 FROM public.market_reports WHERE month = m AND status = 'published') THEN RAISE EXCEPTION 'Already published'; END IF;
  WITH d AS (
    SELECT d.id, d.amount_usd, public.deal_stage_norm(d.stage) AS stage, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors, c.name AS company, c.slug
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND date_trunc('month', d.date_announced) = m),
  prev AS (SELECT count(*) n, sum(amount_usd) usd FROM public.deals WHERE status = 'published' AND date_trunc('month', date_announced) = (m - interval '1 month')),
  ly AS (SELECT count(*) n, sum(amount_usd) usd FROM public.deals WHERE status = 'published' AND date_trunc('month', date_announced) = (m - interval '1 year'))
  SELECT jsonb_build_object(
    'month', m,
    'rounds', (SELECT count(*) FROM d), 'sized', (SELECT count(amount_usd) FROM d), 'usd', (SELECT coalesce(sum(amount_usd), 0) FROM d),
    'previous_month', (SELECT jsonb_build_object('rounds', n, 'usd', coalesce(usd, 0)) FROM prev),
    'same_month_last_year', (SELECT jsonb_build_object('rounds', n, 'usd', coalesce(usd, 0)) FROM ly),
    'by_country', coalesce((SELECT jsonb_agg(jsonb_build_object('country', country, 'rounds', n, 'usd', usd) ORDER BY n DESC) FROM
                  (SELECT country, count(*) n, coalesce(sum(amount_usd), 0) usd FROM d WHERE country IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 8) x), '[]'::jsonb),
    'by_sector', coalesce((SELECT jsonb_agg(jsonb_build_object('sector', s, 'rounds', n, 'usd', usd) ORDER BY n DESC) FROM
                  (SELECT s, count(*) n, coalesce(sum(amount_usd), 0) usd FROM d, unnest(d.sectors) s GROUP BY 1 ORDER BY 2 DESC LIMIT 8) x), '[]'::jsonb),
    'by_stage', coalesce((SELECT jsonb_agg(jsonb_build_object('stage', stage, 'rounds', n) ORDER BY n DESC) FROM
                  (SELECT coalesce(stage, 'Not stated') stage, count(*) n FROM d GROUP BY 1) x), '[]'::jsonb),
    'largest', coalesce((SELECT jsonb_agg(jsonb_build_object('company', company, 'slug', slug, 'usd', amount_usd, 'stage', stage) ORDER BY amount_usd DESC) FROM
                  (SELECT * FROM d WHERE amount_usd IS NOT NULL ORDER BY amount_usd DESC LIMIT 5) x), '[]'::jsonb),
    'top_leads', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'rounds', n) ORDER BY n DESC) FROM
                  (SELECT di.investor_id, count(*) n FROM public.deal_investors di JOIN d ON d.id = di.deal_id WHERE di.role = 'lead' GROUP BY 1 ORDER BY 2 DESC LIMIT 5) x
                  JOIN public.investors i ON i.id = x.investor_id), '[]'::jsonb),
    'new_funds', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'fund', f.title, 'usd', f.amount_usd, 'url', f.url))
                  FROM public.fund_news f JOIN public.investors i ON i.id = f.investor_id WHERE date_trunc('month', f.announced_on) = m), '[]'::jsonb)
  ) INTO b;
  INSERT INTO public.market_reports (month, status, body) VALUES (m, 'draft', b)
  ON CONFLICT (month) DO UPDATE SET body = excluded.body, created_at = now();
  RETURN b;
END $$;

CREATE OR REPLACE FUNCTION public.admin_publish_report(_month date, _note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  UPDATE public.market_reports SET status = 'published', note = left(nullif(trim(_note), ''), 2000), approved_by = auth.uid(), approved_at = now()
   WHERE month = date_trunc('month', _month)::date AND status = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'No draft for that month'; END IF;
END $$;

-- Drafts for admins; published reports for graph viewers.
CREATE OR REPLACE FUNCTION public.market_report_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
  IF NOT (public.can_view_graph() OR _admin) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('month', month, 'status', status, 'rounds', body->'rounds', 'usd', body->'usd',
           'note', note, 'approved_at', approved_at, 'body', body) ORDER BY month DESC)
    FROM public.market_reports WHERE status = 'published' OR _admin), '[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.market_pattern(text), public.admin_draft_report(date), public.admin_publish_report(date, text), public.market_report_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_pattern(text), public.admin_draft_report(date), public.admin_publish_report(date, text), public.market_report_list() TO authenticated;

SELECT public.rebuild_market_patterns();

DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'investor-analytics-nightly') THEN PERFORM cron.unschedule('investor-analytics-nightly'); END IF;
  PERFORM cron.schedule('investor-analytics-nightly', '41 1 * * *',
    $job$SELECT public.rebuild_investor_analytics(); SELECT public.rebuild_market_patterns();$job$);
END
$outer$;
