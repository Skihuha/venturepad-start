-- ── Deal data v2 (INVESTOR_DATA_PRODUCT_PLAN.md, phases 0 and 1) ───────────────
--   1. One spelling per stage and instrument (deal_stage_norm / deal_instrument_norm,
--      the same mapping as _shared/deal-vocab.ts), applied to every write and to old rows.
--   2. Junk names ("Book a demo", "background-pattern", "laserImg") never become investors
--      or companies; the ones already there are removed.
--   3. Investor roles: lead (shared_lead = co-lead), participant, follow_on, debt_provider,
--      grant_maker, unknown; with the article's words and link.
--   4. deal_sources (every article that reported a round), deal_facts (each field with the
--      words it came from), deal_review (articles that disagree, for a person to settle).
--   5. fx_rates and fx_to_usd: an amount in another currency gets its US dollar value at the
--      announcement date (nothing when no rate within 45 days is known).
--   6. deal_radar_ingest v2 writes all of the above.

-- ── 1. Vocabularies ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.deal_vocab_key(_s text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public, extensions AS $$
  SELECT nullif(trim(regexp_replace(regexp_replace(lower(extensions.unaccent(coalesce(_s, ''))), '[_\-–]+', ' ', 'g'), '\s+', ' ', 'g')), '')
$$;

CREATE OR REPLACE FUNCTION public.deal_stage_norm(_raw text)
RETURNS text LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = public, extensions AS $$
DECLARE k text := public.deal_vocab_key(_raw); m text[];
BEGIN
  IF k IS NULL OR k ~ '^(undisclosed|unknown|n/?a|none|other|series|series \d+|funding|round)$' THEN RETURN NULL; END IF;
  IF k ~ '\ypre ?seed\y' THEN RETURN 'Pre-Seed'; END IF;
  m := regexp_match(k, '\ypre series ([a-c])\y');
  IF m IS NOT NULL THEN RETURN 'Pre-Series ' || upper(m[1]); END IF;
  m := regexp_match(k, '\yseries ([a-z])\d?\y');
  IF m IS NOT NULL THEN RETURN CASE WHEN upper(m[1]) IN ('A', 'B', 'C') THEN 'Series ' || upper(m[1]) ELSE 'Series D+' END; END IF;
  IF k ~ '\yseed\y|\yangel\y' THEN RETURN 'Seed'; END IF;
  IF k ~ '\y(post ipo|pipe|growth|late stage|private equity|pe)\y' THEN RETURN 'Growth'; END IF;
  IF k ~ '\yipo\y|\ylisting\y' THEN RETURN 'IPO'; END IF;
  IF k ~ '\ybridge\y' THEN RETURN 'Bridge'; END IF;
  IF k ~ '\ygrant\y' THEN RETURN 'Grant'; END IF;
  IF k ~ '\y(debt|loan|credit|facility)\y' THEN RETURN 'Debt'; END IF;
  IF k ~ '\y(acquisition|acquired|merger|buyout)\y' THEN RETURN 'Acquisition'; END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.deal_instrument_norm(_raw text)
RETURNS text LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = public, extensions AS $$
DECLARE k text := public.deal_vocab_key(_raw);
BEGIN
  IF k IS NULL OR k ~ '^https?:|//' OR k ~ '^(undisclosed|unknown|n/?a|none|other)$' THEN RETURN NULL; END IF;
  IF k ~ '\ysafe\y' THEN RETURN 'SAFE'; END IF;
  IF k ~ '\yconvertible\y' THEN RETURN 'Convertible note'; END IF;
  IF k ~ '\ysecuriti[sz]ation\y' THEN RETURN 'Securitisation'; END IF;
  IF k ~ '\ycommercial paper\y' OR k = 'cp' THEN RETURN 'Commercial paper'; END IF;
  IF k ~ '\y(bond|sukuk)\y' THEN RETURN 'Bond'; END IF;
  IF k ~ '\y(venture debt|debt|loan|credit|facility)\y' THEN RETURN 'Venture debt'; END IF;
  IF k ~ '\ygrant\y' THEN RETURN 'Grant'; END IF;
  IF k ~ '\y(all stock|stock deal|acquisition|acquired)\y' THEN RETURN 'Acquisition'; END IF;
  IF k ~ '\y(equity|shares?|priced)\y' THEN RETURN 'Equity'; END IF;
  RETURN NULL;
END $$;

ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS amount_original numeric CHECK (amount_original IS NULL OR amount_original >= 0);

-- Every write: stored labels only; a debt or grant round implies its instrument.
CREATE OR REPLACE FUNCTION public.deals_normalise()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.stage := coalesce(public.deal_stage_norm(NEW.stage), public.deal_stage_norm(NEW.round_label));
  NEW.instrument := coalesce(public.deal_instrument_norm(NEW.instrument),
    CASE NEW.stage WHEN 'Debt' THEN 'Venture debt' WHEN 'Grant' THEN 'Grant' WHEN 'Acquisition' THEN 'Acquisition' END);
  NEW.currency := nullif(upper(trim(NEW.currency)), '');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS deals_normalise ON public.deals;
CREATE TRIGGER deals_normalise BEFORE INSERT OR UPDATE OF stage, instrument, round_label, currency ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.deals_normalise();
UPDATE public.deals SET stage = stage;   -- old rows through the same mapping

-- ── 2. Junk names ────────────────────────────────────────────────────────────
-- Page furniture read as names from portfolio pages and articles. Real names in lower case
-- ("firstminute", "e& Capital") stay.
CREATE OR REPLACE FUNCTION public.graph_junk_name(_name text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = public, extensions AS $$
DECLARE n text := trim(regexp_replace(coalesce(_name, ''), '\s+', ' ', 'g')); k text := lower(n);
BEGIN
  IF length(n) < 2 THEN RETURN true; END IF;
  IF k ~ '^(book|request|get|schedule) a (demo|call)$|^demo$|^privacy ?(notice|policy)$|^cookies?( policy| settings)?$|^terms( of (use|service))?$'
     OR k ~ '^(map|phone|email|e-mail|linkedin|linkedidn|twitter|facebook|instagram|youtube|tiktok|whatsapp|menu|home|about|about us|contact|contact us|read more|learn more|view all|see all|view more|subscribe|newsletter|login|log in|sign in|sign up|register|search|careers|apply|apply now|next|previous|back|close|open|more|loading|skip to content)$'
     OR k ~ '^(the )?(ventures?|capital|partners|investors?|angel investors?|angels|fund|funds|holdings|group|portfolio|team|news|blog|companies|startups)$' THEN
    RETURN true;
  END IF;
  IF k ~ '^(of|founder of|ceo of|co-founder of|partner at) ' THEN RETURN true; END IF;
  IF k ~ 'https?:|www\.|\.(png|jpe?g|gif|svg|webp)\y' THEN RETURN true; END IF;
  IF n ~ '[a-z](Img|Icon|Logo|Banner)$' THEN RETURN true; END IF;                       -- laserImg
  -- Page words ("Gradient background", "footer"), unless it reads like a firm ("Background Capital").
  IF (k ~ '\y(footer|background|divider|placeholder|thumbnail|screenshot|favicon)\y' OR k ~ ' copy$')
     AND k !~ '\y(capital|ventures?|partners|fund|funds|holdings|investments?|group|labs?|technologies|bank)\y' THEN RETURN true; END IF;
  -- File and image names: lower-case ASCII words joined by dashes ("In-Q-Tel" is a fund).
  IF n ~ '^[a-z0-9]+(-[a-z0-9]*){2,}$' THEN RETURN true; END IF;                                  -- colleagues-walking-office-steps
  IF n ~ '^[a-z0-9-]+$' AND n ~ '-(black|white|dark|light|grey|gray|icon|logo|\d+)$' THEN RETURN true; END IF;  -- shield-black
  RETURN false;
END $$;

-- graph_upsert_node: the 20261231120000 version, refusing junk names first.
CREATE OR REPLACE FUNCTION public.graph_upsert_node(
  _type text, _name text, _website text DEFAULT NULL, _system text DEFAULT NULL, _external_id text DEFAULT NULL,
  _source text DEFAULT NULL, _depth int DEFAULT NULL, _extra jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  _id uuid;
  _norm text := public.graph_norm(_name);
  _dom text := public.graph_domain(_website);
  _n int;
BEGIN
  IF _type NOT IN ('investor', 'company') THEN RAISE EXCEPTION 'bad type %', _type; END IF;
  IF _norm IS NULL OR public.graph_junk_name(_name) THEN RETURN NULL; END IF;
  IF _dom ~ '(^|\.)(linkedin\.com|facebook\.com|twitter\.com|x\.com|medium\.com|crunchbase\.com|wikipedia\.org|google\.com|github\.com|instagram\.com|angel\.co|wellfound\.com|youtube\.com|notion\.site|wixsite\.com|substack\.com)$' THEN
    _dom := NULL;
  END IF;
  IF _system IS NOT NULL AND _external_id IS NOT NULL THEN
    SELECT entity_id INTO _id FROM public.entity_external_ids
    WHERE entity_type = _type AND system = _system AND external_id = _external_id;
  END IF;
  IF _id IS NULL AND _dom IS NOT NULL THEN
    IF _type = 'investor' THEN
      SELECT min(id::text)::uuid, count(*) INTO _id, _n FROM public.investors WHERE domain = _dom;
    ELSE
      SELECT min(id::text)::uuid, count(*) INTO _id, _n FROM public.companies WHERE domain = _dom;
    END IF;
    IF _n <> 1 THEN _id := NULL; END IF;
  END IF;
  IF _id IS NULL THEN
    IF _type = 'investor' THEN
      SELECT min(x::text)::uuid, count(DISTINCT x) INTO _id, _n FROM (
        SELECT id x FROM public.investors WHERE name_norm = _norm
        UNION SELECT entity_id FROM public.entity_aliases WHERE entity_type = 'investor' AND alias_norm = _norm) s;
    ELSE
      SELECT min(x::text)::uuid, count(DISTINCT x) INTO _id, _n FROM (
        SELECT id x FROM public.companies WHERE name_norm = _norm
        UNION SELECT entity_id FROM public.entity_aliases WHERE entity_type = 'company' AND alias_norm = _norm) s;
    END IF;
    IF _n > 1 THEN _id := public.graph_best_node(_type, _norm); END IF;
  END IF;
  IF _id IS NULL THEN
    IF _type = 'investor' THEN
      INSERT INTO public.investors (slug, name, investor_type, description, website, hq_country, sectors_focus, countries_focus,
                                    source, source_url, verification_status, is_active, profile_depth, graph_depth)
      VALUES (public.graph_slug(_name, 'investor'), left(trim(_name), 200),
              coalesce(nullif(_extra->>'investor_type', ''), 'unknown'),
              nullif(_extra->>'description', ''), _website, nullif(_extra->>'hq_country', ''),
              coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'sectors')), '{}'),
              coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'countries')), '{}'),
              coalesce(_source, 'graph'), nullif(_extra->>'source_url', ''), 'source_cited', true, 'thin', _depth)
      RETURNING id INTO _id;
    ELSE
      INSERT INTO public.companies (slug, name, description, website, hq_country, countries, sectors, founded_year,
                                    source_url, status, profile_depth, graph_depth)
      VALUES (public.graph_slug(_name, 'company'), left(trim(_name), 200), nullif(_extra->>'description', ''), _website,
              nullif(_extra->>'hq_country', ''),
              coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'countries')), '{}'),
              coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'sectors')), '{}'),
              nullif(_extra->>'founded_year', '')::int, nullif(_extra->>'source_url', ''),
              nullif(_extra->>'status', ''), 'thin', _depth)
      RETURNING id INTO _id;
    END IF;
  ELSE
    IF _type = 'investor' THEN
      UPDATE public.investors SET
        website = coalesce(website, _website),
        description = coalesce(description, nullif(_extra->>'description', '')),
        hq_country = coalesce(hq_country, nullif(_extra->>'hq_country', '')),
        graph_depth = least(coalesce(graph_depth, _depth), coalesce(_depth, graph_depth))
      WHERE id = _id;
    ELSE
      UPDATE public.companies SET
        website = coalesce(website, _website),
        description = coalesce(description, nullif(_extra->>'description', '')),
        hq_country = coalesce(hq_country, nullif(_extra->>'hq_country', '')),
        founded_year = coalesce(founded_year, nullif(_extra->>'founded_year', '')::int),
        sectors = CASE WHEN cardinality(sectors) = 0 THEN coalesce(ARRAY(SELECT jsonb_array_elements_text(_extra->'sectors')), '{}') ELSE sectors END,
        graph_depth = least(coalesce(graph_depth, _depth), coalesce(_depth, graph_depth))
      WHERE id = _id;
    END IF;
  END IF;
  IF _system IS NOT NULL AND _external_id IS NOT NULL THEN
    INSERT INTO public.entity_external_ids (entity_type, entity_id, system, external_id, url)
    VALUES (_type, _id, _system, _external_id, nullif(_extra->>'external_url', ''))
    ON CONFLICT DO NOTHING;
  END IF;
  INSERT INTO public.entity_aliases (entity_type, entity_id, alias, source)
  SELECT _type, _id, left(trim(_name), 200), _source
  WHERE NOT EXISTS (
    SELECT 1 FROM public.investors WHERE _type = 'investor' AND id = _id AND name = trim(_name)
    UNION ALL SELECT 1 FROM public.companies WHERE _type = 'company' AND id = _id AND name = trim(_name))
  ON CONFLICT DO NOTHING;
  RETURN _id;
END $$;

-- Junk already stored: removed one at a time (a row something else still needs is kept).
-- Companies with a round on record are kept whatever their name.
DO $$
DECLARE r record; _gone int := 0;
BEGIN
  FOR r IN SELECT id FROM public.investors WHERE public.graph_junk_name(name) LOOP
    BEGIN DELETE FROM public.investors WHERE id = r.id; _gone := _gone + 1;
    EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  END LOOP;
  FOR r IN SELECT c.id FROM public.companies c WHERE public.graph_junk_name(c.name)
            AND NOT EXISTS (SELECT 1 FROM public.deals d WHERE d.company_id = c.id) LOOP
    BEGIN DELETE FROM public.companies WHERE id = r.id; _gone := _gone + 1;
    EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  END LOOP;
  RAISE NOTICE 'junk names removed: %', _gone;
END $$;

-- ── 3. Roles ─────────────────────────────────────────────────────────────────
ALTER TABLE public.deal_investors DROP CONSTRAINT IF EXISTS deal_investors_role_check;
ALTER TABLE public.deal_investors ADD CONSTRAINT deal_investors_role_check
  CHECK (role IN ('lead', 'participant', 'follow_on', 'debt_provider', 'grant_maker', 'unknown'));
ALTER TABLE public.deal_investors ADD COLUMN IF NOT EXISTS shared_lead boolean NOT NULL DEFAULT false;   -- co-lead
ALTER TABLE public.deal_investors ADD COLUMN IF NOT EXISTS quote text CHECK (quote IS NULL OR length(quote) <= 400);
ALTER TABLE public.deal_investors ADD COLUMN IF NOT EXISTS source_url text;

-- Which of two roles for the same investor in the same round to keep: a stated lead beats
-- everything, a specific role beats "participant", and "unknown" never wins.
CREATE OR REPLACE FUNCTION public.deal_role_rank(_role text)
RETURNS int LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE _role WHEN 'lead' THEN 4 WHEN 'follow_on' THEN 3 WHEN 'debt_provider' THEN 3 WHEN 'grant_maker' THEN 3
                    WHEN 'participant' THEN 2 ELSE 1 END
$$;

-- ── 4. Sources, facts, review ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.deal_sources (
  deal_id      uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  url          text NOT NULL,
  site         text,
  published_on date,
  extractor    text NOT NULL DEFAULT 'v1',
  roles        jsonb NOT NULL DEFAULT '[]'::jsonb,       -- [{name, role}] as this article stated them
  first_seen   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deal_id, url)
);
CREATE INDEX IF NOT EXISTS deal_sources_url_idx ON public.deal_sources (url);

CREATE TABLE IF NOT EXISTS public.deal_facts (
  deal_id    uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  field      text NOT NULL CHECK (field IN ('amount_usd', 'amount_original', 'round', 'date', 'instrument')),
  value      text NOT NULL,
  quote      text CHECK (quote IS NULL OR length(quote) <= 400),
  source_url text NOT NULL,
  extractor  text NOT NULL DEFAULT 'v2',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deal_id, field, source_url)
);

CREATE TABLE IF NOT EXISTS public.deal_review (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id       uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  field         text NOT NULL,
  current_value text,
  other_value   text,
  other_source  text,
  reason        text NOT NULL,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'kept', 'replaced', 'dismissed')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at   timestamptz,
  UNIQUE (deal_id, field, other_source)
);
CREATE INDEX IF NOT EXISTS deal_review_open_idx ON public.deal_review (created_at DESC) WHERE status = 'open';

ALTER TABLE public.deal_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deal_sources, public.deal_facts, public.deal_review FROM anon, authenticated;
GRANT SELECT ON public.deal_sources, public.deal_facts TO authenticated;
GRANT ALL ON public.deal_sources, public.deal_facts, public.deal_review TO service_role;
-- Sources and facts are seen by whoever may see the round (deals' own policy decides);
-- the review queue is the server's.
DROP POLICY IF EXISTS "Read sources of published deals" ON public.deal_sources;
CREATE POLICY "Read sources of published deals" ON public.deal_sources FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND d.status = 'published'));
DROP POLICY IF EXISTS "Read facts of published deals" ON public.deal_facts;
CREATE POLICY "Read facts of published deals" ON public.deal_facts FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_id AND d.status = 'published'));

-- Every round's first article (and the one that corroborated it) as a source.
INSERT INTO public.deal_sources (deal_id, url, site, published_on, extractor)
SELECT id, source_url, source_name, date_announced, 'v1' FROM public.deals WHERE source_url IS NOT NULL
ON CONFLICT DO NOTHING;
INSERT INTO public.deal_sources (deal_id, url, site, published_on, extractor)
SELECT id, corroborating_url, NULL, date_announced, 'v1' FROM public.deals WHERE corroborating_url IS NOT NULL
ON CONFLICT DO NOTHING;

-- ── 5. Exchange rates ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.fx_rates (
  day          date NOT NULL,
  currency     text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  usd_per_unit numeric NOT NULL CHECK (usd_per_unit > 0),
  source       text NOT NULL,
  PRIMARY KEY (day, currency)
);
ALTER TABLE public.fx_rates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fx_rates FROM anon, authenticated;
GRANT SELECT ON public.fx_rates TO anon, authenticated;
GRANT ALL ON public.fx_rates TO service_role;
DROP POLICY IF EXISTS "Anyone reads exchange rates" ON public.fx_rates;
CREATE POLICY "Anyone reads exchange rates" ON public.fx_rates FOR SELECT TO anon, authenticated USING (true);

-- US dollars for an amount on a day: the latest rate on or before it, at most 45 days old.
CREATE OR REPLACE FUNCTION public.fx_to_usd(_amount numeric, _currency text, _day date)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE
    WHEN _amount IS NULL OR _currency IS NULL THEN NULL
    WHEN upper(_currency) = 'USD' THEN _amount
    ELSE (SELECT round(_amount * r.usd_per_unit) FROM public.fx_rates r
           WHERE r.currency = upper(_currency) AND r.day <= _day AND r.day >= _day - 45
           ORDER BY r.day DESC LIMIT 1)
  END
$$;

-- ── 6. deal_radar_ingest v2 ──────────────────────────────────────────────────
-- Payload as before, plus (from extractor v2): stage, instrument, amount_original, currency,
-- evidence {amount, round, date, instrument}, investors[].role / .quote, extractor.
CREATE OR REPLACE FUNCTION public.deal_radar_ingest(_url text, _source text, _p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  _co uuid; _deal uuid; _inv uuid; x jsonb; pp jsonb;
  _date date := CASE WHEN (_p->>'date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (_p->>'date')::date ELSE current_date END;
  _prec text := CASE WHEN _p->>'date_precision' IN ('month', 'quarter', 'year') THEN _p->>'date_precision' ELSE 'day' END;
  _from date; _to date;
  _cname text := nullif(trim(_p->'company'->>'name'), '');
  _country text := nullif(upper(_p->'company'->>'country'), '');
  _sector text := nullif(trim(_p->'company'->>'sector'), '');
  _ext text := CASE WHEN _p->>'extractor' = 'v2' THEN 'v2' ELSE 'v1' END;
  _cur text := nullif(upper(_p->>'currency'), '');
  _orig numeric := nullif(_p->>'amount_original', '')::numeric;
  _usd numeric := nullif(_p->>'amount_usd', '')::numeric;
  _stage text := public.deal_stage_norm(coalesce(nullif(_p->>'stage', ''), _p->>'round'));
  _instr text := public.deal_instrument_norm(_p->>'instrument');
  _role text; _shared boolean; _roles jsonb := '[]'::jsonb;
  _old record; _new boolean := false;
  _ids uuid[] := '{}'; _norms text[] := '{}'; _people int := 0; _fnorm text; _match uuid; i int;
BEGIN
  IF _usd IS NULL AND _orig IS NOT NULL THEN _usd := public.fx_to_usd(_orig, _cur, _date); END IF;
  IF _prec = 'year' THEN _from := date_trunc('year', _date)::date; _to := (date_trunc('year', _date) + interval '1 year - 1 day')::date;
  ELSE _from := _date - 45; _to := _date + 45; END IF;

  IF _p->>'kind' = 'deal' AND _cname IS NOT NULL AND jsonb_array_length(coalesce(_p->'investors', '[]'::jsonb)) > 0 THEN
    _co := public.graph_upsert_node('company', _cname, nullif(_p->'company'->>'website', ''), NULL, NULL, 'deal_radar');
    IF _co IS NOT NULL THEN
      UPDATE public.companies SET
        hq_country = coalesce(hq_country, _country),
        sectors = CASE WHEN cardinality(coalesce(sectors, '{}')) = 0 AND _sector IS NOT NULL THEN ARRAY[_sector] ELSE sectors END
       WHERE id = _co;
      SELECT id INTO _deal FROM public.deals WHERE source_url = _url LIMIT 1;
      IF _deal IS NULL THEN
        SELECT deal_id INTO _deal FROM public.deal_sources WHERE url = _url LIMIT 1;
      END IF;
      IF _deal IS NULL THEN
        SELECT id INTO _deal FROM public.deals WHERE company_id = _co
           AND (date_announced BETWEEN _from AND _to
                OR (date_precision = 'year' AND extract(year FROM date_announced) = extract(year FROM _date)))
         ORDER BY abs(date_announced - _date) LIMIT 1;
      END IF;
      IF _deal IS NULL THEN
        INSERT INTO public.deals (company_id, round_label, stage, instrument, amount_usd, amount_original, date_announced, date_precision,
                                  source_url, source_name, status, data_source, dedupe_key, investor_names, currency)
        VALUES (_co, nullif(_p->>'round', ''), _stage, _instr, _usd, _orig, _date, _prec,
                _url, _source, 'published', 'deal_radar',
                'radar:' || public.company_key(_cname) || ':' || to_char(_date, CASE WHEN _prec = 'year' THEN 'YYYY' ELSE 'YYYY-MM' END) || ':' || coalesce(lower(_p->>'round'), ''),
                (SELECT coalesce(jsonb_agg(v->>'name'), '[]'::jsonb) FROM jsonb_array_elements(_p->'investors') v),
                CASE WHEN _orig IS NOT NULL THEN _cur ELSE 'USD' END)
        ON CONFLICT (dedupe_key) DO UPDATE SET updated_at = now()
        RETURNING id, (xmax = 0) INTO _deal, _new;
      END IF;
      IF NOT _new THEN
        SELECT * INTO _old FROM public.deals WHERE id = _deal;
        -- Two articles disagree on the amount by more than 10%: a person settles it.
        IF _usd IS NOT NULL AND _old.amount_usd IS NOT NULL AND _old.source_url IS DISTINCT FROM _url
           AND abs(_usd - _old.amount_usd) > 0.1 * greatest(_usd, _old.amount_usd) THEN
          INSERT INTO public.deal_review (deal_id, field, current_value, other_value, other_source, reason)
          VALUES (_deal, 'amount_usd', _old.amount_usd::text, _usd::text, _url, 'Two articles give different amounts')
          ON CONFLICT (deal_id, field, other_source) DO NOTHING;
        END IF;
        IF _stage IS NOT NULL AND _old.stage IS NOT NULL AND _stage <> _old.stage AND _old.source_url IS DISTINCT FROM _url THEN
          INSERT INTO public.deal_review (deal_id, field, current_value, other_value, other_source, reason)
          VALUES (_deal, 'round', _old.stage, _stage, _url, 'Two articles name different rounds')
          ON CONFLICT (deal_id, field, other_source) DO NOTHING;
        END IF;
        UPDATE public.deals SET
          amount_usd = coalesce(amount_usd, _usd),
          amount_original = coalesce(amount_original, _orig),
          currency = CASE WHEN amount_original IS NULL AND _orig IS NOT NULL THEN _cur ELSE currency END,
          round_label = coalesce(round_label, nullif(_p->>'round', '')),
          stage = coalesce(stage, _stage),
          instrument = coalesce(instrument, _instr),
          date_announced = CASE WHEN date_precision = 'year' AND _prec = 'day' THEN _date ELSE date_announced END,
          date_precision = CASE WHEN date_precision = 'year' AND _prec = 'day' THEN 'day' ELSE date_precision END,
          corroborating_url = CASE WHEN source_url <> _url THEN coalesce(corroborating_url, _url) ELSE corroborating_url END,
          updated_at = now()
         WHERE id = _deal;
      END IF;

      FOR x IN SELECT * FROM jsonb_array_elements(_p->'investors') LOOP
        _inv := public.graph_upsert_node('investor', x->>'name', NULL, NULL, NULL, 'deal_radar');
        CONTINUE WHEN _inv IS NULL;
        _ids := _ids || _inv;
        _norms := _norms || public.graph_norm(x->>'name');
        _role := CASE
          WHEN x->>'role' IN ('lead', 'co_lead') THEN 'lead'
          WHEN x->>'role' IN ('participant', 'follow_on', 'debt_provider', 'grant_maker') THEN x->>'role'
          WHEN (x->>'lead')::boolean THEN 'lead' ELSE 'participant' END;
        _shared := coalesce(x->>'role' = 'co_lead', false);
        _roles := _roles || jsonb_build_object('name', x->>'name', 'role', coalesce(nullif(x->>'role', ''), _role));
        INSERT INTO public.deal_investors (deal_id, investor_id, role, shared_lead, quote, source_url)
          VALUES (_deal, _inv, _role, _shared, left(nullif(x->>'quote', ''), 400), _url)
          ON CONFLICT (deal_id, investor_id) DO UPDATE SET
            role = CASE WHEN public.deal_role_rank(excluded.role) > public.deal_role_rank(deal_investors.role) THEN excluded.role ELSE deal_investors.role END,
            shared_lead = CASE WHEN public.deal_role_rank(excluded.role) > public.deal_role_rank(deal_investors.role) THEN excluded.shared_lead ELSE deal_investors.shared_lead END,
            quote = coalesce(deal_investors.quote, excluded.quote),
            source_url = coalesce(deal_investors.source_url, excluded.source_url);
        INSERT INTO public.investor_portfolio (investor_id, company_id, source_url, source_name, evidence, first_seen, last_seen)
          VALUES (_inv, _co, _url, _source, 'press', now(), now())
          ON CONFLICT (investor_id, company_id) DO UPDATE SET last_seen = now();
      END LOOP;

      -- This article as a source, with what it said.
      INSERT INTO public.deal_sources (deal_id, url, site, published_on, extractor, roles)
        VALUES (_deal, _url, _source, _date, _ext, _roles)
        ON CONFLICT (deal_id, url) DO UPDATE SET extractor = excluded.extractor, roles = excluded.roles,
          site = coalesce(deal_sources.site, excluded.site);
      INSERT INTO public.deal_facts (deal_id, field, value, quote, source_url, extractor)
      SELECT _deal, f.field, f.value, left(f.quote, 400), _url, _ext
        FROM (VALUES
          ('amount_usd', _usd::text, _p->'evidence'->>'amount'),
          ('amount_original', CASE WHEN _orig IS NOT NULL THEN _orig::text || ' ' || coalesce(_cur, '') END, _p->'evidence'->>'amount'),
          ('round', _stage, _p->'evidence'->>'round'),
          ('date', CASE WHEN _p->>'date' ~ '^\d{4}-\d{2}-\d{2}$' THEN _p->>'date' END, _p->'evidence'->>'date'),
          ('instrument', _instr, _p->'evidence'->>'instrument')
        ) AS f(field, value, quote)
       WHERE f.value IS NOT NULL
      ON CONFLICT (deal_id, field, source_url) DO UPDATE SET value = excluded.value, quote = coalesce(excluded.quote, deal_facts.quote),
        extractor = excluded.extractor;
    END IF;
  END IF;

  FOR pp IN SELECT * FROM jsonb_array_elements(coalesce(_p->'people', '[]'::jsonb)) LOOP
    _fnorm := public.graph_norm(pp->>'firm');
    _match := NULL;
    FOR i IN 1 .. coalesce(array_length(_ids, 1), 0) LOOP
      IF _norms[i] = _fnorm OR _norms[i] LIKE _fnorm || ' %' OR _fnorm LIKE _norms[i] || ' %' THEN _match := _ids[i]; EXIT; END IF;
    END LOOP;
    IF _match IS NULL AND _p->'new_fund' IS NOT NULL AND public.graph_norm(_p->'new_fund'->>'firm') = _fnorm THEN
      _match := public.graph_upsert_node('investor', _p->'new_fund'->>'firm', NULL, NULL, NULL, 'deal_radar');
    END IF;
    CONTINUE WHEN _match IS NULL;
    IF public.investor_team_add(_match, pp->>'name', pp->>'title', NULL, NULL,
         jsonb_strip_nulls(jsonb_build_object('kind', 'deal_quote', 'url', _url, 'quote', left(pp->>'quote', 400), 'date', _date, 'company', _cname)),
         CASE WHEN _sector IS NULL THEN '{}'::text[] ELSE ARRAY[_sector] END,
         CASE WHEN _country IS NULL THEN '{}'::text[] ELSE ARRAY[_country] END) IS NOT NULL THEN
      _people := _people + 1;
    END IF;
  END LOOP;

  IF _p->'new_fund' IS NOT NULL AND nullif(trim(_p->'new_fund'->>'firm'), '') IS NOT NULL THEN
    _inv := public.graph_upsert_node('investor', _p->'new_fund'->>'firm', NULL, NULL, NULL, 'deal_radar');
    IF _inv IS NOT NULL THEN
      INSERT INTO public.fund_news (investor_id, title, amount_usd, url, announced_on)
        VALUES (_inv, coalesce(nullif(_p->'new_fund'->>'name', ''), 'New fund'), nullif(_p->'new_fund'->>'amount_usd', '')::numeric, _url, _date)
        ON CONFLICT (investor_id, url) DO NOTHING;
    END IF;
  END IF;

  RETURN jsonb_build_object('deal_id', _deal, 'investors', coalesce(array_length(_ids, 1), 0), 'people', _people);
END $$;
REVOKE ALL ON FUNCTION public.deal_radar_ingest(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deal_radar_ingest(text, text, jsonb) TO service_role;

-- ── Admin: review queue ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_deal_review(_offset int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'open', (SELECT count(*) FROM public.deal_review WHERE status = 'open'),
    'rows', coalesce((SELECT jsonb_agg(x ORDER BY x.created_at DESC) FROM (
      SELECT r.id, r.deal_id, r.field, r.current_value, r.other_value, r.other_source, r.reason, r.created_at,
             c.name AS company, d.source_url, d.date_announced
        FROM public.deal_review r JOIN public.deals d ON d.id = r.deal_id JOIN public.companies c ON c.id = d.company_id
       WHERE r.status = 'open' ORDER BY r.created_at DESC OFFSET greatest(_offset, 0) LIMIT 20) x), '[]'::jsonb));
END $$;

-- keep: the round stays as it is. replace: the other article's value is used. dismiss: neither (noise).
CREATE OR REPLACE FUNCTION public.admin_deal_review_decide(_id uuid, _decision text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _decision NOT IN ('kept', 'replaced', 'dismissed') THEN RAISE EXCEPTION 'bad decision'; END IF;
  SELECT * INTO r FROM public.deal_review WHERE id = _id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not open'; END IF;
  IF _decision = 'replaced' THEN
    IF r.field = 'amount_usd' THEN UPDATE public.deals SET amount_usd = r.other_value::numeric, updated_at = now() WHERE id = r.deal_id;
    ELSIF r.field = 'round' THEN UPDATE public.deals SET stage = r.other_value, updated_at = now() WHERE id = r.deal_id;
    END IF;
  END IF;
  UPDATE public.deal_review SET status = _decision, resolved_by = auth.uid(), resolved_at = now() WHERE id = _id;
END $$;
REVOKE ALL ON FUNCTION public.admin_deal_review(int), public.admin_deal_review_decide(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_deal_review(int), public.admin_deal_review_decide(uuid, text) TO authenticated;

-- ── Re-reading old rounds with extractor v2 ──────────────────────────────────
-- deal-radar's backfill takes the next articles read by v1, rounds with an unknown role
-- first, then rounds with no lead, newest first. Each is tried once (reread_at).
ALTER TABLE public.deal_sources ADD COLUMN IF NOT EXISTS reread_at timestamptz;
CREATE OR REPLACE FUNCTION public.deal_v2_reread_next(_limit int DEFAULT 20)
RETURNS TABLE (url text, site text, published_on date)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH pick AS (
    SELECT s.deal_id, s.url FROM public.deal_sources s JOIN public.deals d ON d.id = s.deal_id
     WHERE s.extractor = 'v1' AND s.reread_at IS NULL AND d.status = 'published' AND s.url ~ '^https?://'
     ORDER BY EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.role = 'unknown') DESC,
              NOT EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.role = 'lead') DESC,
              d.date_announced DESC NULLS LAST
     LIMIT greatest(least(_limit, 40), 1)
     FOR UPDATE OF s SKIP LOCKED)
  UPDATE public.deal_sources s SET reread_at = now() FROM pick
   WHERE s.deal_id = pick.deal_id AND s.url = pick.url
  RETURNING s.url, coalesce(s.site, split_part(split_part(s.url, '://', 2), '/', 1)), s.published_on;
END $$;
REVOKE ALL ON FUNCTION public.deal_v2_reread_next(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deal_v2_reread_next(int) TO service_role;

-- Rounds whose amount came in another currency get their dollar value once a rate is known.
CREATE OR REPLACE FUNCTION public.deals_fill_usd()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE public.deals SET amount_usd = public.fx_to_usd(amount_original, currency, date_announced), updated_at = now()
   WHERE amount_usd IS NULL AND amount_original IS NOT NULL AND currency IS NOT NULL
     AND public.fx_to_usd(amount_original, currency, date_announced) IS NOT NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.deals_fill_usd() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deals_fill_usd() TO service_role;

-- ── Schedules ────────────────────────────────────────────────────────────────
-- backfill: 25 old articles every two hours, re-read with extractor v2 (~3 days for all).
-- fx: hourly (no AI): today's rates, then the missing days and ECB years, 15 days a run.
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE NOTICE 'deal data v2 schedules skipped: pg_cron/pg_net/vault not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-backfill') THEN PERFORM cron.unschedule('deal-radar-backfill'); END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-fx') THEN PERFORM cron.unschedule('deal-radar-fx'); END IF;
  PERFORM cron.schedule('deal-radar-backfill', '17 */2 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"backfill","limit":25}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
  PERFORM cron.schedule('deal-radar-fx', '53 * * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"fx"}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
END
$outer$;
