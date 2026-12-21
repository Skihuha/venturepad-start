-- ── Review fixes, December 2026: speed, storage, settings, cost ────────────
-- D3  search_investors read investor_activity, which recounted every investor's rounds on
--     each call (1-6 s). It now reads investor_activity_cache, refreshed every 30 minutes.
-- D2  company_shared_investor_edges (814k rows, half the database, refreshed nightly in 18-44 s)
--     is gone: get_company_network works out one company's similar companies when asked.
-- D4  ai_calls.cost_usd was empty because no prices were set. Admins enter prices in
--     Admin › Funnel (setting ai_prices); cost is worked out from tokens at read time, so
--     past calls are priced too.
-- D5  Founder Vault files: 50 MB at most (was 100 MB).
-- D6  Old tables from the first investor database are read by admins only.
-- D7  Advisor reviews: private reviews only to the founder, the advisor and admins.
-- D8  app_settings: visitors read only the settings pages need.

-- ── D3 ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.investor_activity_cache AS SELECT * FROM public.investor_activity WITH NO DATA;
ALTER TABLE public.investor_activity_cache ADD PRIMARY KEY (investor_id);
ALTER TABLE public.investor_activity_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.investor_activity_cache FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refresh_investor_activity_cache() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _iac ON COMMIT DROP AS SELECT * FROM public.investor_activity WITH NO DATA;
  TRUNCATE _iac;
  INSERT INTO _iac SELECT * FROM public.investor_activity;
  DELETE FROM public.investor_activity_cache c WHERE NOT EXISTS (SELECT 1 FROM _iac t WHERE t.investor_id = c.investor_id);
  INSERT INTO public.investor_activity_cache SELECT * FROM _iac
  ON CONFLICT (investor_id) DO UPDATE SET deals_total = excluded.deals_total, deals_12m = excluded.deals_12m,
    leads_total = excluded.leads_total, leads_12m = excluded.leads_12m, portfolio_count = excluded.portfolio_count,
    round_volume_12m_usd = excluded.round_volume_12m_usd, last_deal_date = excluded.last_deal_date;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.refresh_investor_activity_cache() FROM PUBLIC, anon, authenticated;
SELECT public.refresh_investor_activity_cache();

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'investor-activity-cache';
    PERFORM cron.schedule('investor-activity-cache', '7,37 * * * *', 'SELECT public.refresh_investor_activity_cache()');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.search_investors(p_q text DEFAULT NULL::text, p_types text[] DEFAULT NULL::text[], p_country text DEFAULT NULL::text, p_sector text DEFAULT NULL::text, p_active_only boolean DEFAULT false, p_include_us boolean DEFAULT true, p_min_ticket numeric DEFAULT NULL::numeric, p_sort text DEFAULT 'activity'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, slug text, name text, investor_type text, description text, website text, application_url text, hq_country text, hq_city text, hq_region text, countries_focus text[], sectors_focus text[], stages_focus text[], instruments text[], ticket_min_usd numeric, ticket_max_usd numeric, ticket_display text, is_impact boolean, tags text[], verification_status text, source text, deals_total bigint, deals_12m bigint, leads_12m bigint, portfolio_count bigint, last_deal_date date, total_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH params AS (
    SELECT nullif(btrim(p_q), '')                                     AS q,
           nullif(btrim(p_country), '')                               AS country,
           (SELECT region FROM public.ref_countries r WHERE r.iso2 = nullif(btrim(p_country), '')) AS region,
           nullif(btrim(p_sector), '')                                AS sector
  ),
  f AS (
    SELECT i.*, a.deals_total, a.deals_12m, a.leads_12m, a.portfolio_count, a.last_deal_date
    FROM public.investors i
    JOIN public.investor_activity_cache a ON a.investor_id = i.id
    CROSS JOIN params p
    WHERE i.is_active
      AND (p.q IS NULL OR i.name ILIKE '%' || p.q || '%' OR i.description ILIKE '%' || p.q || '%'
           OR i.hq_city ILIKE '%' || p.q || '%')
      AND (p_types IS NULL OR cardinality(p_types) = 0 OR i.investor_type = ANY (p_types))
      AND (p_include_us OR NOT ('us-only' = ANY (i.tags)))
      AND (p_min_ticket IS NULL OR coalesce(i.ticket_max_usd, i.ticket_min_usd) >= p_min_ticket)
      AND (NOT p_active_only OR a.deals_12m > 0)
      AND (p.country IS NULL
           OR i.hq_country = p.country
           OR p.country = ANY (i.countries_focus)
           OR (p.region IS NOT NULL AND p.region = ANY (i.countries_focus))
           OR (p.region LIKE '%AFRICA' AND 'AFRICA' = ANY (i.countries_focus))
           OR EXISTS (SELECT 1 FROM public.deal_investors di
                      JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published'
                      JOIN public.companies c ON c.id = d.company_id
                      WHERE di.investor_id = i.id AND (p.country = ANY (c.countries) OR c.hq_country = p.country)))
      AND (p.sector IS NULL
           OR p.sector = ANY (i.sectors_focus)
           OR EXISTS (SELECT 1 FROM public.deal_investors di
                      JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published'
                      JOIN public.companies c ON c.id = d.company_id
                      WHERE di.investor_id = i.id AND p.sector = ANY (c.sectors)))
  )
  SELECT f.id, f.slug, f.name, f.investor_type, f.description, f.website, f.application_url, f.hq_country, f.hq_city, f.hq_region,
         f.countries_focus, f.sectors_focus, f.stages_focus, f.instruments, f.ticket_min_usd, f.ticket_max_usd,
         f.ticket_display, f.is_impact, f.tags, f.verification_status, f.source,
         f.deals_total, f.deals_12m, f.leads_12m, f.portfolio_count, f.last_deal_date,
         count(*) OVER () AS total_count
  FROM f
  ORDER BY
    CASE WHEN p_sort = 'name' THEN f.name END ASC,
    CASE WHEN p_sort <> 'name' THEN f.deals_12m END DESC,
    CASE WHEN p_sort <> 'name' THEN f.deals_total END DESC,
    CASE WHEN p_sort <> 'name' THEN f.portfolio_count END DESC,
    -- profiles with a description first, US-only lenders last, then A–Z
    (f.description IS NULL) ASC,
    ('us-only' = ANY (f.tags)) ASC,
    f.name ASC
  LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0)
$function$;

-- ── D2 ───────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_company_network_core(_company_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'investors', coalesce((
      SELECT jsonb_agg(x ORDER BY (x->>'confidence')::real DESC, x->>'name') FROM (
        SELECT DISTINCT ON (i.id) jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'kind', i.entity_kind,
               'type', i.investor_type, 'evidence', p.evidence, 'label', public.graph_evidence_label(p.evidence, p.source_name),
               'source_url', p.source_url, 'confidence', p.confidence) x
        FROM public.investor_portfolio p JOIN public.investors i ON i.id = p.investor_id
        WHERE p.company_id = _company_id
        UNION ALL
        SELECT DISTINCT ON (i.id) jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'kind', i.entity_kind,
               'type', i.investor_type, 'evidence', 'confirmed_deal', 'label', 'Confirmed deal',
               'source_url', d.source_url, 'confidence', 0.95)
        FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published'
        JOIN public.investors i ON i.id = di.investor_id
        WHERE d.company_id = _company_id) s), '[]'),
    'similar_companies', coalesce((
      -- Worked out for this one company when asked (was an 800k-row table refreshed nightly).
      WITH ci AS (
        SELECT DISTINCT d.company_id, di.investor_id FROM public.deal_investors di
          JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published'
        UNION SELECT p.company_id, p.investor_id FROM public.investor_portfolio p
      ), mine AS (SELECT investor_id FROM ci WHERE company_id = _company_id),
      shared AS (
        SELECT ci.company_id, count(*) AS n FROM ci JOIN mine USING (investor_id)
         WHERE ci.company_id <> _company_id GROUP BY ci.company_id ORDER BY n DESC LIMIT 25
      ), sizes AS (SELECT company_id, count(*) AS n FROM ci WHERE company_id IN (SELECT company_id FROM shared) GROUP BY company_id)
      SELECT jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'shared_investors', s.n,
               'jaccard', round(s.n::numeric / nullif((SELECT count(*) FROM mine) + z.n - s.n, 0), 4)) ORDER BY s.n DESC, c.name)
        FROM shared s JOIN sizes z USING (company_id) JOIN public.companies c ON c.id = s.company_id), '[]'));
END $function$;

CREATE OR REPLACE FUNCTION public.refresh_graph_edges()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.investor_coinvest_edges;
END $$;
DROP MATERIALIZED VIEW IF EXISTS public.company_shared_investor_edges;

-- ── D4 ───────────────────────────────────────────────────────────────────────
-- Cost of one call: the price stored with it, else the admin's ai_prices for its model.
CREATE OR REPLACE FUNCTION public.ai_call_cost(_model text, _in integer, _out integer, _stored numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(_stored, CASE WHEN _in IS NULL OR _out IS NULL THEN NULL ELSE
    round((_in * ((s.value->_model)->>0)::numeric + _out * ((s.value->_model)->>1)::numeric) / 1000000, 6) END)
  FROM (SELECT (SELECT value FROM public.app_settings WHERE key = 'ai_prices') AS value) s
$$;
REVOKE ALL ON FUNCTION public.ai_call_cost(text, integer, integer, numeric) FROM PUBLIC, anon, authenticated;

-- Models used in the period, with tokens and the price set for each (admins).
CREATE OR REPLACE FUNCTION public.admin_ai_models(_days integer DEFAULT 30)
RETURNS TABLE (model text, calls bigint, tokens_in bigint, tokens_out bigint, price jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  SELECT c.model, count(*), sum(coalesce(c.tokens_in, 0))::bigint, sum(coalesce(c.tokens_out, 0))::bigint,
         (SELECT value->c.model FROM public.app_settings WHERE key = 'ai_prices')
    FROM public.ai_calls c WHERE c.created_at >= now() - make_interval(days => greatest(1, least(coalesce(_days, 30), 365)))
   GROUP BY c.model ORDER BY count(*) DESC;
END $$;
REVOKE ALL ON FUNCTION public.admin_ai_models(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ai_models(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_setting(_key text, _value jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _key = 'admin_mfa_required' THEN
    IF jsonb_typeof(_value) <> 'boolean' THEN RAISE EXCEPTION 'On or off' USING ERRCODE = '22023'; END IF;
    IF _value = 'true'::jsonb AND public.current_aal() <> 'aal2' THEN
      RAISE EXCEPTION 'Set up two-step sign-in and sign in with your code first, so you are not locked out' USING ERRCODE = '42501';
    END IF;
  ELSIF _key = 'kes_per_usd' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text::numeric NOT BETWEEN 50 AND 500 THEN
      RAISE EXCEPTION 'Exchange rate must be between 50 and 500 KES per USD' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'gee_free_uses' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int NOT BETWEEN 0 AND 100 THEN
      RAISE EXCEPTION 'Free Gee uses must be a whole number from 0 to 100' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'invoice_issuer' THEN
    IF jsonb_typeof(_value) <> 'object' OR jsonb_typeof(_value->'name') <> 'string' OR length(_value->>'name') NOT BETWEEN 2 AND 200
       OR (_value ? 'lines' AND (jsonb_typeof(_value->'lines') <> 'array' OR jsonb_array_length(_value->'lines') > 6)) THEN
      RAISE EXCEPTION 'Issuer needs a name and up to 6 lines' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'dna_v4_share' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int NOT BETWEEN 0 AND 100 THEN
      RAISE EXCEPTION 'The Founder DNA v4 share must be a whole number from 0 to 100' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'market_free_export_rows' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int > 20000 THEN
      RAISE EXCEPTION 'Free export rows must be a whole number up to 20,000' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'market_free_alerts' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int > 100 THEN
      RAISE EXCEPTION 'Free alerts must be a whole number up to 100' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'ai_prices' THEN
    -- {"groq:openai/gpt-oss-120b": [USD per million input tokens, USD per million output tokens], …}
    IF jsonb_typeof(_value) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(_value)) > 40
       OR EXISTS (SELECT 1 FROM jsonb_each(_value) e WHERE e.key !~ '^[a-z]+:[A-Za-z0-9._/:-]{1,100}$'
                    OR jsonb_typeof(e.value) <> 'array' OR jsonb_array_length(e.value) <> 2
                    OR EXISTS (SELECT 1 FROM jsonb_array_elements(e.value) n WHERE jsonb_typeof(n) <> 'number' OR n::text::numeric NOT BETWEEN 0 AND 1000)) THEN
      RAISE EXCEPTION 'Prices are "provider:model": [input, output] in USD per million tokens' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown setting %', _key USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.app_settings (key, value, updated_at, updated_by) VALUES (_key, _value, now(), auth.uid())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now(), updated_by = auth.uid();
  RETURN _value;
END $$;

CREATE OR REPLACE FUNCTION public.admin_agent_usage(_days integer DEFAULT 30)
RETURNS TABLE (agent text, calls bigint, failed bigint, tokens bigint, avg_ms integer,
               cost_usd numeric, priced_calls bigint, uses bigint, refunded bigint, people bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(_days, 30), 365)));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  WITH calls AS (
    SELECT c.agent, count(*) AS calls, count(*) FILTER (WHERE NOT c.ok) AS failed,
           sum(coalesce(c.tokens_in, 0) + coalesce(c.tokens_out, 0))::bigint AS tokens,
           avg(c.ms) FILTER (WHERE c.ms > 0)::integer AS avg_ms,
           sum(public.ai_call_cost(c.model, c.tokens_in, c.tokens_out, c.cost_usd)) AS cost_usd,
           count(public.ai_call_cost(c.model, c.tokens_in, c.tokens_out, c.cost_usd)) AS priced_calls,
           count(DISTINCT c.user_id) AS people
      FROM public.ai_calls c WHERE c.created_at >= since GROUP BY c.agent
  ), uses AS (
    SELECT CASE WHEN u.source = 'gee_usage' THEN 'gee' ELSE u.agent END AS agent,
           count(*) FILTER (WHERE NOT u.failed) AS uses, count(*) FILTER (WHERE u.refunded) AS refunded,
           count(DISTINCT u.user_id) AS people
      FROM public.agent_usage u
     WHERE u.source <> 'model_call' AND u.created_at >= since GROUP BY 1
  )
  SELECT coalesce(c.agent, u.agent), coalesce(c.calls, 0), coalesce(c.failed, 0), coalesce(c.tokens, 0),
         c.avg_ms, c.cost_usd, coalesce(c.priced_calls, 0), coalesce(u.uses, 0), coalesce(u.refunded, 0),
         greatest(coalesce(c.people, 0), coalesce(u.people, 0))
    FROM calls c FULL JOIN uses u ON u.agent = c.agent
   ORDER BY coalesce(c.calls, 0) DESC, coalesce(u.uses, 0) DESC;
END $$;

CREATE OR REPLACE FUNCTION public.admin_agent_usage_daily(_days integer DEFAULT 30, _agent text DEFAULT NULL)
RETURNS TABLE (day date, calls bigint, tokens bigint, cost_usd numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(_days, 30), 365)));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  SELECT (c.created_at AT TIME ZONE 'Africa/Nairobi')::date AS day, count(*),
         sum(coalesce(c.tokens_in, 0) + coalesce(c.tokens_out, 0))::bigint,
         sum(public.ai_call_cost(c.model, c.tokens_in, c.tokens_out, c.cost_usd))
    FROM public.ai_calls c
   WHERE c.created_at >= since AND (_agent IS NULL OR c.agent = _agent)
   GROUP BY 1 ORDER BY 1;
END $$;

-- ── D5 ───────────────────────────────────────────────────────────────────────
UPDATE storage.buckets SET file_size_limit = 52428800 WHERE id = 'vault';

-- ── D6 ───────────────────────────────────────────────────────────────────────
DO $$
DECLARE t text; p record;
BEGIN
  FOREACH t IN ARRAY ARRAY['funding_rounds', 'investment_tickets', 'investor_company_link', 'investor_org_relationship',
                           'investor_orgs', 'investor_profile', 'investor_stated_fact', 'ticket_amount_estimate']
  LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND cmd = 'SELECT' AND qual !~ 'has_role' LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('REVOKE SELECT ON public.%I FROM anon', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND qual ~ 'has_role') THEN
      EXECUTE format('CREATE POLICY "Admins read %s" ON public.%I FOR SELECT TO authenticated USING (public.has_role(auth.uid(), ''admin''))', t, t);
    END IF;
  END LOOP;
END $$;

-- ── D7 ───────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Signed-in users read reviews" ON public.advisor_reviews;
CREATE POLICY "Public reviews, and your own" ON public.advisor_reviews FOR SELECT TO authenticated USING (
  is_public IS NOT FALSE
  OR EXISTS (SELECT 1 FROM public.founder_profiles f WHERE f.id = advisor_reviews.founder_id AND f.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.advisor_profiles a WHERE a.id = advisor_reviews.advisor_id AND a.user_id = auth.uid()));

-- ── D8 ───────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Settings are readable" ON public.app_settings;
CREATE POLICY "Visitors read public settings" ON public.app_settings FOR SELECT TO anon
  USING (key IN ('kes_per_usd', 'dna_v4_share'));
CREATE POLICY "Signed-in people read app settings" ON public.app_settings FOR SELECT TO authenticated
  USING (key IN ('kes_per_usd', 'dna_v4_share', 'admin_mfa_required', 'invoice_issuer', 'gee_free_uses',
                 'market_free_export_rows', 'market_free_alerts') OR public.has_role(auth.uid(), 'admin'));

-- ── Homepage numbers cached for 10 minutes ───────────────────────────────────
-- public_stats() runs on every homepage view by anyone; the counts change slowly.
CREATE TABLE IF NOT EXISTS public.public_stats_cache (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  value jsonb NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.public_stats_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_stats_cache FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_stats() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  SELECT value INTO v FROM public.public_stats_cache WHERE computed_at > now() - interval '10 minutes';
  IF v IS NOT NULL THEN RETURN v; END IF;
  v := jsonb_build_object(
    'investors', (SELECT count(*) FROM public.investors),
    'dna_reports', (SELECT count(*) FROM public.agent0_reports),
    'open_calls', (SELECT count(*) FROM public.opportunities
                    WHERE status = 'open'
                      AND (deadline >= current_date OR (deadline IS NULL AND is_rolling IS TRUE))));
  INSERT INTO public.public_stats_cache (id, value, computed_at) VALUES (true, v, now())
  ON CONFLICT (id) DO UPDATE SET value = EXCLUDED.value, computed_at = EXCLUDED.computed_at;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.public_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_stats() TO anon, authenticated;

-- ── Funnel without test and script browsers ──────────────────────────────────
-- Most sign-up steps in Dec 2026 came from headless Chrome (test and review runs).
-- The browser now sends nothing from automated browsers (lib/funnel.ts); this also
-- leaves out the sessions already recorded from them.
CREATE OR REPLACE FUNCTION public.admin_funnel(_since timestamptz DEFAULT now() - interval '30 days')
RETURNS TABLE (event text, people bigint, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  WITH team AS (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
    UNION SELECT ae.user_id FROM public.analytics_excluded ae
  ), team_tokens AS (
    SELECT us.session_token FROM public.user_sessions us
     WHERE us.user_id IN (SELECT user_id FROM team)
        OR us.user_agent ~* '(headless|bot|crawl|spider|lighthouse|pagespeed|puppeteer|playwright|selenium)'
  )
  SELECT f.event,
         count(DISTINCT coalesce(f.user_id::text, f.session_token, f.id::text)) AS people,
         count(*) AS total
    FROM public.funnel_events f
   WHERE f.created_at >= _since
     AND (f.user_id IS NULL OR f.user_id NOT IN (SELECT user_id FROM team))
     AND (f.session_token IS NULL OR f.session_token NOT IN (SELECT session_token FROM team_tokens WHERE session_token IS NOT NULL))
   GROUP BY f.event;
END $$;
REVOKE ALL ON FUNCTION public.admin_funnel(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_funnel(timestamptz) TO authenticated;
