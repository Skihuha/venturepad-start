-- Admin safety (audit #7, #15, #35, #39).
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
CREATE FUNCTION pg_temp.refused(stmt text, name text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE passed boolean := false;
BEGIN
  BEGIN EXECUTE stmt; passed := true; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'ok  % (refused: %)', name, SQLERRM; END;
  IF passed THEN RAISE EXCEPTION 'FAILED: % (was allowed)', name; END IF;
END $$;
CREATE FUNCTION pg_temp.act_as(uid uuid, aal text DEFAULT 'aal1') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text), pg_temp.refused(text, text), pg_temp.act_as(uuid, text) TO authenticated;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'founder@test.local'),
  ('00000000-0000-0000-0000-0000000000c3', 'applicant@test.local'),
  ('00000000-0000-0000-0000-0000000000d4', 'admin@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'founder'), ('00000000-0000-0000-0000-0000000000c3', 'founder'),
  ('00000000-0000-0000-0000-0000000000d4', 'admin') ON CONFLICT DO NOTHING;
INSERT INTO public.advisor_profiles (id, user_id, full_name, verified) VALUES
  ('00000000-0000-0000-0000-00000000adc3', '00000000-0000-0000-0000-0000000000c3', 'Applicant', false);
INSERT INTO public.role_applications (id, user_id, kind, payload) VALUES
  ('00000000-0000-0000-0000-0000000000ee', '00000000-0000-0000-0000-0000000000c3', 'advisor', '{"full_name": "Wanjiru A.", "expertise_areas": ["fintech"]}');
INSERT INTO public.simulation_sessions (id, user_id, status, overall_score) VALUES
  ('00000000-0000-0000-0000-0000000005e1', '00000000-0000-0000-0000-0000000000a1', 'completed', 40);

SET LOCAL ROLE authenticated;

-- Audit trail
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
UPDATE public.advisor_profiles SET verified = true WHERE id = '00000000-0000-0000-0000-00000000adc3';
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.admin_audit_log WHERE table_name = 'advisor_profiles'
  AND admin_id = '00000000-0000-0000-0000-0000000000d4' AND details -> 'changed' ? 'verified'), 'an admin change is written to the audit log');
SELECT pg_temp.refused($$DELETE FROM public.admin_audit_log RETURNING id$$, 'not even an admin can delete audit entries');
SELECT pg_temp.refused($$UPDATE public.admin_audit_log SET details = '{}'$$, 'not even an admin can edit audit entries');

-- Admins read, but don't rewrite, people's results
UPDATE public.simulation_sessions SET overall_score = 99 WHERE id = '00000000-0000-0000-0000-0000000005e1';
RESET ROLE;
SELECT pg_temp.check((SELECT overall_score = 40 FROM public.simulation_sessions WHERE id = '00000000-0000-0000-0000-0000000005e1'), 'an admin cannot change a founder''s simulation score');
SET LOCAL ROLE authenticated;

-- Applications in one step
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
SELECT public.admin_review_application('00000000-0000-0000-0000-0000000000ee', 'advisor', 'approved', NULL);
RESET ROLE;
SELECT pg_temp.check((SELECT array_agg(role::text) = ARRAY['advisor'] FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000000c3'), 'approval sets the role');
SELECT pg_temp.check((SELECT full_name = 'Wanjiru A.' AND verified FROM public.advisors WHERE user_id = '00000000-0000-0000-0000-0000000000c3'), 'approval lists the advisor');
SELECT pg_temp.check((SELECT status = 'approved' AND reviewed_by = '00000000-0000-0000-0000-0000000000d4' FROM public.role_applications WHERE id = '00000000-0000-0000-0000-0000000000ee'), 'approval records who decided');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.refused($$SELECT public.admin_review_application('00000000-0000-0000-0000-0000000000ee', 'advisor', 'rejected', NULL)$$, 'a founder cannot decide applications');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.admin_audit_log), 'a founder cannot read the audit log');

-- Two-step sign-in for admins
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d4', 'aal1');
SELECT pg_temp.refused($$SELECT public.admin_set_setting('admin_mfa_required', 'true')$$, 'MFA rule cannot be switched on without using MFA yourself');
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d4', 'aal2');
SELECT public.admin_set_setting('admin_mfa_required', 'true');
SELECT pg_temp.check(public.has_role(auth.uid(), 'admin'), 'admin with the app code is admin');
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d4', 'aal1');
SELECT pg_temp.check(NOT public.has_role(auth.uid(), 'admin'), 'admin without the app code is not admin once required');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.admin_audit_log), 'admin without the app code cannot read admin data');
SELECT pg_temp.refused($$SELECT public.admin_set_setting('kes_per_usd', '1000')$$, 'settings are checked (and need admin)');
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d4', 'aal2');
SELECT pg_temp.refused($$SELECT public.admin_set_setting('kes_per_usd', '1000')$$, 'exchange rate must be sensible');
SELECT public.admin_set_setting('kes_per_usd', '129.5');
RESET ROLE;
SELECT pg_temp.check(public.is_admin_session('00000000-0000-0000-0000-0000000000d4', 'aal2') AND NOT public.is_admin_session('00000000-0000-0000-0000-0000000000d4', 'aal1'),
  'Edge Functions apply the same rule');

-- Admin stats are real counts and admin-only; emails are service-role only.
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d4', 'aal2');
SELECT pg_temp.check((public.admin_stats()->>'total_users')::int >= 3, 'admin stats count real users');
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
SELECT pg_temp.refused($$SELECT public.admin_stats()$$, 'members cannot read admin stats');
SELECT pg_temp.refused($$SELECT * FROM public.user_emails(ARRAY['00000000-0000-0000-0000-0000000000d4']::uuid[])$$, 'members cannot look up emails');
RESET ROLE;
SELECT pg_temp.check((SELECT email = 'admin@test.local' FROM public.user_emails(ARRAY['00000000-0000-0000-0000-0000000000d4']::uuid[])), 'service lookup returns the email');

-- Health snapshot: service role only, counts today's errors.
INSERT INTO public.error_logs (feature, message) VALUES ('ai', 'All AI models failed');
SELECT pg_temp.check((public.health_snapshot()->>'errors_24h')::int = 1 AND (public.health_snapshot()->'errors_by_feature'->0->>'feature') = 'ai',
  'health snapshot counts unresolved errors');
SET LOCAL ROLE authenticated;
SELECT pg_temp.refused($$SELECT public.health_snapshot()$$, 'members cannot read the health snapshot');
RESET ROLE;
ROLLBACK;
\echo 'Admin safety tests passed'
