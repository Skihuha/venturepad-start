-- ─────────────────────────────────────────────────────────────────────────────
-- Network background: a nightly, pre-laid-out snapshot of the whole graph.
-- The graph-snapshot Edge Function computes positions (VenturePrep at the
-- centre, rings outward by distance) and stores one compact JSON document here.
-- The browser only draws it: nothing heavy runs on the user's device.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.graph_snapshots (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  node_count int NOT NULL,
  edge_count int NOT NULL,
  data jsonb NOT NULL
);
ALTER TABLE public.graph_snapshots ENABLE ROW LEVEL SECURITY;  -- read only through the function below

-- Returns the newest snapshot, or NULL when the caller already has it
-- (_have = the created_at the browser cached), so repeat visits cost one tiny call.
CREATE OR REPLACE FUNCTION public.get_graph_snapshot(_have timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.graph_snapshots;
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.graph_snapshots ORDER BY created_at DESC LIMIT 1;
  IF s.id IS NULL THEN RETURN NULL; END IF;
  IF _have IS NOT NULL AND s.created_at <= _have THEN
    RETURN jsonb_build_object('unchanged', true, 'generated_at', s.created_at);
  END IF;
  RETURN s.data || jsonb_build_object('generated_at', s.created_at);
END $$;
REVOKE EXECUTE ON FUNCTION public.get_graph_snapshot(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_graph_snapshot(timestamptz) TO authenticated;

-- Raw material for the snapshot builder (server-side only).
CREATE OR REPLACE FUNCTION public.graph_snapshot_source()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH e AS (SELECT DISTINCT investor_id, company_id FROM public.graph_investment_edges),
  inv AS (
    SELECT i.id, i.name, i.slug, i.entity_kind, i.profile_depth FROM public.investors i
    WHERE i.is_active AND (EXISTS (SELECT 1 FROM e WHERE e.investor_id = i.id)
       OR EXISTS (SELECT 1 FROM public.investor_affiliations a WHERE i.id IN (a.person_id, a.org_id)))),
  com AS (SELECT c.id, c.name, c.slug FROM public.companies c WHERE EXISTS (SELECT 1 FROM e WHERE e.company_id = c.id))
  SELECT jsonb_build_object(
    'investors', (SELECT coalesce(jsonb_agg(jsonb_build_array(id, name, slug, entity_kind = 'person', profile_depth = 'full')), '[]') FROM inv),
    'companies', (SELECT coalesce(jsonb_agg(jsonb_build_array(id, name, slug)), '[]') FROM com),
    'invested', (SELECT coalesce(jsonb_agg(jsonb_build_array(investor_id, company_id)), '[]') FROM e
                 WHERE investor_id IN (SELECT id FROM inv)),
    'affiliations', (SELECT coalesce(jsonb_agg(jsonb_build_array(person_id, org_id)), '[]') FROM public.investor_affiliations
                 WHERE person_id IN (SELECT id FROM inv) AND org_id IN (SELECT id FROM inv)))
$$;
REVOKE EXECUTE ON FUNCTION public.graph_snapshot_source() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.graph_snapshot_source() TO service_role;
GRANT SELECT, INSERT, DELETE ON public.graph_snapshots TO service_role;
GRANT USAGE ON SEQUENCE public.graph_snapshots_id_seq TO service_role;
