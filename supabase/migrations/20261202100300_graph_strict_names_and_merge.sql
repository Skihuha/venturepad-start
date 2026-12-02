-- ─────────────────────────────────────────────────────────────────────────────
-- Knowledge graph: stricter name matching + reversible merges.
-- The first normaliser stripped words like "Ventures", "Capital", "Partners",
-- "Fund", which made different firms look identical ("Summit Ventures" =
-- "Summit Partners", "Elevation Capital" = "Elevation Partners"). Now only legal
-- forms (LLC, Ltd, Inc, …) and parentheses are removed. Looser similarity is used
-- only to SUGGEST merges for review, never to merge automatically.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.graph_norm(_name text)
RETURNS text LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = public, extensions AS $$
DECLARE
  s text := lower(extensions.unaccent(coalesce(_name, '')));
  prev text;
BEGIN
  s := regexp_replace(s, '\(.*?\)', ' ', 'g');
  s := regexp_replace(s, '&', ' and ', 'g');
  s := regexp_replace(s, '[^a-z0-9 ]+', ' ', 'g');
  s := regexp_replace(trim(s), '\s+', ' ', 'g');
  LOOP
    prev := s;
    s := regexp_replace(s, ' (llc|l l c|ltd|limited|inc|incorporated|corp|corporation|plc|gmbh|ag|sa|sas|sarl|bv|nv|pty|pte|lp|llp|srl|spa|oy|ab|as)$', '');
    EXIT WHEN s = prev OR position(' ' in s) = 0;
  END LOOP;
  RETURN nullif(trim(s), '');
END $$;

-- Recompute the stored normalised names (generated columns don't refresh on
-- function changes, so drop and re-add them).
DROP INDEX IF EXISTS public.graph_frontier_unique;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['investors', 'companies'] LOOP
    EXECUTE format('ALTER TABLE public.%I DROP COLUMN IF EXISTS name_norm', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN name_norm text GENERATED ALWAYS AS (public.graph_norm(name)) STORED', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (name_norm)', t || '_name_norm_idx', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I USING gin (name_norm extensions.gin_trgm_ops)', t || '_name_trgm', t);
  END LOOP;
END $$;
ALTER TABLE public.entity_aliases DROP COLUMN IF EXISTS alias_norm;
ALTER TABLE public.entity_aliases ADD COLUMN alias_norm text GENERATED ALWAYS AS (public.graph_norm(alias)) STORED;
CREATE INDEX IF NOT EXISTS entity_aliases_norm_idx ON public.entity_aliases (entity_type, alias_norm);
ALTER TABLE public.graph_frontier DROP COLUMN IF EXISTS name_norm;
ALTER TABLE public.graph_frontier ADD COLUMN name_norm text GENERATED ALWAYS AS (public.graph_norm(name)) STORED;
CREATE UNIQUE INDEX IF NOT EXISTS graph_frontier_unique ON public.graph_frontier (entity_type, coalesce(external_system, ''), coalesce(external_id, name_norm));

-- Junk "websites" ("None", "Not available", "N/A") aren't identity: clear them.
UPDATE public.investors SET website = NULL WHERE website IS NOT NULL AND (website !~ '\.' OR lower(trim(website)) IN ('none', 'n/a', 'na', 'not available', '-'));
UPDATE public.companies SET website = NULL WHERE website IS NOT NULL AND (website !~ '\.' OR lower(trim(website)) IN ('none', 'n/a', 'na', 'not available', '-'));

-- ── Merge log + candidates ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.graph_merges (
  id bigserial PRIMARY KEY,
  entity_type text NOT NULL,
  kept_id uuid NOT NULL,
  dropped_id uuid NOT NULL,
  dropped_row jsonb NOT NULL,          -- full snapshot, for undo
  moved jsonb NOT NULL DEFAULT '{}',   -- which references were re-pointed
  reason text,
  merged_by text NOT NULL DEFAULT 'auto',
  merged_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.graph_merge_candidates (
  entity_type text NOT NULL,
  a uuid NOT NULL,
  b uuid NOT NULL,
  score real,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'merged', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, a, b)
);
ALTER TABLE public.graph_merges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graph_merge_candidates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read merges" ON public.graph_merges;
CREATE POLICY "Admins read merges" ON public.graph_merges FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins read merge candidates" ON public.graph_merge_candidates;
CREATE POLICY "Admins read merge candidates" ON public.graph_merge_candidates FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- ── Merge: re-point every reference from _drop to _keep, then delete _drop ───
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

-- ── 1. Undo Wikidata matches that only held under the loose rule ────────────
-- A Wikidata entity attached to a curated node whose name no longer matches
-- (strictly) and whose website doesn't match gets its own node back.
DO $$
DECLARE r record; new_id uuid;
BEGIN
  FOR r IN
    SELECT x.entity_type, x.entity_id, x.external_id, a.alias
    FROM public.entity_external_ids x
    JOIN public.entity_aliases a ON a.entity_type = x.entity_type AND a.entity_id = x.entity_id AND a.source = 'wikidata'
    LEFT JOIN public.investors i ON x.entity_type = 'investor' AND i.id = x.entity_id
    LEFT JOIN public.companies c ON x.entity_type = 'company' AND c.id = x.entity_id
    WHERE x.system = 'wikidata'
      AND coalesce(i.profile_depth, c.profile_depth) = 'full'
      AND public.graph_norm(a.alias) IS DISTINCT FROM coalesce(i.name_norm, c.name_norm)
  LOOP
    DELETE FROM public.entity_external_ids WHERE entity_type = r.entity_type AND system = 'wikidata' AND external_id = r.external_id;
    DELETE FROM public.entity_aliases WHERE entity_type = r.entity_type AND entity_id = r.entity_id AND alias = r.alias AND source = 'wikidata';
    new_id := public.graph_upsert_node(r.entity_type, r.alias, NULL, 'wikidata', r.external_id, 'wikidata', NULL,
                jsonb_build_object('source_url', 'https://www.wikidata.org/wiki/' || r.external_id,
                                   'external_url', 'https://www.wikidata.org/wiki/' || r.external_id));
    IF new_id IS NOT NULL AND new_id <> r.entity_id THEN
      IF r.entity_type = 'investor' THEN
        UPDATE public.investor_portfolio SET investor_id = new_id
        WHERE investor_id = r.entity_id AND source_name = 'Wikidata (CC0)'
          AND NOT EXISTS (SELECT 1 FROM public.investor_portfolio k WHERE k.investor_id = new_id AND k.company_id = investor_portfolio.company_id);
      ELSE
        UPDATE public.investor_portfolio SET company_id = new_id
        WHERE company_id = r.entity_id AND source_name = 'Wikidata (CC0)'
          AND NOT EXISTS (SELECT 1 FROM public.investor_portfolio k WHERE k.company_id = new_id AND k.investor_id = investor_portfolio.investor_id);
      END IF;
      INSERT INTO public.graph_merge_candidates (entity_type, a, b, score, reason)
      VALUES (r.entity_type, r.entity_id, new_id, 0.5, 'Wikidata match split: names differ beyond legal suffixes')
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;
END $$;

-- ── 2. Auto-merge exact duplicates with nothing contradicting them ───────────
DO $$
DECLARE g record; keep uuid; d uuid;
BEGIN
  FOR g IN
    SELECT name_norm, array_agg(id ORDER BY (profile_depth = 'full') DESC,
             (SELECT count(*) FROM public.investor_portfolio p WHERE p.investor_id = i.id)
             + (SELECT count(*) FROM public.deal_investors di WHERE di.investor_id = i.id) DESC, created_at) ids
    FROM public.investors i WHERE name_norm IS NOT NULL
    GROUP BY name_norm HAVING count(*) > 1
       AND count(DISTINCT domain) <= 1
       AND count(DISTINCT hq_country) <= 1
       AND count(DISTINCT investor_type) FILTER (WHERE investor_type NOT IN ('unknown', 'other')) <= 1
  LOOP
    keep := g.ids[1];
    FOREACH d IN ARRAY g.ids[2:] LOOP
      PERFORM public.graph_merge('investor', keep, d, 'exact name, no conflicting website/country/type');
    END LOOP;
  END LOOP;

  FOR g IN
    SELECT name_norm, array_agg(id ORDER BY (profile_depth = 'full') DESC,
             (SELECT count(*) FROM public.deals x WHERE x.company_id = c.id) DESC, created_at) ids
    FROM public.companies c WHERE name_norm IS NOT NULL
    GROUP BY name_norm HAVING count(*) > 1
       AND count(DISTINCT domain) <= 1
       AND count(DISTINCT hq_country) <= 1
  LOOP
    keep := g.ids[1];
    FOREACH d IN ARRAY g.ids[2:] LOOP
      PERFORM public.graph_merge('company', keep, d, 'exact name, no conflicting website/country');
    END LOOP;
  END LOOP;
END $$;

-- ── 3. Suggest the rest for review (never auto-merged) ───────────────────────
INSERT INTO public.graph_merge_candidates (entity_type, a, b, score, reason)
SELECT 'investor', least(a.id, b.id), greatest(a.id, b.id), extensions.similarity(a.name_norm, b.name_norm),
       CASE WHEN a.name_norm = b.name_norm THEN 'same name, conflicting website/country/type' ELSE 'similar name' END
FROM public.investors a JOIN public.investors b ON a.id < b.id
WHERE a.name_norm = b.name_norm
   -- a shared website counts only if it isn't a generic host used by many nodes
   OR (a.domain IS NOT NULL AND a.domain = b.domain
       AND (SELECT count(*) FROM public.investors z WHERE z.domain = a.domain) <= 2)
   OR (extensions.similarity(a.name_norm, b.name_norm) >= 0.8 AND length(a.name_norm) > 4)
ON CONFLICT DO NOTHING;
INSERT INTO public.graph_merge_candidates (entity_type, a, b, score, reason)
SELECT 'company', least(a.id, b.id), greatest(a.id, b.id), extensions.similarity(a.name_norm, b.name_norm),
       CASE WHEN a.name_norm = b.name_norm THEN 'same name, conflicting website/country' ELSE 'similar name' END
FROM public.companies a JOIN public.companies b ON a.id < b.id
WHERE a.name_norm = b.name_norm
   -- a shared website counts only if it isn't a generic host used by many nodes
   OR (a.domain IS NOT NULL AND a.domain = b.domain
       AND (SELECT count(*) FROM public.companies z WHERE z.domain = a.domain) <= 2)
   OR (extensions.similarity(a.name_norm, b.name_norm) >= 0.8 AND length(a.name_norm) > 4)
ON CONFLICT DO NOTHING;

SELECT public.refresh_graph_edges();
