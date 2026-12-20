-- ── Programme cohorts: the idea and MVP companies the funding press rarely covers ──
-- Accelerators, incubators, competitions, grant programmes and fellowships announce the
-- startups they pick ("X selects 12 startups for its third cohort"). One article names many
-- companies and usually no money per company, so these are not rounds: they never enter
-- round counts or dollar totals. deal-radar reads such headlines (COHORT_RE) with its own
-- prompt (_shared/cohorts.ts: a company is kept only when its name is in the article) and
-- calls cohort_ingest. They show on company profiles ("Programmes"), and on Home for angels
-- and accelerators ("Picked by programmes", investor_fits.cohorts).

CREATE TABLE IF NOT EXISTS public.programme_cohorts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url             text NOT NULL UNIQUE,
  source          text,
  programme       text NOT NULL,
  organiser       text,
  investor_id     uuid REFERENCES public.investors(id) ON DELETE SET NULL,
  kind            text NOT NULL CHECK (kind IN ('accelerator', 'incubator', 'competition', 'grant', 'fellowship', 'other')),
  announced_on    date,
  per_company_usd numeric,
  evidence        text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.cohort_companies (
  cohort_id  uuid NOT NULL REFERENCES public.programme_cohorts(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  quote      text,
  result     text CHECK (result IN ('selected', 'finalist', 'winner', 'grantee')),
  PRIMARY KEY (cohort_id, company_id)
);
CREATE INDEX IF NOT EXISTS cohort_companies_company_idx ON public.cohort_companies (company_id);
CREATE INDEX IF NOT EXISTS programme_cohorts_day_idx ON public.programme_cohorts (announced_on DESC);

ALTER TABLE public.programme_cohorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cohort_companies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "graph viewers read cohorts" ON public.programme_cohorts;
CREATE POLICY "graph viewers read cohorts" ON public.programme_cohorts FOR SELECT TO authenticated USING (public.can_view_graph());
DROP POLICY IF EXISTS "graph viewers read cohort companies" ON public.cohort_companies;
CREATE POLICY "graph viewers read cohort companies" ON public.cohort_companies FOR SELECT TO authenticated USING (public.can_view_graph());
REVOKE ALL ON public.programme_cohorts, public.cohort_companies FROM anon;
GRANT SELECT ON public.programme_cohorts, public.cohort_companies TO authenticated;

-- ── Writer (deal-radar, service role) ────────────────────────────────────────
-- _p: {programme, organiser, kind, date, per_company_usd, evidence,
--      companies: [{name, country, sector, one_liner, quote, result}]}
CREATE OR REPLACE FUNCTION public.cohort_ingest(_url text, _source text, _p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  _id uuid; _co uuid; _inv uuid; x jsonb; n int := 0;
  _prog text := left(nullif(trim(_p->>'programme'), ''), 200);
  _org text := left(nullif(trim(_p->>'organiser'), ''), 200);
  _kind text := CASE WHEN _p->>'kind' IN ('accelerator', 'incubator', 'competition', 'grant', 'fellowship') THEN _p->>'kind' ELSE 'other' END;
  _date date := CASE WHEN (_p->>'date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (_p->>'date')::date END;
  _res text;
BEGIN
  IF _url IS NULL OR _prog IS NULL OR jsonb_typeof(_p->'companies') <> 'array' THEN RETURN jsonb_build_object('cohort_id', NULL, 'companies', 0); END IF;
  IF _org IS NOT NULL THEN
    _inv := public.graph_upsert_node('investor', _org, NULL, NULL, NULL, 'deal_radar');
    UPDATE public.investors SET investor_type = 'accelerator'
     WHERE id = _inv AND (investor_type IS NULL OR investor_type = 'unknown') AND _kind IN ('accelerator', 'incubator');
  END IF;
  INSERT INTO public.programme_cohorts (url, source, programme, organiser, investor_id, kind, announced_on, per_company_usd, evidence)
  VALUES (_url, _source, _prog, _org, _inv, _kind, coalesce(_date, current_date),
          CASE WHEN (_p->>'per_company_usd') ~ '^\d+(\.\d+)?$' THEN (_p->>'per_company_usd')::numeric END, left(_p->>'evidence', 400))
  ON CONFLICT (url) DO UPDATE SET programme = EXCLUDED.programme
  RETURNING id INTO _id;

  FOR x IN SELECT * FROM jsonb_array_elements(_p->'companies') LIMIT 80 LOOP
    _co := public.graph_upsert_node('company', x->>'name', NULLIF(x->>'website', ''), NULL, NULL, 'deal_radar');
    CONTINUE WHEN _co IS NULL;
    UPDATE public.companies SET
      hq_country = coalesce(hq_country, CASE WHEN upper(x->>'country') ~ '^[A-Z]{2}$' THEN upper(x->>'country') END),
      sectors = CASE WHEN cardinality(coalesce(sectors, '{}')) = 0 AND nullif(trim(x->>'sector'), '') IS NOT NULL THEN ARRAY[left(trim(x->>'sector'), 60)] ELSE sectors END,
      one_liner = coalesce(one_liner, left(nullif(trim(x->>'one_liner'), ''), 200))
     WHERE id = _co;
    _res := CASE WHEN x->>'result' IN ('selected', 'finalist', 'winner', 'grantee') THEN x->>'result' ELSE 'selected' END;
    INSERT INTO public.cohort_companies (cohort_id, company_id, quote, result) VALUES (_id, _co, left(x->>'quote', 400), _res)
    ON CONFLICT DO NOTHING;
    IF FOUND THEN n := n + 1; END IF;
    IF _inv IS NOT NULL THEN
      INSERT INTO public.investor_portfolio (investor_id, company_id, source_url, source_name, evidence, first_seen, last_seen)
      VALUES (_inv, _co, _url, _source, 'press', now(), now())
      ON CONFLICT (investor_id, company_id) DO UPDATE SET last_seen = now();
    END IF;
  END LOOP;
  RETURN jsonb_build_object('cohort_id', _id, 'companies', n);
END $$;
REVOKE ALL ON FUNCTION public.cohort_ingest(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cohort_ingest(text, text, jsonb) TO service_role;

-- ── Profiles: cohort companies are read too (their cohort article first) ─────
CREATE OR REPLACE FUNCTION public.company_enrich_next(_n integer DEFAULT 8)
RETURNS TABLE (id uuid, name text, slug text, website text, domain text, hq_country text, sectors text[], urls text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (
    SELECT c.*, greatest((SELECT max(d.date_announced) FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published'),
                         (SELECT max(p.announced_on) FROM public.cohort_companies cc JOIN public.programme_cohorts p ON p.id = cc.cohort_id WHERE cc.company_id = c.id)) AS last_round
      FROM public.companies c
     WHERE (EXISTS (SELECT 1 FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published')
            OR EXISTS (SELECT 1 FROM public.cohort_companies cc WHERE cc.company_id = c.id))
       AND c.enrich_tries < 3
       AND (c.enrich_checked_at IS NULL
            OR (c.enrich_checked_at < now() - interval '60 days'
                AND (c.one_liner IS NULL OR c.website IS NULL OR c.founded_year IS NULL OR c.business_model IS NULL))))
  SELECT c.id, c.name::text, c.slug::text, c.website::text, c.domain::text, c.hq_country::text, c.sectors,
         ARRAY(SELECT u FROM (
           SELECT s.url AS u, coalesce(s.published_on, d.date_announced) AS dt FROM public.deal_sources s JOIN public.deals d ON d.id = s.deal_id
            WHERE d.company_id = c.id AND d.status = 'published' AND s.url ~ '^https?://'
           UNION
           SELECT d.source_url, d.date_announced FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published' AND d.source_url ~ '^https?://'
           UNION
           SELECT p.url, p.announced_on FROM public.cohort_companies cc JOIN public.programme_cohorts p ON p.id = cc.cohort_id WHERE cc.company_id = c.id) x
           GROUP BY u ORDER BY max(dt) DESC NULLS LAST LIMIT 3)
    FROM c
   ORDER BY c.enrich_checked_at NULLS FIRST, c.last_round DESC NULLS LAST
   LIMIT greatest(least(coalesce(_n, 8), 25), 1)
$$;
REVOKE ALL ON FUNCTION public.company_enrich_next(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_enrich_next(integer) TO service_role;

-- ── Readers ──────────────────────────────────────────────────────────────────
-- A company's programmes, for its profile.
CREATE OR REPLACE FUNCTION public.company_programmes(_company text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT id INTO cid FROM public.companies WHERE slug = _company OR id::text = _company LIMIT 1;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('programme', p.programme, 'organiser', p.organiser, 'slug', i.slug, 'kind', p.kind,
            'date', p.announced_on, 'result', cc.result, 'per_company_usd', p.per_company_usd, 'quote', cc.quote, 'url', p.url) ORDER BY p.announced_on DESC)
     FROM public.cohort_companies cc JOIN public.programme_cohorts p ON p.id = cc.cohort_id LEFT JOIN public.investors i ON i.id = p.investor_id
    WHERE cc.company_id = cid), '[]');
END $$;
REVOKE ALL ON FUNCTION public.company_programmes(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_programmes(text) TO authenticated;

-- Companies programmes picked in the last 180 days, in the investor's places (and sectors
-- when the company's sector is known), newest first. For angels and accelerators on Home.
CREATE OR REPLACE FUNCTION public.programme_picks(_page integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid(); t jsonb; pg int := greatest(coalesce(_page, 0), 0);
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
BEGIN
  IF uid IS NULL OR NOT (public.has_role(uid, 'investor') OR public.has_role(uid, 'admin')) THEN
    RAISE EXCEPTION 'Programme picks are for investor accounts' USING ERRCODE = '42501';
  END IF;
  t := coalesce(public.thesis_terms_of(uid), '{}'::jsonb);
  RETURN (WITH picks AS (
    SELECT c.name, c.slug, c.hq_country, c.one_liner, c.sectors, c.founded_year, p.programme, p.organiser, i.slug AS organiser_slug, p.kind,
           p.announced_on AS dt, cc.result, p.per_company_usd, p.url,
           EXISTS (SELECT 1 FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published' AND d.scope = 'startup') AS has_round
      FROM public.cohort_companies cc JOIN public.programme_cohorts p ON p.id = cc.cohort_id
      JOIN public.companies c ON c.id = cc.company_id LEFT JOIN public.investors i ON i.id = p.investor_id
     WHERE p.announced_on > today - 180 AND p.announced_on <= today
       AND (jsonb_array_length(coalesce(t->'places', '[]')) = 0 OR c.hq_country IS NULL OR EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(t->'places') v WHERE v = upper(c.hq_country) OR public.market_region_has(v, c.hq_country)))
       AND (jsonb_array_length(coalesce(t->'sectors', '[]')) = 0 OR cardinality(coalesce(c.sectors, '{}')) = 0 OR EXISTS (
            SELECT 1 FROM unnest(c.sectors) s WHERE t->'sectors' ? public.thesis_sector_key(s))))
    SELECT jsonb_build_object('total', (SELECT count(*) FROM picks), 'programmes', (SELECT count(DISTINCT url) FROM picks), 'page', pg, 'page_size', 20,
      'rows', coalesce((SELECT jsonb_agg(to_jsonb(x) - 'sectors' || jsonb_build_object('sector', x.sectors[1]) ORDER BY x.dt DESC, x.name)
                          FROM (SELECT * FROM picks ORDER BY dt DESC, name OFFSET pg * 20 LIMIT 20) x), '[]')));
END $$;
REVOKE ALL ON FUNCTION public.programme_picks(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.programme_picks(integer) TO authenticated;
