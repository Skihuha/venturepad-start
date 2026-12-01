-- Allow public & authenticated read access to catalog and market intelligence tables
-- (Previously RLS was enabled on these tables without SELECT policies for anon/authenticated,
-- causing cloud-routes.ts queries to return 0 rows.)

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'investor_listings',
    'investor_profile',
    'investor_stated_fact',
    'investor_company_link',
    'investor_portfolio_listing',
    'companies',
    'deals',
    'articles',
    'networking_events',
    'testimonials',
    'skills',
    'prompts',
    'prompt_categories'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = tbl AND c.relkind = 'r'
    ) THEN
      EXECUTE format('DROP POLICY IF EXISTS "Allow public read %I" ON public.%I', tbl, tbl);
      EXECUTE format('CREATE POLICY "Allow public read %I" ON public.%I FOR SELECT TO anon, authenticated USING (true)', tbl, tbl);
    END IF;
  END LOOP;
END $$;
