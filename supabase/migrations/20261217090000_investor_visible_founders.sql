-- Market Signals (investor view): how many VenturePrep founders are investor-ready,
-- by sector and stage. Founders are counted ONLY if they switched on
-- "Count me for investors" in Account settings. The RPC returns counts, never
-- names or ids, so nothing identifies a founder.

ALTER TABLE public.founder_profiles
  ADD COLUMN IF NOT EXISTS visible_to_investors boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.investor_ready_founders()
RETURNS TABLE (sector text, stage text, founders bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(nullif(trim(fp.sector), ''), 'Not stated')::text AS sector,
         coalesce(nullif(trim(fp.stage), ''), 'Not stated')::text AS stage,
         count(*)::bigint AS founders
  FROM public.founder_profiles fp
  WHERE fp.visible_to_investors
    AND coalesce(fp.readiness_score, 0) >= 75   -- "high" tier on the Dashboard readiness score
  GROUP BY 1, 2
  ORDER BY 3 DESC, 1, 2;
$$;

REVOKE ALL ON FUNCTION public.investor_ready_founders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investor_ready_founders() TO authenticated;

-- Advisors now get Market Signals (their own view) and the investor graph, so
-- they can read published deals, companies and investors like founders do.
CREATE OR REPLACE FUNCTION public.can_view_graph()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text IN ('founder', 'advisor', 'investor', 'admin'))
$$;
