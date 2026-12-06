-- ─────────────────────────────────────────────────────────────────────────────
-- Deck Doctor on Supabase: one row per deck review. The PDF is read in the browser
-- (text per slide + thumbnails in the founder's private vault folder,
-- vault/<uid>/deck-reviews/<id>/p<n>.jpg); the deck-doctor Edge Function writes the
-- review. Founders read and delete their own; only the function writes.
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.deck_reviews (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title       text NOT NULL DEFAULT 'My deck' CHECK (char_length(title) BETWEEN 1 AND 160),
  file_name   text,
  stage       text NOT NULL DEFAULT 'seed' CHECK (stage IN ('pre_seed', 'seed', 'series_a')),
  version     integer NOT NULL DEFAULT 1,
  parent_id   uuid REFERENCES public.deck_reviews(id) ON DELETE SET NULL,
  page_count  integer NOT NULL DEFAULT 0,
  slides      jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{n, text, words, portrait, thumb}]
  result      jsonb,                                -- the review
  health      integer,
  status      text NOT NULL DEFAULT 'done' CHECK (status IN ('done', 'not_a_deck', 'failed')),
  charged     integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deck_reviews_user_idx ON public.deck_reviews (user_id, created_at DESC);
ALTER TABLE public.deck_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read own deck reviews" ON public.deck_reviews;
CREATE POLICY "Read own deck reviews" ON public.deck_reviews FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Delete own deck reviews" ON public.deck_reviews;
CREATE POLICY "Delete own deck reviews" ON public.deck_reviews FOR DELETE TO authenticated USING (user_id = auth.uid());
GRANT SELECT, DELETE ON public.deck_reviews TO authenticated;
GRANT ALL ON public.deck_reviews TO service_role;
