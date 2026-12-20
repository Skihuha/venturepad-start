-- ── Market for investors: two views the redesign needs (docs/MARKET_VISUAL_PLAN.md §9) ──
-- market_pulse_stages(filters): startup rounds per month for 24 months, split by stage group
--   (Pre-Seed / Seed / Series A / Series B+ / Other / Not stated), rounds and dollars, for the
--   "Funding trends" main chart. Same filters as market_pulse (dates, exits, sort ignored).
-- market_coinvest_overview(filters): who invests together across the market, before anyone
--   picks a fund: last 24 months of startup rounds, fund vehicles folded into their fund.
--   Tiles, investors per round, the pairs that most often invest together, the funds with
--   the most partners, and the lead → follower grid (top 8 × 8).

CREATE OR REPLACE FUNCTION public.market_pulse_stages(_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f jsonb := public.market_clean_filters(coalesce(_filters, '{}'::jsonb)) - 'from' - 'to' - 'exits' - 'sort';
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
  m0 date := date_trunc('month', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  out jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see the market' USING ERRCODE = '42501'; END IF;
  WITH r AS (
    SELECT date_trunc('month', d.date_announced)::date AS m, d.amount_usd,
           public.market_stage_group(public.deal_stage_norm(d.stage)) AS sg
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'startup'
       AND d.date_announced >= (m0 - interval '23 months')::date AND d.date_announced <= today
       AND public.market_deal_match(d, c, f)),
  months AS (SELECT m::date AS m FROM generate_series(m0 - interval '23 months', m0, interval '1 month') m)
  SELECT jsonb_build_object('filters', f, 'months', (
    SELECT jsonb_agg(jsonb_build_object('month', to_char(months.m, 'YYYY-MM'),
      'rounds', (SELECT coalesce(jsonb_object_agg(sg, n), '{}'::jsonb) FROM (SELECT sg, count(*) n FROM r WHERE r.m = months.m GROUP BY 1) x),
      'usd', (SELECT coalesce(jsonb_object_agg(sg, u), '{}'::jsonb) FROM (SELECT sg, sum(amount_usd) u FROM r WHERE r.m = months.m AND amount_usd IS NOT NULL GROUP BY 1) y))
      ORDER BY months.m) FROM months))
  INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.market_pulse_stages(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_pulse_stages(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.market_coinvest_overview(_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f jsonb := public.market_clean_filters(coalesce(_filters, '{}'::jsonb)) - 'from' - 'to' - 'exits' - 'sort' - 'investor' - 'lead_only';
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
  out jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see the market' USING ERRCODE = '42501'; END IF;
  WITH d AS (
    SELECT d.id FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced > today - 730 AND d.date_announced <= today
       AND public.market_deal_match(d, c, f)),
  inv AS (
    SELECT DISTINCT ON (d.id, coalesce(vh.investor_id, di.investor_id)) d.id, coalesce(vh.investor_id, di.investor_id) AS who, di.role
      FROM d JOIN public.deal_investors di ON di.deal_id = d.id LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
     ORDER BY d.id, coalesce(vh.investor_id, di.investor_id), (di.role = 'lead') DESC),
  per AS (SELECT d.id, (SELECT count(*) FROM inv WHERE inv.id = d.id) AS k FROM d),
  pairs AS (SELECT x.who wa, y.who wb, count(*) n FROM inv x JOIN inv y ON y.id = x.id AND y.who > x.who GROUP BY 1, 2),
  partners AS (SELECT who, count(DISTINCT other) np, count(DISTINCT id) nr FROM (
                 SELECT x.who, y.who other, x.id FROM inv x JOIN inv y ON y.id = x.id AND y.who <> x.who) z GROUP BY 1),
  space_leads AS (
    SELECT l.who AS lead, o.who AS follower, count(*) n FROM inv l JOIN inv o ON o.id = l.id AND o.who <> l.who AND o.role <> 'lead'
     WHERE l.role = 'lead' GROUP BY 1, 2),
  top_l AS (SELECT lead, sum(n) t FROM space_leads GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8),
  top_f AS (SELECT follower, sum(n) t FROM space_leads GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8)
  SELECT jsonb_build_object(
    'filters', f, 'today', today,
    'tiles', jsonb_build_object(
      'rounds', (SELECT count(*) FROM d),
      'named', (SELECT count(*) FROM per WHERE k >= 1),
      'syndicated', (SELECT count(*) FROM per WHERE k >= 2),
      'funds', (SELECT count(DISTINCT who) FROM inv),
      'repeat_pairs', (SELECT count(*) FROM pairs WHERE n >= 2),
      'median_investors', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY k) FROM per WHERE k >= 1)),
    'syndicate_size', (SELECT coalesce(jsonb_object_agg(b, n), '{}'::jsonb) FROM (
                         SELECT CASE WHEN k >= 5 THEN '5+' ELSE k::text END b, count(*) n FROM per WHERE k >= 1 GROUP BY 1) s),
    'pairs', (SELECT coalesce(jsonb_agg(jsonb_build_object('a', a.name, 'a_slug', a.slug, 'b', b.name, 'b_slug', b.slug, 'rounds', n)
                ORDER BY n DESC, a.name, b.name), '[]'::jsonb) FROM (SELECT * FROM pairs WHERE n >= 2 ORDER BY n DESC LIMIT 10) s
                JOIN public.investors a ON a.id = s.wa JOIN public.investors b ON b.id = s.wb),
    'connected', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'partners', np, 'rounds', nr)
                    ORDER BY np DESC, nr DESC, i.name), '[]'::jsonb) FROM (SELECT * FROM partners ORDER BY np DESC, nr DESC LIMIT 10) s
                    JOIN public.investors i ON i.id = s.who),
    'grid', jsonb_build_object(
      'columns', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', i.slug, 'label', i.name) ORDER BY t.t DESC, t.follower), '[]'::jsonb)
                    FROM top_f t JOIN public.investors i ON i.id = t.follower),
      'rows', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug,
                  'cells', (SELECT jsonb_agg(coalesce((SELECT n FROM space_leads s WHERE s.lead = tl.lead AND s.follower = tf.follower), 0) ORDER BY tf.t DESC, tf.follower) FROM top_f tf))
                  ORDER BY tl.t DESC, tl.lead), '[]'::jsonb) FROM top_l tl JOIN public.investors i ON i.id = tl.lead)))
  INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.market_coinvest_overview(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_coinvest_overview(jsonb) TO authenticated;
