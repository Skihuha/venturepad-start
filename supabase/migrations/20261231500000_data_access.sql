-- ── Data access: no bulk copying of the Market (review 2026-12, D1/S3) ───────
-- Before: every signed-in account could read the investors, companies and deals
-- tables page by page, and download the whole network with names in one call.
-- After:
--   * those tables are read by admins only (and a fund's claimant reads its own
--     row); the Market's lists and profiles come from the market-read Edge
--     Function or from the RPCs below;
--   * the Market RPCs a person pages through are metered per person
--     (read_meter: 300 an hour, 1,500 a day; admins and server jobs are exempt);
--   * the network snapshot comes without names unless the viewer is an admin or
--     has a data plan; names are looked up a few at a time (graph_node_names,
--     graph_name_search) from a daily allowance of 1,500.
-- A metered RPC is a thin wrapper around <name>_core. When you change one,
-- replace <name>_core, not the wrapper (test: read_meter_test.sql).

-- ── Counters ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.read_quota (
  key text NOT NULL,
  day date NOT NULL,
  n integer NOT NULL DEFAULT 0,
  PRIMARY KEY (key, day)
);
ALTER TABLE public.read_quota ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.read_quota FROM PUBLIC, anon, authenticated;

-- Takes _n from today's allowance of _limit (Nairobi day). False when it would go over.
CREATE OR REPLACE FUNCTION public.quota_take(_key text, _n integer, _limit integer)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE d date := (now() AT TIME ZONE 'Africa/Nairobi')::date; used integer;
BEGIN
  INSERT INTO public.read_quota (key, day, n) VALUES (_key, d, 0) ON CONFLICT DO NOTHING;
  UPDATE public.read_quota SET n = n + _n WHERE key = _key AND day = d AND n + _n <= _limit RETURNING n INTO used;
  RETURN used IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.quota_take(text, integer, integer) FROM PUBLIC, anon, authenticated;

-- Admins, server jobs (no signed-in user) and people with a data plan are not metered.
CREATE OR REPLACE FUNCTION public.read_unmetered()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin')
      OR EXISTS (SELECT 1 FROM public.data_plan_pass(auth.uid()) p WHERE p.pass_id IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public.read_unmetered() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.read_meter(_feature text DEFAULT 'market')
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF public.read_unmetered() THEN RETURN; END IF;
  IF NOT public.rl_hit('read:' || _feature || ':' || uid, 300, 3600)
     OR NOT public.quota_take('read:' || _feature || ':' || uid, 1, 1500) THEN
    RAISE EXCEPTION 'You have looked at a lot of the Market today. Try again tomorrow, or ask us about a data plan.'
      USING ERRCODE = '54000';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.read_meter(text) FROM PUBLIC, anon, authenticated;

-- ── Metered wrappers ────────────────────────────────────────────────────────
ALTER FUNCTION public.market_explore(jsonb, integer) RENAME TO market_explore_core;
ALTER FUNCTION public.market_round(uuid) RENAME TO market_round_core;
ALTER FUNCTION public.market_investor_search(text) RENAME TO market_investor_search_core;
ALTER FUNCTION public.investor_insights(uuid) RENAME TO investor_insights_core;
ALTER FUNCTION public.company_profile(text) RENAME TO company_profile_core;
ALTER FUNCTION public.company_round_history(uuid) RENAME TO company_round_history_core;
ALTER FUNCTION public.investor_shared_rounds(uuid, uuid) RENAME TO investor_shared_rounds_core;
ALTER FUNCTION public.company_programmes(text) RENAME TO company_programmes_core;

REVOKE ALL ON FUNCTION public.market_explore_core(jsonb, integer), public.market_round_core(uuid),
  public.market_investor_search_core(text), public.investor_insights_core(uuid), public.company_profile_core(text),
  public.company_round_history_core(uuid), public.investor_shared_rounds_core(uuid, uuid), public.company_programmes_core(text)
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.market_explore(_filters jsonb DEFAULT '{}'::jsonb, _offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.market_explore_core(_filters, _offset); END $$;
CREATE FUNCTION public.market_round(_deal uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.market_round_core(_deal); END $$;
CREATE FUNCTION public.market_investor_search(_q text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.market_investor_search_core(_q); END $$;
CREATE FUNCTION public.investor_insights(_investor uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.investor_insights_core(_investor); END $$;
CREATE FUNCTION public.company_profile(_company text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.company_profile_core(_company); END $$;
CREATE FUNCTION public.company_round_history(_company uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.company_round_history_core(_company); END $$;
CREATE FUNCTION public.investor_shared_rounds(_a uuid, _b uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.investor_shared_rounds_core(_a, _b); END $$;
CREATE FUNCTION public.company_programmes(_company text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.company_programmes_core(_company); END $$;

REVOKE ALL ON FUNCTION public.market_explore(jsonb, integer), public.market_round(uuid), public.market_investor_search(text),
  public.investor_insights(uuid), public.company_profile(text), public.company_round_history(uuid),
  public.investor_shared_rounds(uuid, uuid), public.company_programmes(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_explore(jsonb, integer), public.market_round(uuid), public.market_investor_search(text),
  public.investor_insights(uuid), public.company_profile(text), public.company_round_history(uuid),
  public.investor_shared_rounds(uuid, uuid), public.company_programmes(text) TO authenticated, service_role;

-- The older network explorer RPCs (graph.ts): metered the same way; search capped at 20.
ALTER FUNCTION public.graph_search(text, integer) RENAME TO graph_search_core;
ALTER FUNCTION public.get_graph_neighborhood(text, uuid, integer, integer) RENAME TO get_graph_neighborhood_core;
ALTER FUNCTION public.get_investor_network(uuid) RENAME TO get_investor_network_core;
ALTER FUNCTION public.get_company_network(uuid) RENAME TO get_company_network_core;
REVOKE ALL ON FUNCTION public.graph_search_core(text, integer), public.get_graph_neighborhood_core(text, uuid, integer, integer),
  public.get_investor_network_core(uuid), public.get_company_network_core(uuid) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.graph_search(_q text, _limit integer DEFAULT 12)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.graph_search_core(_q, LEAST(GREATEST(coalesce(_limit, 12), 1), 20)); END $$;
CREATE FUNCTION public.get_graph_neighborhood(_type text, _id uuid, _hops integer DEFAULT 2, _limit integer DEFAULT 40)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.get_graph_neighborhood_core(_type, _id, LEAST(coalesce(_hops, 2), 2), LEAST(coalesce(_limit, 40), 60)); END $$;
CREATE FUNCTION public.get_investor_network(_investor_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.get_investor_network_core(_investor_id); END $$;
CREATE FUNCTION public.get_company_network(_company_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.read_meter('market'); RETURN public.get_company_network_core(_company_id); END $$;
REVOKE ALL ON FUNCTION public.graph_search(text, integer), public.get_graph_neighborhood(text, uuid, integer, integer),
  public.get_investor_network(uuid), public.get_company_network(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.graph_search(text, integer), public.get_graph_neighborhood(text, uuid, integer, integer),
  public.get_investor_network(uuid), public.get_company_network(uuid) TO authenticated, service_role;

-- search_investors now runs only on the server (market-read).
REVOKE ALL ON FUNCTION public.search_investors(text, text[], text, text, boolean, boolean, numeric, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_investors(text, text[], text, text, boolean, boolean, numeric, text, integer, integer) TO service_role;

-- ── The network snapshot ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_graph_snapshot(_have timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.graph_snapshots; blank jsonb;
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.graph_snapshots ORDER BY created_at DESC LIMIT 1;
  IF s.id IS NULL THEN RETURN NULL; END IF;
  IF _have IS NOT NULL AND s.created_at <= _have THEN
    RETURN jsonb_build_object('unchanged', true, 'generated_at', s.created_at);
  END IF;
  PERFORM public.read_meter('graph');
  IF public.read_unmetered() THEN
    RETURN s.data || jsonb_build_object('generated_at', s.created_at, 'named', true);
  END IF;
  -- Positions and links only; names come from graph_node_names / graph_name_search.
  SELECT coalesce(jsonb_agg(to_jsonb(''::text)), '[]'::jsonb) INTO blank FROM jsonb_array_elements(s.data->'nm');
  RETURN s.data || jsonb_build_object('nm', blank, 'sl', blank, 'generated_at', s.created_at, 'named', false);
END $$;
REVOKE ALL ON FUNCTION public.get_graph_snapshot(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_graph_snapshot(timestamptz) TO authenticated;

-- Names of up to 60 network nodes: {id: [name, slug]}. Counts each name against 1,500 a day.
CREATE OR REPLACE FUNCTION public.graph_node_names(_ids text[])
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE ids text[]; out jsonb;
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  ids := (SELECT array_agg(DISTINCT x) FROM unnest(coalesce(_ids, '{}')) x WHERE x ~ '^[0-9a-f-]{36}$');
  IF ids IS NULL THEN RETURN '{}'::jsonb; END IF;
  ids := ids[1:60];
  IF NOT public.read_unmetered() AND NOT public.quota_take('names:' || auth.uid(), cardinality(ids), 1500) THEN
    RAISE EXCEPTION 'You have looked up a lot of names today. Try again tomorrow.' USING ERRCODE = '54000';
  END IF;
  SELECT coalesce(jsonb_object_agg(id::text, jsonb_build_array(name, slug)), '{}'::jsonb) INTO out FROM (
    SELECT i.id, i.name, i.slug FROM public.investors i WHERE i.id::text = ANY (ids) AND i.is_active
    UNION ALL
    SELECT c.id, c.name, c.slug FROM public.companies c WHERE c.id::text = ANY (ids)) n;
  RETURN out;
END $$;

-- Up to 8 nodes whose name contains _q (2+ letters): [{id, name, slug}].
CREATE OR REPLACE FUNCTION public.graph_name_search(_q text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE q text := btrim(coalesce(_q, '')); out jsonb;
BEGIN
  IF NOT public.can_view_graph() THEN RAISE EXCEPTION 'Sign in as a founder or investor' USING ERRCODE = '42501'; END IF;
  IF length(q) < 2 THEN RETURN '[]'::jsonb; END IF;
  IF NOT public.read_unmetered() AND NOT public.quota_take('names:' || auth.uid(), 8, 1500) THEN
    RAISE EXCEPTION 'You have looked up a lot of names today. Try again tomorrow.' USING ERRCODE = '54000';
  END IF;
  q := '%' || replace(replace(replace(left(q, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'slug', slug)), '[]'::jsonb) INTO out FROM (
    (SELECT i.id::text, i.name, i.slug FROM public.investors i WHERE i.is_active AND i.name ILIKE q ORDER BY length(i.name) LIMIT 8)
    UNION ALL
    (SELECT c.id::text, c.name, c.slug FROM public.companies c WHERE c.name ILIKE q ORDER BY length(c.name) LIMIT 8)
    LIMIT 8) r;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.graph_node_names(text[]), public.graph_name_search(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.graph_node_names(text[]), public.graph_name_search(text) TO authenticated;

-- ── Close the tables to browsers ────────────────────────────────────────────
DROP POLICY IF EXISTS "Graph viewers read investors" ON public.investors;
CREATE POLICY "Claimants read their fund" ON public.investors FOR SELECT TO authenticated USING (claimed_by = auth.uid());
DROP POLICY IF EXISTS "Graph viewers read companies" ON public.companies;
DROP POLICY IF EXISTS "Graph viewers read deals" ON public.deals;
DROP POLICY IF EXISTS "Graph viewers read deal investors" ON public.deal_investors;
DROP POLICY IF EXISTS "Graph viewers read company facts" ON public.company_facts;
DROP POLICY IF EXISTS "Read facts of published deals" ON public.deal_facts;
DROP POLICY IF EXISTS "Read sources of published deals" ON public.deal_sources;
DROP POLICY IF EXISTS "Graph viewers read affiliations" ON public.investor_affiliations;

DO $$
DECLARE t text; p record;
BEGIN
  -- Any other "every graph viewer" read policy on these tables goes too.
  FOREACH t IN ARRAY ARRAY['investor_portfolio', 'entity_aliases', 'entity_external_ids', 'cohort_companies', 'programme_cohorts',
                           'companies', 'company_facts', 'investor_affiliations']
  LOOP
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND cmd = 'SELECT'
               AND qual ~ 'can_view_graph' AND qual !~ 'has_role'
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
  END LOOP;
END $$;

-- Admins keep reading everything (each table already has an admin policy, or gets one here).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['investor_portfolio', 'entity_aliases', 'entity_external_ids', 'cohort_companies', 'programme_cohorts',
                           'company_facts', 'investor_affiliations', 'deal_facts', 'deal_sources']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND qual ~ 'has_role') THEN
      EXECUTE format('CREATE POLICY "Admins read %s" ON public.%I FOR SELECT TO authenticated USING (public.has_role(auth.uid(), ''admin''))', t, t);
    END IF;
  END LOOP;
END $$;
