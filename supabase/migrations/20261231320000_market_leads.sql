-- ── Market › Leads: who sets the terms in my space? (docs/MARKET_VISUAL_PLAN.md, Tab 2) ──
-- market_leads(filters): who led startup rounds for the shared filters (country/region,
-- sector, stage, instrument, amount, investor). A lead is a deal_investors row with role
-- 'lead' (the article said so); a fund's vehicles count as the fund (investor_vehicles).
-- Dates, exits and sorting are ignored like Pulse: the window is fixed (12 months for
-- rankings, all our years for "new" and "gone quiet"), exits are never rounds.

CREATE OR REPLACE FUNCTION public.market_stage_group(_stage text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN _stage IS NULL THEN 'Not stated'
    WHEN _stage = 'Pre-Seed' THEN 'Pre-Seed'
    WHEN _stage IN ('Seed', 'Pre-Series A') THEN 'Seed'
    WHEN _stage IN ('Series A', 'Pre-Series B') THEN 'Series A'
    WHEN _stage IN ('Series B', 'Pre-Series C', 'Series C', 'Series D+', 'Growth', 'IPO') THEN 'Series B+'
    ELSE 'Other' END
$$;

CREATE OR REPLACE FUNCTION public.market_leads(_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f jsonb := public.market_clean_filters(coalesce(_filters, '{}'::jsonb)) - 'from' - 'to' - 'exits' - 'sort';
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
  y0 date := date_trunc('year', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  q0 date := date_trunc('quarter', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  out jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see the market' USING ERRCODE = '42501'; END IF;
  WITH d AS (
    SELECT d.id, d.date_announced AS dt, d.amount_usd, public.deal_stage_norm(d.stage) AS stage,
           public.market_stage_group(public.deal_stage_norm(d.stage)) AS sg, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors,
           EXISTS (SELECT 1 FROM public.deal_sources s WHERE s.deal_id = d.id AND s.extractor = 'v2') AS read_v2
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced IS NOT NULL AND d.date_announced <= today
       AND public.market_deal_match(d, c, f)),
  l AS (  -- one row per round and leading fund (vehicles folded into their fund)
    SELECT DISTINCT ON (d.id, coalesce(vh.investor_id, di.investor_id)) d.*, coalesce(vh.investor_id, di.investor_id) AS inv
      FROM d JOIN public.deal_investors di ON di.deal_id = d.id AND di.role = 'lead'
      LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id),
  li AS (SELECT l.*, i.name, i.slug, i.hq_country AS inv_country, coalesce(i.investor_type, 'unknown') AS inv_type
           FROM l JOIN public.investors i ON i.id = l.inv),
  d12 AS (SELECT * FROM d WHERE dt > today - 365),
  dprev AS (SELECT * FROM d WHERE dt > today - 730 AND dt <= today - 365),
  l12 AS (SELECT * FROM li WHERE dt > today - 365),
  lprev AS (SELECT * FROM li WHERE dt > today - 730 AND dt <= today - 365),
  firsts AS (SELECT inv, min(dt) AS first_dt, max(dt) AS last_dt, count(*) AS n FROM li GROUP BY inv),
  quarters AS (SELECT q::date AS q FROM generate_series(q0 - interval '21 months', q0, interval '3 months') q),
  top AS (SELECT inv, min(name) AS name, min(slug) AS slug, min(inv_country) AS country, min(inv_type) AS type,
                 count(*) AS n, coalesce(sum(amount_usd), 0) AS usd
            FROM l12 GROUP BY inv ORDER BY count(*) DESC, coalesce(sum(amount_usd), 0) DESC, min(name) LIMIT 10),
  top_countries AS (SELECT country, count(*) n FROM l12 WHERE country IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8),
  top_sectors AS (SELECT min(s) AS sector, lower(s) AS k, count(*) n FROM l12, unnest(l12.sectors) s WHERE length(s) BETWEEN 2 AND 40 GROUP BY 2 ORDER BY 3 DESC, 2 LIMIT 8),
  slots12 AS (SELECT inv, count(*) n FROM l12 GROUP BY inv),
  years AS (SELECT y::int AS y FROM generate_series(2022, extract(year FROM today)::int) y)
  SELECT jsonb_build_object(
    'filters', f, 'today', today,
    'tiles', jsonb_build_object(
      'leads', (SELECT count(DISTINCT inv) FROM l12), 'leads_before', (SELECT count(DISTINCT inv) FROM lprev),
      'rounds', (SELECT count(*) FROM d12), 'rounds_before', (SELECT count(*) FROM dprev),
      'with_lead', (SELECT count(DISTINCT id) FROM l12), 'with_lead_before', (SELECT count(DISTINCT id) FROM lprev),
      'slots', (SELECT count(*) FROM l12),
      'top5_slots', (SELECT coalesce(sum(n), 0) FROM (SELECT n FROM slots12 ORDER BY n DESC LIMIT 5) t),
      'new_this_year', (SELECT count(*) FROM firsts WHERE first_dt >= y0),
      'year', extract(year FROM today)::int),
    'ranking', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.inv, 'name', t.name, 'slug', t.slug, 'country', t.country, 'type', t.type,
                   'rounds', t.n, 'usd', t.usd,
                   'stages', (SELECT jsonb_object_agg(sg, k) FROM (SELECT sg, count(*) k FROM l12 WHERE l12.inv = t.inv GROUP BY 1) s),
                   'pace', (SELECT jsonb_agg((SELECT count(*) FROM li WHERE li.inv = t.inv AND date_trunc('quarter', li.dt)::date = quarters.q) ORDER BY quarters.q) FROM quarters),
                   'first', (SELECT first_dt FROM firsts WHERE firsts.inv = t.inv))
                 ORDER BY t.n DESC, t.usd DESC, t.name), '[]'::jsonb) FROM top t),
    'per_stage', (SELECT coalesce(jsonb_object_agg(sg, lst), '{}'::jsonb) FROM (
                   SELECT sg, jsonb_agg(jsonb_build_object('name', name, 'slug', slug, 'rounds', n) ORDER BY n DESC, name) AS lst FROM (
                     SELECT sg, min(name) AS name, min(slug) AS slug, count(*) AS n, row_number() OVER (PARTITION BY sg ORDER BY count(*) DESC, min(name)) AS rk
                       FROM l12 WHERE sg IN ('Pre-Seed', 'Seed', 'Series A', 'Series B+') GROUP BY sg, inv) x
                    WHERE rk <= 5 GROUP BY sg) y),
    'by_type', (SELECT coalesce(jsonb_object_agg(inv_type, n), '{}'::jsonb) FROM (SELECT inv_type, count(*) n FROM l12 GROUP BY 1) t),
    'quarters', (SELECT jsonb_agg(jsonb_build_object('quarter', quarters.q,
                   'rounds', (SELECT count(*) FROM d WHERE date_trunc('quarter', d.dt)::date = quarters.q),
                   'with_lead', (SELECT count(DISTINCT id) FROM li WHERE date_trunc('quarter', li.dt)::date = quarters.q),
                   'lead', (SELECT coalesce(jsonb_object_agg(k, n), '{}'::jsonb) FROM (
                       SELECT k, count(*) n FROM (
                         SELECT li.id, CASE WHEN bool_or(public.is_african_country(li.inv_country)) THEN 'African lead'
                                            WHEN bool_or(li.inv_country IS NOT NULL) THEN 'Foreign lead' ELSE 'Lead base unknown' END AS k
                           FROM li WHERE date_trunc('quarter', li.dt)::date = quarters.q GROUP BY li.id) r GROUP BY k) z),
                   'new_leads', (SELECT count(*) FROM firsts WHERE date_trunc('quarter', first_dt)::date = quarters.q))
                 ORDER BY quarters.q) FROM quarters),
    'concentration', (SELECT jsonb_agg(jsonb_build_object('year', years.y,
                        'slots', (SELECT count(*) FROM li WHERE extract(year FROM li.dt)::int = years.y),
                        'leads', (SELECT count(DISTINCT inv) FROM li WHERE extract(year FROM li.dt)::int = years.y),
                        'top5', (SELECT coalesce(sum(n), 0) FROM (SELECT count(*) n FROM li WHERE extract(year FROM li.dt)::int = years.y
                                   GROUP BY inv ORDER BY count(*) DESC LIMIT 5) t)) ORDER BY years.y) FROM years),
    'sizes', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'slug', t.slug,
                 'amounts', (SELECT coalesce(jsonb_agg(amount_usd ORDER BY amount_usd), '[]'::jsonb) FROM li WHERE li.inv = t.inv AND li.dt > today - 730 AND amount_usd IS NOT NULL),
                 'median', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd) FROM li WHERE li.inv = t.inv AND li.dt > today - 730 AND amount_usd IS NOT NULL),
                 'led', (SELECT count(*) FROM li WHERE li.inv = t.inv AND li.dt > today - 730))
               ORDER BY t.n DESC, t.usd DESC, t.name), '[]'::jsonb) FROM (SELECT * FROM top LIMIT 8) t),
    'by_country', jsonb_build_object(
      'columns', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', tc.country, 'label', coalesce(rc.name, tc.country)) ORDER BY tc.n DESC, tc.country), '[]'::jsonb)
                    FROM top_countries tc LEFT JOIN public.ref_countries rc ON rc.iso2 = tc.country),
      'rows', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'slug', t.slug,
                  'cells', (SELECT jsonb_agg((SELECT count(*) FROM l12 WHERE l12.inv = t.inv AND l12.country = tc.country) ORDER BY tc.n DESC, tc.country) FROM top_countries tc))
                  ORDER BY t.n DESC, t.usd DESC, t.name), '[]'::jsonb) FROM top t)),
    'by_sector', jsonb_build_object(
      'columns', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', ts.sector, 'label', ts.sector) ORDER BY ts.n DESC, ts.k), '[]'::jsonb) FROM top_sectors ts),
      'rows', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'slug', t.slug,
                  'cells', (SELECT jsonb_agg((SELECT count(*) FROM l12 WHERE l12.inv = t.inv AND EXISTS (SELECT 1 FROM unnest(l12.sectors) s WHERE lower(s) = ts.k)) ORDER BY ts.n DESC, ts.k) FROM top_sectors ts))
                  ORDER BY t.n DESC, t.usd DESC, t.name), '[]'::jsonb) FROM top t)),
    'this_quarter', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', name, 'slug', slug, 'rounds', n) ORDER BY n DESC, name), '[]'::jsonb) FROM (
                       SELECT min(name) name, min(slug) slug, count(*) n FROM li WHERE dt >= q0 GROUP BY inv ORDER BY count(*) DESC, min(name) LIMIT 10) x),
    'new_leads', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'first', fi.first_dt, 'rounds', fi.n,
                     'company', (SELECT c.name FROM li JOIN public.deals dd ON dd.id = li.id JOIN public.companies c ON c.id = dd.company_id
                                  WHERE li.inv = fi.inv ORDER BY li.dt LIMIT 1)) ORDER BY fi.first_dt DESC, i.name), '[]'::jsonb)
                    FROM (SELECT * FROM firsts WHERE first_dt >= today - 365 ORDER BY first_dt DESC LIMIT 10) fi JOIN public.investors i ON i.id = fi.inv),
    'gone_quiet', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'last', fi.last_dt, 'rounds', fi.n) ORDER BY fi.n DESC, fi.last_dt DESC, i.name), '[]'::jsonb)
                     FROM (SELECT * FROM firsts WHERE last_dt <= today - 365 AND n >= 2 ORDER BY n DESC, last_dt DESC LIMIT 10) fi JOIN public.investors i ON i.id = fi.inv),
    'fill', jsonb_build_object(
      'rounds', (SELECT count(*) FROM d12), 'stage', (SELECT count(*) FROM d12 WHERE stage IS NOT NULL), 'read_v2', (SELECT count(*) FROM d12 WHERE read_v2),
      'led_rounds', (SELECT count(DISTINCT id) FROM l12), 'led_stage', (SELECT count(DISTINCT id) FROM l12 WHERE stage IS NOT NULL),
      'led_read_v2', (SELECT count(DISTINCT id) FROM l12 WHERE read_v2),
      'slots', (SELECT count(*) FROM l12), 'typed', (SELECT count(*) FROM l12 WHERE inv_type <> 'unknown'),
      'base_known', (SELECT count(DISTINCT id) FROM l12 WHERE inv_country IS NOT NULL)))
  INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.market_leads(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_leads(jsonb) TO authenticated;
