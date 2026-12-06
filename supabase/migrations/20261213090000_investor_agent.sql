-- ── Investor Agent ───────────────────────────────────────────────────────────
-- A founder confirms sector / stage / country / raise and gets their 5 (or 10) best
-- investors: why they fit (portfolio and deals as evidence), key people, and founders of
-- their portfolio companies to ask for an intro. Each investor delivered uses one
-- "investor" allowance from the founder's package (or 2 old credits).

-- What each founder received (re-opened without paying again).
CREATE TABLE IF NOT EXISTS public.investor_agent_runs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  criteria     jsonb NOT NULL,
  investor_ids uuid[] NOT NULL DEFAULT '{}',
  results      jsonb NOT NULL DEFAULT '[]',
  charged      integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS investor_agent_runs_user ON public.investor_agent_runs (user_id, created_at DESC);
ALTER TABLE public.investor_agent_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own runs" ON public.investor_agent_runs;
CREATE POLICY "own runs" ON public.investor_agent_runs FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "own runs delete" ON public.investor_agent_runs;
CREATE POLICY "own runs delete" ON public.investor_agent_runs FOR DELETE TO authenticated USING (user_id = auth.uid());
GRANT SELECT, DELETE ON public.investor_agent_runs TO authenticated;
GRANT ALL ON public.investor_agent_runs TO service_role;

-- Investors delivered by the agent stay unlocked for good.
ALTER TABLE public.billing_unlocks DROP CONSTRAINT IF EXISTS billing_unlocks_source_check;
ALTER TABLE public.billing_unlocks ADD CONSTRAINT billing_unlocks_source_check CHECK (source IN ('pass', 'free', 'agent'));

-- People read from websites, cached for 30 days (server only).
CREATE TABLE IF NOT EXISTS public.investor_enrichment (
  investor_id uuid PRIMARY KEY REFERENCES public.investors(id) ON DELETE CASCADE,
  people      jsonb NOT NULL DEFAULT '[]',
  sources     text[] NOT NULL DEFAULT '{}',
  fetched_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.company_enrichment (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  founders   jsonb NOT NULL DEFAULT '[]',
  sources    text[] NOT NULL DEFAULT '{}',
  fetched_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.investor_enrichment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_enrichment ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.investor_enrichment, public.company_enrichment TO service_role;

-- ── Candidates with evidence ────────────────────────────────────────────────
-- _sector / _stage are LIKE patterns ('%fintech%'); _geo are focus codes that count as a
-- geographic fit (country, region, 'AFRICA'); _africa is every African country code.
CREATE OR REPLACE FUNCTION public.investor_agent_candidates(
  _sector text[], _agnostic text[], _stage text[], _country text, _geo text[], _africa text[], _types text[], _exclude uuid[] DEFAULT '{}')
RETURNS TABLE (
  id uuid, slug text, name text, investor_type text, entity_kind text, website text, application_url text, hq_country text,
  countries_focus text[], sectors_focus text[], stages_focus text[], ticket_min_usd numeric, ticket_max_usd numeric, is_impact boolean,
  port_total int, port_sector int, port_country int, port_africa int, deals_total int, deals_stage int, last_deal date,
  avg_round_usd numeric, contacts int, sector_examples text[], country_examples text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH pc AS (
    SELECT p.investor_id, co.name,
           EXISTS (SELECT 1 FROM unnest(co.sectors) s WHERE lower(s) LIKE ANY (_sector)) AS in_sector,
           (_country <> '' AND (co.hq_country = _country OR _country = ANY (coalesce(co.countries, '{}')))) AS in_country,
           (co.hq_country = ANY (_africa) OR coalesce(co.countries, '{}') && _africa) AS in_africa
      FROM public.investor_portfolio p JOIN public.companies co ON co.id = p.company_id
  ), port AS (
    SELECT investor_id, count(*)::int AS port_total,
           count(*) FILTER (WHERE in_sector)::int AS port_sector,
           count(*) FILTER (WHERE in_sector AND (in_country OR (_country = '' AND in_africa)))::int AS port_country,
           count(*) FILTER (WHERE in_africa)::int AS port_africa,
           (array_agg(name ORDER BY in_country DESC, in_africa DESC) FILTER (WHERE in_sector))[1:3] AS sector_examples,
           (array_agg(name) FILTER (WHERE in_sector AND (in_country OR (_country = '' AND in_africa))))[1:3] AS country_examples
      FROM pc GROUP BY investor_id
  ), dl AS (
    SELECT di.investor_id, count(*)::int AS deals_total,
           count(*) FILTER (WHERE lower(coalesce(d.stage, '') || ' ' || coalesce(d.round_label, '')) LIKE ANY (_stage))::int AS deals_stage,
           max(d.date_announced) AS last_deal, avg(d.amount_usd) AS avg_round_usd
      FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
     WHERE d.status = 'published' GROUP BY di.investor_id
  ), ct AS (
    SELECT investor_id, count(*)::int AS n FROM public.investor_contacts GROUP BY investor_id
  )
  SELECT i.id, i.slug, i.name, i.investor_type, i.entity_kind, i.website, i.application_url, i.hq_country,
         i.countries_focus, i.sectors_focus, i.stages_focus, i.ticket_min_usd, i.ticket_max_usd, i.is_impact,
         coalesce(port.port_total, 0) AS port_total, coalesce(port.port_sector, 0) AS port_sector,
         coalesce(port.port_country, 0) AS port_country, coalesce(port.port_africa, 0) AS port_africa,
         coalesce(dl.deals_total, 0) AS deals_total, coalesce(dl.deals_stage, 0) AS deals_stage, dl.last_deal, dl.avg_round_usd,
         coalesce(ct.n, 0) AS contacts,
         port.sector_examples, port.country_examples
    FROM public.investors i
    LEFT JOIN port ON port.investor_id = i.id
    LEFT JOIN dl ON dl.investor_id = i.id
    LEFT JOIN ct ON ct.investor_id = i.id
   WHERE i.is_active
     AND i.investor_type = ANY (_types)
     AND NOT (i.id = ANY (_exclude))
     AND NOT ('us-only' = ANY (coalesce(i.tags, '{}')))
     AND (EXISTS (SELECT 1 FROM unnest(i.sectors_focus) s WHERE lower(s) LIKE ANY (_sector || _agnostic)) OR coalesce(port.port_sector, 0) > 0)
     AND (coalesce(i.countries_focus, '{}') && (_geo || _africa) OR coalesce(port.port_africa, 0) > 0 OR i.hq_country = ANY (_africa))
   LIMIT 600
$$;
REVOKE ALL ON FUNCTION public.investor_agent_candidates(text[], text[], text[], text, text[], text[], text[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investor_agent_candidates(text[], text[], text[], text, text[], text[], text[], uuid[]) TO service_role;
