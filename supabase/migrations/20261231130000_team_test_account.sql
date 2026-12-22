-- ─────────────────────────────────────────────────────────────────────────────
-- Team test account: every paid tool without paying.
--   'tester' is a hidden product (public = false, so it is never on sale and the
--   payments function refuses it); the team's test account gets one pass of it with
--   a very large allowance of every unit until 2099. Spending still goes through
--   billing_take, so usage is recorded like any founder's.
--   The account is also left out of the funnel numbers (analytics_excluded).
-- To give another account the same access later, run the INSERT below with its id.
-- Safe to run twice; does nothing where the account does not exist (tests, local).
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO public.billing_products (id, name, tagline, price_kes, hours, allowances, sort, public, active) VALUES
  ('tester', 'Team test access', 'Internal: every tool, for testing', 0, 1,
   '{"deck":100000,"meeting":100000,"investor":100000,"termsheet":100000,"practice":100000,"dna":100000,"gee":100000}', 99, false, true)
ON CONFLICT (id) DO UPDATE SET public = false, price_kes = 0, allowances = EXCLUDED.allowances;

-- The team's test account (woodfactory KE).
INSERT INTO public.billing_passes (user_id, product_id, ends_at, allowances)
SELECT u.id, 'tester', '2099-12-31T00:00:00Z', p.allowances
  FROM auth.users u, public.billing_products p
 WHERE u.id = 'a9a4f307-9eb9-4dd6-8c11-99622ff38093' AND p.id = 'tester'
   AND NOT EXISTS (SELECT 1 FROM public.billing_passes b WHERE b.user_id = u.id AND b.product_id = 'tester' AND b.ends_at > now());

INSERT INTO public.analytics_excluded (user_id, note)
SELECT id, 'Team test account' FROM auth.users WHERE id = 'a9a4f307-9eb9-4dd6-8c11-99622ff38093'
ON CONFLICT (user_id) DO NOTHING;
