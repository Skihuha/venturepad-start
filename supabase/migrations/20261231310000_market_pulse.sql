-- ── Market › Pulse: the data fill and the dashboard's numbers (docs/MARKET_VISUAL_PLAN.md) ──
-- 1. Re-reads first: old articles behind rounds with no stage or instrument are re-read by
--    extractor v2 first (it records them when the article states them), hourly, 20 a run.
-- 2. Investor types: the model types investors still "unknown" from their name, website,
--    description and the article's words about them (deal-radar "types"); unsure stays unknown.
-- 3. market_fill_status(): how complete stage, instrument and investor types are in the last
--    24 months (Admin › Data quality, and the Pulse dashboard decides which charts to show).
-- 4. market_pulse(filters): tiles, months, quarter breakdowns, countries, sectors, lists.

-- ── 1. Re-reads: rounds missing stage or instrument first ─────────────────────
CREATE OR REPLACE FUNCTION public.deal_v2_reread_next(_limit int DEFAULT 20)
RETURNS TABLE (url text, site text, published_on date)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH pick AS (
    SELECT s.deal_id, s.url FROM public.deal_sources s JOIN public.deals d ON d.id = s.deal_id
     WHERE s.extractor = 'v1' AND s.reread_at IS NULL AND d.status = 'published' AND s.url ~ '^https?://'
     ORDER BY (d.date_announced >= current_date - 730 AND (public.deal_stage_norm(d.stage) IS NULL OR d.instrument IS NULL)) DESC,
              EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.role = 'unknown') DESC,
              NOT EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.role = 'lead') DESC,
              d.date_announced DESC NULLS LAST
     LIMIT greatest(least(_limit, 40), 1)
     FOR UPDATE OF s SKIP LOCKED)
  UPDATE public.deal_sources s SET reread_at = now() FROM pick
   WHERE s.deal_id = pick.deal_id AND s.url = pick.url
  RETURNING s.url, coalesce(s.site, split_part(split_part(s.url, '://', 2), '/', 1)), s.published_on;
END $$;
REVOKE ALL ON FUNCTION public.deal_v2_reread_next(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deal_v2_reread_next(int) TO service_role;

-- ── 2. Investor types by the model ───────────────────────────────────────────
ALTER TABLE public.investors ADD COLUMN IF NOT EXISTS type_checked_at timestamptz;

-- Investors in published rounds whose type is still unknown, busiest first, each tried once.
CREATE OR REPLACE FUNCTION public.investor_type_next(_n int DEFAULT 20)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
    SELECT i.id, i.name, i.website, left(i.description, 300) AS description, i.entity_kind, i.hq_country,
           (SELECT string_agg(q, ' | ') FROM (SELECT left(di.quote, 200) AS q FROM public.deal_investors di
              WHERE di.investor_id = i.id AND di.quote IS NOT NULL ORDER BY di.deal_id LIMIT 3) z) AS words,
           (SELECT count(*) FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
             WHERE di.investor_id = i.id AND d.status = 'published') AS rounds
      FROM public.investors i
     WHERE coalesce(i.investor_type, 'unknown') = 'unknown' AND i.type_checked_at IS NULL
       AND EXISTS (SELECT 1 FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
                    WHERE di.investor_id = i.id AND d.status = 'published')
     ORDER BY 8 DESC, i.name
     LIMIT least(greatest(_n, 1), 40)) x
$$;

-- The model's answers: [{id, type, sure, reason}]. Sure answers set the type (source 'ai');
-- every investor in the batch is marked as tried, so unsure ones are not asked again.
CREATE OR REPLACE FUNCTION public.investor_type_apply(_rows jsonb, _ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x jsonb; n int := 0; t text;
BEGIN
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(_rows, '[]'::jsonb)) LOOP
    CONTINUE WHEN (x->>'id') !~ '^[0-9a-f-]{36}$' OR NOT ((x->>'id')::uuid = ANY (coalesce(_ids, '{}')));
    t := x->>'type';
    CONTINUE WHEN NOT coalesce((x->>'sure')::boolean, false)
      OR t IS NULL OR t NOT IN ('vc', 'angel', 'angel_network', 'accelerator', 'cvc', 'pe', 'dfi', 'impact_fund', 'family_office',
                                'bank', 'government', 'sovereign_fund', 'foundation', 'venture_debt', 'other');
    UPDATE public.investors SET investor_type = t, investor_type_source = 'ai'
     WHERE id = (x->>'id')::uuid AND coalesce(investor_type, 'unknown') = 'unknown';
    IF FOUND THEN n := n + 1; END IF;
  END LOOP;
  UPDATE public.investors SET type_checked_at = now() WHERE id = ANY (coalesce(_ids, '{}'));
  RETURN jsonb_build_object('typed', n, 'tried', coalesce(array_length(_ids, 1), 0));
END $$;
REVOKE ALL ON FUNCTION public.investor_type_next(int), public.investor_type_apply(jsonb, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investor_type_next(int), public.investor_type_apply(jsonb, uuid[]) TO service_role;

-- ── 3. How complete the fields are (last 24 months, startup rounds) ───────────
CREATE OR REPLACE FUNCTION public.market_fill_status()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (SELECT * FROM public.deals WHERE status = 'published' AND scope = 'startup'
               AND date_announced >= (now() AT TIME ZONE 'Africa/Nairobi')::date - 730),
  inv AS (SELECT i.investor_type FROM d JOIN public.deal_investors di ON di.deal_id = d.id JOIN public.investors i ON i.id = di.investor_id)
  SELECT jsonb_build_object(
    'rounds', (SELECT count(*) FROM d),
    'read_v2', (SELECT count(*) FROM d WHERE EXISTS (SELECT 1 FROM public.deal_sources s WHERE s.deal_id = d.id AND s.extractor = 'v2')),
    'stage', (SELECT count(*) FROM d WHERE public.deal_stage_norm(stage) IS NOT NULL),
    'instrument', (SELECT count(*) FROM d WHERE instrument IS NOT NULL),
    'investor_slots', (SELECT count(*) FROM inv),
    'investor_typed', (SELECT count(*) FROM inv WHERE coalesce(investor_type, 'unknown') <> 'unknown'),
    'rereads_left', (SELECT count(*) FROM public.deal_sources s JOIN d ON d.id = s.deal_id WHERE s.extractor = 'v1' AND s.reread_at IS NULL),
    'types_left', (SELECT count(*) FROM public.investors i WHERE coalesce(i.investor_type, 'unknown') = 'unknown' AND i.type_checked_at IS NULL
                     AND EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.investor_id = i.id)))
$$;
REVOKE ALL ON FUNCTION public.market_fill_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_fill_status() TO authenticated;

-- ── 4. Pulse ─────────────────────────────────────────────────────────────────
-- How a round's instrument and size are grouped on the dashboard.
CREATE OR REPLACE FUNCTION public.pulse_instrument_group(_i text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN _i IS NULL THEN 'Not stated'
    WHEN _i ILIKE 'equity%' THEN 'Equity'
    WHEN _i ILIKE '%safe%' OR _i ILIKE '%convertible%' THEN 'SAFE or note'
    WHEN _i ILIKE '%debt%' OR _i ILIKE '%loan%' OR _i ILIKE '%bond%' OR _i ILIKE '%securiti%' OR _i ILIKE '%paper%' OR _i ILIKE '%credit%' THEN 'Debt'
    WHEN _i ILIKE '%grant%' THEN 'Grant'
    ELSE 'Other' END
$$;
CREATE OR REPLACE FUNCTION public.pulse_size_band(_usd numeric)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN _usd IS NULL THEN 'Undisclosed' WHEN _usd < 1000000 THEN 'Under $1M' WHEN _usd < 5000000 THEN '$1M–5M'
              WHEN _usd < 20000000 THEN '$5M–20M' ELSE 'Over $20M' END
$$;

-- The dashboard for the shared filters (country/region, sector, stage, instrument, amount,
-- investor, lead). Pulse always covers the last 24 months, so the date filters, the exits
-- switch and sorting are ignored: startup rounds are counted, exits shown on their own row.
CREATE OR REPLACE FUNCTION public.market_pulse(_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f jsonb := public.market_clean_filters(coalesce(_filters, '{}'::jsonb)) - 'from' - 'to' - 'exits' - 'sort';
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
  m0 date := date_trunc('month', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  q0 date := date_trunc('quarter', (now() AT TIME ZONE 'Africa/Nairobi'))::date;
  out jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see the market' USING ERRCODE = '42501'; END IF;
  WITH base AS (
    SELECT d.id, d.scope, d.amount_usd, d.date_announced AS dt, d.created_at, d.instrument, public.deal_stage_norm(d.stage) AS stage,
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
    'fill', jsonb_build_object('rounds', (SELECT count(*) FROM r), 'stage', (SELECT count(*) FROM r WHERE stage IS NOT NULL),
              'instrument', (SELECT count(*) FROM r WHERE instrument IS NOT NULL), 'read_v2', (SELECT count(*) FROM r WHERE read_v2),
              'lead_named', (SELECT count(*) FROM r WHERE lead_kind IS NOT NULL)))
  INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.market_pulse(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_pulse(jsonb) TO authenticated;

-- ── Schedules ────────────────────────────────────────────────────────────────
-- backfill: hourly, 20 old articles a run (rounds missing stage or instrument first).
-- types: every 20 minutes, 20 investors a run (one model call).
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'pulse schedules skipped: pg_cron/pg_net/vault secrets not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-backfill') THEN PERFORM cron.unschedule('deal-radar-backfill'); END IF;
  PERFORM cron.schedule('deal-radar-backfill', '17 * * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"backfill","limit":20}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-types') THEN PERFORM cron.unschedule('deal-radar-types'); END IF;
  PERFORM cron.schedule('deal-radar-types', '9,29,49 * * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"types","limit":20}'::jsonb,
      timeout_milliseconds := 120000);
  $job$);
END
$outer$;
