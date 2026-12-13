-- investor_listings holds investors' contact names, emails and LinkedIn pages.
-- Open listings were readable by anyone holding the site's public key (signed
-- in or not), which handed out the contacts Investor Match charges to unlock.
-- Now only admins read the table; the Investor Simulator lobby gets the few
-- columns it shows through simulation_personas(), signed-in users only.

DROP POLICY IF EXISTS "Anon reads open listings" ON public.investor_listings;
DROP POLICY IF EXISTS "Users read listings" ON public.investor_listings;
-- "Admins manage listings" (has_role admin, ALL) stays.

CREATE OR REPLACE FUNCTION public.simulation_personas(_limit integer DEFAULT 50)
RETURNS TABLE (
  id uuid, name text, organization text, contact_name text, description text,
  amount_display text, sector_focus_json jsonb, geography_focus jsonb, stage_focus jsonb,
  portfolio_companies jsonb, ai_verified boolean, created_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT l.id, l.name, l.organization, l.contact_name, l.description, l.amount_display,
           l.sector_focus_json, l.geography_focus, l.stage_focus, l.portfolio_companies,
           l.ai_verified, l.created_at
    FROM public.investor_listings l
    WHERE l.status = 'open'
    ORDER BY l.ai_verified DESC NULLS LAST, l.created_at DESC
    LIMIT least(greatest(coalesce(_limit, 50), 1), 50);
END $$;

REVOKE ALL ON FUNCTION public.simulation_personas(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simulation_personas(integer) TO authenticated, service_role;
