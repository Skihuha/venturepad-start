-- ── Company profiles: every funded company gets a full profile (December 2026) ──
-- Most company pages had a name and rounds and nothing else (9% had a website, 7% said what the
-- company does). deal-radar's "companies" run now reads each company's newest article and its
-- homepage, and keeps facts only with the words they came from (_shared/company-enrich.ts):
-- what it does, founded year, city, head office country, business model, customers, how it
-- earns, women-led (only when the text says so), impact, staff, countries, founders.
--   company_enrich_next  — companies to read: never read, or read 60+ days ago with gaps (3 tries)
--   company_enrich_apply — fills EMPTY fields only (never over a person's edit), keeps every fact
--                          and its quote in company_facts, links founders
--   company_profile      — one call for the page: facts with sources, rounds, investors across
--                          rounds, founders, similar companies and who backed them, articles,
--                          and what we don't know yet
--   admin_company_fill   — how many profiles are filled, for Admin › Data quality

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS one_liner text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS customers text[],
  ADD COLUMN IF NOT EXISTS revenue_models text[],
  ADD COLUMN IF NOT EXISTS women_led boolean,
  ADD COLUMN IF NOT EXISTS impact text[],
  ADD COLUMN IF NOT EXISTS employee_count integer,
  ADD COLUMN IF NOT EXISTS enrich_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS enrich_tries integer NOT NULL DEFAULT 0;

-- business_model is one of a few words from now on (no row had one).
UPDATE public.companies SET business_model = NULL WHERE business_model IS NOT NULL AND lower(business_model) NOT IN ('b2b', 'b2c', 'b2b2c', 'marketplace', 'b2g');
UPDATE public.companies SET business_model = lower(business_model) WHERE business_model IS NOT NULL;
ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_business_model_check;
ALTER TABLE public.companies ADD CONSTRAINT companies_business_model_check CHECK (business_model IS NULL OR business_model IN ('b2b', 'b2c', 'b2b2c', 'marketplace', 'b2g'));

CREATE TABLE IF NOT EXISTS public.company_facts (
  id bigserial PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  field text NOT NULL,
  value text NOT NULL,
  quote text NOT NULL,
  source_url text NOT NULL,
  extractor text NOT NULL DEFAULT 'company-v1',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS company_facts_company ON public.company_facts (company_id, field);
ALTER TABLE public.company_facts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Graph viewers read company facts" ON public.company_facts;
CREATE POLICY "Graph viewers read company facts" ON public.company_facts FOR SELECT USING (public.can_view_graph());
REVOKE INSERT, UPDATE, DELETE ON public.company_facts FROM anon, authenticated;

-- ── What to read next ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.company_enrich_next(_n integer DEFAULT 8)
RETURNS TABLE (id uuid, name text, slug text, website text, domain text, hq_country text, sectors text[], urls text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (
    SELECT c.*, (SELECT max(d.date_announced) FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published') AS last_round
      FROM public.companies c
     WHERE EXISTS (SELECT 1 FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published')
       AND c.enrich_tries < 3
       AND (c.enrich_checked_at IS NULL
            OR (c.enrich_checked_at < now() - interval '60 days'
                AND (c.one_liner IS NULL OR c.website IS NULL OR c.founded_year IS NULL OR c.business_model IS NULL))))
  SELECT c.id, c.name::text, c.slug::text, c.website::text, c.domain::text, c.hq_country::text, c.sectors,
         ARRAY(SELECT u FROM (
           SELECT s.url AS u, coalesce(s.published_on, d.date_announced) AS dt FROM public.deal_sources s JOIN public.deals d ON d.id = s.deal_id
            WHERE d.company_id = c.id AND d.status = 'published' AND s.url ~ '^https?://'
           UNION
           SELECT d.source_url, d.date_announced FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published' AND d.source_url ~ '^https?://') x
           GROUP BY u ORDER BY max(dt) DESC NULLS LAST LIMIT 3)
    FROM c
   ORDER BY c.enrich_checked_at NULLS FIRST, c.last_round DESC NULLS LAST
   LIMIT greatest(least(coalesce(_n, 8), 25), 1)
$$;

-- A JSON list of words as text[] (anything else: empty).
CREATE OR REPLACE FUNCTION public.jsonb_words(_j jsonb)
RETURNS text[] LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN jsonb_typeof(_j) = 'array' THEN ARRAY(SELECT x FROM jsonb_array_elements_text(_j) x WHERE x <> '') ELSE '{}'::text[] END
$$;

-- ── Writing what was read ────────────────────────────────────────────────────
-- _rows: [{id, website, one_liner, description, founded_year, city, hq_country, business_model,
--          customers[], revenue_models[], women_led, impact[], employee_count, countries[],
--          founders[{name, role}], facts[{field, value, quote, source_url}]}]
-- _ids: every company asked (each counts as a try, filled or not).
CREATE OR REPLACE FUNCTION public.company_enrich_apply(_rows jsonb, _ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; cid uuid; filled int := 0; facts int := 0; people int := 0; fid uuid; p jsonb;
  arr text[];
BEGIN
  UPDATE public.companies SET enrich_checked_at = now(), enrich_tries = enrich_tries + 1 WHERE id = ANY (coalesce(_ids, '{}'));
  FOR r IN SELECT * FROM jsonb_array_elements(coalesce(_rows, '[]'::jsonb)) LOOP
    cid := (r->>'id')::uuid;
    CONTINUE WHEN cid IS NULL OR NOT (cid = ANY (coalesce(_ids, '{}')));
    UPDATE public.companies c SET
      website = coalesce(c.website, nullif(r->>'website', '')),
      one_liner = coalesce(c.one_liner, nullif(r->>'one_liner', '')),
      description = coalesce(nullif(c.description, ''), nullif(r->>'description', '')),
      founded_year = coalesce(c.founded_year, (r->>'founded_year')::int),
      city = coalesce(c.city, nullif(r->>'city', '')),
      hq_country = coalesce(c.hq_country, CASE WHEN r->>'hq_country' ~ '^[A-Z]{2}$' THEN r->>'hq_country' END),
      business_model = coalesce(c.business_model, CASE WHEN r->>'business_model' IN ('b2b', 'b2c', 'b2b2c', 'marketplace', 'b2g') THEN r->>'business_model' END),
      customers = CASE WHEN coalesce(cardinality(c.customers), 0) = 0 AND cardinality(public.jsonb_words(r->'customers')) > 0 THEN public.jsonb_words(r->'customers') ELSE c.customers END,
      revenue_models = CASE WHEN coalesce(cardinality(c.revenue_models), 0) = 0 AND cardinality(public.jsonb_words(r->'revenue_models')) > 0 THEN public.jsonb_words(r->'revenue_models') ELSE c.revenue_models END,
      impact = CASE WHEN coalesce(cardinality(c.impact), 0) = 0 AND cardinality(public.jsonb_words(r->'impact')) > 0 THEN public.jsonb_words(r->'impact') ELSE c.impact END,
      women_led = coalesce(c.women_led, CASE WHEN (r->>'women_led')::boolean IS TRUE THEN true END),
      employee_count = coalesce(c.employee_count, (r->>'employee_count')::int),
      countries = CASE WHEN coalesce(cardinality(c.countries), 0) = 0 AND EXISTS (SELECT 1 FROM unnest(public.jsonb_words(r->'countries')) x WHERE x ~ '^[A-Z]{2}$')
                       THEN ARRAY(SELECT x FROM unnest(public.jsonb_words(r->'countries')) x WHERE x ~ '^[A-Z]{2}$') ELSE c.countries END,
      profile_depth = CASE WHEN c.one_liner IS NOT NULL OR nullif(r->>'one_liner', '') IS NOT NULL THEN 'read' ELSE c.profile_depth END
     WHERE c.id = cid;
    IF jsonb_typeof(r->'facts') = 'array' AND jsonb_array_length(r->'facts') > 0 THEN filled := filled + 1; END IF;
    INSERT INTO public.company_facts (company_id, field, value, quote, source_url)
    SELECT cid, f->>'field', f->>'value', f->>'quote', f->>'source_url'
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r->'facts') = 'array' THEN r->'facts' ELSE '[]' END) f
     WHERE coalesce(f->>'field', '') <> '' AND coalesce(f->>'value', '') <> '' AND coalesce(f->>'quote', '') <> '' AND f->>'source_url' ~ '^https?://'
       AND NOT EXISTS (SELECT 1 FROM public.company_facts x WHERE x.company_id = cid AND x.field = f->>'field' AND x.value = f->>'value');
    GET DIAGNOSTICS people = ROW_COUNT; facts := facts + people; people := 0;
    FOR p IN SELECT * FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r->'founders') = 'array' THEN r->'founders' ELSE '[]' END) LOOP
      CONTINUE WHEN coalesce(p->>'name', '') = '';
      SELECT f.id INTO fid FROM public.company_founders cf JOIN public.founders f ON f.id = cf.founder_id
       WHERE cf.company_id = cid AND lower(f.full_name) = lower(p->>'name') LIMIT 1;
      IF fid IS NULL THEN
        INSERT INTO public.founders (full_name, "current_role", source_url)
        VALUES (left(p->>'name', 120), left(nullif(p->>'role', ''), 120),
                (SELECT f->>'source_url' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r->'facts') = 'array' THEN r->'facts' ELSE '[]' END) f WHERE f->>'field' = 'founder' AND f->>'value' ILIKE (p->>'name') || '%' LIMIT 1))
        RETURNING id INTO fid;
        INSERT INTO public.company_founders (company_id, founder_id, role) VALUES (cid, fid, left(nullif(p->>'role', ''), 120));
      END IF;
      fid := NULL;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('read', cardinality(coalesce(_ids, '{}')), 'filled', filled, 'facts', facts,
    'left', (SELECT count(*) FROM public.companies c WHERE c.enrich_checked_at IS NULL
              AND EXISTS (SELECT 1 FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published')));
END $$;

REVOKE ALL ON FUNCTION public.company_enrich_next(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_enrich_apply(jsonb, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_enrich_next(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.company_enrich_apply(jsonb, uuid[]) TO service_role;

-- ── The page ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.company_profile(_company text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.companies; out jsonb; today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM public.companies WHERE slug = _company OR id::text = _company LIMIT 1;
  IF c.id IS NULL THEN RETURN NULL; END IF;
  WITH rounds AS (
    SELECT d.* FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published'),
  startup AS (SELECT * FROM rounds WHERE scope = 'startup'),
  inv AS (
    SELECT i.id, i.slug, i.name, i.investor_type, i.hq_country,
           count(DISTINCT di.deal_id) AS rounds, count(DISTINCT di.deal_id) FILTER (WHERE di.role = 'lead') AS led,
           min(r.date_announced) AS first_date, max(r.date_announced) AS last_date,
           array_agg(DISTINCT di.role) FILTER (WHERE di.role IS NOT NULL) AS roles
      FROM rounds r JOIN public.deal_investors di ON di.deal_id = r.id JOIN public.investors i ON i.id = di.investor_id
     GROUP BY i.id),
  gaps AS (
    SELECT (dt - prev) / 30.4 AS m FROM (
      SELECT date_announced AS dt, lag(date_announced) OVER (PARTITION BY company_id ORDER BY date_announced) AS prev
        FROM public.deals WHERE status = 'published' AND scope = 'startup' AND date_announced IS NOT NULL) z
     WHERE prev IS NOT NULL AND dt - prev > 60),
  sim AS (
    SELECT o.id, o.slug, o.name, o.hq_country, o.one_liner,
           (SELECT jsonb_build_object('id', d.id, 'date', d.date_announced, 'stage', public.deal_stage_eff(d.stage, d.stage_est),
                     'stage_estimated', public.deal_stage_norm(d.stage) IS NULL AND d.stage_est IS NOT NULL, 'amount_usd', d.amount_usd,
                     'leads', (SELECT jsonb_agg(jsonb_build_object('slug', i.slug, 'name', i.name)) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
                                WHERE di.deal_id = d.id AND di.role = 'lead'))
              FROM public.deals d WHERE d.company_id = o.id AND d.status = 'published' AND d.scope = 'startup'
             ORDER BY d.date_announced DESC NULLS LAST LIMIT 1) AS last_round,
           (o.hq_country = c.hq_country) AS same_country
      FROM public.companies o
     WHERE o.id <> c.id AND c.sectors IS NOT NULL
       AND EXISTS (SELECT 1 FROM unnest(o.sectors) s, unnest(c.sectors) t WHERE public.thesis_sector_key(s) = public.thesis_sector_key(t))
       AND (o.hq_country = c.hq_country OR EXISTS (SELECT 1 FROM unnest(ARRAY['EAST_AFRICA','WEST_AFRICA','NORTH_AFRICA','SOUTHERN_AFRICA','CENTRAL_AFRICA']) g
                                                     WHERE public.market_region_has(g, o.hq_country) AND public.market_region_has(g, c.hq_country)))
       AND EXISTS (SELECT 1 FROM public.deals d WHERE d.company_id = o.id AND d.status = 'published' AND d.scope = 'startup' AND d.date_announced > today - 1095))
  SELECT jsonb_build_object(
    'company', jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'one_liner', c.one_liner, 'description', nullif(c.description, ''),
       'website', c.website, 'logo_url', c.logo_url, 'hq_country', c.hq_country,
       'hq_country_name', (SELECT name FROM public.ref_countries WHERE iso2 = upper(c.hq_country)), 'city', c.city,
       'sectors', coalesce(c.sectors, '{}'), 'business_model', c.business_model, 'customers', coalesce(c.customers, '{}'),
       'revenue_models', coalesce(c.revenue_models, '{}'), 'women_led', c.women_led, 'impact', coalesce(c.impact, '{}'),
       'employee_count', c.employee_count, 'founded_year', c.founded_year, 'countries', coalesce(c.countries, '{}'),
       'regulator_licensed', c.regulator_licensed, 'regulator_country', c.regulator_country, 'checked_at', c.enrich_checked_at),
    'facts', coalesce((SELECT jsonb_agg(jsonb_build_object('field', f.field, 'value', f.value, 'quote', f.quote, 'source_url', f.source_url) ORDER BY f.field, f.id)
                         FROM public.company_facts f WHERE f.company_id = c.id), '[]'),
    'founders', coalesce((SELECT jsonb_agg(jsonb_build_object('name', f.full_name, 'role', coalesce(cf.role, f."current_role"), 'linkedin_url', f.linkedin_url, 'source_url', f.source_url))
                            FROM public.company_founders cf JOIN public.founders f ON f.id = cf.founder_id WHERE cf.company_id = c.id), '[]'),
    'summary', jsonb_build_object(
       'rounds', (SELECT count(*) FROM startup), 'sized', (SELECT count(*) FROM startup WHERE amount_usd > 0),
       'total_usd', (SELECT sum(amount_usd) FROM startup), 'largest_usd', (SELECT max(amount_usd) FROM startup),
       'first_date', (SELECT min(date_announced) FROM startup), 'last_date', (SELECT max(date_announced) FROM startup),
       'months_since_last', (SELECT round((today - max(date_announced)) / 30.4) FROM startup),
       'last_stage', (SELECT public.deal_stage_eff(stage, stage_est) FROM startup ORDER BY date_announced DESC NULLS LAST LIMIT 1),
       'investors', (SELECT count(*) FROM inv), 'leads', (SELECT count(*) FROM inv WHERE led > 0),
       'exited', EXISTS (SELECT 1 FROM rounds WHERE scope = 'exit'),
       'market_gap_median', (SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY m)::numeric) FROM gaps),
       'market_gap_pairs', (SELECT count(*) FROM gaps)),
    'investors', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name, 'type', investor_type, 'hq_country', hq_country,
                             'rounds', rounds, 'led', led, 'first_date', first_date, 'last_date', last_date, 'roles', roles)
                             ORDER BY led DESC, rounds DESC, first_date, name) FROM inv), '[]'),
    'similar', coalesce((SELECT jsonb_agg(jsonb_build_object('slug', slug, 'name', name, 'hq_country', hq_country, 'one_liner', one_liner, 'last_round', last_round)
                           ORDER BY same_country DESC, last_round->>'date' DESC NULLS LAST)
                           FROM (SELECT * FROM sim ORDER BY same_country DESC, last_round->>'date' DESC NULLS LAST LIMIT 6) s), '[]'),
    'articles', coalesce((SELECT jsonb_agg(jsonb_build_object('url', url, 'site', site, 'date', dt) ORDER BY dt DESC NULLS LAST) FROM (
                   SELECT s.url, s.site, max(coalesce(s.published_on, r.date_announced)) AS dt FROM public.deal_sources s JOIN rounds r ON r.id = s.deal_id GROUP BY s.url, s.site
                   UNION
                   SELECT r.source_url, r.source_name, r.date_announced FROM rounds r
                    WHERE r.source_url ~ '^https?://' AND NOT EXISTS (SELECT 1 FROM public.deal_sources s WHERE s.url = r.source_url)) a), '[]'),
    'corrections', coalesce((SELECT jsonb_agg(jsonb_build_object('note', note, 'date', corrected_on) ORDER BY corrected_on DESC)
                               FROM public.data_corrections WHERE subject_kind = 'company' AND subject_id = c.id::text), '[]'),
    'missing', to_jsonb(array_remove(ARRAY[
       CASE WHEN c.one_liner IS NULL AND nullif(c.description, '') IS NULL THEN 'what it does' END,
       CASE WHEN c.website IS NULL THEN 'website' END,
       CASE WHEN c.founded_year IS NULL THEN 'founded year' END,
       CASE WHEN c.hq_country IS NULL THEN 'head office country' END,
       CASE WHEN c.business_model IS NULL THEN 'business model' END,
       CASE WHEN coalesce(cardinality(c.customers), 0) = 0 THEN 'customers' END,
       CASE WHEN NOT EXISTS (SELECT 1 FROM public.company_founders WHERE company_id = c.id) THEN 'founders' END], NULL)))
  INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.company_profile(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_profile(text) TO authenticated;

-- ── Progress for Admin › Data quality ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_company_fill()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT jsonb_build_object(
    'companies', count(*), 'read', count(*) FILTER (WHERE enrich_checked_at IS NOT NULL),
    'what_it_does', count(*) FILTER (WHERE one_liner IS NOT NULL OR nullif(description, '') IS NOT NULL),
    'website', count(*) FILTER (WHERE website IS NOT NULL), 'founded', count(*) FILTER (WHERE founded_year IS NOT NULL),
    'country', count(*) FILTER (WHERE hq_country IS NOT NULL), 'business_model', count(*) FILTER (WHERE business_model IS NOT NULL),
    'customers', count(*) FILTER (WHERE cardinality(customers) > 0),
    'founders', count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.company_founders cf WHERE cf.company_id = c.id))
  ) FROM public.companies c WHERE EXISTS (SELECT 1 FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published'));
END $$;
REVOKE ALL ON FUNCTION public.admin_company_fill() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_company_fill() TO authenticated;

-- ── Schedule: 8 companies every 20 minutes (one AI call each) ─────────────────
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     AND to_regclass('vault.decrypted_secrets') IS NOT NULL
     AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-companies') THEN PERFORM cron.unschedule('deal-radar-companies'); END IF;
    PERFORM cron.schedule('deal-radar-companies', '5,25,45 * * * *', $job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
        body := '{"action":"companies","limit":8}'::jsonb,
        timeout_milliseconds := 150000);
    $job$);
  END IF;
END $do$;
