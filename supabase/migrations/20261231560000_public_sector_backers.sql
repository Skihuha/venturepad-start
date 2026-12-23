-- ── Homepage: "See who funds startups like mine" ─────────────────────────────
-- A visitor picks a sector and sees three investors who backed startups in it, each
-- with the article behind their latest round, before signing up. Everyone gets the
-- same three per sector (eight sectors), so this opens no way to read the graph out.
-- Worked out at most every 6 hours per sector and kept in a table nobody can read directly.
CREATE TABLE IF NOT EXISTS public.public_sector_backers_cache (
  sector text PRIMARY KEY,
  value jsonb NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.public_sector_backers_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_sector_backers_cache FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.public_sector_backers_cache TO service_role;

CREATE OR REPLACE FUNCTION public.public_sector_backers(_sector text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v jsonb; re text;
BEGIN
  re := CASE _sector
    WHEN 'fintech'   THEN '^(fintech|payments|insurtech|digital banking|crypto|blockchain)'
    WHEN 'health'    THEN '^(health|biotech|medtech|pharma)'
    WHEN 'agri'      THEN '^(agri|agtech|food)'
    WHEN 'climate'   THEN '(climate|energy|solar|cleantech)'
    WHEN 'logistics' THEN '^(logistics|mobility|transport)'
    WHEN 'education' THEN '^(ed-?tech|education)'
    WHEN 'commerce'  THEN '^(e.?commerce|retail|marketplace|commerce)'
    WHEN 'software'  THEN '^(ai|saas|enterprise|cloud|cybersecurity|software)( |$|&)'
  END;
  IF re IS NULL THEN RETURN NULL; END IF;   -- only the listed sectors, never free text
  SELECT value INTO v FROM public.public_sector_backers_cache
   WHERE sector = _sector AND computed_at > now() - interval '6 hours';
  IF v IS NOT NULL THEN RETURN v; END IF;

  WITH r AS (
    SELECT i.id, i.name, i.investor_type, i.entity_kind, i.is_active, c.name AS company, public.company_key(c.name) AS ckey,
           d.date_announced, d.source_url, regexp_match(d.source_url, '^https?://(?:web\.archive\.org/web/[0-9]+/https?://)?[^/]+/(?:[^?]*/)?(20[12][0-9])/(0[1-9]|1[0-2])/') AS ym
      FROM public.companies c
      JOIN public.deals d ON d.company_id = c.id AND d.status = 'published' AND d.scope = 'startup'
                         AND coalesce(d.instrument, '') !~* 'grant|debt|loan'
      JOIN public.deal_investors di ON di.deal_id = d.id AND coalesce(di.role, '') NOT IN ('grant_maker', 'debt_provider')
      JOIN public.investors i ON i.id = di.investor_id
     WHERE EXISTS (SELECT 1 FROM unnest(c.sectors) s WHERE s ~* re)
  ), dated AS (
    -- Some rounds read from old articles carry the day we read them, not the day they were
    -- announced. Here only a month written in the article's own address counts, and it has to
    -- agree with the round's year.
    SELECT *, make_date(ym[1]::int, ym[2]::int, 1) AS month FROM r
     WHERE ym IS NOT NULL AND ym[1]::int = extract(year FROM date_announced)
  ), companies AS (   -- one row per investor and company, newest round first; described-not-named companies left out
    SELECT DISTINCT ON (id, ckey) * FROM dated
     WHERE month >= current_date - 1095 AND company !~* '\m(fintech|start-?up|company|platform)$'
       -- lists we read from are never shown: people see the article itself
       AND source_url ~* '^https?://' AND source_url !~* '//([a-z0-9-]+\.)*sme-supportcentre\.com'
     ORDER BY id, ckey, month DESC, source_url
  ), counted AS (
    SELECT id, name, investor_type, public.company_key(name) AS nkey, count(*) AS n, max(month) AS latest,
           (array_agg(ckey ORDER BY month DESC, company))[1] AS top_company
      FROM companies
     WHERE is_active IS NOT FALSE AND entity_kind = 'organization'
       AND investor_type IN ('vc', 'cvc', 'accelerator', 'angel_network', 'impact_fund', 'family_office')
     GROUP BY 1, 2, 3
  ), varied AS (   -- one name per fund family ("Acumen", not also "Acumen East Africa"), and different startups first
    SELECT k.*, row_number() OVER (PARTITION BY top_company ORDER BY n DESC, latest DESC, name) AS turn FROM counted k
     WHERE NOT EXISTS (SELECT 1 FROM counted o WHERE o.id <> k.id AND k.nkey LIKE o.nkey || '%' AND length(o.nkey) >= 4
                         AND (o.nkey <> k.nkey OR (o.n, o.id::text) > (k.n, k.id::text)))
  ), ranked AS (
    SELECT * FROM varied ORDER BY turn, n DESC, latest DESC, name LIMIT 3
  )
  SELECT jsonb_build_object(
    'sector', _sector,
    'total', (SELECT count(DISTINCT id) FROM r),
    'investors', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'name', k.name, 'type', k.investor_type,
        'companies', (SELECT jsonb_agg(x.company ORDER BY x.month DESC, x.company) FROM (
            SELECT c.company, c.month FROM companies c WHERE c.id = k.id
               -- "Axis" and "Axis Pay" read as one company: keep the shorter name
               AND NOT EXISTS (SELECT 1 FROM companies o WHERE o.id = k.id AND o.ckey <> c.ckey AND c.ckey LIKE o.ckey || '%')
             ORDER BY c.month DESC, c.company LIMIT 3) x),
        'latest', (SELECT jsonb_build_object('company', c.company, 'month', to_char(c.month, 'YYYY-MM'), 'url', c.source_url)
                     FROM companies c WHERE c.id = k.id ORDER BY c.month DESC, c.company LIMIT 1)
      ) ORDER BY k.turn, k.n DESC, k.latest DESC, k.name) FROM ranked k), '[]'::jsonb)) INTO v;

  INSERT INTO public.public_sector_backers_cache (sector, value, computed_at) VALUES (_sector, v, now())
  ON CONFLICT (sector) DO UPDATE SET value = EXCLUDED.value, computed_at = EXCLUDED.computed_at;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.public_sector_backers(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_sector_backers(text) TO anon, authenticated;

-- ── Homepage numbers: investors with a recorded round, not every name we track ──
CREATE OR REPLACE FUNCTION public.public_stats() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  SELECT value INTO v FROM public.public_stats_cache WHERE computed_at > now() - interval '10 minutes';
  IF v IS NOT NULL THEN RETURN v; END IF;
  v := jsonb_build_object(
    'investors', (SELECT count(*) FROM public.investors),
    'backers', (SELECT count(DISTINCT di.investor_id) FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
                 WHERE d.status = 'published' AND d.scope = 'startup'),
    'rounds', (SELECT count(*) FROM public.deals WHERE status = 'published' AND scope = 'startup'),
    'dna_reports', (SELECT count(*) FROM public.agent0_reports),
    'open_calls', (SELECT count(*) FROM public.opportunities
                    WHERE status = 'open'
                      AND (deadline >= current_date OR (deadline IS NULL AND is_rolling IS TRUE))));
  INSERT INTO public.public_stats_cache (id, value, computed_at) VALUES (true, v, now())
  ON CONFLICT (id) DO UPDATE SET value = EXCLUDED.value, computed_at = EXCLUDED.computed_at;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.public_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_stats() TO anon, authenticated;
DELETE FROM public.public_stats_cache;
