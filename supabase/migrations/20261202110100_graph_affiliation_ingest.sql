-- Batch ingest of person → organisation affiliations (angel networks, syndicates,
-- fund partners). Rows: [{ "person": {name, website, system, external_id, extra},
--                          "org": {…}, "role": "member|lead|partner|founder|…",
--                          "source_url": "…", "source_name": "…", "confidence": 0.7 }]
CREATE OR REPLACE FUNCTION public.graph_ingest_affiliations(_rows jsonb, _source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; p uuid; o uuid; added int := 0; failed int := 0; n int;
BEGIN
  FOR r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    BEGIN
      p := public.graph_upsert_node('investor', r#>>'{person,name}', r#>>'{person,website}', r#>>'{person,system}',
             r#>>'{person,external_id}', _source, NULL,
             coalesce(r#>'{person,extra}', '{}') || jsonb_build_object('investor_type', 'angel'));
      o := public.graph_upsert_node('investor', r#>>'{org,name}', r#>>'{org,website}', r#>>'{org,system}',
             r#>>'{org,external_id}', _source, NULL, coalesce(r#>'{org,extra}', '{}'));
      IF p IS NULL OR o IS NULL OR p = o THEN CONTINUE; END IF;
      UPDATE public.investors SET entity_kind = 'person' WHERE id = p AND entity_kind <> 'person';
      INSERT INTO public.investor_affiliations (person_id, org_id, role, source_url, source_name, evidence, confidence)
      VALUES (p, o, coalesce(nullif(r->>'role', ''), 'member'), r->>'source_url', r->>'source_name',
              coalesce(r->>'evidence', 'open_data'), coalesce((r->>'confidence')::real, 0.7))
      ON CONFLICT (person_id, org_id, role) DO UPDATE SET last_seen = now();
      GET DIAGNOSTICS n = ROW_COUNT; added := added + n;
    EXCEPTION WHEN others THEN
      failed := failed + 1;
      RAISE NOTICE 'affiliation row failed: % — %', r, SQLERRM;
    END;
  END LOOP;
  RETURN jsonb_build_object('affiliations', added, 'failed', failed);
END $$;
REVOKE EXECUTE ON FUNCTION public.graph_ingest_affiliations(jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.graph_ingest_affiliations(jsonb, text) TO service_role;
