-- ─────────────────────────────────────────────────────────────────────────────
-- Knowledge graph crawler state. The graph-crawl Edge Function (scheduled)
-- reads investors' portfolio pages and startups' "backed by" sections, writes
-- what it finds through graph_ingest, and new nodes become crawl targets in
-- turn: the graph expands itself.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.graph_crawl_state (
  entity_type text NOT NULL CHECK (entity_type IN ('investor', 'company')),
  entity_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'empty', 'blocked', 'failed')),
  leased_until timestamptz,
  last_crawled_at timestamptz,
  next_due_at timestamptz,
  page_url text,
  found int NOT NULL DEFAULT 0,
  new_edges int NOT NULL DEFAULT 0,
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  PRIMARY KEY (entity_type, entity_id)
);
ALTER TABLE public.graph_crawl_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read crawl state" ON public.graph_crawl_state;
CREATE POLICY "Admins read crawl state" ON public.graph_crawl_state FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Next batch to crawl, leased for 10 minutes so overlapping runs never collide.
-- Priority: never crawled first, then curated profiles, then nearest to the seeds.
-- US lenders (CDFIs, credit unions, loan funds, banks) aren't startup investors.
CREATE OR REPLACE FUNCTION public.graph_claim_crawl(_n int DEFAULT 6)
RETURNS TABLE (entity_type text, entity_id uuid, name text, website text, depth int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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

CREATE OR REPLACE FUNCTION public.graph_finish_crawl(_type text, _id uuid, _status text, _url text, _found int, _new int, _error text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.graph_crawl_state SET
    status = _status, leased_until = NULL, last_crawled_at = now(), page_url = _url,
    found = coalesce(_found, 0), new_edges = coalesce(_new, 0), last_error = _error,
    -- revisit: found something → monthly; nothing → quarterly; blocked/failed → back off by attempts
    next_due_at = now() + CASE _status WHEN 'done' THEN interval '30 days' WHEN 'empty' THEN interval '90 days'
                               WHEN 'blocked' THEN interval '180 days' ELSE interval '1 day' * least(60, power(2, attempts)) END
  WHERE entity_type = _type AND entity_id = _id
$$;

-- Server-side callers (Edge Functions use the service role).
REVOKE EXECUTE ON FUNCTION public.graph_claim_crawl(int) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.graph_finish_crawl(text, uuid, text, text, int, int, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.graph_claim_crawl(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.graph_finish_crawl(text, uuid, text, text, int, int, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.graph_ingest(jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.graph_upsert_node(text, text, text, text, text, text, int, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.graph_link(uuid, uuid, text, text, text, real) TO service_role;
GRANT EXECUTE ON FUNCTION public.refresh_graph_edges() TO service_role;
