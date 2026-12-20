-- ── Market visuals: the data behind the moving charts (docs/MARKET_VISUAL_PLAN.md §10) ──
-- market_visuals(filters), same filters as market_pulse (dates, exits, sort ignored), startup
-- rounds only:
--   weeks     52 weeks of rounds and dollars disclosed (the heartbeat line), Nairobi weeks
--   countries every country with a round in 12 months: rounds, dollars, rounds in the last 30
--             days (the map's pulse), for the Africa map
--   dots      every round of the last 12 months that published an amount (the size swarm):
--             id, company, amount, stage group, date, country; at most 600, largest kept
--   count_12m rounds in 12 months, with and without an amount (so the swarm says what it leaves out)

CREATE OR REPLACE FUNCTION public.market_visuals(_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f jsonb := public.market_clean_filters(coalesce(_filters, '{}'::jsonb)) - 'from' - 'to' - 'exits' - 'sort';
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
  w0 date := date_trunc('week', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  out jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see the market' USING ERRCODE = '42501'; END IF;
  WITH r AS (
    SELECT d.id, d.date_announced AS dt, d.amount_usd, c.name AS company, c.hq_country AS country,
           public.market_stage_group(public.deal_stage_norm(d.stage)) AS sg
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'startup'
       AND d.date_announced > today - 365 AND d.date_announced <= today
       AND public.market_deal_match(d, c, f)),
  weeks AS (SELECT w::date AS w FROM generate_series(w0 - interval '51 weeks', w0, interval '1 week') w)
  SELECT jsonb_build_object(
    'filters', f, 'today', today,
    'weeks', (SELECT jsonb_agg(jsonb_build_object('week', weeks.w,
                'rounds', (SELECT count(*) FROM r WHERE date_trunc('week', r.dt)::date = weeks.w),
                'usd', (SELECT coalesce(sum(amount_usd), 0) FROM r WHERE date_trunc('week', r.dt)::date = weeks.w)) ORDER BY weeks.w) FROM weeks),
    'countries', (SELECT coalesce(jsonb_agg(jsonb_build_object('country', x.country, 'name', coalesce(rc.name, x.country), 'rounds', x.n,
                    'usd', x.usd, 'recent', x.recent) ORDER BY x.n DESC), '[]'::jsonb)
                    FROM (SELECT country, count(*) n, coalesce(sum(amount_usd), 0) usd, count(*) FILTER (WHERE dt > today - 30) recent
                            FROM r WHERE country IS NOT NULL GROUP BY 1) x LEFT JOIN public.ref_countries rc ON rc.iso2 = x.country),
    'dots', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'company', company, 'amount_usd', amount_usd, 'stage', sg,
               'date', dt, 'country', country) ORDER BY amount_usd DESC), '[]'::jsonb)
               FROM (SELECT * FROM r WHERE amount_usd > 0 ORDER BY amount_usd DESC LIMIT 600) z),
    'count_12m', jsonb_build_object('rounds', (SELECT count(*) FROM r), 'sized', (SELECT count(*) FROM r WHERE amount_usd > 0)))
  INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.market_visuals(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_visuals(jsonb) TO authenticated;
