-- ─────────────────────────────────────────────────────────────────────────────
-- Investor ↔ startup knowledge graph: storage layer.
-- Nodes stay in public.investors / public.companies. Edges stay in
-- deals + deal_investors (rounds) and investor_portfolio (investor → company).
-- This adds what a self-expanding graph needs:
--   • normalised names + aliases + external IDs (entity resolution)
--   • provenance on every investor → company edge
--   • a frontier queue of names discovered but not yet profiled
--   • co-investor / shared-investor edges (materialized, no caps)
-- Public read for graph data; writes only from the server (service role).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

-- ── Name normalisation ───────────────────────────────────────────────────────
-- "Partech Partners, LLC" → "partech"; "Ventures Platform" keeps "ventures platform"
-- (only trailing legal / generic words are stripped, so a name never becomes empty).
CREATE OR REPLACE FUNCTION public.graph_norm(_name text)
RETURNS text LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = public, extensions AS $$
DECLARE
  s text := lower(extensions.unaccent(coalesce(_name, '')));
  prev text;
BEGIN
  s := regexp_replace(s, '\(.*?\)', ' ', 'g');                 -- "(YC)", "(Pty) Ltd"
  s := regexp_replace(s, '&', ' and ', 'g');
  s := regexp_replace(s, '[^a-z0-9 ]+', ' ', 'g');
  s := regexp_replace(trim(s), '\s+', ' ', 'g');
  LOOP
    prev := s;
    s := regexp_replace(s, ' (llc|ltd|limited|inc|incorporated|corp|corporation|plc|gmbh|sa|sas|bv|pty|pte|co|company|lp|llp|fund [ivx]+|fund|funds|capital|ventures|venture partners|partners|management|advisors|holdings|group|vc|investments|investment|equity|asset management)$', '');
    EXIT WHEN s = prev OR position(' ' in s) = 0;
  END LOOP;
  RETURN nullif(trim(s), '');
END $$;

CREATE OR REPLACE FUNCTION public.graph_domain(_url text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT nullif(regexp_replace(regexp_replace(lower(coalesce(_url, '')), '^[a-z]+://', ''), '^www\.|[/?#:].*$', '', 'g'), '')
$$;

ALTER TABLE public.investors ADD COLUMN IF NOT EXISTS name_norm text GENERATED ALWAYS AS (public.graph_norm(name)) STORED;
ALTER TABLE public.investors ADD COLUMN IF NOT EXISTS domain text GENERATED ALWAYS AS (public.graph_domain(website)) STORED;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS name_norm text GENERATED ALWAYS AS (public.graph_norm(name)) STORED;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS domain text GENERATED ALWAYS AS (public.graph_domain(website)) STORED;
-- How complete a node's profile is: 'full' (curated), 'thin' (created from a mention), 'stub'.
ALTER TABLE public.investors ADD COLUMN IF NOT EXISTS profile_depth text NOT NULL DEFAULT 'full';
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS profile_depth text NOT NULL DEFAULT 'full';
ALTER TABLE public.investors ADD COLUMN IF NOT EXISTS graph_depth int;   -- hops from the seed set (0 = seed)
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS graph_depth int;

CREATE INDEX IF NOT EXISTS investors_name_norm_idx ON public.investors (name_norm);
CREATE INDEX IF NOT EXISTS investors_domain_idx ON public.investors (domain);
CREATE INDEX IF NOT EXISTS companies_name_norm_idx ON public.companies (name_norm);
CREATE INDEX IF NOT EXISTS companies_domain_idx ON public.companies (domain);
CREATE INDEX IF NOT EXISTS investors_name_trgm ON public.investors USING gin (name_norm extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS companies_name_trgm ON public.companies USING gin (name_norm extensions.gin_trgm_ops);

-- ── Aliases + external IDs ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.entity_aliases (
  entity_type text NOT NULL CHECK (entity_type IN ('investor', 'company')),
  entity_id uuid NOT NULL,
  alias text NOT NULL,
  alias_norm text GENERATED ALWAYS AS (public.graph_norm(alias)) STORED,
  source text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id, alias)
);
CREATE INDEX IF NOT EXISTS entity_aliases_norm_idx ON public.entity_aliases (entity_type, alias_norm);

CREATE TABLE IF NOT EXISTS public.entity_external_ids (
  entity_type text NOT NULL CHECK (entity_type IN ('investor', 'company')),
  entity_id uuid NOT NULL,
  system text NOT NULL,          -- 'wikidata', 'website', 'crunchbase_slug', …
  external_id text NOT NULL,
  url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, system, external_id)
);
CREATE INDEX IF NOT EXISTS entity_external_ids_entity_idx ON public.entity_external_ids (entity_type, entity_id);

-- ── Edge provenance on investor → company ────────────────────────────────────
ALTER TABLE public.investor_portfolio ADD COLUMN IF NOT EXISTS evidence text NOT NULL DEFAULT 'investor_listed'
  CHECK (evidence IN ('confirmed_deal', 'investor_listed', 'open_data', 'press', 'company_listed'));
ALTER TABLE public.investor_portfolio ADD COLUMN IF NOT EXISTS source_name text;
ALTER TABLE public.investor_portfolio ADD COLUMN IF NOT EXISTS confidence real NOT NULL DEFAULT 0.7;
ALTER TABLE public.investor_portfolio ADD COLUMN IF NOT EXISTS first_seen timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.investor_portfolio ADD COLUMN IF NOT EXISTS last_seen timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS investor_portfolio_company_idx ON public.investor_portfolio (company_id);

-- ── Frontier: names seen in sources but not yet resolved / profiled ──────────
CREATE TABLE IF NOT EXISTS public.graph_frontier (
  id bigserial PRIMARY KEY,
  entity_type text NOT NULL CHECK (entity_type IN ('investor', 'company')),
  name text NOT NULL,
  name_norm text GENERATED ALWAYS AS (public.graph_norm(name)) STORED,
  website text,
  external_system text,
  external_id text,
  depth int NOT NULL DEFAULT 1,
  discovered_from_type text,
  discovered_from_id uuid,
  source_url text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'created', 'ignored', 'review', 'failed')),
  resolved_id uuid,
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS graph_frontier_unique ON public.graph_frontier (entity_type, coalesce(external_system, ''), coalesce(external_id, name_norm));
CREATE INDEX IF NOT EXISTS graph_frontier_pending ON public.graph_frontier (status, depth) WHERE status = 'pending';

-- Crawl log: one row per source fetch, so every run is auditable.
CREATE TABLE IF NOT EXISTS public.graph_runs (
  id bigserial PRIMARY KEY,
  source text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  nodes_created int NOT NULL DEFAULT 0,
  edges_created int NOT NULL DEFAULT 0,
  frontier_added int NOT NULL DEFAULT 0,
  notes text
);

-- ── Derived edges (no caps; the UI decides how many to show) ─────────────────
-- Two investors are co-investors if they share a published round or a portfolio company.
CREATE MATERIALIZED VIEW IF NOT EXISTS public.investor_coinvest_edges AS
WITH inv_company AS (
  SELECT di.investor_id, d.company_id, d.id AS deal_id, d.date_announced
  FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published'
  UNION ALL
  SELECT p.investor_id, p.company_id, NULL::uuid, NULL::date FROM public.investor_portfolio p
)
SELECT a.investor_id AS investor_a, b.investor_id AS investor_b,
       count(DISTINCT a.deal_id) FILTER (WHERE a.deal_id IS NOT NULL AND a.deal_id = b.deal_id) AS shared_rounds,
       count(DISTINCT a.company_id) AS shared_companies,
       max(greatest(a.date_announced, b.date_announced)) AS last_shared_date
FROM inv_company a
JOIN inv_company b ON a.company_id = b.company_id AND a.investor_id <> b.investor_id
GROUP BY 1, 2;
CREATE UNIQUE INDEX IF NOT EXISTS investor_coinvest_edges_pk ON public.investor_coinvest_edges (investor_a, investor_b);

-- Two companies are linked if they share investors (overlap + Jaccard).
CREATE MATERIALIZED VIEW IF NOT EXISTS public.company_shared_investor_edges AS
WITH comp_inv AS (
  SELECT DISTINCT d.company_id, di.investor_id
  FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published'
  UNION
  SELECT company_id, investor_id FROM public.investor_portfolio
), sizes AS (SELECT company_id, count(*) n FROM comp_inv GROUP BY 1)
SELECT a.company_id AS company_x, b.company_id AS company_y,
       count(*) AS shared_investors,
       round(count(*)::numeric / nullif(sx.n + sy.n - count(*), 0), 4) AS jaccard
FROM comp_inv a
JOIN comp_inv b ON a.investor_id = b.investor_id AND a.company_id <> b.company_id
JOIN sizes sx ON sx.company_id = a.company_id
JOIN sizes sy ON sy.company_id = b.company_id
GROUP BY a.company_id, b.company_id, sx.n, sy.n;
CREATE UNIQUE INDEX IF NOT EXISTS company_shared_investor_edges_pk ON public.company_shared_investor_edges (company_x, company_y);

CREATE OR REPLACE FUNCTION public.refresh_graph_edges()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.investor_coinvest_edges;
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.company_shared_investor_edges;
END $$;
REVOKE EXECUTE ON FUNCTION public.refresh_graph_edges() FROM PUBLIC, anon, authenticated;

-- ── Access ───────────────────────────────────────────────────────────────────
ALTER TABLE public.entity_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entity_external_ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graph_frontier ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graph_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read aliases" ON public.entity_aliases;
CREATE POLICY "Read aliases" ON public.entity_aliases FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Read external ids" ON public.entity_external_ids;
CREATE POLICY "Read external ids" ON public.entity_external_ids FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admins read frontier" ON public.graph_frontier;
CREATE POLICY "Admins read frontier" ON public.graph_frontier FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins read graph runs" ON public.graph_runs;
CREATE POLICY "Admins read graph runs" ON public.graph_runs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.investor_coinvest_edges, public.company_shared_investor_edges TO anon, authenticated;
