-- ── Market › Co-investors: who would I be in a round with? (docs/MARKET_VISUAL_PLAN.md, Tab 3) ──
-- market_coinvestors(fund, filters): one fund's partners in startup rounds matching the shared
-- filters (country/region, sector, stage, instrument, amount; dates, exits, sorting and the
-- investor filter are ignored: the fund is the picker). With no fund given it uses the fund
-- the signed-in investor has claimed, else returns the busiest funds to pick from. Fund
-- vehicles count as their fund. Roles are as the article states them. All our years count
-- (a partnership is durable); "new partners" are this calendar year's.

CREATE OR REPLACE FUNCTION public.market_coinvestors(_fund text DEFAULT NULL, _filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f jsonb := public.market_clean_filters(coalesce(_filters, '{}'::jsonb)) - 'from' - 'to' - 'exits' - 'sort' - 'investor' - 'lead_only';
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
  y0 date := date_trunc('year', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  own uuid; fund uuid; out jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see the market' USING ERRCODE = '42501'; END IF;
  -- The fund this person has claimed (investors.claimed_by is set when a claim is approved).
  SELECT coalesce(vh.investor_id, i.id) INTO own
    FROM public.investors i LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = i.id
   WHERE auth.uid() IS NOT NULL AND i.claimed_by = auth.uid() ORDER BY i.name LIMIT 1;
  IF nullif(trim(coalesce(_fund, '')), '') IS NOT NULL THEN
    SELECT coalesce(vh.investor_id, i.id) INTO fund FROM public.investors i LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = i.id
     WHERE i.slug = trim(_fund) OR i.id::text = trim(_fund) LIMIT 1;
    IF fund IS NULL THEN RAISE EXCEPTION 'We don''t have that fund' USING ERRCODE = 'P0002'; END IF;
  ELSE
    fund := own;
  END IF;

  IF fund IS NULL THEN  -- nothing picked: the busiest funds in the space, to choose from
    RETURN jsonb_build_object('filters', f, 'fund', NULL, 'own', NULL, 'suggestions', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('name', name, 'slug', slug, 'rounds', n) ORDER BY n DESC, name), '[]'::jsonb) FROM (
        SELECT min(i.name) name, min(i.slug) slug, count(DISTINCT d.id) n
          FROM public.deals d JOIN public.companies c ON c.id = d.company_id
          JOIN public.deal_investors di ON di.deal_id = d.id LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
          JOIN public.investors i ON i.id = coalesce(vh.investor_id, di.investor_id)
         WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced > today - 730 AND public.market_deal_match(d, c, f)
         GROUP BY i.id ORDER BY count(DISTINCT d.id) DESC, min(i.name) LIMIT 12) s));
  END IF;

  WITH d AS (
    SELECT d.id, d.date_announced AS dt, d.amount_usd, public.market_stage_group(public.deal_stage_norm(d.stage)) AS sg,
           public.deal_stage_norm(d.stage) AS stage, c.name AS company, c.slug AS company_slug,
           EXISTS (SELECT 1 FROM public.deal_sources s WHERE s.deal_id = d.id AND s.extractor = 'v2') AS read_v2
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced IS NOT NULL AND d.date_announced <= today
       AND public.market_deal_match(d, c, f)),
  inv AS (  -- every investor in those rounds, vehicles folded, one row per round and fund (lead wins)
    SELECT DISTINCT ON (d.id, coalesce(vh.investor_id, di.investor_id)) d.id, coalesce(vh.investor_id, di.investor_id) AS who, di.role
      FROM d JOIN public.deal_investors di ON di.deal_id = d.id LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
     ORDER BY d.id, coalesce(vh.investor_id, di.investor_id), (di.role = 'lead') DESC),
  mine AS (SELECT d.*, inv.role AS my_role FROM d JOIN inv ON inv.id = d.id AND inv.who = fund),
  p AS (  -- partners in the fund's rounds
    SELECT m.id, m.dt, m.sg, m.my_role, m.company, inv.who, inv.role, i.name, i.slug, i.hq_country, coalesce(i.investor_type, 'unknown') AS type
      FROM mine m JOIN inv ON inv.id = m.id AND inv.who <> fund JOIN public.investors i ON i.id = inv.who),
  pc AS (SELECT who, min(name) name, min(slug) slug, min(hq_country) country, min(type) type, count(*) n,
                count(*) FILTER (WHERE my_role = 'lead') AS it_led, count(*) FILTER (WHERE role = 'lead') AS they_led,
                min(dt) first_dt, max(dt) last_dt
           FROM p GROUP BY who),
  repeat AS (SELECT who FROM pc WHERE n >= 2),
  years AS (SELECT y::int AS y FROM generate_series(2022, extract(year FROM today)::int) y),
  space_leads AS (  -- the space's lead → follower grid (last 24 months, not just this fund)
    SELECT l.who AS lead, o.who AS follower, count(*) n FROM inv l JOIN d ON d.id = l.id AND d.dt > today - 730
      JOIN inv o ON o.id = l.id AND o.who <> l.who AND o.role <> 'lead' WHERE l.role = 'lead' GROUP BY 1, 2),
  top_l AS (SELECT lead, sum(n) t FROM space_leads GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8),
  top_f AS (SELECT follower, sum(n) t FROM space_leads GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8)
  SELECT jsonb_build_object(
    'filters', f, 'today', today, 'year', extract(year FROM today)::int,
    'fund', (SELECT jsonb_build_object('id', i.id, 'name', i.name, 'slug', i.slug, 'country', i.hq_country, 'type', coalesce(i.investor_type, 'unknown'))
               FROM public.investors i WHERE i.id = fund),
    'own', (SELECT jsonb_build_object('name', i.name, 'slug', i.slug) FROM public.investors i WHERE i.id = own),
    'tiles', jsonb_build_object(
      'rounds', (SELECT count(*) FROM mine), 'led', (SELECT count(*) FROM mine WHERE my_role = 'lead'),
      'partners', (SELECT count(*) FROM pc), 'shared', (SELECT count(DISTINCT id) FROM p),
      'top', (SELECT jsonb_build_object('name', name, 'slug', slug, 'rounds', n) FROM pc ORDER BY n DESC, name LIMIT 1),
      'with_repeat', (SELECT count(DISTINCT p.id) FROM p JOIN repeat r ON r.who = p.who)),
    'network', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', who, 'name', name, 'slug', slug, 'country', country, 'type', type, 'rounds', n,
                  'it_led', it_led, 'they_led', they_led, 'first', first_dt, 'last', last_dt) ORDER BY n DESC, last_dt DESC, name), '[]'::jsonb)
                  FROM (SELECT * FROM pc ORDER BY n DESC, last_dt DESC, name LIMIT 15) x),
    'follows_its_leads', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', name, 'slug', slug, 'rounds', k) ORDER BY k DESC, name), '[]'::jsonb) FROM (
                            SELECT min(name) name, min(slug) slug, count(*) k FROM p WHERE my_role = 'lead' AND role <> 'lead' GROUP BY who ORDER BY 3 DESC, 1 LIMIT 8) x),
    'leads_it_follows', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', name, 'slug', slug, 'rounds', k) ORDER BY k DESC, name), '[]'::jsonb) FROM (
                           SELECT min(name) name, min(slug) slug, count(*) k FROM p WHERE my_role <> 'lead' AND role = 'lead' GROUP BY who ORDER BY 3 DESC, 1 LIMIT 8) x),
    'by_stage', (SELECT coalesce(jsonb_object_agg(sg, lst), '{}'::jsonb) FROM (
                   SELECT sg, jsonb_agg(jsonb_build_object('name', name, 'slug', slug, 'rounds', k) ORDER BY k DESC, name) lst FROM (
                     SELECT sg, min(name) name, min(slug) slug, count(*) k, row_number() OVER (PARTITION BY sg ORDER BY count(*) DESC, min(name)) rk
                       FROM p WHERE sg IN ('Seed', 'Series A', 'Series B+') GROUP BY sg, who) x WHERE rk <= 5 GROUP BY sg) y),
    'syndicate_size', (SELECT coalesce(jsonb_object_agg(b, k), '{}'::jsonb) FROM (
                         SELECT CASE WHEN c >= 5 THEN '5+' ELSE c::text END b, count(*) k FROM (
                           SELECT m.id, (SELECT count(*) FROM inv WHERE inv.id = m.id) c FROM mine m) z GROUP BY 1) s),
    'partner_base', (SELECT jsonb_agg(jsonb_build_object('year', years.y,
                       'african', (SELECT count(DISTINCT who) FROM p WHERE extract(year FROM dt)::int = years.y AND public.is_african_country(hq_country)),
                       'foreign', (SELECT count(DISTINCT who) FROM p WHERE extract(year FROM dt)::int = years.y AND hq_country IS NOT NULL AND NOT public.is_african_country(hq_country)),
                       'unknown', (SELECT count(DISTINCT who) FROM p WHERE extract(year FROM dt)::int = years.y AND hq_country IS NULL)) ORDER BY years.y) FROM years),
    'syndicates', (SELECT coalesce(jsonb_agg(jsonb_build_object('a', a.name, 'a_slug', a.slug, 'b', b.name, 'b_slug', b.slug, 'rounds', k) ORDER BY k DESC, a.name, b.name), '[]'::jsonb) FROM (
                     SELECT x.who wa, y.who wb, count(*) k FROM p x JOIN p y ON y.id = x.id AND y.who > x.who
                      GROUP BY 1, 2 HAVING count(*) >= 2 ORDER BY 3 DESC LIMIT 8) s
                     JOIN public.investors a ON a.id = s.wa JOIN public.investors b ON b.id = s.wb),
    'new_partners', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', pc.name, 'slug', pc.slug, 'first', pc.first_dt,
                        'company', (SELECT company FROM p WHERE p.who = pc.who ORDER BY dt LIMIT 1)) ORDER BY pc.first_dt DESC, pc.name), '[]'::jsonb)
                       FROM (SELECT * FROM pc WHERE first_dt >= y0 ORDER BY first_dt DESC LIMIT 10) pc),
    'grid', jsonb_build_object(
      'columns', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', i.slug, 'label', i.name) ORDER BY t.t DESC, t.follower), '[]'::jsonb)
                    FROM top_f t JOIN public.investors i ON i.id = t.follower),
      'rows', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug,
                  'cells', (SELECT jsonb_agg(coalesce((SELECT n FROM space_leads s WHERE s.lead = tl.lead AND s.follower = tf.follower), 0) ORDER BY tf.t DESC, tf.follower) FROM top_f tf))
                  ORDER BY tl.t DESC, tl.lead), '[]'::jsonb) FROM top_l tl JOIN public.investors i ON i.id = tl.lead)),
    'fill', jsonb_build_object('rounds', (SELECT count(*) FROM mine), 'stage', (SELECT count(*) FROM mine WHERE stage IS NOT NULL),
              'read_v2', (SELECT count(*) FROM mine WHERE read_v2), 'partners', (SELECT count(*) FROM pc),
              'base_known', (SELECT count(*) FROM pc WHERE country IS NOT NULL)))
  INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.market_coinvestors(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_coinvestors(text, jsonb) TO authenticated;
