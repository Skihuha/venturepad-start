-- ─────────────────────────────────────────────────────────────────────────────
-- Investor edge: what a general AI chatbot can't give a founder.
--   investor_team            the deal team inside each fund (analyst → managing partner),
--                            every person with the public pages that show them
--   investor_team_removed    people who asked to be left out (never re-added)
--   fund_news                new funds and closes (money to deploy now)
--   deal_radar_seen          articles the daily deal radar has read
--   investor_chatbot_baseline what a plain chatbot names for a search (cached 7 days)
--   investor_agent_notes     + contacted_at, replied_at, reply_asked_on (founder outcomes)
--   investor_outcome_stats() pooled, anonymous reply rates (5+ founders only)
--   deal_radar_ingest()      one article's facts → company, deal, investors, people, fund news
-- All tables are server-only (no browser policies); Edge Functions use the service role.
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Levels (same rules as personLevel() in _shared/investor-edge.ts) ─────────
CREATE OR REPLACE FUNCTION public.person_level(_title text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN coalesce(trim(_title), '') = '' THEN 'other'
    WHEN lower(_title) ~ '\manalyst\M' THEN 'analyst'
    WHEN lower(_title) ~ '\massociate\M' AND lower(_title) !~ 'associate (partner|director)' THEN 'associate'
    WHEN lower(_title) ~ '\mprincipal\M' THEN 'principal'
    WHEN lower(_title) ~ '(venture partner|operating partner|\meir\M|entrepreneur in residence)' THEN 'venture_partner'
    WHEN lower(_title) ~ '\mscout\M' THEN 'scout'
    WHEN lower(_title) ~ '(managing partner|general partner|founding partner|managing director|\mfounder\M|co-founder|\mceo\M|chief executive|chair|president|\mcio\M|chief investment)' THEN 'leader'
    WHEN lower(_title) ~ 'partner' THEN 'partner'
    WHEN lower(_title) ~ '(investment (manager|officer|director)|portfolio manager|vice president|\mvp\M|director|head of|\minvestments?\M)' THEN 'principal'
    ELSE 'other' END
$$;

-- ── Tables ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.investor_team (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_id uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  name        text NOT NULL,
  name_key    text NOT NULL,
  title       text,
  level       text NOT NULL DEFAULT 'other'
              CHECK (level IN ('analyst', 'associate', 'principal', 'venture_partner', 'partner', 'leader', 'scout', 'other')),
  email       text,          -- only when published on a page we link to
  linkedin    text,
  sectors     text[] NOT NULL DEFAULT '{}',
  countries   text[] NOT NULL DEFAULT '{}',
  evidence    jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{kind, url, quote?, date?, company?}]
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (investor_id, name_key)
);
CREATE INDEX IF NOT EXISTS investor_team_investor_idx ON public.investor_team (investor_id);

CREATE TABLE IF NOT EXISTS public.investor_team_removed (
  investor_id uuid NOT NULL,
  name_key    text NOT NULL,
  reason      text,
  removed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (investor_id, name_key)
);

CREATE TABLE IF NOT EXISTS public.fund_news (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  investor_id  uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  title        text NOT NULL,
  amount_usd   numeric,
  url          text NOT NULL,
  announced_on date,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (investor_id, url)
);

CREATE TABLE IF NOT EXISTS public.deal_radar_seen (
  url      text PRIMARY KEY,
  source   text,
  outcome  text NOT NULL,           -- deal | fund | none | unreadable
  deal_id  uuid,
  people   int NOT NULL DEFAULT 0,
  seen_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.investor_chatbot_baseline (
  key        text PRIMARY KEY,
  names      text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.investor_team             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_team_removed     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fund_news                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_radar_seen           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_chatbot_baseline ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.investor_team, public.investor_team_removed, public.fund_news, public.deal_radar_seen, public.investor_chatbot_baseline
  FROM anon, authenticated;
GRANT ALL ON public.investor_team, public.investor_team_removed, public.fund_news, public.deal_radar_seen, public.investor_chatbot_baseline
  TO service_role;

-- ── Add or update one person (skips anyone who asked to be left out) ─────────
CREATE OR REPLACE FUNCTION public.investor_team_add(
  _investor uuid, _name text, _title text, _email text, _linkedin text, _evidence jsonb,
  _sectors text[] DEFAULT '{}', _countries text[] DEFAULT '{}')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE _key text := public.graph_norm(_name); _id uuid; _t text := nullif(trim(_title), '');
BEGIN
  IF _investor IS NULL OR _key IS NULL OR position(' ' in _key) = 0 THEN RETURN NULL; END IF;   -- full names only
  IF EXISTS (SELECT 1 FROM public.investor_team_removed WHERE investor_id = _investor AND name_key = _key) THEN RETURN NULL; END IF;
  INSERT INTO public.investor_team AS t (investor_id, name, name_key, title, level, email, linkedin, sectors, countries, evidence)
  VALUES (_investor, left(trim(_name), 120), _key, left(_t, 120), public.person_level(_t), nullif(trim(_email), ''), nullif(trim(_linkedin), ''),
          coalesce(array_remove(_sectors, NULL), '{}'), coalesce(array_remove(_countries, NULL), '{}'),
          CASE WHEN _evidence IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(_evidence) END)
  ON CONFLICT (investor_id, name_key) DO UPDATE SET
    title     = coalesce(left(_t, 120), t.title),
    level     = public.person_level(coalesce(left(_t, 120), t.title)),
    email     = coalesce(t.email, nullif(trim(_email), '')),
    linkedin  = coalesce(t.linkedin, nullif(trim(_linkedin), '')),
    sectors   = ARRAY(SELECT DISTINCT x FROM unnest(t.sectors || coalesce(array_remove(_sectors, NULL), '{}')) x LIMIT 12),
    countries = ARRAY(SELECT DISTINCT x FROM unnest(t.countries || coalesce(array_remove(_countries, NULL), '{}')) x LIMIT 12),
    evidence  = CASE WHEN _evidence IS NULL OR EXISTS (SELECT 1 FROM jsonb_array_elements(t.evidence) AS e(v) WHERE e.v->>'url' = _evidence->>'url')
                     THEN t.evidence
                     ELSE (SELECT coalesce(jsonb_agg(z.v ORDER BY z.v->>'date' DESC NULLS LAST), '[]'::jsonb)
                             FROM (SELECT e.v FROM jsonb_array_elements(t.evidence || jsonb_build_array(_evidence)) AS e(v)
                                    ORDER BY e.v->>'date' DESC NULLS LAST LIMIT 12) z) END,
    last_seen = now()
  RETURNING id INTO _id;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.investor_team_add(uuid, text, text, text, text, jsonb, text[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investor_team_add(uuid, text, text, text, text, jsonb, text[], text[]) TO service_role;

-- ── Removal on request (admin; logged like every admin change) ──────────────
CREATE OR REPLACE FUNCTION public.admin_remove_investor_person(_id uuid, _reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT investor_id, name_key INTO r FROM public.investor_team WHERE id = _id;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.investor_team_removed (investor_id, name_key, reason) VALUES (r.investor_id, r.name_key, left(_reason, 300))
    ON CONFLICT DO NOTHING;
  DELETE FROM public.investor_team WHERE id = _id;
END $$;
REVOKE ALL ON FUNCTION public.admin_remove_investor_person(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_remove_investor_person(uuid, text) TO authenticated, service_role;

-- ── One article → company, deal, investors, people, fund news ───────────────
-- _p is the cleaned extract from deal-radar (cleanDeal in _shared/investor-edge.ts).
CREATE OR REPLACE FUNCTION public.deal_radar_ingest(_url text, _source text, _p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  _co uuid; _deal uuid; _inv uuid; x jsonb; pp jsonb;
  _date date := CASE WHEN (_p->>'date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (_p->>'date')::date ELSE current_date END;
  _cname text := nullif(trim(_p->'company'->>'name'), '');
  _country text := nullif(upper(_p->'company'->>'country'), '');
  _sector text := nullif(trim(_p->'company'->>'sector'), '');
  _ids uuid[] := '{}'; _norms text[] := '{}'; _people int := 0; _fnorm text; _match uuid; i int;
BEGIN
  -- The deal.
  IF _p->>'kind' = 'deal' AND _cname IS NOT NULL AND jsonb_array_length(coalesce(_p->'investors', '[]'::jsonb)) > 0 THEN
    _co := public.graph_upsert_node('company', _cname, nullif(_p->'company'->>'website', ''), NULL, NULL, 'deal_radar');
    IF _co IS NOT NULL THEN
      UPDATE public.companies SET
        hq_country = coalesce(hq_country, _country),
        sectors = CASE WHEN cardinality(coalesce(sectors, '{}')) = 0 AND _sector IS NOT NULL THEN ARRAY[_sector] ELSE sectors END
       WHERE id = _co;
      SELECT id INTO _deal FROM public.deals WHERE source_url = _url LIMIT 1;
      IF _deal IS NULL THEN
        SELECT id INTO _deal FROM public.deals WHERE company_id = _co AND date_announced BETWEEN _date - 45 AND _date + 45
         ORDER BY abs(date_announced - _date) LIMIT 1;
      END IF;
      IF _deal IS NULL THEN
        INSERT INTO public.deals (company_id, round_label, stage, amount_usd, date_announced, date_precision, source_url, source_name,
                                  status, data_source, dedupe_key, investor_names, currency)
        VALUES (_co, nullif(_p->>'round', ''), lower(nullif(_p->>'round', '')), nullif(_p->>'amount_usd', '')::numeric, _date, 'day',
                _url, _source, 'published', 'deal_radar',
                'radar:' || public.company_key(_cname) || ':' || to_char(_date, 'YYYY-MM') || ':' || coalesce(lower(_p->>'round'), ''),
                (SELECT coalesce(jsonb_agg(v->>'name'), '[]'::jsonb) FROM jsonb_array_elements(_p->'investors') v), 'USD')
        ON CONFLICT (dedupe_key) DO UPDATE SET updated_at = now()
        RETURNING id INTO _deal;
      ELSE
        UPDATE public.deals SET
          amount_usd = coalesce(amount_usd, nullif(_p->>'amount_usd', '')::numeric),
          round_label = coalesce(round_label, nullif(_p->>'round', '')),
          corroborating_url = CASE WHEN source_url <> _url THEN coalesce(corroborating_url, _url) ELSE corroborating_url END,
          updated_at = now()
         WHERE id = _deal;
      END IF;

      FOR x IN SELECT * FROM jsonb_array_elements(_p->'investors') LOOP
        _inv := public.graph_upsert_node('investor', x->>'name', NULL, NULL, NULL, 'deal_radar');
        CONTINUE WHEN _inv IS NULL;
        _ids := _ids || _inv;
        _norms := _norms || public.graph_norm(x->>'name');
        INSERT INTO public.deal_investors (deal_id, investor_id, role)
          VALUES (_deal, _inv, CASE WHEN (x->>'lead')::boolean THEN 'lead' ELSE 'participant' END)
          ON CONFLICT (deal_id, investor_id) DO UPDATE SET
            role = CASE WHEN excluded.role = 'lead' THEN 'lead' WHEN deal_investors.role = 'unknown' THEN excluded.role ELSE deal_investors.role END;
        INSERT INTO public.investor_portfolio (investor_id, company_id, source_url, source_name, evidence, first_seen, last_seen)
          VALUES (_inv, _co, _url, _source, 'press', now(), now())
          ON CONFLICT (investor_id, company_id) DO UPDATE SET last_seen = now();
      END LOOP;
    END IF;
  END IF;

  -- People quoted or named at one of the deal's investors (or at the fund in fund news).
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

  -- A new fund: money to deploy now.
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

-- ── Founder outcomes: when they contacted, when the investor replied ─────────
ALTER TABLE public.investor_agent_notes ADD COLUMN IF NOT EXISTS contacted_at   timestamptz;
ALTER TABLE public.investor_agent_notes ADD COLUMN IF NOT EXISTS replied_at     timestamptz;
ALTER TABLE public.investor_agent_notes ADD COLUMN IF NOT EXISTS reply_asked_on date;

CREATE OR REPLACE FUNCTION public.investor_agent_notes_times() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('contacted', 'replied', 'meeting', 'passed') AND NEW.contacted_at IS NULL THEN
    NEW.contacted_at := now();
  END IF;
  IF NEW.status IN ('replied', 'meeting') AND NEW.replied_at IS NULL THEN
    NEW.replied_at := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS investor_agent_notes_times ON public.investor_agent_notes;
CREATE TRIGGER investor_agent_notes_times BEFORE INSERT OR UPDATE OF status ON public.investor_agent_notes
  FOR EACH ROW EXECUTE FUNCTION public.investor_agent_notes_times();

/** Pooled and anonymous: only investors at least 5 founders contacted. */
CREATE OR REPLACE FUNCTION public.investor_outcome_stats(_ids uuid[])
RETURNS TABLE (investor_id uuid, founders int, replied int, meetings int, passed int, median_days numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT n.investor_id,
         count(DISTINCT n.user_id)::int,
         count(DISTINCT n.user_id) FILTER (WHERE n.replied_at IS NOT NULL OR n.status IN ('replied', 'meeting'))::int,
         count(DISTINCT n.user_id) FILTER (WHERE n.status = 'meeting')::int,
         count(DISTINCT n.user_id) FILTER (WHERE n.status = 'passed')::int,
         round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM n.replied_at - n.contacted_at) / 86400)
                FILTER (WHERE n.replied_at IS NOT NULL AND n.replied_at >= n.contacted_at))::numeric, 0)
    FROM public.investor_agent_notes n
   WHERE n.investor_id = ANY (_ids) AND n.contacted_at IS NOT NULL
   GROUP BY n.investor_id
  HAVING count(DISTINCT n.user_id) >= 5
$$;
REVOKE ALL ON FUNCTION public.investor_outcome_stats(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investor_outcome_stats(uuid[]) TO service_role;

ALTER TABLE public.nudge_log DROP CONSTRAINT IF EXISTS nudge_log_kind_check;
ALTER TABLE public.nudge_log ADD CONSTRAINT nudge_log_kind_check CHECK (kind IN ('day2', 'dormant', 'followup', 'reply'));

/** "Did they reply?" — contacted 7+ days ago, no answer recorded, not asked yet. */
CREATE OR REPLACE FUNCTION public.reply_check_candidates()
RETURNS TABLE (note_id uuid, user_id uuid, full_name text, investor_name text, run_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT n.id, n.user_id, fp.full_name, i.name, n.run_id
    FROM public.investor_agent_notes n
    JOIN public.investors i ON i.id = n.investor_id
    LEFT JOIN public.founder_profiles fp ON fp.user_id = n.user_id
   WHERE n.status = 'contacted' AND n.contacted_at < now() - interval '7 days' AND n.reply_asked_on IS NULL
   ORDER BY n.user_id, n.contacted_at
   LIMIT 2000
$$;
REVOKE ALL ON FUNCTION public.reply_check_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reply_check_candidates() TO service_role;

-- ── Seed the deal team from what we already hold ─────────────────────────────
-- 1. Curated listings (written by people, not AI) matched to their investor.
DO $$
DECLARE r record; _inv uuid;
BEGIN
  FOR r IN
    SELECT l.organization, l.name, l.website, l.contact_name, l.contact_title, l.contact_email, l.linkedin_url
      FROM public.investor_listings l
     WHERE NOT coalesce(l.is_ai_generated, false) AND nullif(trim(l.contact_name), '') IS NOT NULL
  LOOP
    SELECT i.id INTO _inv FROM public.investors i
     WHERE i.name_norm IN (public.graph_norm(r.organization), public.graph_norm(r.name))
        OR (r.website IS NOT NULL AND i.domain = public.graph_domain(r.website))
     ORDER BY (i.name_norm = public.graph_norm(r.organization)) DESC LIMIT 1;
    CONTINUE WHEN _inv IS NULL;
    PERFORM public.investor_team_add(_inv, r.contact_name, r.contact_title,
      -- a personal address only (one that carries their name), never info@ / hello@
      CASE WHEN r.contact_email ~* ('^[^@]*' || regexp_replace(lower(split_part(r.contact_name, ' ', 1)), '[^a-z]', '', 'g') || '[^@]*@')
                AND length(regexp_replace(lower(split_part(r.contact_name, ' ', 1)), '[^a-z]', '', 'g')) >= 3
           THEN r.contact_email END,
      CASE WHEN r.linkedin_url ~* 'linkedin\.com/in/' THEN r.linkedin_url END,
      jsonb_build_object('kind', 'listing', 'url', coalesce(r.website, '')));
  END LOOP;
END $$;

-- 2. People read from investors' own websites (team pages).
DO $$
DECLARE r record; p jsonb;
BEGIN
  FOR r IN SELECT investor_id, people, sources FROM public.investor_enrichment WHERE jsonb_typeof(people) = 'array' LOOP
    FOR p IN SELECT * FROM jsonb_array_elements(r.people) LOOP
      PERFORM public.investor_team_add(r.investor_id, p->>'name', p->>'role', NULL,
        CASE WHEN p->>'linkedin' ~* 'linkedin\.com/in/' THEN p->>'linkedin' END,
        jsonb_build_object('kind', 'team_page', 'url', coalesce(p->>'source', r.sources[1], '')));
    END LOOP;
  END LOOP;
END $$;

-- ── US loan funds and credit unions never show in African searches ───────────
UPDATE public.investors SET tags = array_append(coalesce(tags, '{}'), 'us-only')
 WHERE source LIKE 'US Treasury CDFI Fund%' AND NOT ('us-only' = ANY (coalesce(tags, '{}')));

-- ── Daily deal radar (new articles) and the backfill of older deal articles ──
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE NOTICE 'deal-radar schedule skipped: pg_cron/pg_net/vault not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-daily') THEN PERFORM cron.unschedule('deal-radar-daily'); END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-backfill') THEN PERFORM cron.unschedule('deal-radar-backfill'); END IF;
  PERFORM cron.schedule('deal-radar-daily', '43 3 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"run","limit":25}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
  -- Older deal articles, a batch every two hours until all have been read for people and co-investors.
  PERFORM cron.schedule('deal-radar-backfill', '17 */2 * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"backfill","limit":15}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
END
$outer$;
