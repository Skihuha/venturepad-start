-- Investor Agent v2 (founders) and the investor side (deal flow, intros, claimed funds).
--
-- Founders: evidence-first matching with well-known names dropped down, deep dive from
-- the investor's own site (quotes, public emails, apply page, cheque), drafts, pitch
-- prep and outcomes per investor.
-- Investors: claim their fund's directory entry and correct it ("Confirmed by the fund"),
-- see opted-in founders ranked against their thesis (anonymous until the founder
-- accepts an intro request, 20 a week), and how many founders were matched to them.

-- ── Directory: what the fund confirmed, and the website deep dive ─────────
ALTER TABLE public.investors
  ADD COLUMN IF NOT EXISTS open_to_pitches boolean,
  ADD COLUMN IF NOT EXISTS confirmed_by_fund_at timestamptz,
  ADD COLUMN IF NOT EXISTS claimed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS site_facts_at timestamptz;

ALTER TABLE public.investor_enrichment
  ADD COLUMN IF NOT EXISTS facts jsonb,
  ADD COLUMN IF NOT EXISTS facts_at timestamptz;
-- People were the only thing stored; a row can now hold facts only.
ALTER TABLE public.investor_enrichment ALTER COLUMN people SET DEFAULT '[]'::jsonb;

-- ── Per-investor notes for a founder: drafts, pitch prep, outcome ─────────
CREATE TABLE IF NOT EXISTS public.investor_agent_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  investor_id uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  run_id uuid REFERENCES public.investor_agent_runs(id) ON DELETE SET NULL,
  status text CHECK (status IN ('contacted', 'replied', 'meeting', 'passed', 'wrong_data')),
  note text CHECK (char_length(note) <= 1000),
  drafts jsonb,
  prep jsonb,
  practise_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, investor_id)
);
CREATE INDEX IF NOT EXISTS investor_agent_notes_investor ON public.investor_agent_notes (investor_id, status);
ALTER TABLE public.investor_agent_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own notes" ON public.investor_agent_notes;
CREATE POLICY "own notes" ON public.investor_agent_notes FOR SELECT TO authenticated USING (user_id = auth.uid());
REVOKE ALL ON public.investor_agent_notes FROM anon, authenticated;
GRANT SELECT ON public.investor_agent_notes TO authenticated;   -- writes go through the investor-agent function
GRANT ALL ON public.investor_agent_notes TO service_role;

-- ── Investor ↔ directory entry ────────────────────────────────────────────
ALTER TABLE public.investor_profiles
  ADD COLUMN IF NOT EXISTS listing_claim_status text CHECK (listing_claim_status IN ('pending', 'approved', 'rejected'));

-- ── Intro requests: investor asks, founder decides ────────────────────────
CREATE TABLE IF NOT EXISTS public.intro_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  founder_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note text NOT NULL CHECK (char_length(note) BETWEEN 10 AND 800),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  founder_reply text CHECK (char_length(founder_reply) <= 800),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  UNIQUE (investor_user_id, founder_user_id)
);
CREATE INDEX IF NOT EXISTS intro_requests_founder ON public.intro_requests (founder_user_id, status);
CREATE INDEX IF NOT EXISTS intro_requests_investor ON public.intro_requests (investor_user_id, created_at DESC);
ALTER TABLE public.intro_requests ENABLE ROW LEVEL SECURITY;
-- Only the founder reads the row directly (to see who asked). Investors get their
-- requests through the investor-dealflow function, which reveals a founder only after
-- they accept. All writes go through that function.
DROP POLICY IF EXISTS "founder reads own requests" ON public.intro_requests;
CREATE POLICY "founder reads own requests" ON public.intro_requests FOR SELECT TO authenticated USING (founder_user_id = auth.uid());
REVOKE ALL ON public.intro_requests FROM anon, authenticated;
GRANT SELECT ON public.intro_requests TO authenticated;
GRANT ALL ON public.intro_requests TO service_role;

-- ── Market Signals counts: every opted-in founder (the readiness-75 bar showed 0) ──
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
  GROUP BY 1, 2
  ORDER BY 3 DESC, 1, 2;
$$;
REVOKE ALL ON FUNCTION public.investor_ready_founders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investor_ready_founders() TO authenticated;

-- ── Candidates: duplicate companies counted once; leads; fund-confirmed data ──
CREATE OR REPLACE FUNCTION public.company_key(_name text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT trim(regexp_replace(regexp_replace(lower(coalesce(_name, '')), '[^a-z0-9 ]+', ' ', 'g'),
    '(\s+(international|inc|ltd|limited|llc|plc|group|holdings|technologies|technology|labs|africa|global|co))+\s*$', ''))
$$;

DROP FUNCTION IF EXISTS public.investor_agent_candidates(text[], text[], text[], text, text[], text[], text[], uuid[]);
CREATE FUNCTION public.investor_agent_candidates(
  _sector text[], _agnostic text[], _stage text[], _country text, _geo text[], _africa text[], _types text[], _exclude uuid[] DEFAULT '{}')
RETURNS TABLE (
  id uuid, slug text, name text, investor_type text, entity_kind text, website text, application_url text, hq_country text,
  countries_focus text[], sectors_focus text[], stages_focus text[], ticket_min_usd numeric, ticket_max_usd numeric, is_impact boolean,
  port_total int, port_sector int, port_country int, port_africa int, deals_total int, deals_stage int, last_deal date,
  avg_round_usd numeric, contacts int, sector_examples text[], country_examples text[],
  leads int, confirmed boolean, open_to_pitches boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH pc AS (
    SELECT DISTINCT ON (p.investor_id, public.company_key(co.name)) p.investor_id, co.name,
           EXISTS (SELECT 1 FROM unnest(co.sectors) s WHERE lower(s) LIKE ANY (_sector)) AS in_sector,
           (_country <> '' AND (co.hq_country = _country OR _country = ANY (coalesce(co.countries, '{}')))) AS in_country,
           (co.hq_country = ANY (_africa) OR coalesce(co.countries, '{}') && _africa) AS in_africa
      FROM public.investor_portfolio p JOIN public.companies co ON co.id = p.company_id
     ORDER BY p.investor_id, public.company_key(co.name), length(co.name)
  ), port AS (
    SELECT investor_id, count(*)::int AS port_total,
           count(*) FILTER (WHERE in_sector)::int AS port_sector,
           count(*) FILTER (WHERE in_sector AND (in_country OR (_country = '' AND in_africa)))::int AS port_country,
           count(*) FILTER (WHERE in_africa)::int AS port_africa,
           (array_agg(name ORDER BY in_country DESC, in_africa DESC) FILTER (WHERE in_sector))[1:3] AS sector_examples,
           (array_agg(name) FILTER (WHERE in_sector AND (in_country OR (_country = '' AND in_africa))))[1:3] AS country_examples
      FROM pc GROUP BY investor_id
  ), dl AS (
    SELECT di.investor_id, count(*)::int AS deals_total,
           count(*) FILTER (WHERE lower(coalesce(d.stage, '') || ' ' || coalesce(d.round_label, '')) LIKE ANY (_stage))::int AS deals_stage,
           count(*) FILTER (WHERE di.role = 'lead')::int AS leads,
           max(d.date_announced) AS last_deal, avg(d.amount_usd) AS avg_round_usd
      FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
     WHERE d.status = 'published' GROUP BY di.investor_id
  ), ct AS (
    SELECT investor_id, count(*)::int AS n FROM public.investor_contacts GROUP BY investor_id
  )
  SELECT i.id, i.slug, i.name, i.investor_type, i.entity_kind, i.website, i.application_url, i.hq_country,
         i.countries_focus, i.sectors_focus, i.stages_focus, i.ticket_min_usd, i.ticket_max_usd, i.is_impact,
         coalesce(port.port_total, 0) AS port_total, coalesce(port.port_sector, 0) AS port_sector,
         coalesce(port.port_country, 0) AS port_country, coalesce(port.port_africa, 0) AS port_africa,
         coalesce(dl.deals_total, 0) AS deals_total, coalesce(dl.deals_stage, 0) AS deals_stage, dl.last_deal, dl.avg_round_usd,
         coalesce(ct.n, 0) AS contacts,
         port.sector_examples, port.country_examples,
         coalesce(dl.leads, 0) AS leads, (i.confirmed_by_fund_at IS NOT NULL) AS confirmed, i.open_to_pitches
    FROM public.investors i
    LEFT JOIN port ON port.investor_id = i.id
    LEFT JOIN dl ON dl.investor_id = i.id
    LEFT JOIN ct ON ct.investor_id = i.id
   WHERE i.is_active
     AND i.investor_type = ANY (_types)
     AND NOT (i.id = ANY (_exclude))
     AND i.open_to_pitches IS DISTINCT FROM false
     AND NOT ('us-only' = ANY (coalesce(i.tags, '{}')))
     AND (EXISTS (SELECT 1 FROM unnest(i.sectors_focus) s WHERE lower(s) LIKE ANY (_sector || _agnostic)) OR coalesce(port.port_sector, 0) > 0)
     AND (coalesce(i.countries_focus, '{}') && (_geo || _africa) OR coalesce(port.port_africa, 0) > 0 OR i.hq_country = ANY (_africa))
   LIMIT 800
$$;
REVOKE ALL ON FUNCTION public.investor_agent_candidates(text[], text[], text[], text, text[], text[], text[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investor_agent_candidates(text[], text[], text[], text, text[], text[], text[], uuid[]) TO service_role;

-- ── Data drive: equity investors with an African record and gaps to fill ──
CREATE OR REPLACE FUNCTION public.investor_data_queue(_limit int DEFAULT 25)
RETURNS TABLE (id uuid, name text, website text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH af AS (
    SELECT p.investor_id, count(*) AS n
      FROM public.investor_portfolio p JOIN public.companies c ON c.id = p.company_id
     WHERE c.hq_country IN ('DZ','AO','BJ','BW','BF','BI','CV','CM','CF','TD','KM','CD','CG','CI','DJ','EG','GQ','ER','SZ','ET','GA','GM','GH','GN','GW','KE','LS','LR','LY','MG','MW','ML','MR','MU','MA','MZ','NA','NE','NG','RW','ST','SN','SC','SL','SO','ZA','SS','SD','TZ','TG','TN','UG','ZM','ZW')
     GROUP BY p.investor_id
  ), flagged AS (
    SELECT investor_id, count(*) AS n FROM public.investor_agent_notes WHERE status = 'wrong_data' GROUP BY investor_id
  )
  SELECT i.id, i.name, i.website
    FROM public.investors i
    LEFT JOIN af ON af.investor_id = i.id
    LEFT JOIN flagged f ON f.investor_id = i.id
   WHERE i.is_active AND i.website IS NOT NULL
     AND i.investor_type IN ('vc', 'angel', 'angel_network', 'accelerator', 'pe', 'family_office', 'dfi', 'foundation', 'unknown', 'other')
     AND i.confirmed_by_fund_at IS NULL
     AND (i.site_facts_at IS NULL OR i.site_facts_at < now() - interval '120 days')
     AND (i.ticket_min_usd IS NULL OR i.stages_focus IS NULL OR cardinality(i.stages_focus) = 0 OR i.application_url IS NULL)
     AND (af.n > 0 OR coalesce(i.countries_focus, '{}') && '{AFRICA,EAST_AFRICA,WEST_AFRICA,SOUTHERN_AFRICA,NORTH_AFRICA,KE,NG,ZA,EG,GH}'::text[])
   ORDER BY coalesce(f.n, 0) DESC, coalesce(af.n, 0) DESC, i.name
   LIMIT greatest(1, least(_limit, 60));
$$;
REVOKE ALL ON FUNCTION public.investor_data_queue(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investor_data_queue(int) TO service_role;

-- Nightly: fill gaps for 30 investors from their own websites (AI-limited).
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE NOTICE 'investor-data schedule skipped: pg_cron/pg_net/vault not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'investor-data-nightly') THEN
    PERFORM cron.unschedule('investor-data-nightly');
  END IF;
  PERFORM cron.schedule('investor-data-nightly', '19 1 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/investor-agent',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
      ),
      body := '{"action":"data_drive","limit":30}'::jsonb,
      timeout_milliseconds := 150000
    );
  $job$);
END
$outer$;
