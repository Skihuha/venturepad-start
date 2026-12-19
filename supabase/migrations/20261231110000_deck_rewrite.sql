-- ─────────────────────────────────────────────────────────────────────────────
-- Deck Rewrite: Deck Doctor rewrites the words of the founder's own deck inside the
-- boxes they already have, and gives the same file back.
--
--   deck_reviews.source_path / source_kind  the founder's .pptx kept with a review
--                                            (vault/<uid>/deck-reviews/<folder>/source.pptx)
--   deck_rewrites                            one rewrite: the proposed changes, the founder's
--                                            decisions, the rendered check and the output file
--
-- Founders read and delete their own rows; only the deck-rewrite Edge Function writes
-- (status, changes, charges and output are the server's). A rewrite uses one "deck" from
-- the founder's package, like a review, and is given back if it fails.
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.deck_reviews ADD COLUMN IF NOT EXISTS source_path text;
ALTER TABLE public.deck_reviews ADD COLUMN IF NOT EXISTS source_kind text NOT NULL DEFAULT 'pdf';
DO $$ BEGIN
  ALTER TABLE public.deck_reviews ADD CONSTRAINT deck_reviews_source_kind_check CHECK (source_kind IN ('pdf', 'pptx', 'gslides'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.deck_rewrites (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  review_id    uuid REFERENCES public.deck_reviews(id) ON DELETE SET NULL,
  title        text NOT NULL DEFAULT 'My deck' CHECK (char_length(title) BETWEEN 1 AND 160),
  source_kind  text NOT NULL DEFAULT 'pptx' CHECK (source_kind IN ('pptx', 'pdf', 'gslides')),
  source_path  text,                               -- the founder's file (pptx)
  status       text NOT NULL DEFAULT 'working' CHECK (status IN ('working', 'ready', 'failed')),
  options      jsonb NOT NULL DEFAULT '{}'::jsonb, -- {slides, notes, reorder, add_missing}
  plan         jsonb,                              -- the thread and the numbers every slide uses
  changes      jsonb NOT NULL DEFAULT '[]'::jsonb, -- proposed changes (deck-rewrite-core Change)
  extras       jsonb NOT NULL DEFAULT '{}'::jsonb, -- {order, new_slides, design_notes, skipped, unknown_fonts}
  decisions    jsonb NOT NULL DEFAULT '{}'::jsonb, -- the founder's accept / reject / edit, by change id
  output_path  text,                               -- the rewritten file (pptx)
  render       jsonb,                              -- the visual check: per slide, design untouched / text overflow
  charged      integer NOT NULL DEFAULT 0,
  error        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deck_rewrites_user_idx ON public.deck_rewrites (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS deck_rewrites_review_idx ON public.deck_rewrites (review_id);
ALTER TABLE public.deck_rewrites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read own deck rewrites" ON public.deck_rewrites;
CREATE POLICY "Read own deck rewrites" ON public.deck_rewrites FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Delete own deck rewrites" ON public.deck_rewrites;
CREATE POLICY "Delete own deck rewrites" ON public.deck_rewrites FOR DELETE TO authenticated USING (user_id = auth.uid());
REVOKE ALL ON public.deck_rewrites FROM anon, authenticated;
GRANT SELECT, DELETE ON public.deck_rewrites TO authenticated;
GRANT ALL ON public.deck_rewrites TO service_role;

-- ── Billing: a rewrite uses one "deck" from a package ────────────────────────
CREATE OR REPLACE FUNCTION public.billing_unit(_feature text) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path = public AS $$
  SELECT CASE _feature
    WHEN 'deck_doctor' THEN 'deck'
    WHEN 'deck_rewrite' THEN 'deck'
    WHEN 'simulation' THEN 'meeting'
    WHEN 'deal_review' THEN 'termsheet'
    WHEN 'deal_practice' THEN 'practice'
    WHEN 'founder_dna' THEN 'dna'
    WHEN 'agent0' THEN 'dna'
    WHEN 'investor' THEN 'investor'
    WHEN 'gee_analyse' THEN 'gee'
    WHEN 'gee_answer' THEN 'gee'
    ELSE NULL END
$$;
