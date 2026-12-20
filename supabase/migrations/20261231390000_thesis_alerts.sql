-- ── Thesis alerts and "fits your thesis" on investor Home (December 2026) ─────
-- An investor's thesis (investor_profiles: sectors, stages, places, cheque size, in sign-up's
-- words) is read as deal terms by thesis_terms (the same mapping as lib/investor-home.ts;
-- frontend/src/test/thesis-terms.test.ts keeps the two lists equal). thesis_fit scores one
-- round against those terms and says why in plain words; Home (investor_fits) and the alert
-- email (data_alerts_due, kind 'thesis') both use it, so the list and the email always agree.
--   Fit = the round's sector is one of the thesis sectors (when the thesis names any) AND the
--   company's home country is in a thesis place (when it names any) AND its stage, stated or
--   estimated from size, is a thesis stage (a round with no stage is kept and says so).
--   Score (order only): sector 3, place 2, stated stage 2 / estimated 1, round at least the
--   smallest cheque 1, no lead named 1. The cheque line is arithmetic on the investor's own
--   numbers ("your cheque would be up to 25% of this $2M round"), never a prediction.
-- "Raised 12–24 months ago": companies in the thesis whose latest round is that old and whose
-- stage is the one before or at the thesis stages. Facts only (last round, date, who led);
-- next to it, how long companies in our records took between rounds (live quartiles).

-- ── Thesis words → deal words ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.thesis_sector_key(_s text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN k IN ('hardwareiot', 'socialenterprise', 'other', '') THEN NULL
    WHEN k IN ('agtech', 'agritech', 'agriculture', 'agrifood') THEN 'agritech'
    WHEN k IN ('climatecleantech', 'climateenergy', 'climatetech', 'cleantech', 'energy', 'climate', 'renewableenergy') THEN 'climate'
    WHEN k IN ('saasb2b', 'enterprisesaas', 'saas', 'b2bsaas', 'enterprise') THEN 'saas'
    WHEN k IN ('ecommerce', 'ecommerceretail') THEN 'ecommerce'
    WHEN k IN ('aidata', 'ai', 'artificialintelligence') THEN 'ai'
    WHEN k IN ('edtech', 'education') THEN 'edtech'
    WHEN k IN ('healthtech', 'health', 'healthcare') THEN 'healthtech'
    WHEN k IN ('mediaentertainment', 'media', 'entertainment') THEN 'media'
    ELSE k END
  FROM (SELECT lower(regexp_replace(coalesce(_s, ''), '[^a-zA-Z]', '', 'g')) AS k) x
$$;

/** Stage rank for "the stage before": Pre-Seed 1, Seed 2, Series A 3, Series B and later 4. */
CREATE OR REPLACE FUNCTION public.thesis_stage_rank(_stage text)
RETURNS int LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE public.market_stage_group(_stage) WHEN 'Pre-Seed' THEN 1 WHEN 'Seed' THEN 2 WHEN 'Series A' THEN 3 WHEN 'Series B+' THEN 4 END
$$;

CREATE OR REPLACE FUNCTION public.thesis_terms(_sectors jsonb, _stages jsonb, _geos jsonb, _min double precision, _max double precision)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  WITH sec AS (
    SELECT DISTINCT ON (public.thesis_sector_key(s)) s AS label, public.thesis_sector_key(s) AS k
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(_sectors) = 'array' THEN _sectors ELSE '[]' END) s
     WHERE public.thesis_sector_key(s) IS NOT NULL),
  stk AS (
    SELECT DISTINCT CASE s WHEN 'Idea Stage' THEN 'idea' WHEN 'MVP' THEN 'mvp' WHEN 'Seed' THEN 'seed' WHEN 'Series A+' THEN 'series_a' ELSE s END AS k
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(_stages) = 'array' THEN _stages ELSE '[]' END) s),
  stg AS (
    SELECT DISTINCT unnest(CASE k WHEN 'idea' THEN ARRAY['Pre-Seed'] WHEN 'mvp' THEN ARRAY['Pre-Seed'] WHEN 'seed' THEN ARRAY['Seed', 'Pre-Series A']
                                  WHEN 'series_a' THEN ARRAY['Series A', 'Pre-Series B', 'Series B', 'Pre-Series C', 'Series C', 'Series D+', 'Growth'] END) AS stage
      FROM stk),
  plc AS (
    SELECT DISTINCT ON (v) g AS label, v
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(_geos) = 'array' THEN _geos ELSE '[]' END) g
      JOIN (VALUES ('East Africa', 'EAST_AFRICA'), ('West Africa', 'WEST_AFRICA'), ('Southern Africa', 'SOUTHERN_AFRICA'), ('North Africa', 'NORTH_AFRICA'),
                   ('Central Africa', 'CENTRAL_AFRICA'), ('Nigeria', 'NG'), ('Kenya', 'KE'), ('Ghana', 'GH'), ('South Africa', 'ZA'), ('Ethiopia', 'ET'),
                   ('Uganda', 'UG'), ('Tanzania', 'TZ'), ('Rwanda', 'RW'), ('Senegal', 'SN'), ('Egypt', 'EG'), ('Morocco', 'MA'), ('Côte d''Ivoire', 'CI'),
                   ('Cameroon', 'CM'), ('Zimbabwe', 'ZW'), ('Mozambique', 'MZ'), ('Zambia', 'ZM')) m(label, v) ON m.label = g)
  SELECT jsonb_build_object(
    'sectors', coalesce((SELECT jsonb_agg(k) FROM sec), '[]'), 'sector_labels', coalesce((SELECT jsonb_agg(label) FROM sec), '[]'),
    'stages', coalesce((SELECT jsonb_agg(stage) FROM stg WHERE stage IS NOT NULL), '[]'),
    'stage_labels', coalesce((SELECT jsonb_agg(CASE k WHEN 'idea' THEN 'Idea' WHEN 'mvp' THEN 'MVP' WHEN 'seed' THEN 'Seed' ELSE 'Series A+' END ORDER BY k)
                               FROM stk WHERE k IN ('idea', 'mvp', 'seed', 'series_a')), '[]'),
    'rank_min', (SELECT min(public.thesis_stage_rank(stage)) FROM stg), 'rank_max', (SELECT max(public.thesis_stage_rank(stage)) FROM stg),
    'places', coalesce((SELECT jsonb_agg(v) FROM plc), '[]'), 'place_labels', coalesce((SELECT jsonb_agg(label) FROM plc), '[]'),
    'cheque_min', CASE WHEN _min > 0 THEN _min END, 'cheque_max', CASE WHEN _max > 0 THEN _max END)
$$;

-- ── One round against a thesis ───────────────────────────────────────────────
-- _next: the round is a company's latest, and the question is whether its NEXT round would be in
-- the thesis (its stage is the one before, or at, the thesis stages).
CREATE OR REPLACE FUNCTION public.thesis_fit(_t jsonb, _d public.deals, _c public.companies, _next boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  sec text; place text; st text; est boolean; r int; score int := 0; why text[] := '{}';
  no_lead boolean; share int; small boolean := false; amt numeric := _d.amount_usd;
  cmin numeric := (_t->>'cheque_min')::numeric; cmax numeric := (_t->>'cheque_max')::numeric;
BEGIN
  IF _t IS NULL OR (jsonb_array_length(coalesce(_t->'sectors', '[]')) = 0 AND jsonb_array_length(coalesce(_t->'places', '[]')) = 0) THEN RETURN NULL; END IF;
  IF jsonb_array_length(_t->'sectors') > 0 THEN
    SELECT s INTO sec FROM unnest(coalesce(_c.sectors, '{}')) s
     WHERE _t->'sectors' ? public.thesis_sector_key(s) LIMIT 1;
    IF sec IS NULL THEN RETURN NULL; END IF;
    score := score + 3; why := why || sec::text;
  END IF;
  IF jsonb_array_length(_t->'places') > 0 THEN
    SELECT v INTO place FROM jsonb_array_elements_text(_t->'places') v
     WHERE v = upper(coalesce(_c.hq_country, '')) OR public.market_region_has(v, _c.hq_country) LIMIT 1;
    IF place IS NULL THEN RETURN NULL; END IF;
    score := score + 2;
    why := why || coalesce((SELECT name FROM public.ref_countries WHERE iso2 = upper(_c.hq_country)), _c.hq_country);
  END IF;
  st := public.deal_stage_eff(_d.stage, _d.stage_est);
  est := public.deal_stage_norm(_d.stage) IS NULL AND _d.stage_est IS NOT NULL;
  IF jsonb_array_length(coalesce(_t->'stages', '[]')) > 0 AND st IS NOT NULL THEN
    IF _next THEN
      r := public.thesis_stage_rank(st);
      IF r IS NULL OR r < (_t->>'rank_min')::int - 1 OR r > (_t->>'rank_max')::int THEN RETURN NULL; END IF;
    ELSIF NOT (_t->'stages' ? st OR (st = 'Series B' AND _t->'stages' ? 'Series B')) THEN
      RETURN NULL;
    END IF;
    score := score + CASE WHEN est THEN 1 ELSE 2 END;
  END IF;
  why := why || (CASE WHEN st IS NULL THEN 'stage not stated' WHEN est THEN st || ' (estimated from size)' ELSE st END)::text;
  IF NOT _next AND amt > 0 AND cmax IS NOT NULL THEN
    IF cmin IS NOT NULL AND cmin > amt THEN
      small := true; why := why || 'smaller than your usual cheque'::text;
    ELSE
      share := least(100, round(least(cmax, amt) / amt * 100));
      score := score + 1;
      why := why || ('your cheque would be up to ' || share || '% of the round');
    END IF;
  END IF;
  no_lead := NOT EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = _d.id AND di.role = 'lead');
  IF NOT _next AND no_lead THEN score := score + 1; why := why || 'no lead named'::text; END IF;
  RETURN jsonb_build_object('score', score, 'sector', sec, 'place', place, 'stage', st, 'stage_estimated', est,
    'no_lead', no_lead, 'share', share, 'small', small, 'why', array_to_string(why, ' · '));
END $$;

-- ── Home: rounds that fit, and companies that raised 12–24 months ago ─────────
CREATE OR REPLACE FUNCTION public.investor_fits(_page integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid(); t jsonb; out jsonb; pg int := greatest(coalesce(_page, 0), 0);
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
BEGIN
  IF uid IS NULL OR NOT (public.has_role(uid, 'investor') OR public.has_role(uid, 'admin')) THEN
    RAISE EXCEPTION 'Rounds that fit a thesis are for investor accounts' USING ERRCODE = '42501';
  END IF;
  SELECT public.thesis_terms(p.target_sectors, p.target_stages, p.target_geographies, p.check_size_min_usd, p.check_size_max_usd) INTO t
    FROM public.investor_profiles p WHERE p.user_id = uid ORDER BY p.created_at DESC LIMIT 1;
  IF t IS NULL OR (jsonb_array_length(t->'sectors') = 0 AND jsonb_array_length(t->'places') = 0) THEN
    RETURN jsonb_build_object('has_thesis', false, 'thesis', t, 'today', today);
  END IF;
  WITH fits AS (
    SELECT d.id, c.name AS company, c.slug, c.hq_country AS country, d.amount_usd, d.date_announced AS dt, d.created_at,
           public.thesis_fit(t, d, c) AS fit,
           (SELECT string_agg(i.name, ', ' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
             WHERE di.deal_id = d.id AND di.role = 'lead') AS leads
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced > today - 30 AND d.date_announced <= today),
  ok AS (SELECT * FROM fits WHERE fit IS NOT NULL),
  latest AS (
    SELECT DISTINCT ON (d.company_id) d.id
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced IS NOT NULL AND d.date_announced <= today
       AND NOT EXISTS (SELECT 1 FROM public.deals e WHERE e.company_id = d.company_id AND e.status = 'published' AND e.scope = 'exit')
     ORDER BY d.company_id, d.date_announced DESC),
  again AS (
    SELECT x.id, c.name AS company, c.slug AS cslug, c.hq_country AS country, x.amount_usd, x.date_announced AS dt,
           public.thesis_fit(t, x, c, true) AS fit,
           (SELECT string_agg(i.name, ', ' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
             WHERE di.deal_id = x.id AND di.role = 'lead') AS leads
      FROM latest l JOIN public.deals x ON x.id = l.id JOIN public.companies c ON c.id = x.company_id
     WHERE x.date_announced <= today - 365 AND x.date_announced > today - 730),
  gaps AS (
    SELECT (dt - prev) / 30.4 AS m FROM (
      SELECT date_announced AS dt, lag(date_announced) OVER (PARTITION BY company_id ORDER BY date_announced) AS prev
        FROM public.deals WHERE status = 'published' AND scope = 'startup' AND date_announced IS NOT NULL) z
     WHERE prev IS NOT NULL AND dt - prev > 60)
  SELECT jsonb_build_object(
    'has_thesis', true, 'thesis', t, 'today', today, 'page', pg, 'page_size', 20,
    'total', (SELECT count(*) FROM ok),
    'this_week', (SELECT count(*) FROM ok WHERE dt > today - 7),
    'no_lead', (SELECT count(*) FROM ok WHERE (fit->>'no_lead')::boolean),
    'rounds', coalesce((SELECT jsonb_agg(x ORDER BY (x->'fit'->>'score')::int DESC, x->>'date' DESC, x->>'company') FROM (
        SELECT jsonb_build_object('id', id, 'company', company, 'slug', slug, 'country', country, 'amount_usd', amount_usd, 'date', dt,
                 'leads', leads, 'fit', fit) AS x
          FROM ok ORDER BY (fit->>'score')::int DESC, dt DESC, company OFFSET pg * 20 LIMIT 20) r), '[]'),
    'raised_before', coalesce((SELECT jsonb_agg(x) FROM (
        SELECT jsonb_build_object('id', id, 'company', company, 'slug', cslug, 'country', country, 'amount_usd', amount_usd, 'date', dt,
                 'months', round((today - dt) / 30.4), 'leads', leads, 'stage', fit->>'stage', 'stage_estimated', (fit->>'stage_estimated')::boolean) AS x
          FROM again WHERE fit IS NOT NULL ORDER BY (fit->>'score')::int DESC, amount_usd DESC NULLS LAST, dt DESC LIMIT 10) r), '[]'),
    'raised_before_total', (SELECT count(*) FROM again WHERE fit IS NOT NULL),
    'gap', (SELECT jsonb_build_object('pairs', count(*), 'p25', round(percentile_cont(0.25) WITHIN GROUP (ORDER BY m)::numeric),
                     'median', round(percentile_cont(0.5) WITHIN GROUP (ORDER BY m)::numeric), 'p75', round(percentile_cont(0.75) WITHIN GROUP (ORDER BY m)::numeric)) FROM gaps),
    'alert', (SELECT frequency FROM public.data_alerts WHERE user_id = uid AND kind = 'thesis'))
  INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.investor_fits(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investor_fits(integer) TO authenticated;

-- ── The alert: one per investor, daily or weekly, or off ─────────────────────
ALTER TABLE public.data_alerts DROP CONSTRAINT IF EXISTS data_alerts_kind_check;
ALTER TABLE public.data_alerts ADD CONSTRAINT data_alerts_kind_check CHECK (kind IN ('sector', 'country', 'investor', 'company', 'search', 'thesis'));

CREATE OR REPLACE FUNCTION public.thesis_alert_set(_frequency text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); t jsonb;
BEGIN
  IF uid IS NULL OR NOT (public.has_role(uid, 'investor') OR public.has_role(uid, 'admin')) THEN
    RAISE EXCEPTION 'Thesis alerts are for investor accounts' USING ERRCODE = '42501';
  END IF;
  IF _frequency IS NULL OR _frequency = 'off' THEN
    DELETE FROM public.data_alerts WHERE user_id = uid AND kind = 'thesis';
    RETURN NULL;
  END IF;
  IF _frequency NOT IN ('daily', 'weekly') THEN RAISE EXCEPTION 'Pick daily or weekly' USING ERRCODE = '22023'; END IF;
  SELECT public.thesis_terms(p.target_sectors, p.target_stages, p.target_geographies, p.check_size_min_usd, p.check_size_max_usd) INTO t
    FROM public.investor_profiles p WHERE p.user_id = uid ORDER BY p.created_at DESC LIMIT 1;
  IF t IS NULL OR (jsonb_array_length(t->'sectors') = 0 AND jsonb_array_length(t->'places') = 0) THEN
    RAISE EXCEPTION 'Set your thesis first: at least one sector or place' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.data_alerts (user_id, kind, value, label, frequency)
  VALUES (uid, 'thesis', 'thesis', 'Rounds that fit your thesis', _frequency)
  ON CONFLICT (user_id, kind, value) DO UPDATE SET frequency = excluded.frequency;
  RETURN _frequency;
END $$;
REVOKE ALL ON FUNCTION public.thesis_alert_set(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.thesis_alert_set(text) TO authenticated;

REVOKE ALL ON FUNCTION public.thesis_terms(jsonb, jsonb, jsonb, double precision, double precision) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.thesis_fit(jsonb, public.deals, public.companies, boolean) FROM PUBLIC, anon, authenticated;

-- ── The daily email learns the thesis kind (and says why each round fits) ─────
CREATE OR REPLACE FUNCTION public.data_alerts_due()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE out jsonb;
BEGIN
  DROP TABLE IF EXISTS _due;
  CREATE TEMP TABLE _due ON COMMIT DROP AS
  SELECT a.*, CASE WHEN a.frequency = 'weekly' THEN greatest(coalesce(a.last_sent_at, a.created_at - interval '7 days'), now() - interval '8 days')
                   ELSE greatest(coalesce(a.last_sent_at, a.created_at), now() - interval '3 days') END AS since,
         CASE WHEN a.kind = 'thesis' THEN (SELECT public.thesis_terms(p.target_sectors, p.target_stages, p.target_geographies, p.check_size_min_usd, p.check_size_max_usd)
                                             FROM public.investor_profiles p WHERE p.user_id = a.user_id ORDER BY p.created_at DESC LIMIT 1) END AS terms
    FROM public.data_alerts a
   WHERE a.frequency = 'daily' OR a.last_sent_at IS NULL OR a.last_sent_at < now() - interval '6 days 12 hours';
  WITH hits AS (
    SELECT a.user_id, a.id AS alert_id, a.label, a.kind, d.id AS deal_id, tf.fit->>'why' AS why, c.name AS company, c.slug AS company_slug,
           public.deal_stage_norm(d.stage) AS stage, d.amount_usd, d.date_announced, d.source_url, d.scope,
           (SELECT string_agg(i.name, ', ') FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id AND di.role = 'lead') AS leads
      FROM _due a JOIN public.deals d ON d.status = 'published' AND d.created_at > a.since
      JOIN public.companies c ON c.id = d.company_id
      LEFT JOIN LATERAL (SELECT public.thesis_fit(a.terms, d, c) AS fit WHERE a.kind = 'thesis' AND d.scope = 'startup'
                           AND d.date_announced > (now() AT TIME ZONE 'Africa/Nairobi')::date - 30) tf ON true  -- old rounds found in archives are not news
     WHERE (a.kind = 'sector' AND EXISTS (SELECT 1 FROM unnest(coalesce(c.sectors, '{}')) x WHERE lower(x) = lower(a.value)))
        OR (a.kind = 'country' AND (c.hq_country = a.value OR a.value = ANY (coalesce(c.countries, '{}'))))
        OR (a.kind = 'company' AND c.id::text = a.value)
        OR (a.kind = 'investor' AND EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.investor_id::text = a.value
              AND (NOT a.lead_only OR di.role = 'lead')))
        OR (a.kind = 'search' AND a.filters IS NOT NULL AND public.market_deal_match(d, c, a.filters))
        OR (a.kind = 'thesis' AND tf.fit IS NOT NULL))
  SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'items', items)), '[]'::jsonb) INTO out
    FROM (SELECT user_id, jsonb_agg(jsonb_build_object('alert', label, 'kind', kind, 'company', company, 'company_slug', company_slug, 'stage', stage,
            'amount_usd', amount_usd, 'date', date_announced, 'leads', leads, 'source_url', source_url, 'exit', scope = 'exit', 'why', why)
            ORDER BY date_announced DESC NULLS LAST) AS items
            FROM (SELECT DISTINCT ON (user_id, deal_id) * FROM hits ORDER BY user_id, deal_id, (kind = 'thesis') DESC, alert_id) h GROUP BY user_id) u;
  UPDATE public.data_alerts SET last_sent_at = now() WHERE id IN (SELECT id FROM _due);
  RETURN out;
END $function$;
