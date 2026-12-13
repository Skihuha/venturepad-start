-- ── Investor Match: backers of companies like yours first ──────────────────
-- What an investor DOES beats what it says. A fund counts as backing the founder's sector
-- when it is in a round we hold (deal_investors) or lists the company on its portfolio, and
-- the company is in the sector by its tags, or by its description when it has no tags.
-- Each candidate now carries those companies ("peers"), how many raised in the last N years,
-- how many are in the founder's country (and raised lately there), and companies in sectors
-- next to the founder's.
-- investor_sector_map lists the founder's sector itself: who raised lately and who backed them.

DROP FUNCTION IF EXISTS public.investor_agent_candidates(text[], text[], text[], text, text[], text[], text[], uuid[]);
DROP FUNCTION IF EXISTS public.investor_agent_candidates(text[], text[], text[], text, text[], text[], text[], uuid[], text, text, text, text, date);

-- Every investor–company pair we know: portfolio pages and rounds on record (latest round date, led or not).
CREATE OR REPLACE FUNCTION public.investor_company_pairs()
RETURNS TABLE (investor_id uuid, company_id uuid, last_round date, lead boolean, source text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH b AS (
    SELECT p.investor_id, p.company_id, NULL::date AS d, false AS lead, p.source_url AS src FROM public.investor_portfolio p
    UNION ALL
    SELECT di.investor_id, d.company_id, d.date_announced, di.role = 'lead', d.source_url
      FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
     WHERE d.status = 'published' AND d.company_id IS NOT NULL
  )
  SELECT investor_id, company_id, max(d), bool_or(lead), (array_agg(src ORDER BY d DESC NULLS LAST))[1]
    FROM b GROUP BY investor_id, company_id
$$;
REVOKE ALL ON FUNCTION public.investor_company_pairs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investor_company_pairs() TO service_role;

-- Where a company sits for one founder's search: sector, nearby sector, country, region, Africa.
CREATE OR REPLACE FUNCTION public.company_fit(
  _sectors text[], _description text, _hq text, _countries text[],
  _core text, _near text, _country text, _country_re text, _geo text[], _africa text[], _africa_re text,
  OUT in_sector boolean, OUT in_near boolean, OUT in_country boolean, OUT in_region boolean, OUT in_africa boolean)
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  WITH t AS (
    SELECT CASE WHEN cardinality(coalesce(_sectors, '{}')) > 0 THEN array_to_string(_sectors, ' ') ELSE coalesce(_description, '') END AS txt,
           cardinality(coalesce(_sectors, '{}')) = 0 AND _hq IS NULL AND cardinality(coalesce(_countries, '{}')) = 0 AS no_place
  )
  SELECT
    _core <> '' AND t.txt ~* _core,
    NOT (_core <> '' AND t.txt ~* _core) AND _near <> '' AND t.txt ~* _near,
    _country <> '' AND (_hq = _country OR _country = ANY (coalesce(_countries, '{}'))
                        OR (_hq IS NULL AND _country_re <> '' AND coalesce(_description, '') ~* _country_re)),
    _hq = ANY (_geo) OR coalesce(_countries, '{}') && _geo,
    _hq = ANY (_africa) OR coalesce(_countries, '{}') && _africa
      OR (_hq IS NULL AND _africa_re <> '' AND coalesce(_description, '') ~* _africa_re)
  FROM t
$$;

CREATE FUNCTION public.investor_agent_candidates(
  _sector text[], _agnostic text[], _stage text[], _country text, _geo text[], _africa text[], _types text[], _exclude uuid[],
  _core text, _near text, _country_re text, _africa_re text, _since date)
RETURNS TABLE (
  id uuid, slug text, name text, investor_type text, entity_kind text, website text, application_url text, hq_country text,
  countries_focus text[], sectors_focus text[], stages_focus text[], ticket_min_usd numeric, ticket_max_usd numeric, is_impact boolean,
  port_total int, port_sector int, port_country int, port_africa int, deals_total int, deals_stage int, last_deal date,
  avg_round_usd numeric, contacts int, sector_examples text[], country_examples text[],
  leads int, confirmed boolean, open_to_pitches boolean,
  peer_n int, peer_recent int, peer_local int, peer_recent_local int, near_n int, peers jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH pairs AS (
    SELECT * FROM public.investor_company_pairs()
  ), pc AS (
    SELECT DISTINCT ON (p.investor_id, public.company_key(co.name))
           p.investor_id, co.name, co.hq_country, p.last_round, p.lead, p.source, f.*
      FROM pairs p JOIN public.companies co ON co.id = p.company_id
      CROSS JOIN LATERAL public.company_fit(co.sectors, co.description, co.hq_country, co.countries,
                                            _core, _near, _country, _country_re, _geo, _africa, _africa_re) f
     ORDER BY p.investor_id, public.company_key(co.name), p.last_round DESC NULLS LAST, length(co.name)
  ), port AS (
    SELECT investor_id, count(*)::int AS port_total,
           count(*) FILTER (WHERE in_sector)::int AS port_sector,
           count(*) FILTER (WHERE in_sector AND (in_country OR (_country = '' AND in_africa)))::int AS port_country,
           count(*) FILTER (WHERE in_africa)::int AS port_africa,
           (array_agg(name ORDER BY in_country DESC, in_africa DESC) FILTER (WHERE in_sector))[1:3] AS sector_examples,
           (array_agg(name) FILTER (WHERE in_sector AND (in_country OR (_country = '' AND in_africa))))[1:3] AS country_examples,
           count(*) FILTER (WHERE in_sector AND in_africa)::int AS peer_n,
           count(*) FILTER (WHERE in_sector AND in_africa AND last_round >= _since)::int AS peer_recent,
           count(*) FILTER (WHERE in_sector AND in_country)::int AS peer_local,
           count(*) FILTER (WHERE in_sector AND in_country AND last_round >= _since)::int AS peer_recent_local,
           count(*) FILTER (WHERE in_near AND in_africa)::int AS near_n,
           to_jsonb((array_agg(jsonb_build_object(
               'name', name, 'country', hq_country, 'date', last_round, 'lead', lead, 'source', source, 'near', in_near)
             ORDER BY in_sector DESC, in_country DESC, in_region DESC, last_round DESC NULLS LAST, name)
             FILTER (WHERE (in_sector OR in_near) AND in_africa))[1:6]) AS peers
      FROM pc GROUP BY investor_id
  ), dl AS (
    SELECT di.investor_id, count(*)::int AS deals_total,
           count(*) FILTER (WHERE lower(coalesce(d.stage, '') || ' ' || coalesce(d.round_label, '')) LIKE ANY (_stage))::int AS deals_stage,
           count(*) FILTER (WHERE di.role = 'lead')::int AS leads,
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
         coalesce(ct.n, 0) AS contacts, port.sector_examples, port.country_examples,
         coalesce(dl.leads, 0) AS leads, (i.confirmed_by_fund_at IS NOT NULL) AS confirmed, i.open_to_pitches,
         coalesce(port.peer_n, 0) AS peer_n, coalesce(port.peer_recent, 0) AS peer_recent, coalesce(port.peer_local, 0) AS peer_local,
         coalesce(port.peer_recent_local, 0) AS peer_recent_local,
         coalesce(port.near_n, 0) AS near_n, coalesce(port.peers, '[]'::jsonb) AS peers
    FROM public.investors i
    LEFT JOIN port ON port.investor_id = i.id
    LEFT JOIN dl ON dl.investor_id = i.id
    LEFT JOIN ct ON ct.investor_id = i.id
   WHERE i.is_active
     AND i.investor_type = ANY (_types)
     AND NOT (i.id = ANY (_exclude))
     AND i.open_to_pitches IS DISTINCT FROM false
     AND NOT ('us-only' = ANY (coalesce(i.tags, '{}')))
     AND (EXISTS (SELECT 1 FROM unnest(i.sectors_focus) s WHERE lower(s) LIKE ANY (_sector || _agnostic))
          OR coalesce(port.port_sector, 0) > 0 OR coalesce(port.near_n, 0) > 0)
     AND (coalesce(i.countries_focus, '{}') && (_geo || _africa) OR coalesce(port.port_africa, 0) > 0 OR i.hq_country = ANY (_africa))
   -- Backers of companies like the founder's always make the cut.
   ORDER BY coalesce(port.peer_n, 0) DESC, coalesce(port.near_n, 0) DESC
   LIMIT 800
$$;
REVOKE ALL ON FUNCTION public.investor_agent_candidates(text[], text[], text[], text, text[], text[], text[], uuid[], text, text, text, text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investor_agent_candidates(text[], text[], text[], text, text[], text[], text[], uuid[], text, text, text, text, date) TO service_role;

-- The founder's sector itself: African companies in it (or next to it) with a round since _since,
-- newest first, the founder's country first, and every investor in those rounds.
CREATE OR REPLACE FUNCTION public.investor_sector_map(
  _core text, _near text, _country text, _country_re text, _geo text[], _africa text[], _africa_re text, _since date)
RETURNS TABLE (company text, country text, near boolean, local boolean, last_round date, round text, amount_usd numeric,
               source text, investors jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH r AS (
    SELECT DISTINCT ON (public.company_key(co.name)) co.id AS company_id, co.name, co.hq_country, f.in_near,
           (f.in_country OR (_country <> '' AND f.in_region)) AS local,
           d.id AS deal_id, d.date_announced, coalesce(nullif(d.round_label, ''), d.stage) AS round, d.amount_usd, d.source_url
      FROM public.deals d JOIN public.companies co ON co.id = d.company_id
      CROSS JOIN LATERAL public.company_fit(co.sectors, co.description, co.hq_country, co.countries,
                                            _core, _near, _country, _country_re, _geo, _africa, _africa_re) f
     WHERE d.status = 'published' AND d.date_announced >= _since AND (f.in_sector OR f.in_near) AND f.in_africa
     ORDER BY public.company_key(co.name), d.date_announced DESC
  ), ranked AS (
    SELECT r.*, row_number() OVER (PARTITION BY r.in_near ORDER BY r.local DESC, r.date_announced DESC) AS n FROM r
  )
  SELECT x.name, x.hq_country, x.in_near, x.local, x.date_announced, x.round, x.amount_usd, x.source_url,
         coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id', i.id, 'name', i.name, 'lead', di.role = 'lead'))
                     FROM public.deal_investors di JOIN public.deals d2 ON d2.id = di.deal_id JOIN public.investors i ON i.id = di.investor_id
                    WHERE d2.company_id = x.company_id AND d2.status = 'published' AND d2.date_announced >= _since), '[]'::jsonb)
    FROM ranked x
   WHERE (NOT x.in_near AND x.n <= 12) OR (x.in_near AND x.n <= 6)
   ORDER BY x.in_near, x.local DESC, x.date_announced DESC
$$;
REVOKE ALL ON FUNCTION public.investor_sector_map(text, text, text, text, text[], text[], text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investor_sector_map(text, text, text, text, text[], text[], text, date) TO service_role;
