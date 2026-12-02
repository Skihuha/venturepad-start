-- ─────────────────────────────────────────────────────────────────────────────
-- Knowledge graph decisions (2026-12-02):
--  • Who sees it: signed-in founders and investors (and admins). Not anonymous.
--  • Angels get the same graph as funds: a person node (investors.entity_kind =
--    'person'), their investments, their co-investors (funds and angels alike),
--    and their affiliations (angel network / syndicate / fund partner).
--  • Licensed sources (Crunchbase, Briter, startuplist.africa, investor lists)
--    come in with evidence 'licensed_data' and the source named on every edge.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Who can read the graph ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.can_view_graph()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text IN ('founder', 'investor', 'admin'))
$$;
REVOKE EXECUTE ON FUNCTION public.can_view_graph() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_graph() TO authenticated;

DROP POLICY IF EXISTS "Anon reads active investors" ON public.investors;
DROP POLICY IF EXISTS "Users read investors" ON public.investors;
CREATE POLICY "Graph viewers read investors" ON public.investors FOR SELECT TO authenticated
  USING ((is_active AND public.can_view_graph()) OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Public reads companies" ON public.companies;
CREATE POLICY "Graph viewers read companies" ON public.companies FOR SELECT TO authenticated
  USING (public.can_view_graph());

DROP POLICY IF EXISTS "Public reads portfolio" ON public.investor_portfolio;
CREATE POLICY "Graph viewers read portfolio" ON public.investor_portfolio FOR SELECT TO authenticated
  USING (public.can_view_graph());

DROP POLICY IF EXISTS "Anon reads published deals" ON public.deals;
DROP POLICY IF EXISTS "Users read deals" ON public.deals;
CREATE POLICY "Graph viewers read deals" ON public.deals FOR SELECT TO authenticated
  USING ((status = 'published' AND public.can_view_graph()) OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Public reads deal investors" ON public.deal_investors;
CREATE POLICY "Graph viewers read deal investors" ON public.deal_investors FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_investors.deal_id));

DROP POLICY IF EXISTS "Read aliases" ON public.entity_aliases;
CREATE POLICY "Graph viewers read aliases" ON public.entity_aliases FOR SELECT TO authenticated USING (public.can_view_graph());
DROP POLICY IF EXISTS "Read external ids" ON public.entity_external_ids;
CREATE POLICY "Graph viewers read external ids" ON public.entity_external_ids FOR SELECT TO authenticated USING (public.can_view_graph());

-- Materialized views can't carry RLS: serve them through a checked function.
REVOKE SELECT ON public.investor_coinvest_edges, public.company_shared_investor_edges FROM anon, authenticated;

-- ── Angels as people ─────────────────────────────────────────────────────────
ALTER TABLE public.investors ADD COLUMN IF NOT EXISTS entity_kind text NOT NULL DEFAULT 'organization'
  CHECK (entity_kind IN ('organization', 'person'));
UPDATE public.investors SET entity_kind = 'person' WHERE investor_type = 'angel' AND entity_kind <> 'person';

-- Person ↔ organisation: angel network member, syndicate lead, fund partner, …
CREATE TABLE IF NOT EXISTS public.investor_affiliations (
  person_id uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  org_id uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'lead', 'partner', 'founder', 'advisor', 'scout', 'other')),
  source_url text,
  source_name text,
  evidence text NOT NULL DEFAULT 'open_data',
  confidence real NOT NULL DEFAULT 0.7,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (person_id, org_id, role),
  CHECK (person_id <> org_id)
);
CREATE INDEX IF NOT EXISTS investor_affiliations_org_idx ON public.investor_affiliations (org_id);
ALTER TABLE public.investor_affiliations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Graph viewers read affiliations" ON public.investor_affiliations;
CREATE POLICY "Graph viewers read affiliations" ON public.investor_affiliations FOR SELECT TO authenticated USING (public.can_view_graph());

-- ── Evidence: add licensed data ──────────────────────────────────────────────
ALTER TABLE public.investor_portfolio DROP CONSTRAINT IF EXISTS investor_portfolio_evidence_check;
ALTER TABLE public.investor_portfolio ADD CONSTRAINT investor_portfolio_evidence_check
  CHECK (evidence IN ('confirmed_deal', 'investor_listed', 'listing_claim', 'open_data', 'press', 'company_listed', 'licensed_data'));

-- Label shown next to every edge in the UI (one source of wording).
CREATE OR REPLACE FUNCTION public.graph_evidence_label(_evidence text, _source_name text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _evidence
    WHEN 'confirmed_deal'  THEN 'Confirmed deal'
    WHEN 'investor_listed' THEN 'Listed by the investor'
    WHEN 'listing_claim'   THEN 'Listed by the investor'
    WHEN 'company_listed'  THEN 'Listed by the startup'
    WHEN 'press'           THEN 'Reported in the press'
    WHEN 'open_data'       THEN 'Open data' || coalesce(' · ' || _source_name, '')
    WHEN 'licensed_data'   THEN coalesce(_source_name, 'Licensed data')
    ELSE coalesce(_source_name, 'Source on file') END
$$;

-- ── Ego graph for profiles: one call, checked access, no caps on the data ───
-- Returns the node's co-investors (funds AND angels), portfolio and the
-- startups sharing its investors, each with counts; the UI decides how many to show.
CREATE OR REPLACE FUNCTION public.get_investor_network(_investor_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'co_investors', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'kind', i.entity_kind,
               'type', i.investor_type, 'shared_companies', e.shared_companies, 'shared_rounds', e.shared_rounds,
               'last_shared', e.last_shared_date) ORDER BY e.shared_companies DESC, e.shared_rounds DESC, i.name)
      FROM public.investor_coinvest_edges e JOIN public.investors i ON i.id = e.investor_b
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
      WHERE _investor_id IN (a.person_id, a.org_id)), '[]'));
END $$;
REVOKE EXECUTE ON FUNCTION public.get_investor_network(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_investor_network(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_company_network(_company_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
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
      SELECT jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name,
               'shared_investors', e.shared_investors, 'jaccard', e.jaccard) ORDER BY e.shared_investors DESC, e.jaccard DESC)
      FROM public.company_shared_investor_edges e JOIN public.companies c ON c.id = e.company_y
      WHERE e.company_x = _company_id), '[]'));
END $$;
REVOKE EXECUTE ON FUNCTION public.get_company_network(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_network(uuid) TO authenticated;

-- ── Resolver: people stay people ─────────────────────────────────────────────
-- graph_upsert_node already takes extra.investor_type; a new 'angel' node is a person.
CREATE OR REPLACE FUNCTION public.graph_mark_people()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.investor_type = 'angel' THEN NEW.entity_kind := 'person'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS graph_mark_people ON public.investors;
CREATE TRIGGER graph_mark_people BEFORE INSERT OR UPDATE OF investor_type ON public.investors
  FOR EACH ROW EXECUTE FUNCTION public.graph_mark_people();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.investor_affiliations TO service_role;

-- The activity view reads investors/deals too: signed-in only.
REVOKE SELECT ON public.investor_activity FROM anon;
