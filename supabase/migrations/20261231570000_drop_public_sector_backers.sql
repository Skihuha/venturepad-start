-- The homepage no longer shows investors before sign-up (founder's decision, 24 Dec 2026):
-- its button leads to sign-up or log-in and then Investor Match. Nothing calls this any
-- more, so visitors lose the way to read investor names without an account.
DROP FUNCTION IF EXISTS public.public_sector_backers(text);
DROP TABLE IF EXISTS public.public_sector_backers_cache;
