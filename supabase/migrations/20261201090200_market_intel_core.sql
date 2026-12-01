-- ─────────────────────────────────────────────────────────────────────────────
-- Market intelligence core (Lovable Cloud = single source of truth)
--
--   investors          one profile per fund / angel / network / accelerator /
--                      DFI / bank / government programme / CDFI …
--   investor_contacts  org-level contact details (signed-in users only)
--   companies          startups
--   deals              funding rounds (published | pending_review | rejected)
--   deal_investors     who backed which round (lead / participant)
--   ref_countries      ISO2 reference + name aliases, used for matching and the map
--
-- Views (security_invoker, so RLS still applies):
--   investor_activity  per-investor deal counts, last-12-month activity, volume
--   country_activity   per-country deal counts / volume (the map)
--   sector_activity    per-sector deal counts / volume
--
-- All country fields hold ISO-3166 alpha-2 codes, or region codes:
-- AFRICA, EAST_AFRICA, WEST_AFRICA, NORTH_AFRICA, SOUTHERN_AFRICA,
-- CENTRAL_AFRICA, GLOBAL, EMERGING_MARKETS.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Reference: countries ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ref_countries (
  iso2    text PRIMARY KEY CHECK (iso2 ~ '^[A-Z]{2}$'),
  name    text NOT NULL,
  region  text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}'
);
GRANT SELECT ON public.ref_countries TO anon, authenticated;
GRANT ALL ON public.ref_countries TO service_role;
ALTER TABLE public.ref_countries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public reads countries" ON public.ref_countries;
CREATE POLICY "Public reads countries" ON public.ref_countries FOR SELECT TO anon, authenticated USING (true);

INSERT INTO public.ref_countries (iso2, name, region, aliases) VALUES
 ('DZ','Algeria','NORTH_AFRICA','{}'), ('AO','Angola','SOUTHERN_AFRICA','{}'), ('BJ','Benin','WEST_AFRICA','{}'),
 ('BW','Botswana','SOUTHERN_AFRICA','{}'), ('BF','Burkina Faso','WEST_AFRICA','{}'), ('BI','Burundi','EAST_AFRICA','{}'),
 ('CV','Cabo Verde','WEST_AFRICA','{"Cape Verde"}'), ('CM','Cameroon','CENTRAL_AFRICA','{}'),
 ('CF','Central African Republic','CENTRAL_AFRICA','{"CAR"}'), ('TD','Chad','CENTRAL_AFRICA','{}'),
 ('KM','Comoros','EAST_AFRICA','{}'), ('CG','Congo','CENTRAL_AFRICA','{"Republic of the Congo","Congo-Brazzaville"}'),
 ('CD','DR Congo','CENTRAL_AFRICA','{"DRC","Democratic Republic of the Congo","Congo-Kinshasa"}'),
 ('CI','Côte d''Ivoire','WEST_AFRICA','{"Cote d''Ivoire","Ivory Coast"}'), ('DJ','Djibouti','EAST_AFRICA','{}'),
 ('EG','Egypt','NORTH_AFRICA','{}'), ('GQ','Equatorial Guinea','CENTRAL_AFRICA','{}'), ('ER','Eritrea','EAST_AFRICA','{}'),
 ('SZ','Eswatini','SOUTHERN_AFRICA','{"Swaziland"}'), ('ET','Ethiopia','EAST_AFRICA','{}'), ('GA','Gabon','CENTRAL_AFRICA','{}'),
 ('GM','Gambia','WEST_AFRICA','{"The Gambia"}'), ('GH','Ghana','WEST_AFRICA','{}'), ('GN','Guinea','WEST_AFRICA','{}'),
 ('GW','Guinea-Bissau','WEST_AFRICA','{}'), ('KE','Kenya','EAST_AFRICA','{}'), ('LS','Lesotho','SOUTHERN_AFRICA','{}'),
 ('LR','Liberia','WEST_AFRICA','{}'), ('LY','Libya','NORTH_AFRICA','{}'), ('MG','Madagascar','EAST_AFRICA','{}'),
 ('MW','Malawi','SOUTHERN_AFRICA','{}'), ('ML','Mali','WEST_AFRICA','{}'), ('MR','Mauritania','NORTH_AFRICA','{}'),
 ('MU','Mauritius','EAST_AFRICA','{}'), ('MA','Morocco','NORTH_AFRICA','{}'), ('MZ','Mozambique','SOUTHERN_AFRICA','{}'),
 ('NA','Namibia','SOUTHERN_AFRICA','{}'), ('NE','Niger','WEST_AFRICA','{}'), ('NG','Nigeria','WEST_AFRICA','{}'),
 ('RW','Rwanda','EAST_AFRICA','{}'), ('ST','São Tomé and Príncipe','CENTRAL_AFRICA','{"Sao Tome and Principe"}'),
 ('SN','Senegal','WEST_AFRICA','{}'), ('SC','Seychelles','EAST_AFRICA','{}'), ('SL','Sierra Leone','WEST_AFRICA','{}'),
 ('SO','Somalia','EAST_AFRICA','{}'), ('ZA','South Africa','SOUTHERN_AFRICA','{"SA","RSA"}'), ('SS','South Sudan','EAST_AFRICA','{}'),
 ('SD','Sudan','NORTH_AFRICA','{}'), ('TZ','Tanzania','EAST_AFRICA','{}'), ('TG','Togo','WEST_AFRICA','{}'),
 ('TN','Tunisia','NORTH_AFRICA','{}'), ('UG','Uganda','EAST_AFRICA','{}'), ('ZM','Zambia','SOUTHERN_AFRICA','{}'),
 ('ZW','Zimbabwe','SOUTHERN_AFRICA','{}'),
 ('US','United States','NORTH_AMERICA','{"USA","United States of America","U.S."}'), ('CA','Canada','NORTH_AMERICA','{}'),
 ('GB','United Kingdom','EUROPE','{"UK","England","Great Britain"}'), ('FR','France','EUROPE','{}'), ('DE','Germany','EUROPE','{}'),
 ('NL','Netherlands','EUROPE','{"Holland"}'), ('CH','Switzerland','EUROPE','{}'), ('SE','Sweden','EUROPE','{}'),
 ('DK','Denmark','EUROPE','{}'), ('NO','Norway','EUROPE','{}'), ('FI','Finland','EUROPE','{}'), ('BE','Belgium','EUROPE','{}'),
 ('LU','Luxembourg','EUROPE','{}'), ('IE','Ireland','EUROPE','{}'), ('ES','Spain','EUROPE','{}'), ('IT','Italy','EUROPE','{}'),
 ('PT','Portugal','EUROPE','{}'), ('AE','United Arab Emirates','MIDDLE_EAST','{"UAE","Dubai"}'), ('SA','Saudi Arabia','MIDDLE_EAST','{"KSA"}'),
 ('QA','Qatar','MIDDLE_EAST','{}'), ('IL','Israel','MIDDLE_EAST','{}'), ('IN','India','ASIA','{}'), ('CN','China','ASIA','{}'),
 ('JP','Japan','ASIA','{}'), ('SG','Singapore','ASIA','{}'), ('KR','South Korea','ASIA','{"Korea"}'), ('BR','Brazil','LATAM','{}'),
 ('AU','Australia','OCEANIA','{}')
ON CONFLICT (iso2) DO NOTHING;

-- Resolve a free-text country name / ISO2 / alias to ISO2 (NULL when unknown).
CREATE OR REPLACE FUNCTION public.country_to_iso2(_name text)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT iso2 FROM public.ref_countries
  WHERE upper(iso2) = upper(btrim(_name))
     OR lower(name) = lower(btrim(_name))
     OR lower(btrim(_name)) = ANY (SELECT lower(a) FROM unnest(aliases) a)
  LIMIT 1
$$;

-- ── Investors ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.investors (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                text NOT NULL UNIQUE,
  name                text NOT NULL,
  investor_type       text NOT NULL DEFAULT 'unknown' CHECK (investor_type IN (
                        'vc','angel','angel_network','accelerator','cvc','pe','dfi','impact_fund',
                        'family_office','bank','government','sovereign_fund','cdfi','credit_union',
                        'loan_fund','foundation','venture_debt','other','unknown')),
  description         text,
  website             text,
  logo_url            text,
  linkedin_url        text,
  hq_country          text,
  hq_city             text,
  hq_region           text,
  countries_focus     text[] NOT NULL DEFAULT '{}',
  sectors_focus       text[] NOT NULL DEFAULT '{}',
  stages_focus        text[] NOT NULL DEFAULT '{}',
  instruments         text[] NOT NULL DEFAULT '{}',
  ticket_min_usd      numeric CHECK (ticket_min_usd IS NULL OR ticket_min_usd >= 0),
  ticket_max_usd      numeric CHECK (ticket_max_usd IS NULL OR ticket_max_usd >= 0),
  ticket_display      text,
  application_url     text,
  is_impact           boolean NOT NULL DEFAULT false,
  tags                text[] NOT NULL DEFAULT '{}',
  source              text NOT NULL DEFAULT 'manual',
  source_url          text,
  source_ref          text,
  verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified','source_cited','unverified')),
  last_verified_at    timestamptz,
  is_active           boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS investors_type_idx      ON public.investors (investor_type);
CREATE INDEX IF NOT EXISTS investors_hq_idx        ON public.investors (hq_country);
CREATE INDEX IF NOT EXISTS investors_countries_idx ON public.investors USING gin (countries_focus);
CREATE INDEX IF NOT EXISTS investors_sectors_idx   ON public.investors USING gin (sectors_focus);
CREATE INDEX IF NOT EXISTS investors_name_idx      ON public.investors (lower(name));

CREATE TABLE IF NOT EXISTS public.investor_contacts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_id  uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  contact_name text,
  title        text,
  email        text,
  phone        text,
  address      text,
  source       text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (investor_id, email, phone)
);
CREATE INDEX IF NOT EXISTS investor_contacts_inv_idx ON public.investor_contacts (investor_id);

-- ── Companies & deals ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.companies (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         text NOT NULL UNIQUE,
  name         text NOT NULL,
  description  text,
  website      text,
  logo_url     text,
  hq_country   text,
  countries    text[] NOT NULL DEFAULT '{}',
  sectors      text[] NOT NULL DEFAULT '{}',
  founded_year int,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS companies_sectors_idx   ON public.companies USING gin (sectors);
CREATE INDEX IF NOT EXISTS companies_countries_idx ON public.companies USING gin (countries);
CREATE INDEX IF NOT EXISTS companies_name_idx      ON public.companies (lower(name));

CREATE TABLE IF NOT EXISTS public.deals (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  round_label       text,
  stage             text,
  instrument        text,
  amount_usd        numeric CHECK (amount_usd IS NULL OR amount_usd >= 0),
  amount_display    text,
  date_announced    date,
  date_precision    text NOT NULL DEFAULT 'day' CHECK (date_precision IN ('day','month','quarter','year')),
  source_url        text,
  source_name       text,
  corroborating_url text,
  evidence          text,
  status            text NOT NULL DEFAULT 'published' CHECK (status IN ('published','pending_review','rejected')),
  rejection_reason  text,
  data_source       text,
  dedupe_key        text UNIQUE,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deals_company_idx ON public.deals (company_id);
CREATE INDEX IF NOT EXISTS deals_date_idx    ON public.deals (date_announced DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS deals_status_idx  ON public.deals (status);

CREATE TABLE IF NOT EXISTS public.deal_investors (
  deal_id     uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  investor_id uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  role        text NOT NULL DEFAULT 'participant' CHECK (role IN ('lead','participant','unknown')),
  amount_usd  numeric,
  PRIMARY KEY (deal_id, investor_id)
);
CREATE INDEX IF NOT EXISTS deal_investors_inv_idx ON public.deal_investors (investor_id);

-- Companies an investor lists on its own portfolio page (no round details).
CREATE TABLE IF NOT EXISTS public.investor_portfolio (
  investor_id uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  company_id  uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active','exited','closed','unknown')),
  source_url  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (investor_id, company_id)
);
CREATE INDEX IF NOT EXISTS investor_portfolio_company_idx ON public.investor_portfolio (company_id);

-- ── Grants, RLS, triggers ────────────────────────────────────────────────────
GRANT SELECT ON public.investors, public.companies, public.deals, public.deal_investors, public.investor_portfolio TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.investors, public.companies, public.deals, public.deal_investors, public.investor_portfolio TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.investor_contacts TO authenticated;
GRANT ALL ON public.investors, public.investor_contacts, public.companies, public.deals, public.deal_investors, public.investor_portfolio TO service_role;

ALTER TABLE public.investor_portfolio ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public reads portfolio" ON public.investor_portfolio;
CREATE POLICY "Public reads portfolio" ON public.investor_portfolio FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admins manage portfolio" ON public.investor_portfolio;
CREATE POLICY "Admins manage portfolio" ON public.investor_portfolio FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.investors         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_investors    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anon reads active investors" ON public.investors;
CREATE POLICY "Anon reads active investors" ON public.investors FOR SELECT TO anon USING (is_active);
DROP POLICY IF EXISTS "Users read investors" ON public.investors;
CREATE POLICY "Users read investors" ON public.investors FOR SELECT TO authenticated
  USING (is_active OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins manage investors" ON public.investors;
CREATE POLICY "Admins manage investors" ON public.investors FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Signed-in users read contacts" ON public.investor_contacts;
CREATE POLICY "Signed-in users read contacts" ON public.investor_contacts FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admins manage contacts" ON public.investor_contacts;
CREATE POLICY "Admins manage contacts" ON public.investor_contacts FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Public reads companies" ON public.companies;
CREATE POLICY "Public reads companies" ON public.companies FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admins manage companies" ON public.companies;
CREATE POLICY "Admins manage companies" ON public.companies FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Anon reads published deals" ON public.deals;
CREATE POLICY "Anon reads published deals" ON public.deals FOR SELECT TO anon USING (status = 'published');
DROP POLICY IF EXISTS "Users read deals" ON public.deals;
CREATE POLICY "Users read deals" ON public.deals FOR SELECT TO authenticated
  USING (status = 'published' OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins manage deals" ON public.deals;
CREATE POLICY "Admins manage deals" ON public.deals FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Visibility follows the deals policies (the subquery runs under the caller's RLS).
DROP POLICY IF EXISTS "Public reads deal investors" ON public.deal_investors;
CREATE POLICY "Public reads deal investors" ON public.deal_investors FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id));
DROP POLICY IF EXISTS "Admins manage deal investors" ON public.deal_investors;
CREATE POLICY "Admins manage deal investors" ON public.deal_investors FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP TRIGGER IF EXISTS investors_updated ON public.investors;
CREATE TRIGGER investors_updated BEFORE UPDATE ON public.investors FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS companies_updated ON public.companies;
CREATE TRIGGER companies_updated BEFORE UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS deals_updated ON public.deals;
CREATE TRIGGER deals_updated BEFORE UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── Activity views ───────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW public.investor_activity WITH (security_invoker = on) AS
SELECT
  i.id                                                                         AS investor_id,
  count(d.id)                                                                  AS deals_total,
  count(d.id) FILTER (WHERE d.date_announced >= current_date - interval '12 months') AS deals_12m,
  count(d.id) FILTER (WHERE di.role = 'lead')                                  AS leads_total,
  count(d.id) FILTER (WHERE di.role = 'lead' AND d.date_announced >= current_date - interval '12 months') AS leads_12m,
  (SELECT count(*) FROM (
     SELECT d2.company_id FROM public.deal_investors di2
     JOIN public.deals d2 ON d2.id = di2.deal_id AND d2.status = 'published'
     WHERE di2.investor_id = i.id
     UNION
     SELECT p.company_id FROM public.investor_portfolio p WHERE p.investor_id = i.id
   ) pc)                                                                       AS portfolio_count,
  coalesce(sum(d.amount_usd) FILTER (WHERE d.date_announced >= current_date - interval '12 months'), 0) AS round_volume_12m_usd,
  max(d.date_announced)                                                        AS last_deal_date
FROM public.investors i
LEFT JOIN public.deal_investors di ON di.investor_id = i.id
LEFT JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published'
GROUP BY i.id;

CREATE OR REPLACE VIEW public.country_activity WITH (security_invoker = on) AS
SELECT
  cc.iso2,
  count(DISTINCT d.id)                                                                   AS deals_total,
  count(DISTINCT d.id) FILTER (WHERE d.date_announced >= current_date - interval '12 months') AS deals_12m,
  coalesce(sum(d.amount_usd), 0)                                                         AS volume_usd,
  coalesce(sum(d.amount_usd) FILTER (WHERE d.date_announced >= current_date - interval '12 months'), 0) AS volume_12m_usd,
  count(DISTINCT d.company_id)                                                           AS companies
FROM public.deals d
JOIN public.companies c ON c.id = d.company_id
CROSS JOIN LATERAL (
  SELECT DISTINCT x AS iso2 FROM unnest(CASE WHEN cardinality(c.countries) > 0 THEN c.countries ELSE ARRAY[c.hq_country] END) x
  WHERE x IS NOT NULL
) cc
WHERE d.status = 'published'
GROUP BY cc.iso2;

CREATE OR REPLACE VIEW public.sector_activity WITH (security_invoker = on) AS
SELECT
  s.sector,
  count(DISTINCT d.id)                                                                   AS deals_total,
  count(DISTINCT d.id) FILTER (WHERE d.date_announced >= current_date - interval '12 months') AS deals_12m,
  coalesce(sum(d.amount_usd), 0)                                                         AS volume_usd
FROM public.deals d
JOIN public.companies c ON c.id = d.company_id
CROSS JOIN LATERAL unnest(c.sectors) AS s(sector)
WHERE d.status = 'published'
GROUP BY s.sector;

GRANT SELECT ON public.investor_activity, public.country_activity, public.sector_activity TO anon, authenticated, service_role;

-- ── Bring existing investor-type rows from investor_listings into investors ──
-- (grants / accelerators go to `opportunities` instead, see next migration).
INSERT INTO public.investors (slug, name, investor_type, description, website, linkedin_url, countries_focus,
                              sectors_focus, stages_focus, ticket_min_usd, ticket_max_usd, ticket_display,
                              application_url, is_impact, source, source_ref, verification_status)
SELECT
  trim(both '-' from lower(regexp_replace(coalesce(nullif(l.organization, ''), l.name), '[^a-zA-Z0-9]+', '-', 'g'))),
  coalesce(nullif(l.organization, ''), l.name),
  CASE l.category WHEN 'angels' THEN 'angel' WHEN 'vcs' THEN 'vc' ELSE 'unknown' END,
  l.description,
  l.website,
  l.linkedin_url,
  coalesce((SELECT array_agg(DISTINCT coalesce(public.country_to_iso2(g), CASE WHEN g ILIKE '%pan%africa%' OR g ILIKE 'africa' THEN 'AFRICA' WHEN g ILIKE '%east%africa%' THEN 'EAST_AFRICA' WHEN g ILIKE '%west%africa%' THEN 'WEST_AFRICA' WHEN g ILIKE '%southern%africa%' THEN 'SOUTHERN_AFRICA' WHEN g ILIKE '%north%africa%' THEN 'NORTH_AFRICA' WHEN g ILIKE '%central%africa%' THEN 'CENTRAL_AFRICA' WHEN g ILIKE '%global%' THEN 'GLOBAL' END))
            FILTER (WHERE coalesce(public.country_to_iso2(g), CASE WHEN g ILIKE '%pan%africa%' OR g ILIKE 'africa' THEN 'AFRICA' WHEN g ILIKE '%east%africa%' THEN 'EAST_AFRICA' WHEN g ILIKE '%west%africa%' THEN 'WEST_AFRICA' WHEN g ILIKE '%southern%africa%' THEN 'SOUTHERN_AFRICA' WHEN g ILIKE '%north%africa%' THEN 'NORTH_AFRICA' WHEN g ILIKE '%central%africa%' THEN 'CENTRAL_AFRICA' WHEN g ILIKE '%global%' THEN 'GLOBAL' END) IS NOT NULL)
            FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(l.geography_focus) = 'array' THEN l.geography_focus ELSE '[]'::jsonb END) g), '{}'),
  coalesce((SELECT array_agg(s) FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(l.sector_focus_json) = 'array' THEN l.sector_focus_json ELSE '[]'::jsonb END) s), '{}'),
  coalesce((SELECT array_agg(s) FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(l.stage_focus) = 'array' THEN l.stage_focus ELSE '[]'::jsonb END) s), '{}'),
  l.min_check_size, l.max_check_size, l.amount_display,
  l.application_url, l.is_impact, 'investor_listings', l.id::text,
  CASE WHEN l.ai_verified THEN 'source_cited' ELSE 'unverified' END
FROM public.investor_listings l
WHERE l.category NOT IN ('grants', 'accelerators')
  AND coalesce(nullif(l.organization, ''), l.name) IS NOT NULL
ON CONFLICT (slug) DO NOTHING;
