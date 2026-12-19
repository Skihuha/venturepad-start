-- ── One node per investor: stop the duplicate snowball ────────────────────────
-- graph_upsert_node made a new node whenever a name matched more than one, so
-- each re-read of an article added another copy ("Catalyst Fund" reached 74
-- rows, one round listed it 60 times, and the co-investor graph paired it with
-- itself 1,916 times). Now:
--   1. an ambiguous name resolves to the best-known node (graph_best_node);
--   2. graph_merge also moves team, fund news, affiliations, notes and
--      enrichment (tables added after it was written, which a merge deleted);
--   3. name-only duplicates are folded in now and every night (graph_fold_name_only).

-- The node to keep among those sharing a normalised name: a full profile first,
-- then the most rounds and portfolio links, then the oldest.
CREATE OR REPLACE FUNCTION public.graph_best_node(_type text, _norm text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x FROM (
    SELECT i.id x, (i.profile_depth = 'full') full_p,
           (SELECT count(*) FROM public.investor_portfolio p WHERE p.investor_id = i.id)
           + (SELECT count(*) FROM public.deal_investors di WHERE di.investor_id = i.id) links, i.created_at
    FROM public.investors i
    WHERE _type = 'investor' AND (i.name_norm = _norm OR i.id IN (
      SELECT entity_id FROM public.entity_aliases WHERE entity_type = 'investor' AND alias_norm = _norm))
    UNION ALL
    SELECT c.id, (c.profile_depth = 'full'), (SELECT count(*) FROM public.deals d WHERE d.company_id = c.id), c.created_at
    FROM public.companies c
    WHERE _type = 'company' AND (c.name_norm = _norm OR c.id IN (
      SELECT entity_id FROM public.entity_aliases WHERE entity_type = 'company' AND alias_norm = _norm))
  ) s ORDER BY full_p DESC NULLS LAST, links DESC, created_at LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.graph_best_node(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.graph_best_node(text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.graph_merge(_type text, _keep uuid, _drop uuid, _reason text DEFAULT NULL, _by text DEFAULT 'auto')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE snap jsonb; moved jsonb := '{}'; n int;
BEGIN
  IF _keep = _drop THEN RETURN; END IF;
  IF _type = 'investor' THEN
    SELECT to_jsonb(i) INTO snap FROM public.investors i WHERE id = _drop;
    IF snap IS NULL OR NOT EXISTS (SELECT 1 FROM public.investors WHERE id = _keep) THEN RETURN; END IF;
    -- rounds
    DELETE FROM public.deal_investors d WHERE investor_id = _drop
      AND EXISTS (SELECT 1 FROM public.deal_investors k WHERE k.deal_id = d.deal_id AND k.investor_id = _keep);
    UPDATE public.deal_investors SET investor_id = _keep WHERE investor_id = _drop; GET DIAGNOSTICS n = ROW_COUNT; moved := moved || jsonb_build_object('deal_investors', n);
    -- portfolio: keep the stronger evidence
    UPDATE public.investor_portfolio k SET
      confidence = greatest(k.confidence, d.confidence),
      evidence = CASE WHEN d.confidence > k.confidence THEN d.evidence ELSE k.evidence END,
      source_url = coalesce(k.source_url, d.source_url), first_seen = least(k.first_seen, d.first_seen)
    FROM public.investor_portfolio d WHERE d.investor_id = _drop AND k.investor_id = _keep AND k.company_id = d.company_id;
    DELETE FROM public.investor_portfolio d WHERE investor_id = _drop
      AND EXISTS (SELECT 1 FROM public.investor_portfolio k WHERE k.investor_id = _keep AND k.company_id = d.company_id);
    UPDATE public.investor_portfolio SET investor_id = _keep WHERE investor_id = _drop; GET DIAGNOSTICS n = ROW_COUNT; moved := moved || jsonb_build_object('investor_portfolio', n);
    DELETE FROM public.investor_contacts d WHERE investor_id = _drop AND EXISTS (
      SELECT 1 FROM public.investor_contacts k WHERE k.investor_id = _keep AND k.email IS NOT DISTINCT FROM d.email AND k.phone IS NOT DISTINCT FROM d.phone);
    UPDATE public.investor_contacts SET investor_id = _keep WHERE investor_id = _drop;
    UPDATE public.opportunities SET investor_id = _keep WHERE investor_id = _drop;
    -- tables added after the first merge: team, fund news, affiliations, notes, enrichment
    DELETE FROM public.investor_team d WHERE investor_id = _drop
      AND EXISTS (SELECT 1 FROM public.investor_team k WHERE k.investor_id = _keep AND k.name_key = d.name_key);
    UPDATE public.investor_team SET investor_id = _keep WHERE investor_id = _drop; GET DIAGNOSTICS n = ROW_COUNT; moved := moved || jsonb_build_object('investor_team', n);
    DELETE FROM public.fund_news d WHERE investor_id = _drop
      AND EXISTS (SELECT 1 FROM public.fund_news k WHERE k.investor_id = _keep AND k.url = d.url);
    UPDATE public.fund_news SET investor_id = _keep WHERE investor_id = _drop;
    DELETE FROM public.investor_affiliations d WHERE org_id = _drop
      AND EXISTS (SELECT 1 FROM public.investor_affiliations k WHERE k.org_id = _keep AND k.person_id = d.person_id AND k.role = d.role);
    UPDATE public.investor_affiliations SET org_id = _keep WHERE org_id = _drop AND person_id <> _keep;
    DELETE FROM public.investor_affiliations d WHERE person_id = _drop
      AND EXISTS (SELECT 1 FROM public.investor_affiliations k WHERE k.person_id = _keep AND k.org_id = d.org_id AND k.role = d.role);
    UPDATE public.investor_affiliations SET person_id = _keep WHERE person_id = _drop AND org_id <> _keep;
    DELETE FROM public.investor_agent_notes d WHERE investor_id = _drop
      AND EXISTS (SELECT 1 FROM public.investor_agent_notes k WHERE k.investor_id = _keep AND k.user_id = d.user_id);
    UPDATE public.investor_agent_notes SET investor_id = _keep WHERE investor_id = _drop;
    UPDATE public.investor_enrichment SET investor_id = _keep WHERE investor_id = _drop
      AND NOT EXISTS (SELECT 1 FROM public.investor_enrichment k WHERE k.investor_id = _keep);
    -- fill gaps on the kept profile
    UPDATE public.investors k SET
      website = coalesce(k.website, d.website), description = coalesce(k.description, d.description),
      linkedin_url = coalesce(k.linkedin_url, d.linkedin_url), hq_country = coalesce(k.hq_country, d.hq_country),
      logo_url = coalesce(k.logo_url, d.logo_url),
      investor_type = CASE WHEN k.investor_type IN ('unknown', 'other') THEN d.investor_type ELSE k.investor_type END,
      sectors_focus = (SELECT coalesce(array_agg(DISTINCT x), '{}') FROM unnest(k.sectors_focus || d.sectors_focus) x),
      countries_focus = (SELECT coalesce(array_agg(DISTINCT x), '{}') FROM unnest(k.countries_focus || d.countries_focus) x),
      graph_depth = least(k.graph_depth, d.graph_depth),
      profile_depth = CASE WHEN 'full' IN (k.profile_depth, d.profile_depth) THEN 'full' ELSE k.profile_depth END
    FROM public.investors d WHERE k.id = _keep AND d.id = _drop;
  ELSE
    SELECT to_jsonb(c) INTO snap FROM public.companies c WHERE id = _drop;
    IF snap IS NULL OR NOT EXISTS (SELECT 1 FROM public.companies WHERE id = _keep) THEN RETURN; END IF;
    UPDATE public.deals SET company_id = _keep WHERE company_id = _drop; GET DIAGNOSTICS n = ROW_COUNT; moved := moved || jsonb_build_object('deals', n);
    UPDATE public.investor_portfolio k SET
      confidence = greatest(k.confidence, d.confidence),
      evidence = CASE WHEN d.confidence > k.confidence THEN d.evidence ELSE k.evidence END,
      source_url = coalesce(k.source_url, d.source_url), first_seen = least(k.first_seen, d.first_seen)
    FROM public.investor_portfolio d WHERE d.company_id = _drop AND k.company_id = _keep AND k.investor_id = d.investor_id;
    DELETE FROM public.investor_portfolio d WHERE company_id = _drop
      AND EXISTS (SELECT 1 FROM public.investor_portfolio k WHERE k.company_id = _keep AND k.investor_id = d.investor_id);
    UPDATE public.investor_portfolio SET company_id = _keep WHERE company_id = _drop; GET DIAGNOSTICS n = ROW_COUNT; moved := moved || jsonb_build_object('investor_portfolio', n);
    DELETE FROM public.company_operating_markets d WHERE company_id = _drop AND EXISTS (
      SELECT 1 FROM public.company_operating_markets k WHERE k.company_id = _keep AND k.country = d.country);
    UPDATE public.company_operating_markets SET company_id = _keep WHERE company_id = _drop;
    UPDATE public.funding_rounds SET company_id = _keep WHERE company_id = _drop;
    DELETE FROM public.investor_company_link d WHERE company_id = _drop AND EXISTS (
      SELECT 1 FROM public.investor_company_link k WHERE k.company_id = _keep AND k.investor_org_id = d.investor_org_id);
    UPDATE public.investor_company_link SET company_id = _keep WHERE company_id = _drop;
    UPDATE public.investor_portfolio_listing SET company_id = _keep WHERE company_id = _drop;
    UPDATE public.outcome_acquisitions SET company_id = _keep WHERE company_id = _drop;
    UPDATE public.outcome_closures SET company_id = _keep WHERE company_id = _drop;
    UPDATE public.companies k SET
      website = coalesce(k.website, d.website), description = coalesce(k.description, d.description),
      hq_country = coalesce(k.hq_country, d.hq_country), logo_url = coalesce(k.logo_url, d.logo_url),
      founded_year = coalesce(k.founded_year, d.founded_year),
      sectors = (SELECT coalesce(array_agg(DISTINCT x), '{}') FROM unnest(k.sectors || d.sectors) x),
      countries = (SELECT coalesce(array_agg(DISTINCT x), '{}') FROM unnest(k.countries || d.countries) x),
      graph_depth = least(k.graph_depth, d.graph_depth),
      profile_depth = CASE WHEN 'full' IN (k.profile_depth, d.profile_depth) THEN 'full' ELSE k.profile_depth END
    FROM public.companies d WHERE k.id = _keep AND d.id = _drop;
  END IF;

  -- identity: aliases, external ids, the dropped name itself
  UPDATE public.entity_external_ids SET entity_id = _keep WHERE entity_type = _type AND entity_id = _drop;
  INSERT INTO public.entity_aliases (entity_type, entity_id, alias, source)
  SELECT _type, _keep, alias, source FROM public.entity_aliases WHERE entity_type = _type AND entity_id = _drop
  ON CONFLICT DO NOTHING;
  DELETE FROM public.entity_aliases WHERE entity_type = _type AND entity_id = _drop;
  INSERT INTO public.entity_aliases (entity_type, entity_id, alias, source)
  VALUES (_type, _keep, snap->>'name', 'merge') ON CONFLICT DO NOTHING;
  UPDATE public.graph_frontier SET resolved_id = _keep WHERE entity_type = _type AND resolved_id = _drop;
  UPDATE public.graph_merge_candidates SET status = 'merged'
  WHERE entity_type = _type AND status = 'pending' AND (a IN (_keep, _drop) AND b IN (_keep, _drop));

  INSERT INTO public.graph_merges (entity_type, kept_id, dropped_id, dropped_row, moved, reason, merged_by)
  VALUES (_type, _keep, _drop, snap, moved, _reason, _by);
  IF _type = 'investor' THEN DELETE FROM public.investors WHERE id = _drop;
  ELSE DELETE FROM public.companies WHERE id = _drop; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.graph_merge(text, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.graph_upsert_node(
  _type text, _name text, _website text DEFAULT NULL, _system text DEFAULT NULL, _external_id text DEFAULT NULL,
  _source text DEFAULT NULL, _depth int DEFAULT NULL, _extra jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  _id uuid;
  _norm text := public.graph_norm(_name);
  _dom text := public.graph_domain(_website);
  _n int;
BEGIN
  IF _type NOT IN ('investor', 'company') THEN RAISE EXCEPTION 'bad type %', _type; END IF;
  IF _norm IS NULL THEN RETURN NULL; END IF;
  -- Generic hosts are not identity (many companies "live" on these).
  IF _dom ~ '(^|\.)(linkedin\.com|facebook\.com|twitter\.com|x\.com|medium\.com|crunchbase\.com|wikipedia\.org|google\.com|github\.com|instagram\.com|angel\.co|wellfound\.com|youtube\.com|notion\.site|wixsite\.com|substack\.com)$' THEN
    _dom := NULL;
  END IF;

  -- 1. external ID
  IF _system IS NOT NULL AND _external_id IS NOT NULL THEN
    SELECT entity_id INTO _id FROM public.entity_external_ids
    WHERE entity_type = _type AND system = _system AND external_id = _external_id;
  END IF;
  -- 2. website domain (unique match only)
  IF _id IS NULL AND _dom IS NOT NULL THEN
    IF _type = 'investor' THEN
      SELECT min(id::text)::uuid, count(*) INTO _id, _n FROM public.investors WHERE domain = _dom;
    ELSE
      SELECT min(id::text)::uuid, count(*) INTO _id, _n FROM public.companies WHERE domain = _dom;
    END IF;
    IF _n <> 1 THEN _id := NULL; END IF;
  END IF;
  -- 3. exact normalised name or alias (unique match only)
  IF _id IS NULL THEN
    IF _type = 'investor' THEN
      SELECT min(x::text)::uuid, count(DISTINCT x) INTO _id, _n FROM (
        SELECT id x FROM public.investors WHERE name_norm = _norm
        UNION SELECT entity_id FROM public.entity_aliases WHERE entity_type = 'investor' AND alias_norm = _norm) s;
    ELSE
      SELECT min(x::text)::uuid, count(DISTINCT x) INTO _id, _n FROM (
        SELECT id x FROM public.companies WHERE name_norm = _norm
        UNION SELECT entity_id FROM public.entity_aliases WHERE entity_type = 'company' AND alias_norm = _norm) s;
    END IF;
    -- Several nodes share the name: use the best-known one. (Making yet another node
    -- here is how one fund ended up as 74 rows: every re-read added one more.)
    IF _n > 1 THEN _id := public.graph_best_node(_type, _norm); END IF;
  END IF;

  -- 4. create a thin profile
  IF _id IS NULL THEN
    IF _type = 'investor' THEN
      INSERT INTO public.investors (slug, name, investor_type, description, website, hq_country, sectors_focus, countries_focus,
                                    source, source_url, verification_status, is_active, profile_depth, graph_depth)
      VALUES (public.graph_slug(_name, 'investor'), left(trim(_name), 200),
              coalesce(nullif(_extra->>'investor_type', ''), 'unknown'),
              nullif(_extra->>'description', ''), _website, nullif(_extra->>'hq_country', ''),
              coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'sectors')), '{}'),
              coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'countries')), '{}'),
              coalesce(_source, 'graph'), nullif(_extra->>'source_url', ''), 'source_cited', true, 'thin', _depth)
      RETURNING id INTO _id;
    ELSE
      INSERT INTO public.companies (slug, name, description, website, hq_country, countries, sectors, founded_year,
                                    source_url, status, profile_depth, graph_depth)
      VALUES (public.graph_slug(_name, 'company'), left(trim(_name), 200), nullif(_extra->>'description', ''), _website,
              nullif(_extra->>'hq_country', ''),
              coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'countries')), '{}'),
              coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'sectors')), '{}'),
              nullif(_extra->>'founded_year', '')::int, nullif(_extra->>'source_url', ''),
              nullif(_extra->>'status', ''), 'thin', _depth)
      RETURNING id INTO _id;
    END IF;
  ELSE
    -- Fill gaps on an existing node; never overwrite curated values.
    IF _type = 'investor' THEN
      UPDATE public.investors SET
        website = coalesce(website, _website),
        description = coalesce(description, nullif(_extra->>'description', '')),
        hq_country = coalesce(hq_country, nullif(_extra->>'hq_country', '')),
        graph_depth = least(coalesce(graph_depth, _depth), coalesce(_depth, graph_depth))
      WHERE id = _id;
    ELSE
      UPDATE public.companies SET
        website = coalesce(website, _website),
        description = coalesce(description, nullif(_extra->>'description', '')),
        hq_country = coalesce(hq_country, nullif(_extra->>'hq_country', '')),
        founded_year = coalesce(founded_year, nullif(_extra->>'founded_year', '')::int),
        sectors = CASE WHEN cardinality(sectors) = 0 THEN coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'sectors')), '{}') ELSE sectors END,
        graph_depth = least(coalesce(graph_depth, _depth), coalesce(_depth, graph_depth))
      WHERE id = _id;
    END IF;
  END IF;

  IF _system IS NOT NULL AND _external_id IS NOT NULL THEN
    INSERT INTO public.entity_external_ids (entity_type, entity_id, system, external_id, url)
    VALUES (_type, _id, _system, _external_id, nullif(_extra->>'external_url', ''))
    ON CONFLICT DO NOTHING;
  END IF;
  -- Keep the spelling we saw as an alias when it differs from the stored name.
  INSERT INTO public.entity_aliases (entity_type, entity_id, alias, source)
  SELECT _type, _id, left(trim(_name), 200), _source
  WHERE NOT EXISTS (
    SELECT 1 FROM public.investors WHERE _type = 'investor' AND id = _id AND name = trim(_name)
    UNION ALL SELECT 1 FROM public.companies WHERE _type = 'company' AND id = _id AND name = trim(_name))
  ON CONFLICT DO NOTHING;
  RETURN _id;
END $$;

-- Nodes that are only a name (no website, country, type, owner or full profile)
-- folded into the best-known node of the same name. Safe whatever the other
-- nodes of that name are: an empty node says nothing that could tell them apart.
CREATE OR REPLACE FUNCTION public.graph_fold_name_only()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE nm text; keep uuid; d uuid; inv int := 0; com int := 0;
BEGIN
  FOR nm IN SELECT name_norm FROM public.investors WHERE name_norm IS NOT NULL GROUP BY 1 HAVING count(*) > 1 LOOP
    keep := public.graph_best_node('investor', nm);
    FOR d IN SELECT i.id FROM public.investors i
             WHERE i.name_norm = nm AND i.id <> keep AND i.website IS NULL AND i.domain IS NULL AND i.hq_country IS NULL
               AND coalesce(i.investor_type, 'unknown') IN ('unknown', 'other') AND i.profile_depth IS DISTINCT FROM 'full'
               AND i.claimed_by IS NULL AND i.confirmed_by_fund_at IS NULL LOOP
      PERFORM public.graph_merge('investor', keep, d, 'name-only duplicate'); inv := inv + 1;
    END LOOP;
  END LOOP;
  FOR nm IN SELECT name_norm FROM public.companies WHERE name_norm IS NOT NULL GROUP BY 1 HAVING count(*) > 1 LOOP
    keep := public.graph_best_node('company', nm);
    FOR d IN SELECT c.id FROM public.companies c
             WHERE c.name_norm = nm AND c.id <> keep AND c.website IS NULL AND c.domain IS NULL AND c.hq_country IS NULL
               AND c.profile_depth IS DISTINCT FROM 'full' LOOP
      PERFORM public.graph_merge('company', keep, d, 'name-only duplicate'); com := com + 1;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('investors_folded', inv, 'companies_folded', com);
END $$;
REVOKE EXECUTE ON FUNCTION public.graph_fold_name_only() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.graph_fold_name_only() TO service_role;

-- Clean up now, then every night before the exact-name merge.
SELECT public.graph_fold_name_only();
SELECT public.refresh_graph_edges();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'graph-edges-nightly') THEN
    PERFORM cron.unschedule('graph-edges-nightly');
  END IF;
  PERFORM cron.schedule('graph-edges-nightly', '41 2 * * *',
    $job$ SELECT public.graph_fold_name_only(); SELECT public.graph_auto_merge_exact(); SELECT public.refresh_graph_edges(); $job$);
END $$;
