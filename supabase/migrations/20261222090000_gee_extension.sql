-- ─────────────────────────────────────────────────────────────────────────────
-- Gee browser extension: sessions, the Vault fact ledger, opportunities,
-- applications, answers, memory, usage, audit and idempotency.
--
-- Only the `gee` Edge Function (service role) writes these tables. Signed-in users
-- may read their own rows (so the website can show them); they can never write.
-- Entitlement reuses billing passes: an active pass whose allowances include "gee".
-- Which packages include "gee", and how many uses, is the owner's decision. This
-- migration adds it to no product.
--
-- Additive and safe to run twice. Rollback (drops only what this file adds):
--   SELECT cron.unschedule('gee-retention-nightly');
--   DROP FUNCTION IF EXISTS public.gee_account_state(uuid), public.gee_take(uuid, text),
--     public.gee_search_pages(uuid, text, integer), public.gee_purge_idempotency();
--   DROP TABLE IF EXISTS public.gee_idempotency, public.gee_audit_log, public.gee_usage,
--     public.gee_memory, public.gee_answers, public.gee_questions, public.gee_applications,
--     public.gee_assessments, public.gee_opportunities, public.gee_facts, public.gee_sessions;
--   and restore billing_unit from 20261212090000_billing_packages.sql.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Extension sessions ───────────────────────────────────────────────────────
-- One row per signed-in extension. auth_session_id is the `session_id` claim of the
-- Supabase access token, so a revoked row blocks that sign-in even before its
-- access token expires.
CREATE TABLE IF NOT EXISTS public.gee_sessions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  auth_session_id   uuid NOT NULL,
  device_label      text NOT NULL DEFAULT 'Chrome' CHECK (length(device_label) <= 80),
  extension_version text CHECK (length(extension_version) <= 20),
  created_at        timestamptz NOT NULL DEFAULT now(),
  last_seen_at      timestamptz NOT NULL DEFAULT now(),
  revoked_at        timestamptz,
  revoked_reason    text CHECK (revoked_reason IN ('logout', 'revoked', 'replaced', 'suspended')),
  UNIQUE (user_id, auth_session_id)
);
CREATE INDEX IF NOT EXISTS gee_sessions_user_idx ON public.gee_sessions (user_id, created_at DESC);

-- ── Vault fact ledger ────────────────────────────────────────────────────────
-- Extends the Founder Vault (vault_identity / founder_profiles) with provenance.
-- Several rows may share a key: that is how a conflict is recorded and shown,
-- never silently resolved.
CREATE TABLE IF NOT EXISTS public.gee_facts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key           text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{1,60}$'),
  value_text    text NOT NULL CHECK (length(value_text) BETWEEN 1 AND 4000),
  value_num     numeric,
  unit          text CHECK (length(unit) <= 20),
  as_of         date,
  source        text NOT NULL CHECK (source IN ('founder', 'document', 'ai_extracted')),
  verification  text NOT NULL DEFAULT 'unverified' CHECK (verification IN ('verified', 'unverified', 'ai_extracted')),
  document_id   uuid REFERENCES public.vault_files(id) ON DELETE SET NULL,
  note          text CHECK (length(note) <= 300),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE INDEX IF NOT EXISTS gee_facts_user_key_idx ON public.gee_facts (user_id, key) WHERE deleted_at IS NULL;

-- ── Opportunities and assessments ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.gee_opportunities (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  url            text NOT NULL CHECK (length(url) <= 2000),
  url_key        text NOT NULL CHECK (length(url_key) <= 2000),   -- url without query/hash, lower-cased host
  name           text NOT NULL CHECK (length(name) <= 300),
  organisation   text CHECK (length(organisation) <= 300),
  deadline       date,
  amount_text    text CHECK (length(amount_text) <= 200),
  requirements   jsonb NOT NULL DEFAULT '{}'::jsonb,               -- criteria + documents + accepts_links (extracted)
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  UNIQUE (user_id, url_key)
);
CREATE INDEX IF NOT EXISTS gee_opportunities_user_idx ON public.gee_opportunities (user_id, updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.gee_assessments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opportunity_id  uuid NOT NULL REFERENCES public.gee_opportunities(id) ON DELETE CASCADE,
  result          jsonb NOT NULL,
  eligibility     text NOT NULL CHECK (eligibility IN ('eligible', 'not_eligible', 'unclear')),
  fit_score       integer CHECK (fit_score BETWEEN 0 AND 100),
  confidence      text NOT NULL CHECK (confidence IN ('low', 'medium', 'high')),
  model           text,
  prompt_version  text NOT NULL,
  facts_hash      text NOT NULL,                                   -- which Vault state it was made from
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gee_assessments_opp_idx ON public.gee_assessments (opportunity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gee_assessments_user_idx ON public.gee_assessments (user_id, created_at DESC);

-- ── Applications (tracking) ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.gee_applications (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opportunity_id        uuid REFERENCES public.gee_opportunities(id) ON DELETE SET NULL,
  name                  text NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
  organisation          text CHECK (length(organisation) <= 300),
  url                   text CHECK (length(url) <= 2000),
  deadline              date,
  status                text NOT NULL DEFAULT 'discovered' CHECK (status IN (
                          'discovered', 'analysing', 'eligible', 'not_eligible', 'considering', 'in_progress',
                          'awaiting_documents', 'submitted', 'successful', 'unsuccessful', 'withdrawn')),
  eligibility           text CHECK (eligibility IN ('eligible', 'not_eligible', 'unclear')),
  fit_score             integer CHECK (fit_score BETWEEN 0 AND 100),
  documents_selected    jsonb NOT NULL DEFAULT '[]'::jsonb,
  missing_requirements  jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes                 text CHECK (length(notes) <= 4000),
  submitted_at          timestamptz,
  submission_source     text CHECK (submission_source IN ('founder_confirmed')),
  last_activity_at      timestamptz NOT NULL DEFAULT now(),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  deleted_at            timestamptz,
  -- "submitted" is recorded only when the founder confirms it
  CONSTRAINT gee_applications_submission_chk CHECK (
    (submitted_at IS NULL AND submission_source IS NULL) OR (submitted_at IS NOT NULL AND submission_source IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS gee_applications_user_idx ON public.gee_applications (user_id, last_activity_at DESC) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS gee_applications_opp_uniq ON public.gee_applications (user_id, opportunity_id)
  WHERE opportunity_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.gee_questions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id  uuid NOT NULL REFERENCES public.gee_applications(id) ON DELETE CASCADE,
  question        text NOT NULL CHECK (length(question) BETWEEN 1 AND 2000),
  question_key    text NOT NULL,                                   -- normalised text, for de-duplication
  category        text NOT NULL,
  char_limit      integer CHECK (char_limit > 0),
  word_limit      integer CHECK (word_limit > 0),
  required        boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id, question_key)
);
CREATE INDEX IF NOT EXISTS gee_questions_user_idx ON public.gee_questions (user_id);

CREATE TABLE IF NOT EXISTS public.gee_answers (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id   uuid REFERENCES public.gee_applications(id) ON DELETE CASCADE,
  question_id      uuid REFERENCES public.gee_questions(id) ON DELETE CASCADE,
  kind             text NOT NULL CHECK (kind IN ('generated', 'reused')),
  answer           text NOT NULL CHECK (length(answer) <= 20000),
  char_count       integer NOT NULL,
  word_count       integer NOT NULL,
  vault_sources    jsonb NOT NULL DEFAULT '[]'::jsonb,
  warnings         jsonb NOT NULL DEFAULT '[]'::jsonb,
  model            text,
  prompt_version   text,
  inserted_at      timestamptz,                                    -- founder put it in the page
  inserted_matched boolean,                                        -- the page held exactly this text afterwards
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gee_answers_app_idx ON public.gee_answers (application_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gee_answers_user_idx ON public.gee_answers (user_id, created_at DESC);

-- ── Memory: answers the founder approved ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.gee_memory (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id   uuid REFERENCES public.gee_applications(id) ON DELETE SET NULL,
  question         text NOT NULL CHECK (length(question) BETWEEN 1 AND 2000),
  answer           text NOT NULL CHECK (length(answer) BETWEEN 1 AND 20000),
  category         text NOT NULL,
  fact_keys        text[] NOT NULL DEFAULT '{}',                   -- facts the answer relied on
  facts_hash       text NOT NULL,                                  -- their values when approved
  tsv              tsvector GENERATED ALWAYS AS (to_tsvector('english', question || ' ' || answer)) STORED,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz
);
CREATE INDEX IF NOT EXISTS gee_memory_user_idx ON public.gee_memory (user_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS gee_memory_tsv_idx ON public.gee_memory USING gin (tsv);

-- ── Usage, audit, idempotency ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.gee_usage (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation       text NOT NULL,
  units           integer NOT NULL DEFAULT 0,
  pass_id         uuid REFERENCES public.billing_passes(id) ON DELETE SET NULL,
  model           text,
  prompt_version  text,
  tokens_in_est   integer,
  tokens_out_est  integer,
  latency_ms      integer,
  status          text NOT NULL CHECK (status IN ('ok', 'failed', 'refunded')),
  request_id      text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gee_usage_user_idx ON public.gee_usage (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.gee_audit_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  action       text NOT NULL,
  target_type  text,
  target_id    text,
  meta         jsonb NOT NULL DEFAULT '{}'::jsonb,                 -- ids and counts only, never page or document text
  request_id   text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gee_audit_user_idx ON public.gee_audit_log (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.gee_idempotency (
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key         text NOT NULL CHECK (length(key) BETWEEN 8 AND 100),
  route       text NOT NULL,
  status      integer NOT NULL,
  response    jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

-- ── updated_at ───────────────────────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['gee_facts', 'gee_opportunities', 'gee_applications', 'gee_memory'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_updated ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER %I_updated BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()', t, t);
  END LOOP;
END $$;

-- ── Access: read own rows, never write ───────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['gee_sessions', 'gee_facts', 'gee_opportunities', 'gee_assessments', 'gee_applications',
                           'gee_questions', 'gee_answers', 'gee_memory', 'gee_usage', 'gee_audit_log', 'gee_idempotency'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own rows" ON public.%I', t);
    IF t <> 'gee_idempotency' THEN
      EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
      EXECUTE format('CREATE POLICY "Own rows" ON public.%I FOR SELECT TO authenticated USING (user_id = auth.uid())', t);
    END IF;
  END LOOP;
END $$;

-- ── Billing: Gee draws on the "gee" allowance of a pass ──────────────────────
CREATE OR REPLACE FUNCTION public.billing_unit(_feature text) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path = public AS $$
  SELECT CASE _feature
    WHEN 'deck_doctor' THEN 'deck'
    WHEN 'simulation' THEN 'meeting'
    WHEN 'deal_review' THEN 'termsheet'
    WHEN 'deal_practice' THEN 'practice'
    WHEN 'founder_dna' THEN 'dna'
    WHEN 'agent0' THEN 'dna'
    WHEN 'investor' THEN 'investor'
    WHEN 'gee_analyse' THEN 'gee'
    WHEN 'gee_answer' THEN 'gee'
    ELSE NULL END
$$;

/** Everything Gee needs to decide access for one user, in one call. */
CREATE OR REPLACE FUNCTION public.gee_account_state(_user uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  u record; best record; any_pass boolean; any_active boolean; last_end timestamptz;
BEGIN
  SELECT id, email, banned_until, deleted_at INTO u FROM auth.users WHERE id = _user;
  IF NOT FOUND THEN RETURN jsonb_build_object('exists', false); END IF;

  SELECT EXISTS (SELECT 1 FROM public.billing_passes WHERE user_id = _user) INTO any_pass;
  SELECT EXISTS (SELECT 1 FROM public.billing_passes WHERE user_id = _user AND now() >= starts_at AND now() < ends_at) INTO any_active;
  SELECT max(ends_at) INTO last_end FROM public.billing_passes WHERE user_id = _user AND ends_at <= now()
     AND COALESCE((allowances->>'gee')::int, 0) > 0;

  -- the active pass with Gee uses left that ends soonest; else the active Gee pass with none left
  SELECT p.id, p.product_id, pr.name AS product_name, p.ends_at,
         COALESCE((p.allowances->>'gee')::int, 0) AS allowance, COALESCE((p.used->>'gee')::int, 0) AS used
    INTO best
    FROM public.billing_passes p LEFT JOIN public.billing_products pr ON pr.id = p.product_id
   WHERE p.user_id = _user AND now() >= p.starts_at AND now() < p.ends_at
     AND COALESCE((p.allowances->>'gee')::int, 0) > 0
   ORDER BY (COALESCE((p.allowances->>'gee')::int, 0) > COALESCE((p.used->>'gee')::int, 0)) DESC, p.ends_at
   LIMIT 1;

  RETURN jsonb_build_object(
    'exists', true,
    'suspended', (u.banned_until IS NOT NULL AND u.banned_until > now()) OR u.deleted_at IS NOT NULL,
    'has_any_pass', any_pass,
    'has_active_pass', any_active,
    'gee_pass', CASE WHEN best.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', best.id, 'product_id', best.product_id, 'product_name', best.product_name, 'ends_at', best.ends_at,
        'allowance', best.allowance, 'used', best.used,
        'remaining', (SELECT COALESCE(sum(greatest(COALESCE((allowances->>'gee')::int, 0) - COALESCE((used->>'gee')::int, 0), 0)), 0)
                        FROM public.billing_passes WHERE user_id = _user AND now() >= starts_at AND now() < ends_at)) END,
    'last_gee_pass_ended_at', last_end
  );
END $$;

/** Takes one Gee use from the pass that ends soonest. Never falls back to old credits. */
CREATE OR REPLACE FUNCTION public.gee_take(_user uuid, _feature text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid;
BEGIN
  IF public.billing_unit(_feature) IS DISTINCT FROM 'gee' THEN RAISE EXCEPTION 'not a Gee feature: %', _feature; END IF;
  pid := public.billing_take(_user, 'gee');
  IF pid IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'no_allowance'); END IF;
  INSERT INTO public.billing_usage (user_id, feature, unit, pass_id) VALUES (_user, _feature, 'gee', pid);
  RETURN jsonb_build_object('ok', true, 'pass_id', pid);
END $$;

/** Full-text search over one founder's own document pages (latest version of each file). */
CREATE OR REPLACE FUNCTION public.gee_search_pages(_user uuid, _q text, _limit integer DEFAULT 6)
RETURNS TABLE (file_id uuid, title text, page_no integer, snippet text, rank real)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH q AS (SELECT websearch_to_tsquery('english', left(coalesce(_q, ''), 500)) AS tq)
  SELECT f.id, COALESCE(f.display_name, f.filename), p.page_no,
         left(regexp_replace(p.text, '\s+', ' ', 'g'), 1200), ts_rank(p.tsv, q.tq)
    FROM q, public.vault_file_pages p
    JOIN public.vault_files f ON f.id = p.file_id
   WHERE f.user_id = _user
     AND p.version = COALESCE((SELECT max(v.version) FROM public.vault_file_pages v WHERE v.file_id = p.file_id), p.version)
     AND p.tsv @@ q.tq
   ORDER BY ts_rank(p.tsv, q.tq) DESC
   LIMIT least(greatest(_limit, 1), 12)
$$;

/** Retention: idempotency records 1 day; ended extension sign-ins 90 days;
    usage and audit rows 13 months (a year of history plus a month). The founder's
    own applications, answers, memory and facts stay until they delete them or the
    account. Runs nightly (gee-retention-nightly). Returns rows removed. */
CREATE OR REPLACE FUNCTION public.gee_purge_idempotency() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; total integer := 0;
BEGIN
  DELETE FROM public.gee_idempotency WHERE created_at < now() - interval '1 day';
  GET DIAGNOSTICS n = ROW_COUNT; total := total + n;
  DELETE FROM public.gee_sessions WHERE revoked_at IS NOT NULL AND revoked_at < now() - interval '90 days';
  GET DIAGNOSTICS n = ROW_COUNT; total := total + n;
  DELETE FROM public.gee_usage WHERE created_at < now() - interval '13 months';
  GET DIAGNOSTICS n = ROW_COUNT; total := total + n;
  DELETE FROM public.gee_audit_log WHERE created_at < now() - interval '13 months';
  GET DIAGNOSTICS n = ROW_COUNT; total := total + n;
  RETURN total;
END $$;

REVOKE ALL ON FUNCTION public.gee_account_state(uuid), public.gee_take(uuid, text),
  public.gee_search_pages(uuid, text, integer), public.gee_purge_idempotency() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gee_account_state(uuid), public.gee_take(uuid, text),
  public.gee_search_pages(uuid, text, integer), public.gee_purge_idempotency() TO service_role;

DO $$
BEGIN
  PERFORM cron.unschedule('gee-retention-nightly') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'gee-retention-nightly');
  PERFORM cron.schedule('gee-retention-nightly', '37 0 * * *', 'SELECT public.gee_purge_idempotency()');
END $$;
