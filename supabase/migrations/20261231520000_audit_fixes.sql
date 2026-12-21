-- ── Audit fixes, December 2026 ───────────────────────────────────────────────
-- §2 CRITICAL  A vault_files / vault_file_versions row's storage_path was user-writable
--   with no check that it stays under the owner's own "{uid}/…" folder. Because the
--   dataroom function signs that path with the service role (bypassing Storage RLS), a
--   signed-in user could point their own row at another founder's object and read it
--   through a data room of their own. A guard trigger now rejects any storage_path (or
--   version path, or founder_id) that isn't the caller's own. See dataroom/index.ts
--   (ownsPath) for the belt-and-braces check, and tests/vault_path_guard_test.sql.
-- D-2  Missing foreign-key indexes on hot/live tables (Supabase perf lint); a few
--   duplicate indexes dropped.
-- D-7  search_path pinned on the small helper functions the security lint flagged.

-- ── §2 vault path guard ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.vault_files_path_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- storage_path, when present, must live under the owner's own folder.
  IF NEW.storage_path IS NOT NULL AND NEW.storage_path <> ''
     AND split_part(NEW.storage_path, '/', 1) <> NEW.user_id::text THEN
    RAISE EXCEPTION 'storage_path must be under the owner''s folder' USING ERRCODE = '42501';
  END IF;
  -- founder_id, when present, must be the owner's own profile.
  IF NEW.founder_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.founder_profiles fp WHERE fp.id = NEW.founder_id AND fp.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'founder_id must be your own profile' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- Runs after vault_files_fill_legacy (alphabetical order) so it sees the filled path.
DROP TRIGGER IF EXISTS vault_files_path_guard ON public.vault_files;
CREATE TRIGGER vault_files_path_guard
  BEFORE INSERT OR UPDATE ON public.vault_files
  FOR EACH ROW EXECUTE FUNCTION public.vault_files_path_guard();

CREATE OR REPLACE FUNCTION public.vault_file_versions_path_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE owner uuid;
BEGIN
  IF NEW.storage_path IS NULL OR NEW.storage_path = '' THEN RETURN NEW; END IF;
  SELECT user_id INTO owner FROM public.vault_files WHERE id = NEW.file_id;
  IF owner IS NULL OR split_part(NEW.storage_path, '/', 1) <> owner::text THEN
    RAISE EXCEPTION 'version storage_path must be under the owner''s folder' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS vault_file_versions_path_guard ON public.vault_file_versions;
CREATE TRIGGER vault_file_versions_path_guard
  BEFORE INSERT OR UPDATE ON public.vault_file_versions
  FOR EACH ROW EXECUTE FUNCTION public.vault_file_versions_path_guard();

-- ── D-2 foreign-key indexes (live / hot tables) ──────────────────────────────
CREATE INDEX IF NOT EXISTS idx_advisor_reviews_founder_id ON public.advisor_reviews (founder_id);
CREATE INDEX IF NOT EXISTS idx_ai_calls_user_id ON public.ai_calls (user_id);
CREATE INDEX IF NOT EXISTS idx_articles_posted_by_user_id ON public.articles (posted_by_user_id);
CREATE INDEX IF NOT EXISTS idx_billing_passes_product_id ON public.billing_passes (product_id);
CREATE INDEX IF NOT EXISTS idx_billing_payments_product_id ON public.billing_payments (product_id);
CREATE INDEX IF NOT EXISTS idx_data_exports_user_id ON public.data_exports (user_id);
CREATE INDEX IF NOT EXISTS idx_dataroom_questions_file_id ON public.dataroom_questions (file_id);
CREATE INDEX IF NOT EXISTS idx_dataroom_room_items_file_id ON public.dataroom_room_items (file_id);
CREATE INDEX IF NOT EXISTS idx_dataroom_shares_file_id ON public.dataroom_shares (file_id);
CREATE INDEX IF NOT EXISTS idx_dataroom_shares_room_id ON public.dataroom_shares (room_id);
CREATE INDEX IF NOT EXISTS idx_dataroom_shares_crm_entry_id ON public.dataroom_shares (crm_entry_id);
CREATE INDEX IF NOT EXISTS idx_deck_reviews_parent_id ON public.deck_reviews (parent_id);
CREATE INDEX IF NOT EXISTS idx_gee_answers_question_id ON public.gee_answers (question_id);
CREATE INDEX IF NOT EXISTS idx_gee_applications_opportunity_id ON public.gee_applications (opportunity_id);
CREATE INDEX IF NOT EXISTS idx_gee_facts_document_id ON public.gee_facts (document_id);
CREATE INDEX IF NOT EXISTS idx_gee_memory_application_id ON public.gee_memory (application_id);
CREATE INDEX IF NOT EXISTS idx_gee_usage_pass_id ON public.gee_usage (pass_id);
CREATE INDEX IF NOT EXISTS idx_group_session_attendees_founder_id ON public.group_session_attendees (founder_id);
CREATE INDEX IF NOT EXISTS idx_history_articles_domain ON public.history_articles (domain);
CREATE INDEX IF NOT EXISTS idx_history_sites_investor_id ON public.history_sites (investor_id);
CREATE INDEX IF NOT EXISTS idx_investor_company_marks_company_id ON public.investor_company_marks (company_id);
CREATE INDEX IF NOT EXISTS idx_investors_claimed_by ON public.investors (claimed_by);
CREATE INDEX IF NOT EXISTS idx_market_questions_answered_by ON public.market_questions (answered_by);
CREATE INDEX IF NOT EXISTS idx_programme_cohorts_investor_id ON public.programme_cohorts (investor_id);
CREATE INDEX IF NOT EXISTS idx_recall_checks_deal_id ON public.recall_checks (deal_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id ON public.referrals (referrer_id);
CREATE INDEX IF NOT EXISTS idx_report_link_downloads_user_id ON public.report_link_downloads (user_id);
CREATE INDEX IF NOT EXISTS idx_report_shares_advisor_id ON public.report_shares (advisor_id);
CREATE INDEX IF NOT EXISTS idx_vault_access_grants_vault_file_id ON public.vault_access_grants (vault_file_id);
CREATE INDEX IF NOT EXISTS idx_vault_access_grants_request_id ON public.vault_access_grants (request_id);
CREATE INDEX IF NOT EXISTS idx_vault_access_grants_granted_by_founder_id ON public.vault_access_grants (granted_by_founder_id);

-- Duplicate indexes (keep one of each identical pair). Only plain, non-constraint ones.
DROP INDEX IF EXISTS public.agent0_reports_session_id_idx;       -- dup of the unique _key
DROP INDEX IF EXISTS public.agent0_answers_session_id_idx;       -- dup of ix_agent0_answers_session_id
DROP INDEX IF EXISTS public.ix_agent0_sessions_email;            -- dup of agent0_sessions_email_idx
DROP INDEX IF EXISTS public.ix_cohort_members_user_id;           -- dup of cohort_members_user_idx
DROP INDEX IF EXISTS public.ix_crm_investor_interactions_entry_id; -- dup of crm_investor_interactions_entry_idx

-- ── D-7 pin search_path on the flagged helper functions ──────────────────────
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = ANY (ARRAY[
      'company_key','current_aal','data_api_key_hash','deal_instrument_kind','deal_role_rank',
      'deal_stage_eff','deal_stage_from_size','investor_agent_notes_times','investor_type_from_name',
      'is_african_country','jsonb_words','market_region_has','market_stage_group','nairobi_month_start',
      'news_sources_touch','person_level','pulse_instrument_group','pulse_size_band','site_domain',
      'test_investor_preset','thesis_kind','thesis_sector_key','thesis_stage_rank','thesis_usable',
      'thesis_words','vehicle_base_name'])
  LOOP
    EXECUTE format('ALTER FUNCTION public.%I(%s) SET search_path = public, extensions', r.proname, r.args);
  END LOOP;
END $$;
