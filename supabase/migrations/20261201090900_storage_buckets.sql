-- Private bucket for Founder Vault uploads (policies: 20261006094242_*.sql,
-- each user may only touch objects under a folder named after their user id).
-- Lovable Cloud created this bucket outside the migrations; this makes a fresh
-- project match. No-op where it already exists.
INSERT INTO storage.buckets (id, name, public)
VALUES ('vault', 'vault', false)
ON CONFLICT (id) DO NOTHING;
