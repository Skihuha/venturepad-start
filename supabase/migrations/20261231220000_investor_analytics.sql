-- ── Investor analytics (INVESTOR_DATA_PRODUCT_PLAN.md, phase 2) ────────────────
-- Rebuilt nightly from published rounds by rebuild_investor_analytics():
--   investor_relationships  one row per investor and co-investor: rounds together, first and
--                           last time, how often each led while the other joined, sectors
--                           and countries of those rounds, up to 10 of the rounds;
--   investor_stats          per investor per year: rounds, rounds led, round sizes joined
--                           (median and range with n), stage/sector/country mix, local vs
--                           foreign (investor HQ vs company HQ);
--   company_rounds          each company's rounds in order: number, months since the last,
--                           size step-up, which investors came back, who led;
--   investor_vehicles       "Novastar Ventures Fund II" → Novastar Ventures (fund vehicles
--                           rolled up to the firm; the firm's stats include them).
-- Read through investor_insights(id) and company_round_history(id), which check
-- can_view_graph() like the rounds themselves. Numbers always carry n; nothing is
-- extrapolated.

CREATE TABLE IF NOT EXISTS public.investor_vehicles (
  vehicle_id  uuid PRIMARY KEY REFERENCES public.investors(id) ON DELETE CASCADE,
  investor_id uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  label       text NOT NULL,
  CHECK (vehicle_id <> investor_id)
);
CREATE INDEX IF NOT EXISTS investor_vehicles_firm_idx ON public.investor_vehicles (investor_id);

CREATE TABLE IF NOT EXISTS public.investor_relationships (
  investor_id   uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  other_id      uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  rounds        int  NOT NULL,
  led_other_joined int NOT NULL,      -- this investor led, the other joined
  other_led_joined int NOT NULL,      -- the other led, this investor joined
  first_on      date, last_on date,
  sectors       text[] NOT NULL DEFAULT '{}',
  countries     text[] NOT NULL DEFAULT '{}',
  deal_ids      uuid[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (investor_id, other_id)
);
CREATE INDEX IF NOT EXISTS investor_relationships_other_idx ON public.investor_relationships (other_id);

CREATE TABLE IF NOT EXISTS public.investor_stats (
  investor_id     uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  year            int  NOT NULL,
  rounds          int  NOT NULL,
  rounds_led      int  NOT NULL,
  sized_n         int  NOT NULL,     -- rounds with a known amount
  round_median_usd numeric, round_min_usd numeric, round_max_usd numeric,
  stages          jsonb NOT NULL DEFAULT '{}'::jsonb,
  sectors         jsonb NOT NULL DEFAULT '{}'::jsonb,
  countries       jsonb NOT NULL DEFAULT '{}'::jsonb,
  local_rounds    int NOT NULL DEFAULT 0,     -- company in the investor's HQ country
  foreign_rounds  int NOT NULL DEFAULT 0,     -- both known and different
  PRIMARY KEY (investor_id, year)
);

CREATE TABLE IF NOT EXISTS public.company_rounds (
  company_id   uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  deal_id      uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  round_no     int  NOT NULL,
  date_announced date,
  stage        text,
  amount_usd   numeric,
  months_since_prev numeric,
  step_up      numeric,                 -- amount / previous amount, both known
  lead_ids     uuid[] NOT NULL DEFAULT '{}',
  investor_ids uuid[] NOT NULL DEFAULT '{}',
  returning_ids uuid[] NOT NULL DEFAULT '{}',   -- in this round and an earlier one
  PRIMARY KEY (company_id, deal_id)
);
CREATE INDEX IF NOT EXISTS company_rounds_deal_idx ON public.company_rounds (deal_id);

ALTER TABLE public.investor_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_rounds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.investor_vehicles, public.investor_relationships, public.investor_stats, public.company_rounds FROM anon, authenticated;
GRANT ALL ON public.investor_vehicles, public.investor_relationships, public.investor_stats, public.company_rounds TO service_role;

-- "Novastar Ventures Fund II", "Partech Africa II", "Acme Fund 3 LP" → the firm's name. Only numbered
-- funds: a plain "X Fund" is often the firm's own name.
CREATE OR REPLACE FUNCTION public.vehicle_base_name(_name text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT nullif(trim(regexp_replace(_name,
    '\s*,?\s+((fund|fonds|opportunit(y|ies) fund)\s+)?([IVX]{1,5}|[0-9]{1,2})(\s+(lp|l\.p\.|scsp))?\s*$',
    '', 'i')), '')
$$;

CREATE OR REPLACE FUNCTION public.rebuild_investor_analytics()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v int; _r int; _s int; _c int;
BEGIN
  -- Fund vehicles: a name that is another investor's name plus a fund suffix.
  DELETE FROM public.investor_vehicles;
  INSERT INTO public.investor_vehicles (vehicle_id, investor_id, label)
  SELECT DISTINCT ON (v.id) v.id, f.id, v.name
    FROM public.investors v
    JOIN public.investors f ON f.name_norm = public.graph_norm(public.vehicle_base_name(v.name)) AND f.id <> v.id
   WHERE public.vehicle_base_name(v.name) IS NOT NULL AND public.vehicle_base_name(v.name) <> v.name
     AND length(public.vehicle_base_name(v.name)) >= 3
   ORDER BY v.id, f.created_at;
  GET DIAGNOSTICS _v = ROW_COUNT;

  -- Rounds as the firm sees them (a vehicle counts for its firm).
  CREATE TEMP TABLE _ri ON COMMIT DROP AS
  SELECT DISTINCT ON (d.id, coalesce(vh.investor_id, di.investor_id))
         d.id AS deal_id, d.company_id, d.date_announced, extract(year FROM d.date_announced)::int AS yr,
         public.deal_stage_norm(d.stage) AS stage, d.amount_usd,
         coalesce(vh.investor_id, di.investor_id) AS investor_id, di.role = 'lead' AS led,
         c.sectors, c.hq_country AS company_country, i.hq_country AS investor_country
    FROM public.deals d
    JOIN public.deal_investors di ON di.deal_id = d.id
    JOIN public.companies c ON c.id = d.company_id
    LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
    JOIN public.investors i ON i.id = coalesce(vh.investor_id, di.investor_id)
   WHERE d.status = 'published' AND d.date_announced IS NOT NULL
   ORDER BY d.id, coalesce(vh.investor_id, di.investor_id), (di.role = 'lead') DESC;

  DELETE FROM public.investor_relationships;
  INSERT INTO public.investor_relationships (investor_id, other_id, rounds, led_other_joined, other_led_joined, first_on, last_on, sectors, countries, deal_ids)
  WITH pairs AS (
    SELECT a.investor_id AS ai, b.investor_id AS bi, a.deal_id, a.date_announced, a.led AS al, b.led AS bl, a.sectors, a.company_country
      FROM _ri a JOIN _ri b ON b.deal_id = a.deal_id AND b.investor_id <> a.investor_id
  ), sec AS (
    SELECT ai, bi, array_agg(DISTINCT x) AS secs FROM pairs, unnest(pairs.sectors) x GROUP BY ai, bi
  )
  SELECT p.ai, p.bi, count(*), count(*) FILTER (WHERE p.al AND NOT p.bl), count(*) FILTER (WHERE p.bl AND NOT p.al),
         min(p.date_announced), max(p.date_announced), coalesce(sec.secs, '{}'),
         coalesce(array_agg(DISTINCT p.company_country) FILTER (WHERE p.company_country IS NOT NULL), '{}'),
         (array_agg(p.deal_id ORDER BY p.date_announced DESC))[1:10]
    FROM pairs p LEFT JOIN sec ON sec.ai = p.ai AND sec.bi = p.bi
   GROUP BY p.ai, p.bi, sec.secs;
  GET DIAGNOSTICS _r = ROW_COUNT;

  DELETE FROM public.investor_stats;
  INSERT INTO public.investor_stats (investor_id, year, rounds, rounds_led, sized_n, round_median_usd, round_min_usd, round_max_usd,
                                     stages, sectors, countries, local_rounds, foreign_rounds)
  SELECT r.investor_id, r.yr, count(*), count(*) FILTER (WHERE r.led),
         count(r.amount_usd), percentile_cont(0.5) WITHIN GROUP (ORDER BY r.amount_usd), min(r.amount_usd), max(r.amount_usd),
         coalesce((SELECT jsonb_object_agg(k, n) FROM (SELECT x.stage AS k, count(*) n FROM _ri x
                   WHERE x.investor_id = r.investor_id AND x.yr = r.yr AND x.stage IS NOT NULL GROUP BY 1) t), '{}'),
         coalesce((SELECT jsonb_object_agg(k, n) FROM (SELECT s AS k, count(*) n FROM _ri x, unnest(x.sectors) s
                   WHERE x.investor_id = r.investor_id AND x.yr = r.yr GROUP BY 1) t), '{}'),
         coalesce((SELECT jsonb_object_agg(k, n) FROM (SELECT x.company_country AS k, count(*) n FROM _ri x
                   WHERE x.investor_id = r.investor_id AND x.yr = r.yr AND x.company_country IS NOT NULL GROUP BY 1) t), '{}'),
         count(*) FILTER (WHERE r.company_country IS NOT NULL AND r.company_country = r.investor_country),
         count(*) FILTER (WHERE r.company_country IS NOT NULL AND r.investor_country IS NOT NULL AND r.company_country <> r.investor_country)
    FROM _ri r GROUP BY r.investor_id, r.yr;
  GET DIAGNOSTICS _s = ROW_COUNT;

  DELETE FROM public.company_rounds;
  INSERT INTO public.company_rounds (company_id, deal_id, round_no, date_announced, stage, amount_usd, months_since_prev, step_up,
                                     lead_ids, investor_ids, returning_ids)
  WITH r AS (
    SELECT d.company_id, d.id AS deal_id, d.date_announced, public.deal_stage_norm(d.stage) AS stage, d.amount_usd,
           coalesce((SELECT array_agg(DISTINCT x.investor_id) FROM _ri x WHERE x.deal_id = d.id AND x.led), '{}') AS lead_ids,
           coalesce((SELECT array_agg(DISTINCT x.investor_id) FROM _ri x WHERE x.deal_id = d.id), '{}') AS investor_ids,
           row_number() OVER (PARTITION BY d.company_id ORDER BY d.date_announced, d.created_at) AS n
      FROM public.deals d WHERE d.status = 'published' AND d.date_announced IS NOT NULL
  )
  SELECT r.company_id, r.deal_id, r.n, r.date_announced, r.stage, r.amount_usd,
         round((r.date_announced - p.date_announced) / 30.44, 1),
         CASE WHEN r.amount_usd > 0 AND p.amount_usd > 0 THEN round(r.amount_usd / p.amount_usd, 2) END,
         r.lead_ids, r.investor_ids,
         coalesce((SELECT array_agg(DISTINCT i) FROM unnest(r.investor_ids) i
                    WHERE EXISTS (SELECT 1 FROM r e WHERE e.company_id = r.company_id AND e.n < r.n AND i = ANY (e.investor_ids))), '{}')
    FROM r LEFT JOIN r p ON p.company_id = r.company_id AND p.n = r.n - 1;
  GET DIAGNOSTICS _c = ROW_COUNT;

  RETURN jsonb_build_object('vehicles', _v, 'relationships', _r, 'stats', _s, 'company_rounds', _c);
END $$;
REVOKE ALL ON FUNCTION public.rebuild_investor_analytics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rebuild_investor_analytics() TO service_role;

-- ── Reading ──────────────────────────────────────────────────────────────────
-- Everything about one investor that the rounds can show (its vehicles included).
CREATE OR REPLACE FUNCTION public.investor_insights(_investor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _firm uuid; r jsonb;
  _90 int; _365 int; _last date;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT coalesce((SELECT investor_id FROM public.investor_vehicles WHERE vehicle_id = _investor), _investor) INTO _firm;
  SELECT count(*) FILTER (WHERE cr.date_announced > current_date - 90), count(*) FILTER (WHERE cr.date_announced > current_date - 365), max(cr.date_announced)
    INTO _90, _365, _last
    FROM public.company_rounds cr WHERE _firm = ANY (cr.investor_ids);
  SELECT jsonb_build_object(
    'investor_id', _firm,
    'is_vehicle_of', CASE WHEN _firm <> _investor THEN (SELECT jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name) FROM public.investors i WHERE i.id = _firm) END,
    'vehicles', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'slug', i.slug, 'name', v.label) ORDER BY v.label)
                  FROM public.investor_vehicles v JOIN public.investors i ON i.id = v.vehicle_id WHERE v.investor_id = _firm), '[]'::jsonb),
    'status', CASE WHEN _365 = 0 THEN 'dormant' WHEN _90 > 0 AND _90 * 4 >= _365 * 0.5 THEN 'active' ELSE 'slowing' END,
    'rounds_90d', _90, 'rounds_12m', _365, 'last_round', _last,
    'per_year', coalesce((SELECT jsonb_agg(jsonb_build_object('year', s.year, 'rounds', s.rounds, 'led', s.rounds_led, 'sized_n', s.sized_n,
                    'median', s.round_median_usd, 'min', s.round_min_usd, 'max', s.round_max_usd,
                    'local', s.local_rounds, 'foreign', s.foreign_rounds) ORDER BY s.year)
                  FROM public.investor_stats s WHERE s.investor_id = _firm), '[]'::jsonb),
    'round_size', (SELECT jsonb_build_object('n', count(*), 'median', percentile_cont(0.5) WITHIN GROUP (ORDER BY cr.amount_usd),
                    'p25', percentile_cont(0.25) WITHIN GROUP (ORDER BY cr.amount_usd), 'p75', percentile_cont(0.75) WITHIN GROUP (ORDER BY cr.amount_usd))
                  FROM public.company_rounds cr WHERE _firm = ANY (cr.investor_ids) AND cr.amount_usd IS NOT NULL),
    'co_investors', coalesce((SELECT jsonb_agg(x ORDER BY (x->>'rounds')::int DESC, x->>'name') FROM (
                    SELECT jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'rounds', r.rounds, 'they_led', r.other_led_joined,
                           'you_led', r.led_other_joined, 'last_on', r.last_on) AS x
                      FROM public.investor_relationships r JOIN public.investors i ON i.id = r.other_id
                     WHERE r.investor_id = _firm ORDER BY r.rounds DESC, r.last_on DESC LIMIT 12) t), '[]'::jsonb),
    'follows', coalesce((SELECT jsonb_agg(x) FROM (
                    SELECT jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'times', r.other_led_joined) AS x
                      FROM public.investor_relationships r JOIN public.investors i ON i.id = r.other_id
                     WHERE r.investor_id = _firm AND r.other_led_joined > 0 ORDER BY r.other_led_joined DESC, r.last_on DESC LIMIT 8) t), '[]'::jsonb),
    'followed_by', coalesce((SELECT jsonb_agg(x) FROM (
                    SELECT jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'times', r.led_other_joined) AS x
                      FROM public.investor_relationships r JOIN public.investors i ON i.id = r.other_id
                     WHERE r.investor_id = _firm AND r.led_other_joined > 0 ORDER BY r.led_other_joined DESC, r.last_on DESC LIMIT 8) t), '[]'::jsonb),
    -- Companies it backed: did they raise again, how long after, who led, did it come back.
    'outcomes', coalesce((SELECT jsonb_agg(x ORDER BY x->>'first_on' DESC) FROM (
                    SELECT jsonb_build_object('company_id', c.id, 'slug', c.slug, 'name', c.name, 'first_on', b.date_announced, 'stage', b.stage,
                           'raised_again', nx.deal_id IS NOT NULL, 'months_after', nx.months_since_prev, 'next_stage', nx.stage,
                           'next_lead', (SELECT i.name FROM public.investors i WHERE i.id = nx.lead_ids[1]),
                           'came_back', _firm = ANY (coalesce(nx.investor_ids, '{}'))) AS x
                      FROM (SELECT DISTINCT ON (cr.company_id) cr.* FROM public.company_rounds cr WHERE _firm = ANY (cr.investor_ids)
                             ORDER BY cr.company_id, cr.round_no) b
                      JOIN public.companies c ON c.id = b.company_id
                      LEFT JOIN public.company_rounds nx ON nx.company_id = b.company_id AND nx.round_no = b.round_no + 1
                     ORDER BY b.date_announced DESC LIMIT 40) t), '[]'::jsonb),
    -- Of the seed-stage companies it backed since 2021 with 24 months to show, how many raised again within 24 months.
    'follow_on', (SELECT jsonb_build_object('n', count(*), 'raised', count(*) FILTER (WHERE nx.deal_id IS NOT NULL AND nx.months_since_prev <= 24))
                    FROM (SELECT DISTINCT ON (cr.company_id) cr.* FROM public.company_rounds cr WHERE _firm = ANY (cr.investor_ids)
                           ORDER BY cr.company_id, cr.round_no) b
                    LEFT JOIN public.company_rounds nx ON nx.company_id = b.company_id AND nx.round_no = b.round_no + 1
                   WHERE b.stage IN ('Pre-Seed', 'Seed') AND b.date_announced >= '2021-01-01' AND b.date_announced <= current_date - 730)
  ) INTO r;
  RETURN r;
END $$;

-- A company's rounds in order, with leads, others, sources and returning investors.
CREATE OR REPLACE FUNCTION public.company_round_history(_company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'rounds', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'deal_id', cr.deal_id, 'round_no', cr.round_no, 'date', cr.date_announced, 'stage', cr.stage, 'amount_usd', cr.amount_usd,
        'months_since_prev', cr.months_since_prev, 'step_up', cr.step_up,
        'leads', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name)), '[]'::jsonb) FROM public.investors i WHERE i.id = ANY (cr.lead_ids)),
        'others', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name)), '[]'::jsonb) FROM public.investors i
                    WHERE i.id = ANY (cr.investor_ids) AND NOT i.id = ANY (cr.lead_ids)),
        'returning', (SELECT coalesce(jsonb_agg(i.name), '[]'::jsonb) FROM public.investors i WHERE i.id = ANY (cr.returning_ids)),
        'sources', (SELECT coalesce(jsonb_agg(jsonb_build_object('url', s.url, 'site', s.site) ORDER BY s.first_seen), '[]'::jsonb)
                      FROM public.deal_sources s WHERE s.deal_id = cr.deal_id)) ORDER BY cr.round_no)
      FROM public.company_rounds cr WHERE cr.company_id = _company), '[]'::jsonb),
    'total_raised_usd', (SELECT sum(amount_usd) FROM public.company_rounds WHERE company_id = _company),
    'sized_rounds', (SELECT count(amount_usd) FROM public.company_rounds WHERE company_id = _company));
END $$;
REVOKE ALL ON FUNCTION public.investor_insights(uuid), public.company_round_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investor_insights(uuid), public.company_round_history(uuid) TO authenticated;

SELECT public.rebuild_investor_analytics();

-- Nightly with the graph edges.
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'investor-analytics-nightly') THEN PERFORM cron.unschedule('investor-analytics-nightly'); END IF;
  PERFORM cron.schedule('investor-analytics-nightly', '41 1 * * *', $job$SELECT public.rebuild_investor_analytics();$job$);
END
$outer$;
