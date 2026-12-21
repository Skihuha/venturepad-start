-- Audit 01 (B1): deck_reviews is server-owned. The deck_doctor migration grants
-- founders only SELECT and DELETE, but production drifted to also hold INSERT and
-- UPDATE (not reachable — there is no insert/update RLS policy — but still drift,
-- and it masked a test that assumed a founder UPDATE is refused outright).
-- Make the grants match the migrations everywhere. No-op on a clean build.
REVOKE INSERT, UPDATE ON public.deck_reviews FROM authenticated;
REVOKE INSERT, UPDATE, SELECT, DELETE ON public.deck_reviews FROM anon;
