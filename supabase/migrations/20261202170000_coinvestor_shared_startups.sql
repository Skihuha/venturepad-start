-- Investor network: for every co-investor, list WHICH startups they backed
-- together (not just how many), newest-known first.
CREATE OR REPLACE FUNCTION public.get_investor_network(_investor_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  RETURN (
  WITH mine AS (SELECT DISTINCT company_id FROM public.graph_investment_edges WHERE investor_id = _investor_id),
  shared AS (
    SELECT e.investor_id, c.id, c.slug, c.name
    FROM public.graph_investment_edges e
    JOIN mine m ON m.company_id = e.company_id
    JOIN public.companies c ON c.id = e.company_id
    WHERE e.investor_id <> _investor_id
    GROUP BY e.investor_id, c.id, c.slug, c.name),
  shared_by_inv AS (
    SELECT investor_id, jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name) ORDER BY name) startups
    FROM shared GROUP BY investor_id)
  SELECT jsonb_build_object(
    'co_investors', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'kind', i.entity_kind,
               'type', i.investor_type,
               -- count from the live list (the summary view is refreshed nightly)
               'shared_companies', coalesce(jsonb_array_length(sb.startups), e.shared_companies), 'shared_rounds', e.shared_rounds,
               'last_shared', e.last_shared_date, 'shared_startups', coalesce(sb.startups, '[]'::jsonb))
             ORDER BY coalesce(jsonb_array_length(sb.startups), e.shared_companies) DESC, e.shared_rounds DESC, i.name)
      FROM public.investor_coinvest_edges e
      JOIN public.investors i ON i.id = e.investor_b
      LEFT JOIN shared_by_inv sb ON sb.investor_id = e.investor_b
      WHERE e.investor_a = _investor_id), '[]'),
    'portfolio', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'website', c.website,
               'countries', c.countries, 'sectors', c.sectors,
               'evidence', p.evidence, 'label', public.graph_evidence_label(p.evidence, p.source_name),
               'source_url', p.source_url, 'confidence', p.confidence) ORDER BY p.confidence DESC, c.name)
      FROM public.investor_portfolio p JOIN public.companies c ON c.id = p.company_id
      WHERE p.investor_id = _investor_id), '[]'),
    'affiliations', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', o.id, 'slug', o.slug, 'name', o.name, 'role', a.role,
               'direction', CASE WHEN a.person_id = _investor_id THEN 'member_of' ELSE 'has_member' END))
      FROM public.investor_affiliations a
      JOIN public.investors o ON o.id = CASE WHEN a.person_id = _investor_id THEN a.org_id ELSE a.person_id END
      WHERE _investor_id IN (a.person_id, a.org_id)), '[]')));
END $$;
REVOKE EXECUTE ON FUNCTION public.get_investor_network(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_investor_network(uuid) TO authenticated;
