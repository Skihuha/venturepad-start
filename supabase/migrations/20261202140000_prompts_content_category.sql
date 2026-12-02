-- The Library page (published build) reads prompts.content and prompts.category,
-- but the table stores prompt_text and a category_id link, so every prompt came
-- through with no text and the page crashed. Add both as derived columns so the
-- page works immediately, whichever build is live. Additive only.
ALTER TABLE public.prompts ADD COLUMN IF NOT EXISTS content text GENERATED ALWAYS AS (prompt_text) STORED;
ALTER TABLE public.prompts ADD COLUMN IF NOT EXISTS category text;

UPDATE public.prompts p SET category = c.name
FROM public.prompt_categories c
WHERE c.id = p.category_id AND p.category IS DISTINCT FROM c.name;

CREATE OR REPLACE FUNCTION public.prompts_fill_category()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT name INTO NEW.category FROM public.prompt_categories WHERE id = NEW.category_id;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.prompts_fill_category() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS prompts_fill_category ON public.prompts;
CREATE TRIGGER prompts_fill_category BEFORE INSERT OR UPDATE OF category_id ON public.prompts
  FOR EACH ROW EXECUTE FUNCTION public.prompts_fill_category();
