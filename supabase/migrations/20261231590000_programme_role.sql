-- ── A role for hub and accelerator staff ─────────────────────────────────────
-- Someone who runs a programme but isn't a founder, investor or advisor. It is given
-- only when they accept a valid staff invite (cohort_accept); it opens /portal and
-- settings, and nothing else. On its own because a new enum value can't be used in the
-- transaction that adds it.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'programme';
