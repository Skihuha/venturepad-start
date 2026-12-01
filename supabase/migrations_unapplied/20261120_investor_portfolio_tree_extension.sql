-- ==============================================================================
-- VenturePrep Investor Profiles and Portfolio Tree Extension (v1.0)
-- Tables, Constraints, RLS, Views and Hierarchy Functions
-- ==============================================================================

-- ── 1. INVESTOR PROFILE (Section 4.1) ──────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.investor_profile (
  investor_org_id            UUID PRIMARY KEY REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  display_name               TEXT NOT NULL,
  investor_type              TEXT NOT NULL CHECK (investor_type IN (
                               'angel','angel_network','vc','accelerator','studio','cvc',
                               'dfi','impact','pe','grantmaker','venture_debt','other')),
  short_description          TEXT,
  website                    TEXT,
  hq_country                 TEXT,
  hq_city                    TEXT,
  founded_year               INTEGER,
  kenya_active_basis         TEXT CHECK (kenya_active_basis IN
                               ('K1_OBSERVED_DEAL','K2_STATED_MANDATE','K3_OFFICE_OR_TEAM','K4_PROGRAMME')),
  kenya_active_rule_version  TEXT,
  coverage_tier              SMALLINT NOT NULL DEFAULT 0 CHECK (coverage_tier IN (0,1,2)),
  profile_status             TEXT NOT NULL DEFAULT 'discovered' CHECK (profile_status IN (
                               'discovered','extracted','needs_entity_resolution','unverified',
                               'conflicting','human_reviewed','verified','rejected','superseded')),
  last_checked_at            TIMESTAMPTZ,
  visibility                 TEXT DEFAULT 'discoverable',
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 2. INVESTOR STATED FACT (Section 4.2) ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.investor_stated_fact (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_org_id   UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  fund_id           UUID REFERENCES public.funds(id) ON DELETE SET NULL,
  fact_key          TEXT NOT NULL CHECK (fact_key IN (
                      'thesis_summary','stage_focus','sector_focus','geography_focus',
                      'ticket_min','ticket_max','typical_ticket','instruments_offered',
                      'programme_terms','investment_period_note','team_location','other')),
  value_text        TEXT,
  value_json        JSONB,
  amount_original   NUMERIC,
  currency_original TEXT,
  claim_id          UUID NOT NULL REFERENCES public.source_captures(id) ON DELETE CASCADE,
  valid_from        DATE,
  valid_to          DATE,
  known_from        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  known_to          TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_investor_stated_fact_org_key ON public.investor_stated_fact (investor_org_id, fact_key);

-- ── 3. INVESTOR ORG RELATIONSHIP (Section 4.3) ────────────────────────────────

CREATE TABLE IF NOT EXISTS public.investor_org_relationship (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_org_id      UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  child_org_id       UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  relationship_type  TEXT NOT NULL CHECK (relationship_type IN (
                       'regional_arm','management_company','brand','network_member','other')),
  claim_id           UUID NOT NULL REFERENCES public.source_captures(id) ON DELETE CASCADE,
  valid_from         DATE,
  valid_to           DATE,
  known_from         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  known_to           TIMESTAMPTZ,
  CHECK (parent_org_id <> child_org_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_investor_org_relationship 
  ON public.investor_org_relationship (parent_org_id, child_org_id, relationship_type, COALESCE(valid_from, '1900-01-01'::date));

-- ── 4. INVESTOR PORTFOLIO LISTING (Section 4.4) ───────────────────────────────

CREATE TABLE IF NOT EXISTS public.investor_portfolio_listing (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_org_id      UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  fund_id              UUID REFERENCES public.funds(id) ON DELETE SET NULL,
  listed_company_name  TEXT NOT NULL,
  company_id           UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  capture_id           UUID NOT NULL REFERENCES public.source_captures(id) ON DELETE CASCADE,
  claim_id             UUID NOT NULL REFERENCES public.source_captures(id) ON DELETE CASCADE,
  evidence_span_text   TEXT NOT NULL,
  listed_year_text     TEXT,
  listed_label_text    TEXT,
  resolution_status    TEXT NOT NULL DEFAULT 'unresolved'
                         CHECK (resolution_status IN ('unresolved','resolved','needs_review','rejected')),
  first_listed_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_listed_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (investor_org_id, listed_company_name, capture_id)
);

CREATE INDEX IF NOT EXISTS ix_portfolio_listing_org ON public.investor_portfolio_listing(investor_org_id);
CREATE INDEX IF NOT EXISTS ix_portfolio_listing_company ON public.investor_portfolio_listing(company_id);

-- ── 5. INVESTOR COMPANY LINK (Section 4.5) ────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.investor_company_link (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_org_id            UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  company_id                 UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  link_basis                 TEXT NOT NULL CHECK (link_basis IN (
                               'observed_ticket','programme_participation',
                               'listed_on_investor_page','unknown')),
  observed_rounds_n          INT NOT NULL DEFAULT 0,
  first_observed_event_date  DATE,
  first_date_precision       TEXT,
  last_observed_event_date   DATE,
  last_date_precision        TEXT,
  portfolio_status           TEXT NOT NULL DEFAULT 'unknown' CHECK (portfolio_status IN (
                               'unknown','active_stated','exited_reported','closed_reported')),
  portfolio_status_claim_id  UUID REFERENCES public.source_captures(id) ON DELETE SET NULL,
  listed_only                BOOLEAN NOT NULL DEFAULT FALSE,
  first_known_from           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (investor_org_id, company_id),
  CHECK (portfolio_status = 'unknown' OR portfolio_status_claim_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS ix_investor_company_link_org ON public.investor_company_link(investor_org_id);
CREATE INDEX IF NOT EXISTS ix_investor_company_link_company ON public.investor_company_link(company_id);

-- ── 6. TICKET AMOUNT ESTIMATE (Section 4.6) ───────────────────────────────────

CREATE TABLE IF NOT EXISTS public.ticket_amount_estimate (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id          UUID NOT NULL REFERENCES public.investment_tickets(id) ON DELETE CASCADE,
  estimate_low       NUMERIC,
  estimate_high      NUMERIC,
  currency_original  TEXT NOT NULL,
  method             TEXT NOT NULL CHECK (method IN (
                       'investor_stated_typical_ticket','round_total_bound','manual_estimate')),
  basis_claim_id     UUID NOT NULL REFERENCES public.source_captures(id) ON DELETE CASCADE,
  reasoning          TEXT,
  set_by             TEXT NOT NULL,
  set_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  usd_low            NUMERIC,
  usd_high           NUMERIC,
  fx_rate            NUMERIC,
  fx_source          TEXT,
  fx_rate_date       DATE,
  CHECK (estimate_low IS NOT NULL OR estimate_high IS NOT NULL),
  CHECK (method <> 'manual_estimate' OR reasoning IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS ix_ticket_amount_estimate_ticket ON public.ticket_amount_estimate(ticket_id);

-- ── 7. INVESTOR BUILD QUEUE (Section 7.1) ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.investor_build_queue (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_org_id  UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  build_stage      TEXT NOT NULL DEFAULT 'queued' CHECK (build_stage IN (
                     'queued','identity','profile','portfolio_listings','company_resolution',
                     'company_deals','reconcile','ledger','report','done','blocked')),
  priority         INT NOT NULL DEFAULT 100,
  attempts         INT NOT NULL DEFAULT 0,
  last_error       TEXT,
  budget_cap_usd   NUMERIC NOT NULL DEFAULT 5,
  spent_usd        NUMERIC NOT NULL DEFAULT 0,
  lease_until      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (investor_org_id)
);

-- ── 8. COMPANY PROFILE COMPLETENESS (Section 4.7) ──────────────────────────────

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS hq_country TEXT;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS incorporation_jurisdiction TEXT;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS operating_status TEXT DEFAULT 'unknown';

-- ── 9. ROW-LEVEL SECURITY POLICIES (RLS) ──────────────────────────────────────

ALTER TABLE public.investor_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_stated_fact ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_org_relationship ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_portfolio_listing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_company_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_amount_estimate ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_build_queue ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- investor_profile: authenticated read for discoverable records
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read investor_profile') THEN
    CREATE POLICY "Public read investor_profile" ON public.investor_profile FOR SELECT TO authenticated
      USING (visibility IS NULL OR visibility = 'discoverable');
  END IF;

  -- investor_stated_fact: authenticated read
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read investor_stated_fact') THEN
    CREATE POLICY "Public read investor_stated_fact" ON public.investor_stated_fact FOR SELECT TO authenticated
      USING (true);
  END IF;

  -- investor_org_relationship: authenticated read
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read investor_org_relationship') THEN
    CREATE POLICY "Public read investor_org_relationship" ON public.investor_org_relationship FOR SELECT TO authenticated
      USING (true);
  END IF;

  -- investor_portfolio_listing: authenticated read
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read investor_portfolio_listing') THEN
    CREATE POLICY "Public read investor_portfolio_listing" ON public.investor_portfolio_listing FOR SELECT TO authenticated
      USING (true);
  END IF;

  -- investor_company_link: authenticated read
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read investor_company_link') THEN
    CREATE POLICY "Public read investor_company_link" ON public.investor_company_link FOR SELECT TO authenticated
      USING (true);
  END IF;

  -- ticket_amount_estimate: authenticated read
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read ticket_amount_estimate') THEN
    CREATE POLICY "Public read ticket_amount_estimate" ON public.ticket_amount_estimate FOR SELECT TO authenticated
      USING (true);
  END IF;

  -- investor_build_queue: internal queue - no public anon or authenticated read, service role only
END $$;

-- ── 10. READING VIEWS (Section 4.8) ───────────────────────────────────────────

CREATE OR REPLACE VIEW public.v_investor_deal_tree AS
SELECT
  t.investor_org_id,
  ip.display_name                    AS investor_name,
  t.fund_id,
  t.investor_person_id,
  c.id                               AS company_id,
  c.name                             AS company_name,
  r.id                               AS round_id,
  r.round_label,
  r.stage,
  r.event_date                       AS round_date,
  r.date_precision,
  EXTRACT(YEAR FROM r.event_date)::int AS round_year,
  r.amount_original                  AS round_total_original,
  r.currency_original                AS round_total_currency,
  r.amount_usd                       AS round_total_usd,
  i.id                               AS instrument_id,
  i.instrument_type,
  t.id                               AS ticket_id,
  t.role,
  t.is_follow_on,
  t.ticket_sequence,
  t.amount_original,
  t.currency_original,
  t.amount_type,
  t.amount_usd,
  t.disclosure_status                AS amount_disclosure,
  est.estimate_low,
  est.estimate_high,
  est.currency_original              AS estimate_currency,
  est.method                         AS estimate_method,
  -- terms
  st.safe_form,
  st.valuation_cap_original          AS safe_cap,
  st.cap_basis                       AS safe_cap_basis,
  st.discount_pct                    AS safe_discount_pct,
  st.mfn_flag,
  st.pro_rata_right_flag,
  nt.principal_original              AS note_principal,
  nt.interest_rate_pct               AS note_interest_rate_pct,
  nt.maturity_date                   AS note_maturity_date,
  nt.discount_pct                    AS note_discount_pct,
  nt.valuation_cap_usd               AS note_cap,
  et.security_class,
  et.series_label,
  et.pre_money_usd                   AS equity_pre_money,
  et.post_money_usd                  AS equity_post_money,
  et.price_per_share,
  gt.repayment_condition             AS grant_repayment_condition,
  gt.equity_claim                    AS grant_equity_claim,
  gt.duration_months                 AS grant_duration_months,
  gt.purpose                         AS grant_purpose
FROM public.investment_tickets t
JOIN public.instruments i            ON i.id = t.instrument_id
JOIN public.funding_rounds r         ON r.id = t.round_id
JOIN public.companies c              ON c.id = r.company_id
JOIN public.investor_profile ip     ON ip.investor_org_id = t.investor_org_id
LEFT JOIN (
  SELECT DISTINCT ON (ticket_id) *
  FROM public.ticket_amount_estimate
  ORDER BY ticket_id, set_at DESC
) est ON est.ticket_id = t.id
LEFT JOIN public.instrument_safes st      ON st.instrument_id = i.id
LEFT JOIN public.instrument_convertible_notes nt ON nt.instrument_id = i.id
LEFT JOIN public.instrument_priced_equities et    ON et.instrument_id = i.id
LEFT JOIN public.instrument_grants gt     ON gt.instrument_id = i.id;

CREATE OR REPLACE VIEW public.v_investor_portfolio_by_year AS
SELECT
  investor_org_id,
  investor_name,
  round_year::text AS year_bucket,
  company_id,
  company_name,
  round_id,
  round_label,
  stage,
  instrument_type,
  amount_original,
  currency_original,
  amount_disclosure,
  role
FROM public.v_investor_deal_tree
UNION ALL
SELECT
  l.investor_org_id,
  ip.display_name,
  'year_unknown' AS year_bucket,
  l.company_id,
  c.name AS company_name,
  NULL::uuid AS round_id,
  NULL::text AS round_label,
  NULL::text AS stage,
  NULL::text AS instrument_type,
  NULL::numeric AS amount_original,
  NULL::text AS currency_original,
  'listed_only' AS amount_disclosure,
  NULL::text AS role
FROM public.investor_company_link l
JOIN public.investor_profile ip ON ip.investor_org_id = l.investor_org_id
JOIN public.companies c ON c.id = l.company_id
WHERE l.listed_only = TRUE;

DROP MATERIALIZED VIEW IF EXISTS public.mv_investor_year_activity CASCADE;
CREATE MATERIALIZED VIEW public.mv_investor_year_activity AS
SELECT
  investor_org_id,
  round_year,
  COUNT(*)                                         AS observed_tickets_n,
  COUNT(DISTINCT company_id)                       AS companies_n,
  COUNT(*) FILTER (WHERE amount_disclosure = 'disclosed'
                     AND amount_type IN ('announced','committed','disbursed')) AS disclosed_amounts_n,
  SUM(amount_usd) FILTER (WHERE amount_disclosure = 'disclosed'
                     AND amount_type IN ('announced','committed','disbursed')) AS disclosed_usd_total
FROM public.v_investor_deal_tree
GROUP BY investor_org_id, round_year;

CREATE UNIQUE INDEX IF NOT EXISTS uq_mv_investor_year_activity
  ON public.mv_investor_year_activity (investor_org_id, round_year);

-- ── 11. HIERARCHY ROLL-UP (Section 4.8 D) ─────────────────────────────────────

CREATE OR REPLACE FUNCTION public.investor_org_descendants(p_org uuid)
RETURNS TABLE (investor_org_id uuid) LANGUAGE sql STABLE AS $$
  WITH RECURSIVE d AS (
    SELECT p_org AS investor_org_id
    UNION
    SELECT r.child_org_id
    FROM public.investor_org_relationship r
    JOIN d ON r.parent_org_id = d.investor_org_id
    WHERE r.known_to IS NULL
  )
  SELECT investor_org_id FROM d;
$$;
