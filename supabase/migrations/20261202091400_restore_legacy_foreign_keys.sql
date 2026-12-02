-- ─────────────────────────────────────────────────────────────────────────────
-- Restore the foreign keys the carried-over app tables had in the old project.
-- 20261201091000_legacy_app_tables recreated the tables without them, so the
-- REST API couldn't embed related rows (e.g. advisor_requests → advisor_messages /
-- advisor_deliverables returned 400 PGRST200 and the advisor pages failed).
-- Added NOT VALID (enforced for new rows), then validated where existing data allows.
-- articles.deal_id → deals is left out: deals has a new layout in this project.
-- ─────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admin_audit_log_admin_id_fkey' AND conrelid = 'public.admin_audit_log'::regclass) THEN
    ALTER TABLE public.admin_audit_log ADD CONSTRAINT admin_audit_log_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE SET NULL NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.admin_audit_log VALIDATE CONSTRAINT admin_audit_log_admin_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'admin_audit_log', 'admin_audit_log_admin_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'advisor_deliverables_request_id_fkey' AND conrelid = 'public.advisor_deliverables'::regclass) THEN
    ALTER TABLE public.advisor_deliverables ADD CONSTRAINT advisor_deliverables_request_id_fkey FOREIGN KEY (request_id) REFERENCES advisor_requests(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.advisor_deliverables VALIDATE CONSTRAINT advisor_deliverables_request_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'advisor_deliverables', 'advisor_deliverables_request_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'advisor_messages_request_id_fkey' AND conrelid = 'public.advisor_messages'::regclass) THEN
    ALTER TABLE public.advisor_messages ADD CONSTRAINT advisor_messages_request_id_fkey FOREIGN KEY (request_id) REFERENCES advisor_requests(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.advisor_messages VALIDATE CONSTRAINT advisor_messages_request_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'advisor_messages', 'advisor_messages_request_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'advisor_messages_sender_id_fkey' AND conrelid = 'public.advisor_messages'::regclass) THEN
    ALTER TABLE public.advisor_messages ADD CONSTRAINT advisor_messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.advisor_messages VALIDATE CONSTRAINT advisor_messages_sender_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'advisor_messages', 'advisor_messages_sender_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'advisor_profiles_user_id_fkey' AND conrelid = 'public.advisor_profiles'::regclass) THEN
    ALTER TABLE public.advisor_profiles ADD CONSTRAINT advisor_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.advisor_profiles VALIDATE CONSTRAINT advisor_profiles_user_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'advisor_profiles', 'advisor_profiles_user_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'advisor_requests_founder_id_fkey' AND conrelid = 'public.advisor_requests'::regclass) THEN
    ALTER TABLE public.advisor_requests ADD CONSTRAINT advisor_requests_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES founder_profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.advisor_requests VALIDATE CONSTRAINT advisor_requests_founder_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'advisor_requests', 'advisor_requests_founder_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'advisor_reviews_founder_id_fkey' AND conrelid = 'public.advisor_reviews'::regclass) THEN
    ALTER TABLE public.advisor_reviews ADD CONSTRAINT advisor_reviews_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES founder_profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.advisor_reviews VALIDATE CONSTRAINT advisor_reviews_founder_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'advisor_reviews', 'advisor_reviews_founder_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'advisor_reviews_request_id_fkey' AND conrelid = 'public.advisor_reviews'::regclass) THEN
    ALTER TABLE public.advisor_reviews ADD CONSTRAINT advisor_reviews_request_id_fkey FOREIGN KEY (request_id) REFERENCES advisor_requests(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.advisor_reviews VALIDATE CONSTRAINT advisor_reviews_request_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'advisor_reviews', 'advisor_reviews_request_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'advisor_transactions_request_id_fkey' AND conrelid = 'public.advisor_transactions'::regclass) THEN
    ALTER TABLE public.advisor_transactions ADD CONSTRAINT advisor_transactions_request_id_fkey FOREIGN KEY (request_id) REFERENCES advisor_requests(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.advisor_transactions VALIDATE CONSTRAINT advisor_transactions_request_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'advisor_transactions', 'advisor_transactions_request_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent0_answers_session_id_fkey' AND conrelid = 'public.agent0_answers'::regclass) THEN
    ALTER TABLE public.agent0_answers ADD CONSTRAINT agent0_answers_session_id_fkey FOREIGN KEY (session_id) REFERENCES agent0_sessions(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.agent0_answers VALIDATE CONSTRAINT agent0_answers_session_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'agent0_answers', 'agent0_answers_session_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent0_reports_session_id_fkey' AND conrelid = 'public.agent0_reports'::regclass) THEN
    ALTER TABLE public.agent0_reports ADD CONSTRAINT agent0_reports_session_id_fkey FOREIGN KEY (session_id) REFERENCES agent0_sessions(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.agent0_reports VALIDATE CONSTRAINT agent0_reports_session_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'agent0_reports', 'agent0_reports_session_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent0_sessions_user_id_fkey' AND conrelid = 'public.agent0_sessions'::regclass) THEN
    ALTER TABLE public.agent0_sessions ADD CONSTRAINT agent0_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.agent0_sessions VALIDATE CONSTRAINT agent0_sessions_user_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'agent0_sessions', 'agent0_sessions_user_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'articles_posted_by_user_id_fkey' AND conrelid = 'public.articles'::regclass) THEN
    ALTER TABLE public.articles ADD CONSTRAINT articles_posted_by_user_id_fkey FOREIGN KEY (posted_by_user_id) REFERENCES users(id) ON DELETE SET NULL NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.articles VALIDATE CONSTRAINT articles_posted_by_user_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'articles', 'articles_posted_by_user_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'credit_transactions_user_id_fkey' AND conrelid = 'public.credit_transactions'::regclass) THEN
    ALTER TABLE public.credit_transactions ADD CONSTRAINT credit_transactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.credit_transactions VALIDATE CONSTRAINT credit_transactions_user_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'credit_transactions', 'credit_transactions_user_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_custom_stages_founder_id_fkey' AND conrelid = 'public.crm_custom_stages'::regclass) THEN
    ALTER TABLE public.crm_custom_stages ADD CONSTRAINT crm_custom_stages_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES founder_profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.crm_custom_stages VALIDATE CONSTRAINT crm_custom_stages_founder_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'crm_custom_stages', 'crm_custom_stages_founder_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_investor_entries_founder_id_fkey' AND conrelid = 'public.crm_investor_entries'::regclass) THEN
    ALTER TABLE public.crm_investor_entries ADD CONSTRAINT crm_investor_entries_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES founder_profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.crm_investor_entries VALIDATE CONSTRAINT crm_investor_entries_founder_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'crm_investor_entries', 'crm_investor_entries_founder_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deck_build_sessions_founder_id_fkey' AND conrelid = 'public.deck_build_sessions'::regclass) THEN
    ALTER TABLE public.deck_build_sessions ADD CONSTRAINT deck_build_sessions_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES founder_profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.deck_build_sessions VALIDATE CONSTRAINT deck_build_sessions_founder_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'deck_build_sessions', 'deck_build_sessions_founder_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'error_logs_user_id_fkey' AND conrelid = 'public.error_logs'::regclass) THEN
    ALTER TABLE public.error_logs ADD CONSTRAINT error_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.error_logs VALIDATE CONSTRAINT error_logs_user_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'error_logs', 'error_logs_user_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'founder_profiles_user_id_fkey' AND conrelid = 'public.founder_profiles'::regclass) THEN
    ALTER TABLE public.founder_profiles ADD CONSTRAINT founder_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.founder_profiles VALIDATE CONSTRAINT founder_profiles_user_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'founder_profiles', 'founder_profiles_user_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_user_id_fkey' AND conrelid = 'public.notifications'::regclass) THEN
    ALTER TABLE public.notifications ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.notifications VALIDATE CONSTRAINT notifications_user_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'notifications', 'notifications_user_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'prompts_category_id_fkey' AND conrelid = 'public.prompts'::regclass) THEN
    ALTER TABLE public.prompts ADD CONSTRAINT prompts_category_id_fkey FOREIGN KEY (category_id) REFERENCES prompt_categories(id) ON DELETE SET NULL NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.prompts VALIDATE CONSTRAINT prompts_category_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'prompts', 'prompts_category_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'simulation_sessions_founder_id_fkey' AND conrelid = 'public.simulation_sessions'::regclass) THEN
    ALTER TABLE public.simulation_sessions ADD CONSTRAINT simulation_sessions_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES founder_profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.simulation_sessions VALIDATE CONSTRAINT simulation_sessions_founder_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'simulation_sessions', 'simulation_sessions_founder_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_credits_user_id_fkey' AND conrelid = 'public.user_credits'::regclass) THEN
    ALTER TABLE public.user_credits ADD CONSTRAINT user_credits_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.user_credits VALIDATE CONSTRAINT user_credits_user_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'user_credits', 'user_credits_user_id_fkey', SQLERRM;
  END;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vault_files_founder_id_fkey' AND conrelid = 'public.vault_files'::regclass) THEN
    ALTER TABLE public.vault_files ADD CONSTRAINT vault_files_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES founder_profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;
  BEGIN
    ALTER TABLE public.vault_files VALIDATE CONSTRAINT vault_files_founder_id_fkey;
  EXCEPTION WHEN others THEN RAISE NOTICE 'kept NOT VALID: %.%: %', 'vault_files', 'vault_files_founder_id_fkey', SQLERRM;
  END;
END $$;
NOTIFY pgrst, 'reload schema';
