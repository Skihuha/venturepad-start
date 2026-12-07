-- ── Platform hardening (from the security and performance advisors) ──────────
-- 1. Pin search_path on the functions that didn't set one, so a caller's search_path
--    can't change which tables or functions they resolve to. They only use public objects.
ALTER FUNCTION public.graph_domain(text) SET search_path = public;
ALTER FUNCTION public.graph_evidence_label(text, text) SET search_path = public;
ALTER FUNCTION public.graph_mark_people() SET search_path = public;
ALTER FUNCTION public.articles_tags_array() SET search_path = public;
ALTER FUNCTION public.billing_unit(text) SET search_path = public;

-- 2. Index the foreign keys used for per-user lookups and row-level security checks.
--    The tables are small today; these keep those lookups fast as they grow.
CREATE INDEX IF NOT EXISTS credit_transactions_user_idx  ON public.credit_transactions (user_id);
CREATE INDEX IF NOT EXISTS notifications_user_idx        ON public.notifications (user_id);
CREATE INDEX IF NOT EXISTS error_logs_user_idx           ON public.error_logs (user_id);
CREATE INDEX IF NOT EXISTS vault_files_founder_idx       ON public.vault_files (founder_id);
CREATE INDEX IF NOT EXISTS billing_usage_pass_idx        ON public.billing_usage (pass_id);
CREATE INDEX IF NOT EXISTS billing_unlocks_pass_idx      ON public.billing_unlocks (pass_id);
CREATE INDEX IF NOT EXISTS deal_file_versions_user_idx   ON public.deal_file_versions (user_id);
CREATE INDEX IF NOT EXISTS deal_practice_user_idx        ON public.deal_practice (user_id);
CREATE INDEX IF NOT EXISTS article_likes_user_idx        ON public.article_likes (user_id);
CREATE INDEX IF NOT EXISTS opportunities_investor_idx    ON public.opportunities (investor_id);
CREATE INDEX IF NOT EXISTS advisor_messages_sender_idx   ON public.advisor_messages (sender_id);
CREATE INDEX IF NOT EXISTS opportunity_reports_user_idx  ON public.opportunity_reports (user_id);
