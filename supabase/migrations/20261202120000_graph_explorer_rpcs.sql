-- ─────────────────────────────────────────────────────────────────────────────
-- Graph explorer read API (signed-in founders / investors / admins only).
--   graph_search(q)                      → investors + startups matching a name
--   get_graph_neighborhood(type, id, …)  → nodes + links around a node (1–2 hops)
--   graph_overview()                     → global numbers + biggest hubs
-- The graph is bipartite: investor —invested in→ startup. Co-investment is two
-- investors linked to the same startup; affiliations link angels to their
-- networks/funds.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW public.graph_investment_edges WITH (security_invoker = true) AS
SELECT p.investor_id, p.company_id, p.evidence, p.source_name, p.source_url, p.confidence
FROM public.investor_portfolio p
UNION ALL
SELECT DISTINCT ON (di.investor_id, d.company_id) di.investor_id, d.company_id, 'confirmed_deal', d.source_name, d.source_url, 0.95::real
FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published';
REVOKE ALL ON public.graph_investment_edges FROM anon;

CREATE OR REPLACE FUNCTION public.graph_search(_q text, _limit int DEFAULT 12)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE q text := public.graph_norm(_q);
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  IF q IS NULL OR length(q) < 2 THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((SELECT jsonb_agg(x ORDER BY (x->>'rank')::real DESC, (x->>'degree')::int DESC) FROM (
    SELECT jsonb_build_object('id', i.id, 'type', 'investor', 'kind', i.entity_kind, 'name', i.name, 'slug', i.slug,
             'subtitle', coalesce(i.investor_type, ''),
             'degree', (SELECT count(DISTINCT company_id) FROM public.graph_investment_edges e WHERE e.investor_id = i.id),
             'rank', CASE WHEN i.name_norm = q THEN 3 WHEN i.name_norm LIKE q || '%' THEN 2 ELSE extensions.similarity(i.name_norm, q) END) x
    FROM public.investors i
    WHERE i.is_active AND (i.name_norm LIKE '%' || q || '%' OR i.name_norm OPERATOR(extensions.%) q)
    UNION ALL
    SELECT jsonb_build_object('id', c.id, 'type', 'company', 'kind', 'organization', 'name', c.name, 'slug', c.slug,
             'subtitle', coalesce(array_to_string(c.sectors[1:2], ', '), ''),
             'degree', (SELECT count(DISTINCT investor_id) FROM public.graph_investment_edges e WHERE e.company_id = c.id),
             'rank', CASE WHEN c.name_norm = q THEN 3 WHEN c.name_norm LIKE q || '%' THEN 2 ELSE extensions.similarity(c.name_norm, q) END)
    FROM public.companies c
    WHERE c.name_norm LIKE '%' || q || '%' OR c.name_norm OPERATOR(extensions.%) q
    ORDER BY 1 LIMIT 200) s
  WHERE true LIMIT greatest(1, least(_limit, 50))), '[]'::jsonb);
END $$;

-- Nodes + links around a node. Hop 1 = direct neighbours (startups of an investor,
-- or investors of a startup); hop 2 = their neighbours, ranked by how many hop-1
-- nodes they connect to. _limit caps each hop for drawing; counts stay exact.
CREATE OR REPLACE FUNCTION public.get_graph_neighborhood(_type text, _id uuid, _hops int DEFAULT 2, _limit int DEFAULT 40)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE lim int := greatest(5, least(_limit, 150));
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  RETURN (
  WITH e AS (SELECT DISTINCT investor_id, company_id FROM public.graph_investment_edges),
  deg_i AS (SELECT investor_id id, count(*) d FROM e GROUP BY 1),
  deg_c AS (SELECT company_id id, count(*) d FROM e GROUP BY 1),
  hop1 AS (
    SELECT CASE WHEN _type = 'investor' THEN 'company' ELSE 'investor' END AS t, n.id, n.d
    FROM (
      SELECT e.company_id id, coalesce(dc.d, 0) d FROM e LEFT JOIN deg_c dc ON dc.id = e.company_id
      WHERE _type = 'investor' AND e.investor_id = _id
      UNION
      SELECT e.investor_id, coalesce(di.d, 0) FROM e LEFT JOIN deg_i di ON di.id = e.investor_id
      WHERE _type = 'company' AND e.company_id = _id
    ) n ORDER BY n.d DESC LIMIT lim),
  hop1_aff AS (  -- angels' networks / a network's members
    SELECT 'investor'::text t, CASE WHEN a.person_id = _id THEN a.org_id ELSE a.person_id END id, 0::bigint d
    FROM public.investor_affiliations a WHERE _type = 'investor' AND _id IN (a.person_id, a.org_id) LIMIT lim),
  hop2 AS (
    SELECT CASE WHEN _type = 'investor' THEN 'investor' ELSE 'company' END AS t, n.id, n.links AS d
    FROM (
      SELECT e.investor_id id, count(*) links FROM e JOIN hop1 h ON h.id = e.company_id
      WHERE _type = 'investor' AND e.investor_id <> _id GROUP BY 1
      UNION ALL
      SELECT e.company_id, count(*) FROM e JOIN hop1 h ON h.id = e.investor_id
      WHERE _type = 'company' AND e.company_id <> _id GROUP BY 1
    ) n WHERE _hops >= 2 ORDER BY n.links DESC LIMIT lim),
  picked AS (
    SELECT _type t, _id id, 0 hop, 0::bigint d
    UNION SELECT t, id, 1, d FROM hop1
    UNION SELECT t, id, 1, d FROM hop1_aff
    UNION SELECT t, id, 2, d FROM hop2),
  nodes AS (
    SELECT DISTINCT ON (p.t, p.id) p.t, p.id, p.hop,
      CASE p.t WHEN 'investor' THEN i.name ELSE c.name END AS name,
      CASE p.t WHEN 'investor' THEN i.slug ELSE c.slug END AS slug,
      CASE p.t WHEN 'investor' THEN i.entity_kind ELSE 'organization' END AS kind,
      CASE p.t WHEN 'investor' THEN i.investor_type ELSE array_to_string(c.sectors[1:1], '') END AS sub,
      CASE p.t WHEN 'investor' THEN coalesce(di.d, 0) ELSE coalesce(dc.d, 0) END AS degree
    FROM picked p
    LEFT JOIN public.investors i ON p.t = 'investor' AND i.id = p.id
    LEFT JOIN public.companies c ON p.t = 'company' AND c.id = p.id
    LEFT JOIN deg_i di ON p.t = 'investor' AND di.id = p.id
    LEFT JOIN deg_c dc ON p.t = 'company' AND dc.id = p.id
    WHERE coalesce(i.id, c.id) IS NOT NULL
    ORDER BY p.t, p.id, p.hop),
  links AS (
    SELECT jsonb_build_object('source', 'i:' || e.investor_id, 'target', 'c:' || e.company_id, 'kind', 'invested') l
    FROM e WHERE e.investor_id IN (SELECT id FROM nodes WHERE t = 'investor') AND e.company_id IN (SELECT id FROM nodes WHERE t = 'company')
    UNION ALL
    SELECT jsonb_build_object('source', 'i:' || a.person_id, 'target', 'i:' || a.org_id, 'kind', 'affiliation', 'role', a.role)
    FROM public.investor_affiliations a
    WHERE a.person_id IN (SELECT id FROM nodes WHERE t = 'investor') AND a.org_id IN (SELECT id FROM nodes WHERE t = 'investor'))
  SELECT jsonb_build_object(
    'center', CASE WHEN _type = 'investor' THEN 'i:' ELSE 'c:' END || _id,
    'nodes', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'key', CASE WHEN t = 'investor' THEN 'i:' ELSE 'c:' END || id, 'id', id, 'type', t, 'kind', kind,
        'name', name, 'slug', slug, 'sub', sub, 'degree', degree, 'hop', hop)) FROM nodes), '[]'),
    'links', coalesce((SELECT jsonb_agg(l) FROM links), '[]'),
    'totals', jsonb_build_object(
      'direct', (SELECT count(*) FROM e WHERE (_type = 'investor' AND e.investor_id = _id) OR (_type = 'company' AND e.company_id = _id)),
      'second', (SELECT count(*) FROM (
                  SELECT DISTINCT e2.investor_id x FROM e e1 JOIN e e2 ON e2.company_id = e1.company_id
                  WHERE _type = 'investor' AND e1.investor_id = _id AND e2.investor_id <> _id
                  UNION
                  SELECT DISTINCT e2.company_id FROM e e1 JOIN e e2 ON e2.investor_id = e1.investor_id
                  WHERE _type = 'company' AND e1.company_id = _id AND e2.company_id <> _id) s)))
  );
END $$;

CREATE OR REPLACE FUNCTION public.graph_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  RETURN (
  WITH e AS (SELECT DISTINCT investor_id, company_id FROM public.graph_investment_edges)
  SELECT jsonb_build_object(
    'investors', (SELECT count(*) FROM public.investors WHERE is_active),
    'angels', (SELECT count(*) FROM public.investors WHERE is_active AND entity_kind = 'person'),
    'startups', (SELECT count(*) FROM public.companies),
    'investments', (SELECT count(*) FROM e),
    'coinvest_pairs', (SELECT count(*) / 2 FROM public.investor_coinvest_edges),
    'affiliations', (SELECT count(*) FROM public.investor_affiliations),
    'top_investors', (SELECT jsonb_agg(x) FROM (
        SELECT jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'kind', i.entity_kind, 'type', i.investor_type,
                 'startups', count(*), 'co_investors', (SELECT count(*) FROM public.investor_coinvest_edges ce WHERE ce.investor_a = i.id)) x
        FROM e JOIN public.investors i ON i.id = e.investor_id GROUP BY i.id ORDER BY count(*) DESC LIMIT 12) s),
    'top_angels', (SELECT jsonb_agg(x) FROM (
        SELECT jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'kind', i.entity_kind, 'startups', count(*)) x
        FROM e JOIN public.investors i ON i.id = e.investor_id WHERE i.entity_kind = 'person'
        GROUP BY i.id ORDER BY count(*) DESC LIMIT 8) s),
    'top_startups', (SELECT jsonb_agg(x) FROM (
        SELECT jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'investors', count(*)) x
        FROM e JOIN public.companies c ON c.id = e.company_id GROUP BY c.id ORDER BY count(*) DESC LIMIT 12) s),
    'strongest_pairs', (SELECT jsonb_agg(x) FROM (
        SELECT jsonb_build_object('a', a.name, 'a_slug', a.slug, 'b', b.name, 'b_slug', b.slug, 'shared', ce.shared_companies) x
        FROM public.investor_coinvest_edges ce
        JOIN public.investors a ON a.id = ce.investor_a JOIN public.investors b ON b.id = ce.investor_b
        WHERE ce.investor_a < ce.investor_b ORDER BY ce.shared_companies DESC LIMIT 10) s))
  );
END $$;

REVOKE EXECUTE ON FUNCTION public.graph_search(text, int) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_graph_neighborhood(text, uuid, int, int) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.graph_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.graph_search(text, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_graph_neighborhood(text, uuid, int, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.graph_overview() TO authenticated;
