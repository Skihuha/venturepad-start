-- ─────────────────────────────────────────────────────────────────────────────
-- Knowledge graph: one write path for every source.
--   graph_upsert_node(type, name, website, system, external_id, source, depth, extra)
--     → id of the existing or newly created node. Resolution order:
--       1. external ID (e.g. wikidata Q-number)  2. website domain
--       3. exact normalised name / alias (only if unambiguous)
--       4. otherwise create a thin profile
--     Never merges on fuzzy similarity (that goes to review instead).
--   graph_link(investor_id, company_id, evidence, source_url, source_name, confidence)
--   graph_ingest(jsonb) → batch of {investor:{…}, company:{…}, edge:{…}} rows
-- Server-only (service role / owner).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.graph_slug(_name text, _type text)
RETURNS text LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
  base text := coalesce(nullif(regexp_replace(regexp_replace(lower(extensions.unaccent(coalesce(_name, ''))), '[^a-z0-9]+', '-', 'g'), '(^-+|-+$)', '', 'g'), ''), _type);
  candidate text := left(base, 80);
  n int := 1;
BEGIN
  LOOP
    IF _type = 'investor' THEN
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.investors WHERE slug = candidate);
    ELSE
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.companies WHERE slug = candidate);
    END IF;
    n := n + 1;
    candidate := left(base, 75) || '-' || n;
  END LOOP;
  RETURN candidate;
END $$;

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
    IF _n <> 1 THEN _id := NULL; END IF;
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

CREATE OR REPLACE FUNCTION public.graph_link(
  _investor_id uuid, _company_id uuid, _evidence text, _source_url text DEFAULT NULL,
  _source_name text DEFAULT NULL, _confidence real DEFAULT 0.7)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _new boolean;
BEGIN
  IF _investor_id IS NULL OR _company_id IS NULL THEN RETURN false; END IF;
  INSERT INTO public.investor_portfolio (investor_id, company_id, status, source_url, evidence, source_name, confidence)
  VALUES (_investor_id, _company_id, 'unknown', _source_url, _evidence, _source_name, _confidence)
  ON CONFLICT (investor_id, company_id) DO UPDATE SET
    last_seen = now(),
    -- stronger evidence wins
    evidence = CASE WHEN EXCLUDED.confidence > investor_portfolio.confidence THEN EXCLUDED.evidence ELSE investor_portfolio.evidence END,
    source_url = CASE WHEN EXCLUDED.confidence > investor_portfolio.confidence THEN coalesce(EXCLUDED.source_url, investor_portfolio.source_url) ELSE coalesce(investor_portfolio.source_url, EXCLUDED.source_url) END,
    source_name = CASE WHEN EXCLUDED.confidence > investor_portfolio.confidence THEN coalesce(EXCLUDED.source_name, investor_portfolio.source_name) ELSE coalesce(investor_portfolio.source_name, EXCLUDED.source_name) END,
    confidence = greatest(investor_portfolio.confidence, EXCLUDED.confidence)
  RETURNING (xmax = 0) INTO _new;
  RETURN _new;
END $$;

-- Batch ingest. rows: [{ "investor": {name, website, system, external_id, depth, extra},
--                        "company":  {…same…},
--                        "edge": {evidence, source_url, source_name, confidence} }]
CREATE OR REPLACE FUNCTION public.graph_ingest(_rows jsonb, _source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r jsonb;
  inv uuid; com uuid;
  inv_before int; com_before int; edges int := 0; failed int := 0;
BEGIN
  SELECT count(*) INTO inv_before FROM public.investors;
  SELECT count(*) INTO com_before FROM public.companies;
  FOR r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    BEGIN
      inv := public.graph_upsert_node('investor', r#>>'{investor,name}', r#>>'{investor,website}', r#>>'{investor,system}',
               r#>>'{investor,external_id}', _source, (r#>>'{investor,depth}')::int, coalesce(r#>'{investor,extra}', '{}'));
      com := public.graph_upsert_node('company', r#>>'{company,name}', r#>>'{company,website}', r#>>'{company,system}',
               r#>>'{company,external_id}', _source, (r#>>'{company,depth}')::int, coalesce(r#>'{company,extra}', '{}'));
      IF public.graph_link(inv, com, coalesce(r#>>'{edge,evidence}', 'open_data'), r#>>'{edge,source_url}',
                           r#>>'{edge,source_name}', coalesce((r#>>'{edge,confidence}')::real, 0.7)) THEN
        edges := edges + 1;
      END IF;
    EXCEPTION WHEN others THEN
      failed := failed + 1;
      RAISE NOTICE 'graph_ingest row failed: % — %', r, SQLERRM;
    END;
  END LOOP;
  RETURN jsonb_build_object(
    'investors_created', (SELECT count(*) FROM public.investors) - inv_before,
    'companies_created', (SELECT count(*) FROM public.companies) - com_before,
    'edges_created', edges, 'failed', failed);
END $$;

REVOKE EXECUTE ON FUNCTION public.graph_upsert_node(text, text, text, text, text, text, int, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.graph_link(uuid, uuid, text, text, text, real) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.graph_ingest(jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.graph_slug(text, text) FROM PUBLIC, anon, authenticated;
