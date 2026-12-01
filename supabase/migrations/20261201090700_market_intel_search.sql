-- ─────────────────────────────────────────────────────────────────────────────
-- search_investors(): the investor directory query (filter + activity sort +
-- pagination in one round trip). SECURITY INVOKER, so RLS still applies.
--
-- Country filter matches an investor when ANY of these hold:
--   • HQ in that country          • that country is in countries_focus
--   • its region is in focus      • pan-African focus (for African countries)
--   • it has backed a company operating in that country
-- Sector filter matches stated sector focus OR a deal in that sector.
-- ─────────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.search_investors(text, text[], text, text, boolean, boolean, numeric, text, int, int);
CREATE FUNCTION public.search_investors(
  p_q           text    DEFAULT NULL,
  p_types       text[]  DEFAULT NULL,
  p_country     text    DEFAULT NULL,
  p_sector      text    DEFAULT NULL,
  p_active_only boolean DEFAULT false,
  p_include_us  boolean DEFAULT true,
  p_min_ticket  numeric DEFAULT NULL,
  p_sort        text    DEFAULT 'activity',
  p_limit       int     DEFAULT 24,
  p_offset      int     DEFAULT 0
)
RETURNS TABLE (
  id uuid, slug text, name text, investor_type text, description text, website text, application_url text,
  hq_country text, hq_city text, hq_region text, countries_focus text[], sectors_focus text[], stages_focus text[],
  instruments text[], ticket_min_usd numeric, ticket_max_usd numeric, ticket_display text, is_impact boolean,
  tags text[], verification_status text, source text,
  deals_total bigint, deals_12m bigint, leads_12m bigint, portfolio_count bigint, last_deal_date date,
  total_count bigint
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH params AS (
    SELECT nullif(btrim(p_q), '')                                     AS q,
           nullif(btrim(p_country), '')                               AS country,
           (SELECT region FROM public.ref_countries r WHERE r.iso2 = nullif(btrim(p_country), '')) AS region,
           nullif(btrim(p_sector), '')                                AS sector
  ),
  f AS (
    SELECT i.*, a.deals_total, a.deals_12m, a.leads_12m, a.portfolio_count, a.last_deal_date
    FROM public.investors i
    JOIN public.investor_activity a ON a.investor_id = i.id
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
$$;
GRANT EXECUTE ON FUNCTION public.search_investors(text, text[], text, text, boolean, boolean, numeric, text, int, int)
  TO anon, authenticated, service_role;
