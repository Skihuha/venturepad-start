-- ─────────────────────────────────────────────────────────────────────────────
-- Opportunities (grants, accelerators, competitions, open investor calls …)
--
-- Replaces the hard-coded VERIFIED_OPPORTUNITIES catalogue in the frontend
-- (invented deadlines, guessed URLs). Rules enforced here:
--   R1 source_url required (official page)
--   R2 an application path is required before an item can be 'open'
--   R3 time-bound: deadline, or rolling, or an opens_at date (upcoming)
--   R4/R6 the live view hides past deadlines and stale rolling items
--   R5 link-check failures (set by the opportunities-verify function) hide items
--   R7 three user reports auto-hide an item pending admin review
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.opportunities (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                 text NOT NULL UNIQUE,
  title                text NOT NULL,
  organization         text NOT NULL,
  investor_id          uuid REFERENCES public.investors(id) ON DELETE SET NULL,
  type                 text NOT NULL CHECK (type IN ('grant','accelerator','investor_call','competition','fellowship','debt_facility','other')),
  description          text,
  amount_display       text,
  amount_max_usd       numeric,
  is_equity_free       boolean NOT NULL DEFAULT false,
  is_impact            boolean NOT NULL DEFAULT false,
  countries            text[] NOT NULL DEFAULT '{}',   -- ISO2 or region codes (see market_intel_core)
  sectors              text[] NOT NULL DEFAULT '{}',
  stages               text[] NOT NULL DEFAULT '{}',
  founder_types        text[] NOT NULL DEFAULT '{}',
  eligibility          text,
  source_url           text NOT NULL,
  application_url      text,
  apply_via            text NOT NULL DEFAULT 'url' CHECK (apply_via IN ('url','email')),
  apply_email          text,
  opens_at             date,
  deadline             date,
  deadline_note        text,
  is_rolling           boolean NOT NULL DEFAULT false,
  rolling_confirmed_at timestamptz,
  status               text NOT NULL DEFAULT 'needs_review' CHECK (status IN ('open','upcoming','needs_review','closed')),
  last_verified_at     timestamptz,
  verification_note    text,
  link_check_failures  int NOT NULL DEFAULT 0,
  last_link_check_at   timestamptz,
  last_link_status     int,
  data_source          text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT opportunities_time_bound CHECK (
    status IN ('needs_review','closed') OR deadline IS NOT NULL OR is_rolling OR opens_at IS NOT NULL),
  CONSTRAINT opportunities_apply_path CHECK (
    status <> 'open'
    OR (apply_via = 'url' AND coalesce(application_url, '') <> '')
    OR (apply_via = 'email' AND coalesce(apply_email, '') <> ''))
);
CREATE INDEX IF NOT EXISTS opportunities_status_idx   ON public.opportunities (status, deadline);
CREATE INDEX IF NOT EXISTS opportunities_type_idx     ON public.opportunities (type);
CREATE INDEX IF NOT EXISTS opportunities_countries_idx ON public.opportunities USING gin (countries);
CREATE INDEX IF NOT EXISTS opportunities_sectors_idx  ON public.opportunities USING gin (sectors);

CREATE TABLE IF NOT EXISTS public.opportunity_reports (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  reason         text NOT NULL CHECK (reason IN ('broken_link','closed','wrong_info','not_eligible','other')),
  note           text CHECK (note IS NULL OR char_length(note) <= 1000),
  resolved       boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (opportunity_id, user_id)
);

GRANT SELECT ON public.opportunities TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.opportunities TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.opportunity_reports TO authenticated;
GRANT ALL ON public.opportunities, public.opportunity_reports TO service_role;

ALTER TABLE public.opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opportunity_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anon reads listed opportunities" ON public.opportunities;
CREATE POLICY "Anon reads listed opportunities" ON public.opportunities FOR SELECT TO anon
  USING (status IN ('open','upcoming'));
DROP POLICY IF EXISTS "Users read listed opportunities" ON public.opportunities;
CREATE POLICY "Users read listed opportunities" ON public.opportunities FOR SELECT TO authenticated
  USING (status IN ('open','upcoming') OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins manage opportunities" ON public.opportunities;
CREATE POLICY "Admins manage opportunities" ON public.opportunities FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Users file reports" ON public.opportunity_reports;
CREATE POLICY "Users file reports" ON public.opportunity_reports FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND resolved = false);
DROP POLICY IF EXISTS "Users read own reports, admins all" ON public.opportunity_reports;
CREATE POLICY "Users read own reports, admins all" ON public.opportunity_reports FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins resolve reports" ON public.opportunity_reports;
CREATE POLICY "Admins resolve reports" ON public.opportunity_reports FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP TRIGGER IF EXISTS opportunities_updated ON public.opportunities;
CREATE TRIGGER opportunities_updated BEFORE UPDATE ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- R7: three open reports hide the item until an admin reviews it.
CREATE OR REPLACE FUNCTION public.opportunity_reports_autohide()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.opportunity_reports
      WHERE opportunity_id = NEW.opportunity_id AND NOT resolved) >= 3 THEN
    UPDATE public.opportunities
       SET status = 'needs_review',
           verification_note = 'Auto-hidden after 3 user reports on ' || to_char(now(), 'YYYY-MM-DD')
     WHERE id = NEW.opportunity_id AND status IN ('open','upcoming');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.opportunity_reports_autohide() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS opportunity_reports_autohide ON public.opportunity_reports;
CREATE TRIGGER opportunity_reports_autohide AFTER INSERT ON public.opportunity_reports
  FOR EACH ROW EXECUTE FUNCTION public.opportunity_reports_autohide();

-- The feed. Applies R4/R5/R6 at read time, so nothing stale shows even if the
-- daily verifier hasn't run.
CREATE OR REPLACE VIEW public.opportunities_live WITH (security_invoker = on) AS
SELECT o.*,
  CASE
    WHEN o.status = 'upcoming' OR (o.opens_at IS NOT NULL AND o.opens_at > current_date) THEN 'upcoming'
    WHEN o.deadline IS NOT NULL THEN 'deadline'
    ELSE 'rolling'
  END AS feed_group,
  CASE WHEN o.deadline IS NOT NULL THEN o.deadline - current_date END AS days_left
FROM public.opportunities o
WHERE o.status IN ('open','upcoming')
  AND o.link_check_failures < 2
  AND (
        (o.deadline IS NOT NULL AND o.deadline >= current_date)
     OR (o.deadline IS NULL AND o.is_rolling
         AND coalesce(o.rolling_confirmed_at, o.last_verified_at) > now() - interval '180 days')
     OR (o.deadline IS NULL AND o.opens_at IS NOT NULL AND o.opens_at > current_date)
  );
GRANT SELECT ON public.opportunities_live TO anon, authenticated, service_role;

-- Old investor_listings grants / accelerators are kept for admin review only
-- (status needs_review = hidden). Their deadlines were not verifiable.
INSERT INTO public.opportunities (slug, title, organization, type, description, amount_display, is_equity_free,
                                  is_impact, eligibility, source_url, application_url, deadline, is_rolling,
                                  status, verification_note, data_source)
SELECT
  'legacy-' || trim(both '-' from lower(regexp_replace(l.name, '[^a-zA-Z0-9]+', '-', 'g'))),
  l.name, coalesce(nullif(l.organization, ''), l.name),
  CASE l.category WHEN 'grants' THEN 'grant' ELSE 'accelerator' END,
  l.description, l.amount_display, l.category = 'grants', l.is_impact, l.eligibility_criteria,
  coalesce(nullif(l.website, ''), nullif(l.application_url, ''), 'https://unknown.invalid'),
  nullif(l.application_url, ''),
  CASE WHEN l.deadline::text ~ '^\d{4}-\d{2}-\d{2}' THEN substring(l.deadline::text, 1, 10)::date END,
  l.is_rolling,
  'needs_review', 'Imported from investor_listings; re-verify deadline and link before publishing.', 'investor_listings'
FROM public.investor_listings l
WHERE l.category IN ('grants', 'accelerators')
ON CONFLICT (slug) DO NOTHING;
