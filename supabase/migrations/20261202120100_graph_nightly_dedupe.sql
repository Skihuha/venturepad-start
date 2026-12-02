-- Nightly: merge exact duplicates the crawler / imports created during the day
-- (same normalised name, nothing contradicting: website, country, investor type),
-- then refresh the co-investor / shared-investor views. Same rule as the first
-- clean-up (20261202100300); every merge is logged in graph_merges for undo.
CREATE OR REPLACE FUNCTION public.graph_auto_merge_exact()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g record; d uuid; inv int := 0; com int := 0;
BEGIN
  FOR g IN
    SELECT array_agg(id ORDER BY (profile_depth = 'full') DESC,
             (SELECT count(*) FROM public.investor_portfolio p WHERE p.investor_id = i.id)
             + (SELECT count(*) FROM public.deal_investors di WHERE di.investor_id = i.id) DESC, created_at) ids
    FROM public.investors i WHERE name_norm IS NOT NULL
    GROUP BY name_norm HAVING count(*) > 1
       AND count(DISTINCT domain) <= 1 AND count(DISTINCT hq_country) <= 1
       AND count(DISTINCT investor_type) FILTER (WHERE investor_type NOT IN ('unknown', 'other')) <= 1
       AND count(DISTINCT entity_kind) = 1
  LOOP
    FOREACH d IN ARRAY g.ids[2:] LOOP
      PERFORM public.graph_merge('investor', g.ids[1], d, 'nightly: exact name, no conflicts'); inv := inv + 1;
    END LOOP;
  END LOOP;
  FOR g IN
    SELECT array_agg(id ORDER BY (profile_depth = 'full') DESC,
             (SELECT count(*) FROM public.deals x WHERE x.company_id = c.id) DESC, created_at) ids
    FROM public.companies c WHERE name_norm IS NOT NULL
    GROUP BY name_norm HAVING count(*) > 1 AND count(DISTINCT domain) <= 1 AND count(DISTINCT hq_country) <= 1
  LOOP
    FOREACH d IN ARRAY g.ids[2:] LOOP
      PERFORM public.graph_merge('company', g.ids[1], d, 'nightly: exact name, no conflicts'); com := com + 1;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('investors_merged', inv, 'companies_merged', com);
END $$;
REVOKE EXECUTE ON FUNCTION public.graph_auto_merge_exact() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'graph-edges-nightly') THEN
    PERFORM cron.unschedule('graph-edges-nightly');
  END IF;
  PERFORM cron.schedule('graph-edges-nightly', '41 2 * * *',
    $job$ SELECT public.graph_auto_merge_exact(); SELECT public.refresh_graph_edges(); $job$);
END $$;
