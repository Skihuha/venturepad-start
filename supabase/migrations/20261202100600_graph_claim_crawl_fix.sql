-- graph_claim_crawl: output column names clash with table columns in PL/pgSQL
-- ("column reference entity_type is ambiguous"); prefer the table columns.
CREATE OR REPLACE FUNCTION public.graph_claim_crawl(_n int DEFAULT 6)
RETURNS TABLE (entity_type text, entity_id uuid, name text, website text, depth int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT 'investor'::text t, i.id, i.name, i.website, i.graph_depth d,
           (i.profile_depth = 'full') curated, s.last_crawled_at
    FROM public.investors i
    LEFT JOIN public.graph_crawl_state s ON s.entity_type = 'investor' AND s.entity_id = i.id
    WHERE i.domain IS NOT NULL AND i.domain ~ '\.'
      AND i.investor_type NOT IN ('cdfi', 'credit_union', 'loan_fund', 'bank')
      AND (SELECT count(*) FROM public.investors z WHERE z.domain = i.domain) <= 2
      AND (s.entity_id IS NULL OR (s.leased_until IS NULL OR s.leased_until < now()) AND coalesce(s.next_due_at, now()) <= now())
    UNION ALL
    SELECT 'company', c.id, c.name, c.website, c.graph_depth,
           (c.profile_depth = 'full'), s.last_crawled_at
    FROM public.companies c
    LEFT JOIN public.graph_crawl_state s ON s.entity_type = 'company' AND s.entity_id = c.id
    WHERE c.domain IS NOT NULL AND c.domain ~ '\.'
      AND (SELECT count(*) FROM public.companies z WHERE z.domain = c.domain) <= 2
      AND (s.entity_id IS NULL OR (s.leased_until IS NULL OR s.leased_until < now()) AND coalesce(s.next_due_at, now()) <= now())
  ), picked AS (
    SELECT * FROM candidates
    ORDER BY (last_crawled_at IS NULL) DESC, curated DESC, coalesce(d, 99), (t = 'investor') DESC, random()
    LIMIT greatest(1, least(_n, 50))
  ), leased AS (
    INSERT INTO public.graph_crawl_state AS gs (entity_type, entity_id, status, leased_until, attempts)
    SELECT p.t, p.id, 'running', now() + interval '10 minutes', 1 FROM picked p
    ON CONFLICT (entity_type, entity_id) DO UPDATE SET status = 'running', leased_until = now() + interval '10 minutes',
      attempts = gs.attempts + 1
    RETURNING gs.entity_type, gs.entity_id
  )
  SELECT p.t, p.id, p.name, p.website, p.d FROM picked p JOIN leased l ON l.entity_type = p.t AND l.entity_id = p.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.graph_claim_crawl(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.graph_claim_crawl(int) TO service_role;
