-- ── Data gaps (December 2026) ────────────────────────────────────────────────
-- 1. Stage estimates. About half of African funding articles never state a stage, so re-reading
--    can't close the gap. deals.stage_est holds a labelled estimate for startup rounds with no
--    stated stage: from the amount (cut points set from our own rounds that do state one:
--    under $1.5M Pre-Seed, under $6M Seed, under $18M Series A, else Series B), never earlier
--    than the company's last stated stage. Debt, grants and other non-equity instruments get
--    none. Measured on 354 stated rounds (Dec 2026): the estimate matches 63% of the time and is
--    within one stage 98% of the time. deals.stage stays exactly as the article says; exports and
--    the data API keep stated stages only. Charts count estimates and say how many
--    (fill.stage_est); rounds show "estimated from size". Refreshed hourly (deal_stage_est_refresh).
--    The size swarm (market_visuals) keeps stated stages only: colouring sizes by a stage read
--    from size would only repeat the axis.
-- 2. Where investors are based: the investor job (deal-radar "types") now also asks for the
--    head office country, sure answers only (investors.hq_source 'ai', hq_checked_at); leads in
--    the last 24 months go first. Proparco's country fixed (Paris, not South Africa).
-- 3. Combined names ("Proparco & I&P"): investor_splits maps a combined investor to the funds it
--    names; investor_split_apply moves its rounds to them nightly (a re-read that brings the
--    combined name back is split again) and hides it.
-- 4. Wrong exits: KPC (a state company's listing), Fin (Intercom's AI agent bought by Salesforce,
--    not African) and Jumia's $50M from IFC (a listed company) are out of scope.
-- 5. The re-read of old articles runs three times an hour (was once).

ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS stage_est text
  CHECK (stage_est IS NULL OR stage_est IN ('Pre-Seed', 'Seed', 'Series A', 'Series B'));
ALTER TABLE public.investors ADD COLUMN IF NOT EXISTS hq_source text;
ALTER TABLE public.investors ADD COLUMN IF NOT EXISTS hq_checked_at timestamptz;

-- ── Stage estimates ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.deal_stage_from_size(_usd numeric)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN _usd IS NULL OR _usd <= 0 THEN NULL
              WHEN _usd < 1500000 THEN 'Pre-Seed' WHEN _usd < 6000000 THEN 'Seed'
              WHEN _usd < 18000000 THEN 'Series A' ELSE 'Series B' END
$$;

/** The stage charts use: the stated one, else the estimate. */
CREATE OR REPLACE FUNCTION public.deal_stage_eff(_stage text, _est text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT coalesce(public.deal_stage_norm(_stage), _est)
$$;

CREATE OR REPLACE FUNCTION public.deal_stage_est_refresh()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  WITH ladder AS (SELECT * FROM (VALUES ('Pre-Seed', 1), ('Seed', 2), ('Series A', 3), ('Series B', 4)) v(s, k)),
  stated AS (
    SELECT d.company_id, d.date_announced AS dt,
           CASE public.market_stage_group(public.deal_stage_norm(d.stage))
             WHEN 'Pre-Seed' THEN 1 WHEN 'Seed' THEN 2 WHEN 'Series A' THEN 3 WHEN 'Series B+' THEN 4 END AS k
      FROM public.deals d
     WHERE d.status = 'published' AND d.scope = 'startup' AND public.deal_stage_norm(d.stage) IS NOT NULL),
  want AS (
    SELECT d.id,
           CASE WHEN d.status = 'published' AND d.scope = 'startup' AND public.deal_stage_norm(d.stage) IS NULL
                 AND d.amount_usd > 0
                 AND coalesce(d.instrument, '') NOT IN ('Grant', 'Venture debt', 'Bond', 'Securitisation', 'Commercial paper', 'Acquisition')
           THEN (SELECT l.s FROM ladder l WHERE l.k = greatest(
                   (SELECT k FROM ladder WHERE s = public.deal_stage_from_size(d.amount_usd)),
                   coalesce((SELECT max(st.k) FROM stated st WHERE st.company_id = d.company_id AND st.dt < d.date_announced - 60), 0)))
           END AS est
      FROM public.deals d)
  UPDATE public.deals d SET stage_est = w.est
    FROM want w WHERE w.id = d.id AND d.stage_est IS DISTINCT FROM w.est;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.deal_stage_est_refresh() FROM PUBLIC, anon, authenticated;

-- ── Combined investor names ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.investor_splits (
  combined_id uuid PRIMARY KEY REFERENCES public.investors(id) ON DELETE CASCADE,
  part_ids uuid[] NOT NULL CHECK (cardinality(part_ids) >= 2),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.investor_splits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read splits" ON public.investor_splits;
CREATE POLICY "Admins read splits" ON public.investor_splits FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.investor_split_apply()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; p uuid; n int := 0; k int;
BEGIN
  FOR s IN SELECT * FROM public.investor_splits LOOP
    FOREACH p IN ARRAY s.part_ids LOOP
      INSERT INTO public.deal_investors (deal_id, investor_id, role, amount_usd, shared_lead, quote, source_url)
      SELECT di.deal_id, p, di.role, NULL, coalesce(di.role = 'lead' OR di.shared_lead, false), di.quote, di.source_url
        FROM public.deal_investors di WHERE di.investor_id = s.combined_id
      ON CONFLICT (deal_id, investor_id) DO NOTHING;
    END LOOP;
    DELETE FROM public.deal_investors WHERE investor_id = s.combined_id;
    GET DIAGNOSTICS k = ROW_COUNT;
    n := n + k;
    UPDATE public.investors SET is_active = false WHERE id = s.combined_id AND is_active IS DISTINCT FROM false;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.investor_split_apply() FROM PUBLIC, anon, authenticated;

INSERT INTO public.investor_splits (combined_id, part_ids, note)
SELECT c.id, ARRAY[p.id, ip.id], 'Article named the two funds as one'
  FROM public.investors c, public.investors p, public.investors ip
 WHERE c.slug = 'proparco-i-p' AND p.slug = 'proparco' AND ip.slug = 'investisseurs-partenaires-i-p'
ON CONFLICT (combined_id) DO NOTHING;

-- ── Fixes found by hand ──────────────────────────────────────────────────────
UPDATE public.investors SET hq_country = 'FR', hq_source = 'person', hq_checked_at = now()
 WHERE slug IN ('proparco', 'proparco-groupe-afd') AND hq_country IS DISTINCT FROM 'FR';
UPDATE public.investors SET hq_country = 'FR', hq_source = 'person', hq_checked_at = now()
 WHERE slug = 'investisseurs-partenaires-i-p' AND hq_country IS NULL;

UPDATE public.deals d SET scope = 'out_of_scope', scope_source = 'person', scope_checked_at = now(),
       scope_reason = CASE c.name WHEN 'KPC' THEN 'Listing of a state-owned company, not a startup'
                                  WHEN 'Fin' THEN 'Not an African company'
                                  ELSE 'A listed company raising, not a startup round or exit' END
  FROM public.companies c
 WHERE c.id = d.company_id AND d.scope = 'exit'
   AND ((c.name = 'KPC' AND d.round_label = 'IPO') OR (c.name = 'Fin' AND d.source_url ILIKE '%salesforce-acquires-fin%')
        OR (c.name = 'Jumia' AND d.round_label = 'Post-IPO'));

-- ── Investor type and base, asked together ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.investor_type_next(_n integer DEFAULT 20)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
    SELECT i.id, i.name, i.website, left(i.description, 300) AS description, i.entity_kind, i.hq_country,
           coalesce(i.investor_type, 'unknown') AS type_on_file,
           (SELECT string_agg(q, ' | ') FROM (SELECT left(di.quote, 200) AS q FROM public.deal_investors di
              WHERE di.investor_id = i.id AND di.quote IS NOT NULL ORDER BY di.deal_id LIMIT 3) z) AS words,
           (SELECT count(*) FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
             WHERE di.investor_id = i.id AND d.status = 'published') AS rounds,
           EXISTS (SELECT 1 FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
                    WHERE di.investor_id = i.id AND di.role = 'lead' AND d.status = 'published' AND d.scope = 'startup'
                      AND d.date_announced >= (now() AT TIME ZONE 'Africa/Nairobi')::date - 730) AS recent_lead
      FROM public.investors i
     WHERE ((coalesce(i.investor_type, 'unknown') = 'unknown' AND i.type_checked_at IS NULL)
            OR (i.hq_country IS NULL AND i.hq_checked_at IS NULL))
       AND i.is_active IS DISTINCT FROM false
       AND EXISTS (SELECT 1 FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
                    WHERE di.investor_id = i.id AND d.status = 'published')
     ORDER BY recent_lead DESC, rounds DESC, i.name
     LIMIT least(greatest(_n, 1), 40)) x
$$;

CREATE OR REPLACE FUNCTION public.investor_type_apply(_rows jsonb, _ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x jsonb; n int := 0; b int := 0; t text; cc text;
BEGIN
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(_rows, '[]'::jsonb)) LOOP
    CONTINUE WHEN (x->>'id') !~ '^[0-9a-f-]{36}$' OR NOT ((x->>'id')::uuid = ANY (coalesce(_ids, '{}')));
    t := x->>'type';
    IF coalesce((x->>'sure')::boolean, false)
       AND t IN ('vc', 'angel', 'angel_network', 'accelerator', 'cvc', 'pe', 'dfi', 'impact_fund', 'family_office',
                 'bank', 'government', 'sovereign_fund', 'foundation', 'venture_debt', 'other') THEN
      UPDATE public.investors SET investor_type = t, investor_type_source = 'ai'
       WHERE id = (x->>'id')::uuid AND coalesce(investor_type, 'unknown') = 'unknown';
      IF FOUND THEN n := n + 1; END IF;
    END IF;
    cc := upper(x->>'country');
    IF coalesce((x->>'country_sure')::boolean, false) AND EXISTS (SELECT 1 FROM public.ref_countries r WHERE r.iso2 = cc) THEN
      UPDATE public.investors SET hq_country = cc, hq_source = 'ai'
       WHERE id = (x->>'id')::uuid AND hq_country IS NULL;
      IF FOUND THEN b := b + 1; END IF;
    END IF;
  END LOOP;
  UPDATE public.investors SET type_checked_at = coalesce(type_checked_at, now()), hq_checked_at = coalesce(hq_checked_at, now())
   WHERE id = ANY (coalesce(_ids, '{}'));
  RETURN jsonb_build_object('typed', n, 'based', b, 'tried', coalesce(array_length(_ids, 1), 0));
END $$;
REVOKE ALL ON FUNCTION public.investor_type_next(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.investor_type_apply(jsonb, uuid[]) FROM PUBLIC, anon, authenticated;

-- ── Charts read the estimate where no stage is stated ────────────────────────
CREATE OR REPLACE FUNCTION public.market_pulse(_filters jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  f jsonb := public.market_clean_filters(coalesce(_filters, '{}'::jsonb)) - 'from' - 'to' - 'exits' - 'sort';
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
  m0 date := date_trunc('month', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  q0 date := date_trunc('quarter', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  out jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see the market' USING ERRCODE = '42501'; END IF;
  WITH base AS (
    SELECT d.id, d.scope, d.amount_usd, d.date_announced AS dt, d.created_at, d.instrument, public.deal_stage_eff(d.stage, d.stage_est) AS stage, (public.deal_stage_norm(d.stage) IS NULL AND d.stage_est IS NOT NULL) AS est,
           c.name AS company, c.slug, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors,
           NOT EXISTS (SELECT 1 FROM public.deals e WHERE e.company_id = d.company_id AND e.status = 'published' AND e.scope = 'startup'
                        AND e.date_announced < d.date_announced) AS first_time,
           (SELECT CASE WHEN bool_or(public.is_african_country(i.hq_country)) THEN 'African lead'
                        WHEN bool_or(i.hq_country IS NOT NULL) THEN 'Foreign lead'
                        WHEN count(*) > 0 THEN 'Lead base unknown' END
              FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
             WHERE di.deal_id = d.id AND di.role = 'lead') AS lead_kind,
           EXISTS (SELECT 1 FROM public.deal_sources s WHERE s.deal_id = d.id AND s.extractor = 'v2') AS read_v2
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.date_announced >= (m0 - interval '23 months')::date AND d.date_announced <= today
       AND public.market_deal_match(d, c, f)),
  r AS (SELECT * FROM base WHERE scope = 'startup'),
  months AS (SELECT m::date AS m FROM generate_series(m0 - interval '23 months', m0, interval '1 month') m),
  quarters AS (SELECT q::date AS q FROM generate_series(q0 - interval '21 months', q0, interval '3 months') q),
  rq AS (SELECT r.*, date_trunc('quarter', r.dt)::date AS q, public.pulse_instrument_group(r.instrument) AS ig,
                public.pulse_size_band(r.amount_usd) AS sb, coalesce(r.stage, 'Not stated') AS st, coalesce(r.lead_kind, 'No lead named') AS lk
           FROM r),
  top_c AS (SELECT country, count(*) n, coalesce(sum(amount_usd), 0) usd FROM r WHERE country IS NOT NULL AND dt > today - 365
             GROUP BY 1 ORDER BY 2 DESC, 3 DESC LIMIT 8),
  sec AS (SELECT min(s) AS sector, lower(s) AS k,
                 count(*) FILTER (WHERE r.dt > today - 182) AS recent, count(*) FILTER (WHERE r.dt <= today - 182 AND r.dt > today - 365) AS before
            FROM r, unnest(r.sectors) s WHERE length(s) BETWEEN 2 AND 40 GROUP BY 2)
  SELECT jsonb_build_object(
    'filters', f, 'today', today,
    'updated_at', (SELECT max(created_at) FROM public.deals WHERE status = 'published'),
    'new_this_week', (SELECT count(*) FROM r WHERE created_at > now() - interval '7 days'),
    'tiles', jsonb_build_object(
      'now', (SELECT jsonb_build_object('rounds', count(*), 'usd', coalesce(sum(amount_usd), 0), 'sized', count(amount_usd),
                'median', percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd), 'first_time', count(*) FILTER (WHERE first_time))
                FROM r WHERE dt > today - 90),
      'before', (SELECT jsonb_build_object('rounds', count(*), 'usd', coalesce(sum(amount_usd), 0), 'sized', count(amount_usd),
                'median', percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd), 'first_time', count(*) FILTER (WHERE first_time))
                FROM r WHERE dt > today - 180 AND dt <= today - 90)),
    'months', (SELECT jsonb_agg(jsonb_build_object('month', to_char(months.m, 'YYYY-MM'),
                 'rounds', (SELECT count(*) FROM r WHERE date_trunc('month', r.dt)::date = months.m),
                 'usd', (SELECT coalesce(sum(amount_usd), 0) FROM r WHERE date_trunc('month', r.dt)::date = months.m),
                 'sized', (SELECT count(amount_usd) FROM r WHERE date_trunc('month', r.dt)::date = months.m),
                 'exits', (SELECT count(*) FROM base WHERE base.scope = 'exit' AND date_trunc('month', base.dt)::date = months.m))
                 ORDER BY months.m) FROM months),
    'quarters', (SELECT jsonb_agg(jsonb_build_object('quarter', quarters.q,
                 'rounds', (SELECT count(*) FROM rq WHERE rq.q = quarters.q),
                 'stage', (SELECT coalesce(jsonb_object_agg(st, n), '{}'::jsonb) FROM (SELECT st, count(*) n FROM rq WHERE rq.q = quarters.q GROUP BY 1) x),
                 'instrument', (SELECT coalesce(jsonb_object_agg(ig, n), '{}'::jsonb) FROM (SELECT ig, count(*) n FROM rq WHERE rq.q = quarters.q GROUP BY 1) x),
                 'size', (SELECT coalesce(jsonb_object_agg(sb, n), '{}'::jsonb) FROM (SELECT sb, count(*) n FROM rq WHERE rq.q = quarters.q GROUP BY 1) x),
                 'lead', (SELECT coalesce(jsonb_object_agg(lk, n), '{}'::jsonb) FROM (SELECT lk, count(*) n FROM rq WHERE rq.q = quarters.q GROUP BY 1) x),
                 'first_time', (SELECT count(*) FROM rq WHERE rq.q = quarters.q AND first_time),
                 'equity_usd', (SELECT coalesce(sum(amount_usd), 0) FROM rq WHERE rq.q = quarters.q AND ig IN ('Equity', 'SAFE or note')),
                 'debt_usd', (SELECT coalesce(sum(amount_usd), 0) FROM rq WHERE rq.q = quarters.q AND ig = 'Debt'),
                 'exits', (SELECT count(*) FROM base WHERE base.scope = 'exit' AND date_trunc('quarter', base.dt)::date = quarters.q))
                 ORDER BY quarters.q) FROM quarters),
    'countries', (SELECT coalesce(jsonb_agg(jsonb_build_object('country', t.country, 'name', coalesce(rc.name, t.country), 'rounds', t.n, 'usd', t.usd,
                   'quarters', (SELECT jsonb_agg((SELECT count(*) FROM rq WHERE rq.country = t.country AND rq.q = quarters.q) ORDER BY quarters.q) FROM quarters))
                   ORDER BY t.n DESC, t.usd DESC), '[]'::jsonb)
                   FROM top_c t LEFT JOIN public.ref_countries rc ON rc.iso2 = t.country),
    'sectors', (SELECT coalesce(jsonb_agg(jsonb_build_object('sector', sector, 'recent', recent, 'before', before) ORDER BY recent + before DESC, sector), '[]'::jsonb)
                  FROM (SELECT * FROM sec WHERE recent + before >= 3 ORDER BY recent + before DESC LIMIT 10) s),
    'newest', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'date' DESC, x->>'company'), '[]'::jsonb) FROM (
                 SELECT jsonb_build_object('id', id, 'company', company, 'slug', slug, 'country', country, 'stage', stage, 'amount_usd', amount_usd,
                        'date', dt, 'new', created_at > now() - interval '7 days') AS x
                   FROM r ORDER BY dt DESC, created_at DESC LIMIT 8) n),
    'largest', (SELECT coalesce(jsonb_agg(x ORDER BY (x->>'amount_usd')::numeric DESC), '[]'::jsonb) FROM (
                 SELECT jsonb_build_object('id', id, 'company', company, 'slug', slug, 'country', country, 'stage', stage, 'amount_usd', amount_usd, 'date', dt) AS x
                   FROM r WHERE dt > today - 30 AND amount_usd IS NOT NULL ORDER BY amount_usd DESC LIMIT 5) l),
    'exits', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'company', company, 'slug', slug, 'amount_usd', amount_usd, 'date', dt) ORDER BY dt DESC), '[]'::jsonb)
                FROM (SELECT * FROM base WHERE scope = 'exit' ORDER BY dt DESC LIMIT 10) e),
    'fill', jsonb_build_object('rounds', (SELECT count(*) FROM r), 'stage', (SELECT count(*) FROM r WHERE stage IS NOT NULL), 'stage_est', (SELECT count(*) FROM r WHERE est),
              'instrument', (SELECT count(*) FROM r WHERE instrument IS NOT NULL), 'read_v2', (SELECT count(*) FROM r WHERE read_v2),
              'lead_named', (SELECT count(*) FROM r WHERE lead_kind IS NOT NULL)))
  INTO out;
  RETURN out;
END $function$;

CREATE OR REPLACE FUNCTION public.market_pulse_stages(_filters jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  f jsonb := public.market_clean_filters(coalesce(_filters, '{}'::jsonb)) - 'from' - 'to' - 'exits' - 'sort';
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
  m0 date := date_trunc('month', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  out jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see the market' USING ERRCODE = '42501'; END IF;
  WITH r AS (
    SELECT date_trunc('month', d.date_announced)::date AS m, d.amount_usd,
           public.market_stage_group(public.deal_stage_eff(d.stage, d.stage_est)) AS sg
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
END $function$;

CREATE OR REPLACE FUNCTION public.market_leads(_filters jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  f jsonb := public.market_clean_filters(coalesce(_filters, '{}'::jsonb)) - 'from' - 'to' - 'exits' - 'sort';
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
  y0 date := date_trunc('year', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  q0 date := date_trunc('quarter', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  out jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see the market' USING ERRCODE = '42501'; END IF;
  WITH d AS (
    SELECT d.id, d.date_announced AS dt, d.amount_usd, public.deal_stage_eff(d.stage, d.stage_est) AS stage, (public.deal_stage_norm(d.stage) IS NULL AND d.stage_est IS NOT NULL) AS est,
           public.market_stage_group(public.deal_stage_eff(d.stage, d.stage_est)) AS sg, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors,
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
      'rounds', (SELECT count(*) FROM d12), 'stage', (SELECT count(*) FROM d12 WHERE stage IS NOT NULL), 'stage_est', (SELECT count(*) FROM d12 WHERE est), 'read_v2', (SELECT count(*) FROM d12 WHERE read_v2),
      'led_rounds', (SELECT count(DISTINCT id) FROM l12), 'led_stage', (SELECT count(DISTINCT id) FROM l12 WHERE stage IS NOT NULL),
      'led_read_v2', (SELECT count(DISTINCT id) FROM l12 WHERE read_v2),
      'slots', (SELECT count(*) FROM l12), 'typed', (SELECT count(*) FROM l12 WHERE inv_type <> 'unknown'),
      'base_known', (SELECT count(DISTINCT id) FROM l12 WHERE inv_country IS NOT NULL)))
  INTO out;
  RETURN out;
END $function$;

CREATE OR REPLACE FUNCTION public.market_coinvestors(_fund text DEFAULT NULL::text, _filters jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    SELECT d.id, d.date_announced AS dt, d.amount_usd, public.market_stage_group(public.deal_stage_eff(d.stage, d.stage_est)) AS sg,
           public.deal_stage_eff(d.stage, d.stage_est) AS stage, (public.deal_stage_norm(d.stage) IS NULL AND d.stage_est IS NOT NULL) AS est, c.name AS company, c.slug AS company_slug,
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
    'fill', jsonb_build_object('rounds', (SELECT count(*) FROM mine), 'stage', (SELECT count(*) FROM mine WHERE stage IS NOT NULL), 'stage_est', (SELECT count(*) FROM mine WHERE est),
              'read_v2', (SELECT count(*) FROM mine WHERE read_v2), 'partners', (SELECT count(*) FROM pc),
              'base_known', (SELECT count(*) FROM pc WHERE country IS NOT NULL)))
  INTO out;
  RETURN out;
END $function$;

CREATE OR REPLACE FUNCTION public.market_deal_match(_d deals, _c companies, _f jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _d.status = 'published'
    AND (coalesce(_f->>'exits', 'include') = 'include'
         OR (_f->>'exits' = 'exclude' AND _d.scope = 'startup')
         OR (_f->>'exits' = 'only' AND _d.scope = 'exit'))
    AND (nullif(_f->>'q', '') IS NULL OR _c.name ILIKE '%' || replace(replace(_f->>'q', '%', ''), '_', '') || '%')
    AND (nullif(_f->>'country', '') IS NULL
         OR _c.hq_country = upper(_f->>'country') OR upper(_f->>'country') = ANY (coalesce(_c.countries, '{}'))
         OR public.market_region_has(_f->>'country', _c.hq_country))
    AND (nullif(_f->>'sector', '') IS NULL OR EXISTS (SELECT 1 FROM unnest(coalesce(_c.sectors, '{}')) x WHERE lower(x) = lower(_f->>'sector')))
    AND (_f->'stage' IS NULL OR jsonb_typeof(_f->'stage') = 'null'
         OR (jsonb_typeof(_f->'stage') = 'string' AND (nullif(_f->>'stage', '') IS NULL OR public.deal_stage_eff(_d.stage, _d.stage_est) = public.deal_stage_norm(_f->>'stage')))
         OR (jsonb_typeof(_f->'stage') = 'array' AND (jsonb_array_length(_f->'stage') = 0
             OR public.deal_stage_eff(_d.stage, _d.stage_est) IN (SELECT public.deal_stage_norm(s) FROM jsonb_array_elements_text(_f->'stage') s))))
    AND (nullif(_f->>'instrument', '') IS NULL OR _d.instrument = public.deal_instrument_norm(_f->>'instrument'))
    AND (nullif(_f->>'min_usd', '') IS NULL OR _d.amount_usd >= (_f->>'min_usd')::numeric)
    AND (nullif(_f->>'max_usd', '') IS NULL OR _d.amount_usd <= (_f->>'max_usd')::numeric)
    AND (nullif(_f->>'from', '') IS NULL OR _d.date_announced >= (_f->>'from')::date)
    AND (nullif(_f->>'to', '') IS NULL OR _d.date_announced <= (_f->>'to')::date)
    AND (nullif(_f->>'investor', '') IS NULL OR EXISTS (
          SELECT 1 FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
           LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
           WHERE di.deal_id = _d.id AND (i.id::text = _f->>'investor' OR i.slug = _f->>'investor' OR vh.investor_id::text = _f->>'investor'
                  OR vh.investor_id = (SELECT id FROM public.investors WHERE slug = _f->>'investor' LIMIT 1))
             AND (coalesce((_f->>'lead_only')::boolean, false) = false OR di.role = 'lead')))
    AND (nullif(_f->>'investor', '') IS NOT NULL OR coalesce((_f->>'lead_only')::boolean, false) = false
         OR EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = _d.id AND di.role = 'lead'))
$function$;

CREATE OR REPLACE FUNCTION public.market_explore(_filters jsonb DEFAULT '{}'::jsonb, _offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE f jsonb := public.market_clean_filters(_filters); r jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to explore rounds' USING ERRCODE = '42501'; END IF;
  CREATE TEMP TABLE IF NOT EXISTS _mx (id uuid, company_id uuid, amount_usd numeric, date_announced date, scope text, stage text) ON COMMIT DROP;
  TRUNCATE _mx;
  INSERT INTO _mx
  SELECT d.id, d.company_id, d.amount_usd, d.date_announced, d.scope, public.deal_stage_eff(d.stage, d.stage_est)
    FROM public.deals d JOIN public.companies c ON c.id = d.company_id
   WHERE d.status = 'published' AND public.market_deal_match(d, c, f);
  SELECT jsonb_build_object(
    'filters', f,
    'summary', (SELECT jsonb_build_object(
        'rounds', count(*) FILTER (WHERE scope = 'startup'), 'usd', coalesce(sum(amount_usd) FILTER (WHERE scope = 'startup'), 0),
        'sized', count(amount_usd) FILTER (WHERE scope = 'startup'),
        'median_usd', percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd) FILTER (WHERE scope = 'startup' AND amount_usd IS NOT NULL),
        'companies', count(DISTINCT company_id) FILTER (WHERE scope = 'startup'),
        'exits', count(*) FILTER (WHERE scope = 'exit'), 'exits_usd', coalesce(sum(amount_usd) FILTER (WHERE scope = 'exit'), 0),
        'first', min(date_announced), 'last', max(date_announced)) FROM _mx),
    'top_leads', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'rounds', n) ORDER BY n DESC, i.name) FROM (
        SELECT coalesce(vh.investor_id, di.investor_id) AS inv, count(DISTINCT di.deal_id) n
          FROM _mx m JOIN public.deal_investors di ON di.deal_id = m.id AND di.role = 'lead'
          LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
         WHERE m.scope = 'startup' GROUP BY 1 ORDER BY 2 DESC LIMIT 5) x JOIN public.investors i ON i.id = x.inv), '[]'::jsonb),
    'by_stage', coalesce((SELECT jsonb_agg(jsonb_build_object('stage', s, 'rounds', n) ORDER BY n DESC) FROM (
        SELECT coalesce(stage, 'Not stated') s, count(*) n FROM _mx WHERE scope = 'startup' GROUP BY 1) x), '[]'::jsonb),
    'by_year', coalesce((SELECT jsonb_agg(jsonb_build_object('year', y, 'rounds', n, 'usd', usd) ORDER BY y) FROM (
        SELECT extract(year FROM date_announced)::int y, count(*) n, coalesce(sum(amount_usd), 0) usd FROM _mx
         WHERE scope = 'startup' AND date_announced IS NOT NULL GROUP BY 1) x), '[]'::jsonb),
    'total', (SELECT count(*) FROM _mx),
    'rows', coalesce((SELECT jsonb_agg(row_to_json(x)::jsonb) FROM (
        SELECT d.id, c.name AS company, c.slug AS company_slug, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors,
               public.deal_stage_eff(d.stage, d.stage_est) AS stage, (public.deal_stage_eff(d.stage, d.stage_est) IS NULL AND d.stage_est IS NOT NULL) AS stage_estimated, d.round_label, d.instrument, d.amount_usd, d.amount_original, d.currency,
               d.date_announced, d.date_precision, d.scope,
               (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'role', di.role, 'co_lead', di.shared_lead)
                         ORDER BY (di.role = 'lead') DESC, i.name), '[]'::jsonb)
                  FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id) AS investors,
               (SELECT count(*) FROM public.deal_sources s WHERE s.deal_id = d.id) AS sources,
               EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.confirmed_by_fund) AS confirmed
          FROM _mx m JOIN public.deals d ON d.id = m.id JOIN public.companies c ON c.id = d.company_id
         ORDER BY CASE WHEN f->>'sort' = 'amount' THEN d.amount_usd END DESC NULLS LAST, d.date_announced DESC NULLS LAST, d.id
        OFFSET greatest(coalesce(_offset, 0), 0) LIMIT 20) x), '[]'::jsonb)
  ) INTO r;
  RETURN r;
END $function$;

CREATE OR REPLACE FUNCTION public.market_round(_deal uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see rounds' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'id', d.id, 'company', c.name, 'company_slug', c.slug, 'website', c.website, 'country', c.hq_country, 'sectors', coalesce(c.sectors, '{}'),
    'stage', public.deal_stage_eff(d.stage, d.stage_est), 'stage_estimated', (public.deal_stage_norm(d.stage) IS NULL AND d.stage_est IS NOT NULL), 'round_label', d.round_label, 'instrument', d.instrument,
    'amount_usd', d.amount_usd, 'amount_original', d.amount_original, 'currency', d.currency,
    'date', d.date_announced, 'date_precision', d.date_precision, 'scope', d.scope, 'scope_reason', d.scope_reason,
    'investors', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'role', di.role, 'co_lead', di.shared_lead,
                    'quote', di.quote, 'source_url', di.source_url, 'confirmed', di.confirmed_by_fund) ORDER BY (di.role = 'lead') DESC, i.name), '[]'::jsonb)
                    FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id),
    'facts', (SELECT coalesce(jsonb_agg(jsonb_build_object('field', f.field, 'value', f.value, 'quote', f.quote, 'source_url', f.source_url)
                    ORDER BY f.field, f.created_at), '[]'::jsonb) FROM public.deal_facts f WHERE f.deal_id = d.id),
    'sources', (SELECT coalesce(jsonb_agg(jsonb_build_object('url', s.url, 'site', s.site, 'date', s.published_on) ORDER BY s.published_on NULLS LAST), '[]'::jsonb)
                  FROM public.deal_sources s WHERE s.deal_id = d.id),
    'disagreements', (SELECT coalesce(jsonb_agg(jsonb_build_object('field', v.field, 'ours', v.current_value, 'other', v.other_value, 'source', v.other_source, 'reason', v.reason)), '[]'::jsonb)
                        FROM public.deal_review v WHERE v.deal_id = d.id AND v.status = 'open' AND v.field IN ('amount_usd', 'round')),
    'corrections', (SELECT coalesce(jsonb_agg(jsonb_build_object('note', x.note, 'date', x.corrected_on, 'source_url', x.source_url) ORDER BY x.corrected_on DESC), '[]'::jsonb)
                      FROM public.data_corrections x WHERE x.subject_kind = 'deal' AND x.subject_id = d.id::text),
    'company_rounds', (SELECT count(*) FROM public.deals o WHERE o.company_id = d.company_id AND o.status = 'published'))
  INTO r
  FROM public.deals d JOIN public.companies c ON c.id = d.company_id
  WHERE d.id = _deal AND (d.status = 'published' OR public.has_role(auth.uid(), 'admin'));
  IF r IS NULL THEN RAISE EXCEPTION 'Round not found' USING ERRCODE = 'P0002'; END IF;
  RETURN r;
END $function$;

CREATE OR REPLACE FUNCTION public.market_fill_status()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH d AS (SELECT * FROM public.deals WHERE status = 'published' AND scope = 'startup'
               AND date_announced >= (now() AT TIME ZONE 'Africa/Nairobi')::date - 730),
  inv AS (SELECT i.investor_type FROM d JOIN public.deal_investors di ON di.deal_id = d.id JOIN public.investors i ON i.id = di.investor_id)
  SELECT jsonb_build_object(
    'rounds', (SELECT count(*) FROM d),
    'read_v2', (SELECT count(*) FROM d WHERE EXISTS (SELECT 1 FROM public.deal_sources s WHERE s.deal_id = d.id AND s.extractor = 'v2')),
    'stage', (SELECT count(*) FROM d WHERE public.deal_stage_norm(stage) IS NOT NULL),
    'stage_est', (SELECT count(*) FROM d WHERE public.deal_stage_norm(stage) IS NULL AND stage_est IS NOT NULL),
    'lead_slots', (SELECT count(*) FROM d JOIN public.deal_investors di ON di.deal_id = d.id AND di.role = 'lead'),
    'lead_based', (SELECT count(*) FROM d JOIN public.deal_investors di ON di.deal_id = d.id AND di.role = 'lead'
                     JOIN public.investors i ON i.id = di.investor_id WHERE i.hq_country IS NOT NULL),
    'instrument', (SELECT count(*) FROM d WHERE instrument IS NOT NULL),
    'investor_slots', (SELECT count(*) FROM inv),
    'investor_typed', (SELECT count(*) FROM inv WHERE coalesce(investor_type, 'unknown') <> 'unknown'),
    'rereads_left', (SELECT count(*) FROM public.deal_sources s JOIN d ON d.id = s.deal_id WHERE s.extractor = 'v1' AND s.reread_at IS NULL),
    'types_left', (SELECT count(*) FROM public.investors i WHERE ((coalesce(i.investor_type, 'unknown') = 'unknown' AND i.type_checked_at IS NULL)
                       OR (i.hq_country IS NULL AND i.hq_checked_at IS NULL))
                     AND EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.investor_id = i.id)))
$function$;


-- ── Run now, then on a schedule ──────────────────────────────────────────────
SELECT public.investor_split_apply();
SELECT public.deal_stage_est_refresh();

DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE NOTICE 'data-gap schedules skipped: pg_cron not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-stage-est') THEN PERFORM cron.unschedule('deal-stage-est'); END IF;
  PERFORM cron.schedule('deal-stage-est', '41 * * * *', 'SELECT public.deal_stage_est_refresh()');
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'investor-splits') THEN PERFORM cron.unschedule('investor-splits'); END IF;
  PERFORM cron.schedule('investor-splits', '23 2 * * *', 'SELECT public.investor_split_apply()');
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-backfill') THEN
    PERFORM cron.alter_job((SELECT jobid FROM cron.job WHERE jobname = 'deal-radar-backfill'), schedule := '17,37,57 * * * *');
  END IF;
END $outer$;
