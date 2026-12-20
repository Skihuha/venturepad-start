-- ── Investor head office countries: ask again with a second opinion ──────────
-- The first run of the country question (20261231360000) took a startup's country from the
-- article's words for at least one fund (Algebra Ventures, Cairo, stored as Nigeria). deal-radar
-- "types" now keeps a country only when a second call that never sees the articles agrees.
-- Clear what the single-call run stored so those investors are asked again.
UPDATE public.investors SET hq_country = NULL, hq_source = NULL, hq_checked_at = NULL
 WHERE hq_source = 'ai';
