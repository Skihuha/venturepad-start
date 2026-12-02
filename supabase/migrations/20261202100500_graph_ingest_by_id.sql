-- graph_ingest: a row may name a node by id (the crawler knows which node it
-- read), so a shared website between two nodes can't redirect the edge.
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
      inv := coalesce((SELECT id FROM public.investors WHERE id = (r#>>'{investor,id}')::uuid),
             public.graph_upsert_node('investor', r#>>'{investor,name}', r#>>'{investor,website}', r#>>'{investor,system}',
               r#>>'{investor,external_id}', _source, (r#>>'{investor,depth}')::int, coalesce(r#>'{investor,extra}', '{}')));
      com := coalesce((SELECT id FROM public.companies WHERE id = (r#>>'{company,id}')::uuid),
             public.graph_upsert_node('company', r#>>'{company,name}', r#>>'{company,website}', r#>>'{company,system}',
               r#>>'{company,external_id}', _source, (r#>>'{company,depth}')::int, coalesce(r#>'{company,extra}', '{}')));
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
REVOKE EXECUTE ON FUNCTION public.graph_ingest(jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.graph_ingest(jsonb, text) TO service_role;
