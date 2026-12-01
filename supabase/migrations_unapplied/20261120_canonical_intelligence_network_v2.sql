-- ==============================================================================
-- VenturePrep Intelligence Network — Canonical v2.0 Migration
-- Sections 16 (Instruments & Terms), 17 (Data Honesty), 18 (Provenance), 14 (Events)
-- Created: 2026-11-20
-- ==============================================================================

-- ── 1. ENTITIES: Investor Orgs, Funds, People, Operating Markets ──────────────

CREATE TABLE IF NOT EXISTS public.investor_orgs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  legal_name TEXT,
  org_type TEXT NOT NULL, -- vc, angel_network, cvc, accelerator, dfi, family_office, pe
  website TEXT,
  hq_country TEXT,
  description TEXT,
  legacy_listing_id UUID,
  visibility TEXT DEFAULT 'discoverable',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_investor_orgs_name ON public.investor_orgs(name);
CREATE INDEX IF NOT EXISTS ix_investor_orgs_hq ON public.investor_orgs(hq_country);

CREATE TABLE IF NOT EXISTS public.funds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_org_id UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  vintage INTEGER,
  target_size_original NUMERIC,
  reported_size_usd NUMERIC,
  currency_original TEXT DEFAULT 'USD',
  first_close_date DATE,
  final_close_date DATE,
  investment_period_start DATE,
  investment_period_end DATE,
  domicile TEXT,
  strategy TEXT,
  status TEXT DEFAULT 'active', -- announcing, fundraising, deploying, fully_invested, closed
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_funds_investor_org ON public.funds(investor_org_id);
CREATE INDEX IF NOT EXISTS ix_funds_status ON public.funds(status);

CREATE TABLE IF NOT EXISTS public.investor_people (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  founder_origin TEXT,
  linkedin_url TEXT,
  email TEXT,
  is_angel BOOLEAN DEFAULT FALSE,
  bio TEXT,
  visibility TEXT DEFAULT 'discoverable',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_investor_people_name ON public.investor_people(full_name);

CREATE TABLE IF NOT EXISTS public.person_affiliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id UUID NOT NULL REFERENCES public.investor_people(id) ON DELETE CASCADE,
  investor_org_id UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  role_title TEXT,
  valid_from DATE,
  valid_to DATE,
  is_current BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_person_affiliations_org ON public.person_affiliations(investor_org_id);
CREATE INDEX IF NOT EXISTS ix_person_affiliations_person ON public.person_affiliations(person_id);

CREATE TABLE IF NOT EXISTS public.company_operating_markets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  country TEXT NOT NULL,
  is_primary BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, country)
);

CREATE INDEX IF NOT EXISTS ix_company_operating_country ON public.company_operating_markets(country);


-- ── 2. SPINE TABLES: Funding Rounds, Instruments, Investment Tickets ──────────

CREATE TABLE IF NOT EXISTS public.funding_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  round_label TEXT NOT NULL,
  stage TEXT NOT NULL, -- pre_seed, seed, series_a, series_b, growth, grant
  
  -- Bitemporal tracking (Section 17.1)
  event_date DATE,
  date_precision TEXT DEFAULT 'day', -- day, month, quarter, year, unknown
  published_at TIMESTAMPTZ,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  known_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  known_to TIMESTAMPTZ,

  -- Money Group (Section 17.2)
  amount_original NUMERIC,
  currency_original TEXT DEFAULT 'USD',
  amount_usd NUMERIC,
  amount_type TEXT DEFAULT 'announced', -- announced, committed, disbursed, up_to, target, estimated
  fx_rate NUMERIC,
  fx_source TEXT,
  fx_rate_date DATE,

  -- Disclosure status (Section 17.3)
  disclosure_status TEXT DEFAULT 'disclosed' CHECK (disclosure_status IN ('disclosed', 'undisclosed', 'estimated', 'derived', 'unknown')),
  dedupe_key TEXT UNIQUE,
  status TEXT DEFAULT 'verified',

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_funding_rounds_company ON public.funding_rounds(company_id);
CREATE INDEX IF NOT EXISTS ix_funding_rounds_event_date ON public.funding_rounds(event_date);
CREATE INDEX IF NOT EXISTS ix_funding_rounds_known_from ON public.funding_rounds(known_from);

CREATE TABLE IF NOT EXISTS public.instruments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES public.funding_rounds(id) ON DELETE CASCADE,
  instrument_type TEXT NOT NULL, -- safe, convertible_note, priced_equity, grant, venture_debt, rbf, secondary, warrant, other
  instrument_status TEXT DEFAULT 'active',
  instrument_sequence INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(round_id, instrument_sequence)
);

CREATE INDEX IF NOT EXISTS ix_instruments_round ON public.instruments(round_id);

CREATE TABLE IF NOT EXISTS public.investment_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES public.funding_rounds(id) ON DELETE CASCADE,
  instrument_id UUID NOT NULL REFERENCES public.instruments(id) ON DELETE CASCADE,
  investor_org_id UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE RESTRICT,
  fund_id UUID REFERENCES public.funds(id) ON DELETE SET NULL,
  investor_person_id UUID REFERENCES public.investor_people(id) ON DELETE SET NULL,
  role TEXT DEFAULT 'unknown' CHECK (role IN ('lead', 'co-lead', 'follow-on', 'participant', 'unknown')),
  is_follow_on BOOLEAN DEFAULT FALSE,
  ticket_sequence INTEGER DEFAULT 1,

  amount_original NUMERIC,
  currency_original TEXT DEFAULT 'USD',
  amount_usd NUMERIC,
  amount_type TEXT DEFAULT 'committed',
  disclosure_status TEXT DEFAULT 'disclosed' CHECK (disclosure_status IN ('disclosed', 'undisclosed', 'estimated', 'derived', 'unknown')),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(round_id, instrument_id, investor_org_id, ticket_sequence)
);

CREATE INDEX IF NOT EXISTS ix_investment_tickets_round ON public.investment_tickets(round_id);
CREATE INDEX IF NOT EXISTS ix_investment_tickets_org ON public.investment_tickets(investor_org_id);
CREATE INDEX IF NOT EXISTS ix_investment_tickets_fund ON public.investment_tickets(fund_id);


-- ── 3. INSTRUMENT SUBTYPE TABLES (1-to-1 with instruments) ────────────────────

CREATE TABLE IF NOT EXISTS public.instrument_safes (
  instrument_id UUID PRIMARY KEY REFERENCES public.instruments(id) ON DELETE CASCADE,
  safe_form TEXT DEFAULT 'post_money', -- post_money, pre_money, custom, unknown
  valuation_cap_original NUMERIC,
  valuation_cap_usd NUMERIC,
  cap_currency TEXT DEFAULT 'USD',
  cap_basis TEXT DEFAULT 'post',
  discount_pct NUMERIC,
  mfn_flag BOOLEAN DEFAULT FALSE,
  pro_rata_right_flag BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.instrument_convertible_notes (
  instrument_id UUID PRIMARY KEY REFERENCES public.instruments(id) ON DELETE CASCADE,
  principal_original NUMERIC,
  principal_usd NUMERIC,
  interest_rate_pct NUMERIC,
  interest_basis TEXT DEFAULT 'simple',
  maturity_date DATE,
  discount_pct NUMERIC,
  valuation_cap_usd NUMERIC,
  cap_basis TEXT DEFAULT 'post',
  qualified_financing_threshold_usd NUMERIC,
  secured_flag BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.instrument_priced_equities (
  instrument_id UUID PRIMARY KEY REFERENCES public.instruments(id) ON DELETE CASCADE,
  security_class TEXT,
  series_label TEXT,
  pre_money_usd NUMERIC,
  post_money_usd NUMERIC,
  price_per_share NUMERIC,
  shares_issued NUMERIC,
  option_pool_increase_pct NUMERIC,
  valuation_basis TEXT DEFAULT 'fully_diluted'
);

CREATE TABLE IF NOT EXISTS public.instrument_grants (
  instrument_id UUID PRIMARY KEY REFERENCES public.instruments(id) ON DELETE CASCADE,
  grant_programme_name TEXT,
  funder_org_id UUID REFERENCES public.investor_orgs(id) ON DELETE SET NULL,
  purpose TEXT,
  duration_months INTEGER,
  matching_funds_required BOOLEAN DEFAULT FALSE,
  match_amount_usd NUMERIC,
  repayment_condition TEXT DEFAULT 'none',
  equity_claim TEXT DEFAULT 'unknown' -- Honesty rule: never mark grant non-dilutive solely by name
);

CREATE TABLE IF NOT EXISTS public.instrument_venture_debts (
  instrument_id UUID PRIMARY KEY REFERENCES public.instruments(id) ON DELETE CASCADE,
  principal_usd NUMERIC,
  interest_rate_pct NUMERIC,
  rate_type TEXT DEFAULT 'fixed',
  benchmark TEXT,
  upfront_fee_pct NUMERIC,
  tenor_months INTEGER,
  interest_only_months INTEGER,
  collateral_summary TEXT,
  warrant_attached_flag BOOLEAN DEFAULT FALSE
);


-- ── 4. OUTCOME TABLES ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.outcome_acquisitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  acquirer_org_id UUID REFERENCES public.investor_orgs(id) ON DELETE SET NULL,
  acquirer_name TEXT,
  price_usd NUMERIC,
  price_disclosed BOOLEAN DEFAULT FALSE,
  consideration_type TEXT DEFAULT 'unknown',
  announced_date DATE,
  completed_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.outcome_closures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  closure_date DATE,
  basis TEXT NOT NULL, -- announced, registry_record, liquidator_filing
  evidence_url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ── 5. EVIDENCE, SOURCE CAPTURES, PROVENANCE & LOCKS ─────────────────────────

CREATE TABLE IF NOT EXISTS public.source_captures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_url TEXT NOT NULL,
  domain TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  cluster_hash TEXT, -- Section 18.2: independent corroboration cluster
  extracted_text_snippet TEXT,
  published_at TIMESTAMPTZ,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  llm_provider TEXT,
  llm_model TEXT,
  prompt_version TEXT
);

CREATE INDEX IF NOT EXISTS ix_source_captures_domain ON public.source_captures(domain);
CREATE INDEX IF NOT EXISTS ix_source_captures_cluster ON public.source_captures(cluster_hash);

CREATE TABLE IF NOT EXISTS public.field_provenance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_table TEXT NOT NULL,
  entity_id UUID NOT NULL,
  field_name TEXT NOT NULL,
  source_capture_id UUID NOT NULL REFERENCES public.source_captures(id) ON DELETE CASCADE,
  evidence_span TEXT NOT NULL,
  span_start INTEGER,
  span_end INTEGER,
  role TEXT DEFAULT 'supports', -- supports or contradicts
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_field_provenance_target ON public.field_provenance(entity_table, entity_id, field_name);

CREATE TABLE IF NOT EXISTS public.field_locks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_table TEXT NOT NULL,
  entity_id UUID NOT NULL,
  field_name TEXT NOT NULL,
  locked_by UUID NOT NULL,
  locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT NOT NULL,
  UNIQUE(entity_table, entity_id, field_name)
);

CREATE TABLE IF NOT EXISTS public.investor_coverage_ledgers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_org_id UUID NOT NULL REFERENCES public.investor_orgs(id) ON DELETE CASCADE,
  as_of_date DATE NOT NULL,
  observed_transactions_n INTEGER DEFAULT 0,
  with_amount_n INTEGER DEFAULT 0,
  with_instrument_n INTEGER DEFAULT 0,
  with_role_n INTEGER DEFAULT 0,
  first_observed_date DATE,
  last_observed_deployment_date DATE,
  completeness_assessment TEXT DEFAULT 'unknown',
  assessment_method TEXT DEFAULT 'public_scraping_v1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_coverage_ledger_org ON public.investor_coverage_ledgers(investor_org_id);


-- ── 6. EVENTS & ORGANIZER REGISTRY (Section 14) ──────────────────────────────

CREATE TABLE IF NOT EXISTS public.event_organizers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  website TEXT,
  hq_country TEXT,
  description TEXT,
  logo_url TEXT,
  investor_org_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_event_organizers_name ON public.event_organizers(name);

CREATE TABLE IF NOT EXISTS public.event_series (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id UUID NOT NULL REFERENCES public.event_organizers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  cadence TEXT DEFAULT 'annual',
  website TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_event_series_organizer ON public.event_series(organizer_id);

CREATE TABLE IF NOT EXISTS public.canonical_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id UUID REFERENCES public.event_organizers(id) ON DELETE RESTRICT,
  series_id UUID REFERENCES public.event_series(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT DEFAULT 'conference',
  format TEXT DEFAULT 'physical', -- physical, virtual, hybrid
  country TEXT,
  city TEXT,
  venue TEXT,
  start_date DATE NOT NULL,
  end_date DATE,
  timezone TEXT DEFAULT 'UTC',
  registration_deadline DATE,
  official_event_url TEXT,
  registration_endpoint_url TEXT,
  endpoint_status TEXT DEFAULT 'verified',
  cost_type TEXT DEFAULT 'free',
  price_display TEXT,
  status TEXT DEFAULT 'registration_open',
  target_audience JSONB DEFAULT '[]'::jsonb,
  sector_focus JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_canonical_events_start_date ON public.canonical_events(start_date);
CREATE INDEX IF NOT EXISTS ix_canonical_events_status ON public.canonical_events(status);
CREATE INDEX IF NOT EXISTS ix_canonical_events_organizer ON public.canonical_events(organizer_id);


-- ── 7. ROW-LEVEL SECURITY (RLS) POLICIES ─────────────────────────────────────

ALTER TABLE public.investor_orgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.person_affiliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_operating_markets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funding_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instrument_safes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instrument_convertible_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instrument_priced_equities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instrument_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instrument_venture_debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outcome_acquisitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outcome_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.source_captures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.field_provenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.field_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_coverage_ledgers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_organizers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canonical_events ENABLE ROW LEVEL SECURITY;

-- Read policies: public/authenticated read for discoverable records
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read investor_orgs') THEN
    CREATE POLICY "Public read investor_orgs" ON public.investor_orgs FOR SELECT USING (visibility = 'discoverable');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read funds') THEN
    CREATE POLICY "Public read funds" ON public.funds FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read funding_rounds') THEN
    CREATE POLICY "Public read funding_rounds" ON public.funding_rounds FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read instruments') THEN
    CREATE POLICY "Public read instruments" ON public.instruments FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read investment_tickets') THEN
    CREATE POLICY "Public read investment_tickets" ON public.investment_tickets FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read canonical_events') THEN
    CREATE POLICY "Public read canonical_events" ON public.canonical_events FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read coverage_ledgers') THEN
    CREATE POLICY "Public read coverage_ledgers" ON public.investor_coverage_ledgers FOR SELECT USING (true);
  END IF;
END $$;
