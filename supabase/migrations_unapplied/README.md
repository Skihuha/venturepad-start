# Unapplied migrations (old Python-backend project)

These files were written against the old Python backend's Supabase project
(`eeojaflz…`), not Lovable Cloud (`bnqlbdlv…`, see `../config.toml`). None of
their tables exist in Lovable Cloud (compare `src/integrations/supabase/types.ts`).

They were moved out of `migrations/` on 2026-12-01 so that applying pending
migrations on Lovable Cloud does not try to run them. `20261120_canonical_*`
references `public.companies` / `public.investor_orgs`, which would fail there.

The market-intelligence data model that Lovable Cloud uses now lives in
`../migrations/20261201090200_market_intel_core.sql`. Before reviving
anything from here, port it to that schema.
