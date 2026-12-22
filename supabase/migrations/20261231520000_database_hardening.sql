-- Database hardening and repeatable data-quality checks.
-- Changes no founder data. Deletes only old job-run history (section 6).
-- Rollback: drop the constraints and triggers named vault_*_owner, the data_quality_* objects and the
-- user foreign keys named *_user_fk; the grants, indexes and function come back from the migrations that made them.

-- ── 1. A file row can only point into its owner's own folder ─────────────────
-- Declarative, so it holds for every role, including the server.
ALTER TABLE public.vault_files DROP CONSTRAINT IF EXISTS vault_files_path_owner;
ALTER TABLE public.vault_files ADD CONSTRAINT vault_files_path_owner CHECK (
  coalesce(storage_path, '') = ''
  OR (user_id IS NOT NULL AND split_part(storage_path, '/', 1) = user_id::text AND storage_path !~ '(^|/)\.\.?(/|$)'));

CREATE OR REPLACE FUNCTION public.vault_child_path_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p text := to_jsonb(NEW) ->> TG_ARGV[0]; owner uuid;
BEGIN
  IF coalesce(p, '') = '' THEN RETURN NEW; END IF;
  SELECT user_id INTO owner FROM public.vault_files WHERE id = NEW.file_id;
  IF owner IS NULL OR split_part(p, '/', 1) <> owner::text OR p ~ '(^|/)\.\.?(/|$)' THEN
    RAISE EXCEPTION 'File path does not belong to this document' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.vault_child_path_owner() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS vault_versions_path_owner ON public.vault_file_versions;
CREATE TRIGGER vault_versions_path_owner BEFORE INSERT OR UPDATE ON public.vault_file_versions
  FOR EACH ROW EXECUTE FUNCTION public.vault_child_path_owner('storage_path');
DROP TRIGGER IF EXISTS vault_pages_path_owner ON public.vault_file_pages;
CREATE TRIGGER vault_pages_path_owner BEFORE INSERT OR UPDATE OF voice_path, file_id ON public.vault_file_pages
  FOR EACH ROW EXECUTE FUNCTION public.vault_child_path_owner('voice_path');

-- ── 2. Least privilege ───────────────────────────────────────────────────────
-- Row-level security never applies to TRUNCATE, and no policy lets a visitor write.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE INSERT, UPDATE, DELETE ON TABLES FROM anon;
-- New functions are closed to visitors until a migration grants them.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;

DO $$ DECLARE f record; BEGIN
  -- trigger functions are never called directly; the rest are for signed-in people
  FOR f IN SELECT p.oid::regprocedure AS sig, p.prorettype IN ('trigger'::regtype, 'event_trigger'::regtype) AS trg
             FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
              AND (p.prorettype IN ('trigger'::regtype, 'event_trigger'::regtype)
                   OR p.proname IN ('admin_email_log', 'advisor_file_access', 'advisor_messages_mark_read'))
              AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    IF f.trg THEN EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', f.sig);
    ELSE EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f.sig); END IF;
  END LOOP;
END $$;

-- ── 3. Personal rows go when the account goes ────────────────────────────────
-- NOT VALID: new rows are checked and deletes cascade now; old rows are left alone and
-- show up in the data-quality checks until someone decides about them.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['vault_files', 'vault_identity', 'dataroom_rooms', 'dataroom_shares', 'dataroom_answer_bank',
    'dataroom_insights', 'dataroom_updates', 'dataroom_verifications', 'crm_investors', 'crm_stages', 'founder_icp',
    'readiness_history', 'simulation_sessions', 'simulation_reports', 'pitch_sessions', 'pitch_reports'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = t || '_user_fk') THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID', t, t || '_user_fk');
    END IF;
  END LOOP;
END $$;

-- Every foreign key whose rows are clean becomes a proven one; the others stay and are reported.
DO $$ DECLARE k record; BEGIN
  FOR k IN SELECT conrelid::regclass AS t, conname FROM pg_constraint
            WHERE contype = 'f' AND NOT convalidated AND connamespace = 'public'::regnamespace LOOP
    BEGIN EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', k.t, k.conname);
    EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'left unvalidated: %.%', k.t, k.conname; END;
  END LOOP;
END $$;

-- ── 4. Exact copies of another index ─────────────────────────────────────────
DROP INDEX IF EXISTS public.ix_agent0_answers_session_id, public.agent0_reports_session_id_idx, public.ix_agent0_sessions_email,
  public.idx_referral_codes_code, public.credit_transactions_paystack_reference_key, public.ix_cohort_members_user_id,
  public.ix_crm_investor_interactions_entry_id, public.ix_crm_outreach_templates_founder_id, public.ix_user_sessions_session_token;

-- ── 5. Picking the next sites to crawl: one count per table, not one per row ──
CREATE OR REPLACE FUNCTION public.graph_claim_crawl(_n integer DEFAULT 6)
RETURNS TABLE(entity_type text, entity_id uuid, name text, website text, depth integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH investor_domains AS MATERIALIZED (
    SELECT i.domain FROM public.investors i WHERE i.domain IS NOT NULL GROUP BY i.domain HAVING count(*) <= 2
  ), company_domains AS MATERIALIZED (
    SELECT c.domain FROM public.companies c WHERE c.domain IS NOT NULL GROUP BY c.domain HAVING count(*) <= 2
  ), candidates AS (
    SELECT 'investor'::text t, i.id, i.name, i.website, i.graph_depth d,
           (i.profile_depth = 'full') curated, s.last_crawled_at
    FROM public.investors i
    JOIN investor_domains u ON u.domain = i.domain
    LEFT JOIN public.graph_crawl_state s ON s.entity_type = 'investor' AND s.entity_id = i.id
    WHERE i.domain ~ '\.'
      AND i.investor_type NOT IN ('cdfi', 'credit_union', 'loan_fund', 'bank')
      AND (s.entity_id IS NULL OR (s.leased_until IS NULL OR s.leased_until < now()) AND coalesce(s.next_due_at, now()) <= now())
    UNION ALL
    SELECT 'company', c.id, c.name, c.website, c.graph_depth,
           (c.profile_depth = 'full'), s.last_crawled_at
    FROM public.companies c
    JOIN company_domains u ON u.domain = c.domain
    LEFT JOIN public.graph_crawl_state s ON s.entity_type = 'company' AND s.entity_id = c.id
    WHERE c.domain ~ '\.'
      AND (s.entity_id IS NULL OR (s.leased_until IS NULL OR s.leased_until < now()) AND coalesce(s.next_due_at, now()) <= now())
  ), picked AS (
    SELECT * FROM candidates
    ORDER BY (last_crawled_at IS NULL) DESC, curated DESC, coalesce(d, 99), (t = 'investor') DESC, random()
    LIMIT greatest(1, least(_n, 50))
  ), leased AS (
    INSERT INTO public.graph_crawl_state AS gs (entity_type, entity_id, status, leased_until, attempts)
    SELECT p.t, p.id, 'running', now() + interval '10 minutes', 1 FROM picked p
    ON CONFLICT (entity_type, entity_id) DO UPDATE SET status = 'running', leased_until = now() + interval '10 minutes',
      attempts = gs.attempts + 1
    RETURNING gs.entity_type, gs.entity_id
  )
  SELECT p.t, p.id, p.name, p.website, p.d FROM picked p JOIN leased l ON l.entity_type = p.t AND l.entity_id = p.id;
END $function$;

-- ── 6. Keep two weeks of job-run history ─────────────────────────────────────
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('job-history-prune', '11 0 * * *',
      $c$DELETE FROM cron.job_run_details WHERE start_time < now() - interval '14 days'$c$);
  END IF;
END $$;

-- ── 7. Data-quality checks ───────────────────────────────────────────────────
-- data_quality_checks() only reads and can be run at any time. run_data_quality() stores the result
-- each night; a critical failure also goes to error_logs, which the morning admin email reports.
CREATE TABLE IF NOT EXISTS public.data_quality_results (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_at    timestamptz NOT NULL DEFAULT now(),
  check_key text NOT NULL,
  area      text NOT NULL,
  severity  text NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  what      text NOT NULL,
  bad_rows  bigint NOT NULL CHECK (bad_rows >= 0),
  UNIQUE (check_key, run_at)
);
ALTER TABLE public.data_quality_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_quality_results FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.data_quality_checks()
RETURNS TABLE (check_key text, area text, severity text, what text, bad_rows bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE k record; n bigint;
BEGIN
  -- security
  RETURN QUERY SELECT 'rls_off', 'security', 'critical', 'tables without row-level security', count(*)
    FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity;
  RETURN QUERY SELECT 'open_write_policy', 'security', 'critical', 'write policies that let everyone through', count(*)
    FROM pg_policies p WHERE p.schemaname = 'public' AND p.cmd <> 'SELECT' AND (p.qual = 'true' OR p.with_check = 'true');
  RETURN QUERY SELECT 'visitor_can_write', 'security', 'critical', 'tables a visitor holds a write privilege on', count(*)
    FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
     AND has_table_privilege('anon', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE');
  RETURN QUERY SELECT 'definer_no_search_path', 'security', 'critical', 'SECURITY DEFINER functions without a fixed search_path', count(*)
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
     AND NOT coalesce(array_to_string(p.proconfig, ',') LIKE '%search_path=%', false);
  RETURN QUERY SELECT 'file_path_owner', 'security', 'critical', 'vault files stored outside their owner''s folder', count(*)
    FROM vault_files v WHERE coalesce(v.storage_path, '') <> '' AND split_part(v.storage_path, '/', 1) IS DISTINCT FROM v.user_id::text;
  -- accounts
  RETURN QUERY SELECT 'account_no_profile', 'accounts', 'critical', 'accounts without a profile', count(*)
    FROM auth.users u WHERE NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = u.id);
  RETURN QUERY SELECT 'account_no_role', 'accounts', 'critical', 'accounts without a role', count(*)
    FROM auth.users u WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id);
  RETURN QUERY SELECT 'account_duplicate_email', 'accounts', 'critical', 'email addresses used by more than one account', count(*)
    FROM (SELECT 1 FROM auth.users u WHERE u.email IS NOT NULL GROUP BY lower(u.email) HAVING count(*) > 1) x;
  RETURN QUERY SELECT 'founder_no_profile', 'accounts', 'medium', 'founders without a founder profile', count(*)
    FROM user_roles r WHERE r.role = 'founder' AND NOT EXISTS (SELECT 1 FROM founder_profiles f WHERE f.user_id = r.user_id);
  RETURN QUERY SELECT 'person_without_account', 'accounts', 'high', 'rows in the old users table with no account', count(*)
    FROM users u WHERE NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id = u.id);
  RETURN QUERY SELECT 'founder_profile_no_account', 'accounts', 'high', 'founder profiles with no account', count(*)
    FROM founder_profiles f WHERE NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id = f.user_id);
  -- payments
  RETURN QUERY SELECT 'payment_state', 'payments', 'critical', 'paid without a payment date, or a negative amount', count(*)
    FROM billing_payments b WHERE (b.status = 'success' AND b.paid_at IS NULL) OR b.amount_kes < 0;
  -- files
  RETURN QUERY SELECT 'file_missing', 'files', 'high', 'vault files whose stored file is gone', count(*)
    FROM vault_files v WHERE coalesce(v.storage_path, '') <> ''
     AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'vault' AND o.name = v.storage_path);
  RETURN QUERY SELECT 'file_no_owner', 'files', 'high', 'stored vault files whose owner has no account', count(*)
    FROM storage.objects o WHERE o.bucket_id = 'vault' AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id::text = split_part(o.name, '/', 1));
  -- market data
  RETURN QUERY SELECT 'deal_no_source', 'market', 'medium', 'published rounds without a source link', count(*)
    FROM deals d WHERE d.status = 'published' AND coalesce(d.source_url, '') = '';
  RETURN QUERY SELECT 'deal_amount', 'market', 'high', 'published rounds with an amount of zero or less', count(*)
    FROM deals d WHERE d.status = 'published' AND d.amount_usd <= 0;
  RETURN QUERY SELECT 'deal_date', 'market', 'high', 'rounds dated in the future or before 2000', count(*)
    FROM deals d WHERE d.date_announced > current_date + 1 OR d.date_announced < DATE '2000-01-01';
  RETURN QUERY SELECT 'deal_currency', 'market', 'medium', 'rounds with an amount but no three-letter currency', count(*)
    FROM deals d WHERE d.amount_original IS NOT NULL AND (d.currency IS NULL OR d.currency !~ '^[A-Z]{3}$');
  RETURN QUERY SELECT 'deal_duplicate', 'market', 'high', 'same company, month and amount published twice', count(*)
    FROM (SELECT 1 FROM deals d WHERE d.status = 'published' AND d.amount_usd IS NOT NULL
           GROUP BY d.company_id, date_trunc('month', d.date_announced), d.amount_usd HAVING count(*) > 1) x;
  RETURN QUERY SELECT 'company_duplicate', 'market', 'medium', 'websites shared by more than one company', count(*)
    FROM (SELECT 1 FROM companies c WHERE c.domain IS NOT NULL GROUP BY c.domain HAVING count(*) > 1) x;
  RETURN QUERY SELECT 'investor_duplicate', 'market', 'medium', 'names shared by more than one investor', count(*)
    FROM (SELECT 1 FROM investors i GROUP BY i.name_norm HAVING count(*) > 1) x;
  RETURN QUERY SELECT 'company_country', 'market', 'medium', 'companies whose country is not in the country list', count(*)
    FROM companies c WHERE c.hq_country IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ref_countries r WHERE r.iso2 = c.hq_country);
  RETURN QUERY SELECT 'company_founded', 'market', 'low', 'companies with an impossible founding year', count(*)
    FROM companies c WHERE c.founded_year NOT BETWEEN 1850 AND extract(year FROM current_date)::int;
  RETURN QUERY SELECT 'investor_cheque', 'market', 'medium', 'investors whose smallest cheque is above their largest', count(*)
    FROM investors i WHERE i.ticket_min_usd > i.ticket_max_usd OR i.ticket_min_usd < 0;
  RETURN QUERY SELECT 'contact_email', 'market', 'medium', 'investor contacts with an invalid email', count(*)
    FROM investor_contacts c WHERE c.email IS NOT NULL AND c.email !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$';
  -- funding calls
  RETURN QUERY SELECT 'call_expired', 'calls', 'medium', 'funding calls still open two days after the deadline', count(*)
    FROM opportunities o WHERE o.status = 'open' AND o.deadline < current_date - 2;
  RETURN QUERY SELECT 'call_duplicate', 'calls', 'medium', 'live funding calls with the same apply link', count(*)
    FROM (SELECT 1 FROM opportunities o WHERE o.status IN ('open', 'upcoming') AND coalesce(o.application_url, '') <> ''
           GROUP BY lower(o.application_url) HAVING count(*) > 1) x;
  -- links to rows that aren't there: only keys not yet proven need counting
  FOR k IN SELECT c.conname::text AS con, c.conrelid::regclass AS t, c.confrelid::regclass AS r, a.attname AS a, b.attname AS b
             FROM pg_constraint c
             JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
             JOIN pg_attribute b ON b.attrelid = c.confrelid AND b.attnum = c.confkey[1]
            WHERE c.contype = 'f' AND NOT c.convalidated AND cardinality(c.conkey) = 1 AND c.connamespace = 'public'::regnamespace LOOP
    EXECUTE format('SELECT count(*) FROM %s x WHERE x.%I IS NOT NULL AND NOT EXISTS (SELECT 1 FROM %s y WHERE y.%I = x.%I)', k.t, k.a, k.r, k.b, k.a) INTO n;
    RETURN QUERY SELECT 'orphan:' || k.con, 'links', 'high', format('%s.%s points at a missing %s row', k.t, k.a, k.r), n;
  END LOOP;
  -- links the database can't enforce because the target table depends on another column
  RETURN QUERY SELECT 'orphan:graph_entities', 'links', 'medium', 'aliases, ids and crawl rows for a company or investor that is gone',
    (SELECT count(*) FROM (SELECT x.entity_id FROM entity_aliases x UNION ALL SELECT x.entity_id FROM entity_external_ids x UNION ALL SELECT x.entity_id FROM graph_crawl_state x) e
      WHERE NOT EXISTS (SELECT 1 FROM investors i WHERE i.id = e.entity_id) AND NOT EXISTS (SELECT 1 FROM companies c WHERE c.id = e.entity_id));
END $$;

CREATE OR REPLACE FUNCTION public.run_data_quality()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE at_ timestamptz := clock_timestamp(); bad integer;
BEGIN
  INSERT INTO data_quality_results (run_at, check_key, area, severity, what, bad_rows)
  SELECT at_, c.check_key, c.area, c.severity, c.what, c.bad_rows FROM data_quality_checks() c;
  INSERT INTO error_logs (id, feature, message, resolved, created_at)
  SELECT gen_random_uuid(), 'data-quality', r.what || ': ' || r.bad_rows, false, now()
    FROM data_quality_results r WHERE r.run_at = at_ AND r.severity = 'critical' AND r.bad_rows > 0;
  GET DIAGNOSTICS bad = ROW_COUNT;
  DELETE FROM data_quality_results r WHERE r.run_at < now() - interval '180 days';
  RETURN bad;
END $$;

-- The latest run, with the run before it, for admins.
CREATE OR REPLACE FUNCTION public.admin_data_quality_checks()
RETURNS TABLE (check_key text, area text, severity text, what text, bad_rows bigint, previous bigint, run_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  WITH runs AS (SELECT DISTINCT r.run_at AS ra FROM data_quality_results r ORDER BY 1 DESC LIMIT 2)
  SELECT r.check_key, r.area, r.severity, r.what, r.bad_rows,
         (SELECT p.bad_rows FROM data_quality_results p WHERE p.check_key = r.check_key AND p.run_at = (SELECT min(ra) FROM runs) AND p.run_at < r.run_at), r.run_at
    FROM data_quality_results r WHERE r.run_at = (SELECT max(ra) FROM runs)
   ORDER BY r.bad_rows = 0, array_position(ARRAY['critical', 'high', 'medium', 'low'], r.severity), r.check_key;
END $$;

REVOKE ALL ON FUNCTION public.data_quality_checks(), public.run_data_quality(), public.admin_data_quality_checks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.data_quality_checks(), public.run_data_quality() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_data_quality_checks() TO authenticated, service_role;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('data-quality-nightly', '31 3 * * *', 'SELECT public.run_data_quality()');
  END IF;
END $$;
