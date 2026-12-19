-- ── Admin › Data quality (INVESTOR_DATA_PRODUCT_PLAN.md §4.4) ──────────────────
-- The numbers that say whether the deal data is good enough to sell:
--   * coverage of each field (lead, amount, stage, instrument, sector, country);
--   * startups funded per year next to a published count (coverage_benchmarks);
--   * how fresh new rounds are, how many old articles are re-read with extractor v2,
--     how many disagreements wait for a person;
--   * accuracy from a person checking random rounds against their source
--     (deal_accuracy_checks: admin_accuracy_sample / admin_accuracy_mark).

CREATE TABLE IF NOT EXISTS public.coverage_benchmarks (
  year       int  NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  source     text NOT NULL,
  startups   int  NOT NULL CHECK (startups > 0),
  url        text NOT NULL,
  PRIMARY KEY (year, source)
);
ALTER TABLE public.coverage_benchmarks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coverage_benchmarks FROM anon, authenticated;
GRANT ALL ON public.coverage_benchmarks TO service_role;

-- Disrupt Africa's yearly count of African tech startups that raised funding (its 2025
-- report lists every year from 2015).
INSERT INTO public.coverage_benchmarks (year, source, startups, url) VALUES
  (2015, 'Disrupt Africa', 125, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2016, 'Disrupt Africa', 146, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2017, 'Disrupt Africa', 159, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2018, 'Disrupt Africa', 210, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2019, 'Disrupt Africa', 311, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2020, 'Disrupt Africa', 397, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2021, 'Disrupt Africa', 564, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2022, 'Disrupt Africa', 633, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2023, 'Disrupt Africa', 406, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2024, 'Disrupt Africa', 200, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf'),
  (2025, 'Disrupt Africa', 178, 'https://disruptafrica.com/wp-content/uploads/2026/02/The-African-Tech-Startups-Funding-Report-2025.pdf')
ON CONFLICT (year, source) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.deal_accuracy_checks (
  deal_id    uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  field      text NOT NULL CHECK (field IN ('company', 'amount', 'round', 'date', 'lead', 'investors')),
  correct    boolean NOT NULL,
  note       text CHECK (note IS NULL OR length(note) <= 300),
  checked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deal_id, field, checked_at)
);
ALTER TABLE public.deal_accuracy_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deal_accuracy_checks FROM anon, authenticated;
GRANT ALL ON public.deal_accuracy_checks TO service_role;

CREATE OR REPLACE FUNCTION public.admin_data_quality()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  WITH d AS (
    SELECT d.id, d.amount_usd, d.stage, d.instrument, d.date_announced, d.date_precision, d.created_at, d.company_id,
           cardinality(coalesce(c.sectors, '{}')) > 0 AS has_sector, c.hq_country IS NOT NULL AS has_country,
           EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.role = 'lead') AS has_lead,
           EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id) AS has_investor,
           EXISTS (SELECT 1 FROM public.deal_sources s WHERE s.deal_id = d.id AND s.extractor = 'v2') AS read_v2
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published'
  )
  SELECT jsonb_build_object(
    'rounds', count(*),
    'with_lead', count(*) FILTER (WHERE has_lead),
    'with_investor', count(*) FILTER (WHERE has_investor),
    'with_amount', count(*) FILTER (WHERE amount_usd IS NOT NULL),
    'with_stage', count(*) FILTER (WHERE stage IS NOT NULL),
    'with_instrument', count(*) FILTER (WHERE instrument IS NOT NULL),
    'with_sector', count(*) FILTER (WHERE has_sector),
    'with_country', count(*) FILTER (WHERE has_country),
    'read_v2', count(*) FILTER (WHERE read_v2),
    'hours_to_data', (SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM x.created_at - x.date_announced::timestamptz) / 3600)::numeric, 1)
                        FROM d x WHERE x.date_precision = 'day' AND x.created_at > now() - interval '90 days' AND x.date_announced > current_date - 90),
    'unknown_roles', (SELECT count(*) FROM public.deal_investors WHERE role = 'unknown'),
    'review_open', (SELECT count(*) FROM public.deal_review WHERE status = 'open'),
    'investors_untyped', (SELECT count(*) FROM public.investors WHERE investor_type = 'unknown'),
    'per_year', (SELECT coalesce(jsonb_agg(jsonb_build_object('year', y.year, 'rounds', y.rounds, 'startups', y.startups,
                    'benchmark', b.startups, 'benchmark_source', b.source, 'benchmark_url', b.url) ORDER BY y.year), '[]'::jsonb)
                   FROM (SELECT extract(year FROM date_announced)::int AS year, count(*) AS rounds, count(DISTINCT company_id) AS startups
                           FROM d WHERE date_announced IS NOT NULL GROUP BY 1) y
                   LEFT JOIN public.coverage_benchmarks b ON b.year = y.year AND b.source = 'Disrupt Africa'),
    'accuracy', (SELECT coalesce(jsonb_object_agg(field, jsonb_build_object('checked', n, 'correct', ok)), '{}'::jsonb)
                   FROM (SELECT field, count(*) AS n, count(*) FILTER (WHERE correct) AS ok FROM public.deal_accuracy_checks
                          WHERE checked_at > now() - interval '28 days' GROUP BY field) a)
  ) INTO r FROM d;
  RETURN r;
END $$;

-- Rounds for a person to check against their source: random, published, not checked in 90 days.
CREATE OR REPLACE FUNCTION public.admin_accuracy_sample(_n int DEFAULT 10)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(x) FROM (
    SELECT d.id, c.name AS company, d.amount_usd, d.amount_original, d.currency, d.stage, d.date_announced, d.source_url,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'role', di.role, 'shared_lead', di.shared_lead) ORDER BY di.role, i.name), '[]'::jsonb)
              FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id) AS investors
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.source_url ~ '^https?://'
       AND NOT EXISTS (SELECT 1 FROM public.deal_accuracy_checks a WHERE a.deal_id = d.id AND a.checked_at > now() - interval '90 days')
     ORDER BY random() LIMIT least(greatest(_n, 1), 20)) x), '[]'::jsonb);
END $$;

-- _results: {"amount": true, "lead": false, ...}; _note optional.
CREATE OR REPLACE FUNCTION public.admin_accuracy_mark(_deal uuid, _results jsonb, _note text DEFAULT NULL)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k text; v jsonb; n int := 0; _now timestamptz := now();
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  FOR k, v IN SELECT * FROM jsonb_each(coalesce(_results, '{}'::jsonb)) LOOP
    CONTINUE WHEN k NOT IN ('company', 'amount', 'round', 'date', 'lead', 'investors') OR jsonb_typeof(v) <> 'boolean';
    INSERT INTO public.deal_accuracy_checks (deal_id, field, correct, note, checked_by, checked_at)
      VALUES (_deal, k, v::text::boolean, left(nullif(trim(_note), ''), 300), auth.uid(), _now);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.admin_data_quality(), public.admin_accuracy_sample(int), public.admin_accuracy_mark(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_data_quality(), public.admin_accuracy_sample(int), public.admin_accuracy_mark(uuid, jsonb, text) TO authenticated;
